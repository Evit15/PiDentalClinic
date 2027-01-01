// Keep xid8 as text in process memory. Never serialize the receipt or raw errors.
import { stateCode } from './neon-catalog.mjs';

export async function captureTransaction(db) {
  const {
    rows: [row],
  } = await db.query('SELECT pg_current_xact_id_if_assigned()::text AS xid');
  if (!/^[1-9][0-9]{0,19}$/.test(row?.xid))
    throw Error('Missing transaction ID');
  return row.xid;
}

export async function transactionStatus(db, xid) {
  if (!xid) return { status: 'not captured' };
  await db.query('SAVEPOINT status_probe');
  try {
    const {
      rows: [row],
    } = await db.query('SELECT pg_xact_status($1::xid8) AS status', [xid]);
    return {
      status: ['committed', 'aborted', 'in progress'].includes(row?.status)
        ? row.status
        : 'unknown',
    };
  } catch (error) {
    await db.query('ROLLBACK TO SAVEPOINT status_probe');
    return { status: 'unknown', sqlstate: stateCode(error) };
  } finally {
    await db.query('RELEASE SAVEPOINT status_probe');
  }
}

// A COMMIT response and an observed database state are independent evidence.
export function disposition(receipt, status, present, clean) {
  if (!clean) return 'inconsistent';
  if (
    status === 'committed' &&
    present === 3 &&
    ['acknowledged', 'unknown'].includes(receipt)
  )
    return 'verify logins';
  if (status === 'aborted' && present === 0 && receipt !== 'acknowledged')
    return 'aborted';
  if (['aborted', 'committed'].includes(status)) return 'inconsistent';
  return 'unresolved';
}

// One invocation only. Always inspect on new connections, including on error.
// No retry, password regeneration or compensating DDL.
export async function attemptOnce(write, inspect, authenticate, emit) {
  const receipt = { response: 'not attempted' };
  try {
    await write(receipt);
  } catch (error) {
    receipt.failure ??= { phase: 'client', sqlstate: stateCode(error) };
  }
  const report = { response: receipt.response, failure: receipt.failure };
  try {
    const { transaction, present, clean } = await inspect(receipt.xid);
    const decision = disposition(
      receipt.response,
      transaction.status,
      present,
      clean,
    );
    emit(JSON.stringify({ ...report, transaction, present, decision }));
    if (decision !== 'verify logins') return false;
  } catch (error) {
    emit(
      JSON.stringify({
        ...report,
        decision: 'reconciliation incomplete',
        sqlstate: stateCode(error),
      }),
    );
    return false;
  }
  try {
    return await authenticate();
  } catch (error) {
    emit(
      JSON.stringify({
        decision: 'authentication incomplete',
        sqlstate: stateCode(error),
      }),
    );
    return false;
  }
}
