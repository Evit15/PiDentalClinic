// B07 PG18 only. No dotenv loading or automatic retries.
import {
  catalogReport,
  roleReview,
  matchesProviderRoles,
  requireCleanCatalog,
  checkDefaults,
  stateCode,
} from './neon-catalog.mjs';
import {
  captureTransaction,
  transactionStatus,
  attemptOnce,
} from './neon-outcome.mjs';
import { Client } from 'pg';
import { hiddenInput, confirmedPassword } from './neon-input.mjs';
import { serverBindingGate } from './neon-retry.mjs';
import { pathToFileURL } from 'node:url';

import {
  incidentTarget,
  verifiedProduction,
  requireReplacement,
} from './neon-targets.mjs';
const roles = ['pidental_runtime', 'pidental_inspect', 'pidental_migrate'];

export async function probe(
  mode,
  user,
  password,
  Connection = Client,
  pin = verifiedProduction,
) {
  const target = requireReplacement(pin);
  const admin = mode === 'owner';
  if (
    (!admin && (!roles.includes(mode) || user !== mode)) ||
    !user ||
    !password
  )
    throw Error();
  const db = connection(mode, user, password, Connection, target);
  try {
    await db.connect();
    await db.query('BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY');
    await db.query('SET LOCAL search_path = pg_catalog');
    const r = await inventory(db, user, false, target);
    await db.query('ROLLBACK');
    const baseline =
      r.empty &&
      (admin
        ? r.db_owner && r.can_manage && r.present === 0
        : r.present === 3 &&
          r.restricted &&
          r.no_unsafe_memberships &&
          r.no_direct_grants &&
          r.owns_nothing &&
          r.connects &&
          !r.db_owner &&
          !r.db_create &&
          !r.schema_create &&
          !r.other_usage &&
          (mode !== roles[1] || r.readonly_default));
    return { baseline: !!baseline, ...r };
  } finally {
    await db.end();
  }
}

function connection(mode, user, password, Connection, target) {
  const client = new Connection({
    host: mode === roles[0] ? target.pool : target.host,
    database: target.database,
    port: 5432,
    user,
    password,
    ssl: { rejectUnauthorized: true },
    enableChannelBinding: true,
    connectionTimeoutMillis: 8000,
    query_timeout: 8000,
  });
  // Never let an idle socket error dump a raw provider exception.
  client.on?.('error', () => {});
  return client;
}
async function inventory(db, user, writable, pin) {
  const {
    rows: [target],
  } = await db.query(
    `
      SELECT current_setting('neon.project_id',true) = $3
        AND current_setting('neon.branch_id',true) = $4
        AND current_database() = $5
        AND current_setting('server_version_num')::int / 10000 = $6
        AND current_user = session_user AND session_user = $1
        AND current_setting('transaction_read_only') = $2 AS matches`,
    [
      user,
      writable ? 'off' : 'on',
      pin.project,
      pin.branch,
      pin.database,
      pin.major,
    ],
  );
  if (target.matches !== true) throw Error();
  const {
    rows: [r],
  } = await db.query(
    `
      WITH ns AS (SELECT oid FROM pg_namespace WHERE nspname !~ '^pg_' AND nspname <> 'information_schema')
      SELECT
        NOT EXISTS (SELECT FROM pg_class WHERE relnamespace IN (SELECT oid FROM ns)
          AND relkind IN ('r','p','f','m','S','v')) AS empty,
        (SELECT count(*)::int FROM pg_roles WHERE rolname = ANY($1::name[])) AS present,
        current_setting('server_version_num')::int AS server_version_num,
        a.rolcreaterole AS can_manage,
        d.datdba = a.oid AS db_owner,
        a.rolcanlogin AND NOT a.rolinherit AND NOT (a.rolsuper OR a.rolcreatedb OR a.rolcreaterole
          OR a.rolreplication OR a.rolbypassrls) AS restricted,
        NOT EXISTS (SELECT FROM pg_auth_members WHERE member=a.oid OR
          (roleid=a.oid AND NOT (member=d.datdba AND admin_option AND NOT inherit_option AND NOT set_option))) AS no_unsafe_memberships,
        NOT EXISTS (SELECT FROM pg_shdepend WHERE refclassid='pg_authid'::regclass
          AND refobjid=a.oid AND deptype='o') AS owns_nothing,
        NOT EXISTS (SELECT FROM pg_database b, aclexplode(b.datacl) g WHERE g.grantee=a.oid)
          AND NOT EXISTS (SELECT FROM pg_namespace n, aclexplode(n.nspacl) g WHERE g.grantee=a.oid)
          AS no_direct_grants,
        has_database_privilege(d.oid,'CONNECT') AS connects,
        has_database_privilege(d.oid,'CREATE') AS db_create,
        has_database_privilege(d.oid,'TEMP') AS temp,
        has_schema_privilege('public','USAGE') AS public_usage,
        EXISTS (SELECT FROM ns WHERE has_schema_privilege(ns.oid,'CREATE')) AS schema_create,
        EXISTS (SELECT FROM ns WHERE ns.oid <> 'public'::regnamespace AND has_schema_privilege(ns.oid,'USAGE')) AS other_usage,
        current_setting('default_transaction_read_only') = 'on' AS readonly_default
      FROM pg_roles a CROSS JOIN pg_database d
      WHERE a.rolname=current_user AND d.datname=current_database()`,
    [roles],
  );
  return r;
}

// Neon rejects client-generated verifiers at COMMIT. Require the original
// approved format, including a length that excludes PostgreSQL MD5 digests.
export function validRoleInput(value) {
  return (
    typeof value === 'string' &&
    /^[A-Za-z0-9_-]{40}$/.test(value) &&
    new Set(value).size >= 12
  );
}

export function checkBindingSettings(s) {
  const required = [
    'scram_storage',
    'statement_logging_off',
    'error_parameters_off',
    'duration_logging_off',
    'duration_sampling_off',
    'transaction_sampling_off',
    'nested_tracking_off',
    'no_audit_logging_detected',
    'no_auto_explain_detected',
    'terse_errors',
    'error_statements_restricted',
  ];
  // The non-error parameter length is a limit, not a logging trigger.
  if (
    typeof s?.statement_parameters_off !== 'boolean' ||
    !required.every((k) => s[k] === true)
  )
    throw Error('Unsafe or unknown credential handling');
}

export const bindInputSQL =
  "SELECT pg_catalog.set_config('pidental.b07', $1, true) IS NOT NULL";
export function bindingBlock(role) {
  if (!roles.includes(role)) throw Error('Invalid role');
  return `DO $body$ BEGIN
   EXECUTE pg_catalog.format('ALTER ROLE ${role} PASSWORD %L',pg_catalog.current_setting('pidental.b07'));
   PERFORM pg_catalog.set_config('pidental.b07','',true);
 END $body$`;
}
async function bindCredential(db, role, value) {
  if (!validRoleInput(value)) throw Error();
  const block = bindingBlock(role);
  checkBindingSettings(await bindingSettings(db));
  await db.query(bindInputSQL, [value]);
  await db.query(block);
  const {
    rows: [r],
  } = await db.query(
    "SELECT current_setting('pidental.b07',true)='' AND current_setting('password_encryption')='scram-sha-256' AS safe",
  );
  if (r?.safe !== true) throw Error();
}

function distinct(passwords, ownerPassword) {
  if (
    passwords.length !== roles.length ||
    new Set(passwords).size !== roles.length ||
    passwords.some((p) => !validRoleInput(p) || p === ownerPassword)
  )
    throw Error();
}

// The private permit is supplied only after the operator claims the binding gate.
// PostgreSQL 18 grants a non-superuser
// creator ADMIN without SET or INHERIT. No other memberships are acceptable.

const operatorPermit = Symbol('B07 PG18 server binding');
export async function provision(
  user,
  password,
  passwords,
  Connection = Client,
  pin = verifiedProduction,
  confirmation,
  permit,
  receipt = {},
) {
  const target = requireReplacement(pin);
  if (Connection === Client && permit !== operatorPermit)
    throw Error('B07 blocked');
  // The fixture switch only adds checks. It never unlocks the production driver.
  const strictCatalog =
    permit === operatorPermit || permit === 'strict-fixture';
  if (
    confirmation !==
    'CREATE B07 ' + target.project + '/' + target.branch + '/' + target.database
  )
    throw Error('Cancelled before connection');
  if (!user || !password || roles.includes(user)) throw Error();
  distinct(passwords, password);
  const db = connection('owner', user, password, Connection, target);
  let phase = 'owner connection';
  let committing = false;
  try {
    await db.connect();
    await db.query('BEGIN ISOLATION LEVEL SERIALIZABLE READ WRITE');
    await db.query('SET LOCAL search_path = pg_catalog');
    await db.query("SET LOCAL lock_timeout = '3s'");
    await db.query("SET LOCAL statement_timeout = '6s'");
    phase = 'target or owner inventory';
    const r = await inventory(db, user, true, target);
    if (
      !r.empty ||
      !r.db_owner ||
      !r.can_manage ||
      !r.connects ||
      r.present !== 0 ||
      r.other_usage ||
      !r.public_usage ||
      !r.schema_create ||
      r.readonly_default
    )
      throw Error();
    phase = 'credential visibility checks';
    checkBindingSettings(await bindingSettings(db));
    phase = 'catalog checks';
    await requireCleanCatalog(db);
    if (strictCatalog) {
      phase = 'replacement ACL or schema drift';
      if (r.server_version_num !== 180007) throw Error();
      await requireRetryCatalog(db, r, 0);
      await checkDefaults(db);
      const {
        rows: [baseline],
      } = await db.query(`
        SELECT count(*)=1 AND bool_and(n.nspname='public' AND b.rolname='pg_database_owner'
          AND NOT EXISTS (SELECT FROM aclexplode(n.nspacl) g WHERE g.grantee=0 AND g.privilege_type='CREATE')
          AND NOT EXISTS (SELECT FROM pg_class c WHERE c.relnamespace=n.oid)) AS clean
        FROM pg_namespace n JOIN pg_roles b ON b.oid=n.nspowner
        WHERE n.nspname !~ '^pg_' AND n.nspname <> 'information_schema'`);
      if (!baseline.clean) throw Error();
    }
    for (const [i, role] of roles.entries()) {
      phase = 'restricted role setup ' + (i + 1);
      await db.query(
        `CREATE ROLE ${role} LOGIN NOINHERIT NOCREATEDB NOCREATEROLE NOSUPERUSER NOREPLICATION NOBYPASSRLS`,
      );
      if (i === 0 && strictCatalog) receipt.xid = await captureTransaction(db);
      phase = 'restricted credential binding ' + (i + 1);
      await bindCredential(db, role, passwords[i]);
    }
    phase = 'inspection defaults';
    await db.query(
      'ALTER ROLE pidental_inspect SET default_transaction_read_only = on',
    );
    phase = 'precommit privilege checks';
    const {
      rows: [after],
    } = await db.query(
      `
      SELECT count(*)::int AS checked FROM pg_roles a
      JOIN pg_database d ON d.datname=current_database()
      WHERE a.rolname = ANY($1::name[]) AND a.rolcanlogin
        AND NOT (a.rolinherit OR a.rolsuper OR a.rolbypassrls OR a.rolreplication OR a.rolcreatedb OR a.rolcreaterole)
        AND NOT EXISTS (SELECT FROM pg_auth_members m WHERE m.member=a.oid OR
          (m.roleid=a.oid AND NOT (m.member=d.datdba AND m.admin_option AND NOT m.inherit_option AND NOT m.set_option)))
        AND NOT EXISTS (SELECT FROM pg_shdepend WHERE refclassid='pg_authid'::regclass AND refobjid=a.oid AND deptype='o')
        AND NOT EXISTS (SELECT FROM pg_database b, aclexplode(b.datacl) g WHERE g.grantee=a.oid)
        AND NOT EXISTS (SELECT FROM pg_namespace n, aclexplode(n.nspacl) g WHERE g.grantee=a.oid)
        AND has_database_privilege(a.oid,d.oid,'CONNECT')
        AND NOT has_database_privilege(a.oid,d.oid,'CREATE')
        AND NOT EXISTS (SELECT FROM pg_namespace n WHERE nspname !~ '^pg_' AND nspname <> 'information_schema'
          AND (has_schema_privilege(a.oid,n.oid,'CREATE') OR
              (nspname <> 'public' AND has_schema_privilege(a.oid,n.oid,'USAGE'))))
        AND (a.rolname <> 'pidental_inspect' OR 'default_transaction_read_only=on'=ANY(a.rolconfig))`,
      [roles],
    );
    if (after.checked !== 3) throw Error();
    const defaults = await db.query(
      'SELECT count(*)::int AS n FROM pg_default_acl',
    );
    if (defaults.rows[0].n !== 0) await checkDefaults(db);
    if (strictCatalog) {
      const current = await inventory(db, user, true, target);
      await requireRetryCatalog(db, current, 3);
      if ((await captureTransaction(db)) !== receipt.xid) throw Error();
    }
    phase = 'COMMIT';
    committing = true;
    receipt.response = 'unknown';
    await confirmCommit(db);
    receipt.response = 'acknowledged';
    return { commit: 'acknowledged', roles: 3 };
  } catch (error) {
    let rollback = 'commit outcome unknown, inspect before retry';
    if (!committing) {
      rollback = await db.query('ROLLBACK').then(
        (result) =>
          result.command === 'ROLLBACK'
            ? 'rollback acknowledged'
            : 'rollback unconfirmed',
        () => 'rollback unconfirmed',
      );
    }
    if (!committing) receipt.response = rollback;
    else if (stateCode(error) !== 'unavailable')
      receipt.response = 'server error';
    else if (
      error instanceof CommitError &&
      error.message === 'ROLLBACK response'
    )
      receipt.response = 'ROLLBACK response';
    receipt.failure = {
      phase,
      sqlstate: stateCode(error),
      category:
        error instanceof CommitError
          ? error.message
          : 'statement or guard failed',
    };
    const step =
      phase === 'catalog checks' &&
      /^(default_acl|security_definer|extra_login) (not empty( or untrusted)?|query failed [A-Z0-9]{5})$/.test(
        error.message,
      )
        ? error.message
        : phase;
    throw new ProvisionFailure(
      step +
        ' / ' +
        rollback +
        (committing ? ' / ' + receipt.failure.category : ''),
    );
  } finally {
    await db.end().catch(() => {});
  }
}

export async function verifyAll(
  passwords,
  Connection = Client,
  pin = verifiedProduction,
) {
  distinct(passwords);
  for (const [i, role] of roles.entries()) {
    const result = await probe(role, role, passwords[i], Connection, pin);
    console.log(role, JSON.stringify(result));
    if (!result.baseline) throw Error();
  }
}

export async function diagnose(
  user,
  password,
  Connection = Client,
  pin = verifiedProduction,
  pooled = false,
  inspectChanges = false,
  statusRequest,
) {
  const target =
    pin === incidentTarget && !pooled
      ? incidentTarget
      : requireReplacement(pin);
  if (!user || !password || roles.includes(user)) throw Error();
  const db = connection(
    pooled ? roles[0] : 'owner',
    user,
    password,
    Connection,
    target,
  );
  try {
    await db.connect();
    await db.query('BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY');
    try {
      await db.query('SET LOCAL search_path = pg_catalog');
      await db.query("SET LOCAL lock_timeout = '3s'");
      await db.query("SET LOCAL statement_timeout = '6s'");
      const owner = await inventory(db, user, false, target);
      if (!owner.db_owner) throw Error();
      if (inspectChanges === 'review' || inspectChanges === 'settings') {
        requireReplacement(target);
        if (pooled || owner.server_version_num !== 180007) throw Error();
        return {
          target: target.project,
          branch: target.branch,
          database: target.database,
          version: owner.server_version_num,
          present: owner.present,
          empty: owner.empty,
          ...(inspectChanges === 'settings'
            ? { settings: await bindingSettings(db) }
            : await roleReview(db, roles)),
        };
      }
      return {
        target: target.project,
        route: pooled ? 'pooled' : 'direct',
        owner_matches: true,
        readonly: true,
        owner,
        ...(statusRequest
          ? { transaction: await transactionStatus(db, statusRequest.xid) }
          : {}),
        ...(inspectChanges === 'binding'
          ? { settings: await bindingSettings(db) }
          : {}),
        ...(pooled ? {} : await catalogReport(db, roles)),
        ...(inspectChanges ? { extra: await inspectCatalog(db) } : {}),
      };
    } finally {
      await db.query('ROLLBACK');
    }
  } finally {
    await db.end();
  }
}

// Read metadata only. Absence of visible logging risks cannot certify external logging.
export async function bindingSettings(db) {
  const {
    rows: [settings],
  } = await db.query(`
 SELECT current_setting('password_encryption')='scram-sha-256' AS scram_storage,
 current_setting('log_statement')='none' AS statement_logging_off,
 current_setting('log_parameter_max_length_on_error')='0' AS error_parameters_off,
 current_setting('log_parameter_max_length')='0' AS statement_parameters_off,
 current_setting('log_min_duration_statement')='-1' AS duration_logging_off,
 current_setting('log_min_duration_sample')='-1' AS duration_sampling_off,
 current_setting('log_transaction_sample_rate')::numeric=0 AS transaction_sampling_off,
 current_setting('pg_stat_statements.track',true) IN ('none','top') AS nested_tracking_off,
 current_setting('pgaudit.log',true) IS NULL OR current_setting('pgaudit.log',true)='none' AS no_audit_logging_detected,
 current_setting('auto_explain.log_min_duration',true) IS NULL OR current_setting('auto_explain.log_min_duration',true)='-1' AS no_auto_explain_detected,
 current_setting('log_error_verbosity')='terse' AS terse_errors,
 current_setting('log_min_error_statement') IN ('fatal','panic') AS error_statements_restricted`);
  return settings;
}

async function inspectCatalog(db) {
  const {
    rows: [row],
  } = await db.query(
    `
 WITH app AS (SELECT * FROM pg_roles WHERE rolname=ANY($1::name[])),
 ns AS (SELECT oid FROM pg_namespace WHERE nspname !~ '^pg_' AND nspname <> 'information_schema')
 SELECT has_function_privilege('pg_xact_status(xid8)','EXECUTE')
 AND has_function_privilege('pg_current_xact_id_if_assigned()','EXECUTE') AS status_allowed,
 to_regclass('public._prisma_migrations') IS NULL AS no_history,
 NOT EXISTS(SELECT FROM pg_proc WHERE pronamespace IN (SELECT oid FROM ns))
 AND NOT EXISTS(SELECT FROM pg_type WHERE typnamespace IN (SELECT oid FROM ns))
 AND NOT EXISTS(SELECT FROM pg_extension WHERE extnamespace IN (SELECT oid FROM ns)) AS no_objects,
 NOT EXISTS(SELECT FROM pg_auth_members m JOIN app a ON a.oid IN (m.member,m.roleid)
 JOIN pg_database d ON d.datname=current_database()
 WHERE m.member=a.oid OR NOT (m.member=d.datdba AND m.admin_option AND NOT m.set_option AND NOT m.inherit_option)) AS safe_edges,
 NOT EXISTS(SELECT FROM app WHERE rolconnlimit<>-1 OR rolvaliduntil IS NOT NULL OR
 rolconfig IS DISTINCT FROM CASE WHEN rolname='pidental_inspect' THEN ARRAY['default_transaction_read_only=on'] END)
 AND NOT EXISTS(SELECT FROM pg_db_role_setting WHERE setrole IN (SELECT oid FROM app) AND setdatabase<>0) AS safe_settings,
 NOT EXISTS(SELECT FROM pg_shdepend WHERE refclassid='pg_authid'::regclass AND refobjid IN (SELECT oid FROM app) AND deptype IN ('a','i','o')) AS no_grants`,
    [roles],
  );
  const review = await roleReview(db, roles);
  return {
    ...row,
    provider_roles_match: matchesProviderRoles(review.candidates),
  };
}

class ProvisionFailure extends Error {}
class CommitError extends Error {
  constructor(message, code) {
    super(message);
    this.code = code;
  }
}

// Only static classifications may cross the terminal boundary.
export async function confirmCommit(db) {
  let result;
  try {
    result = await db.query('COMMIT');
  } catch (error) {
    // Never echo provider response bodies, SQL text or connection details.
    const code = stateCode(error);
    if (
      /^Received HTTP code 400 from control plane:/.test(error?.message) &&
      error.message.includes(
        'Neon only supports being given plaintext passwords',
      )
    )
      throw new CommitError(
        'provider rejects password verifier, SQLSTATE ' + code,
        code,
      );
    if (/^Received HTTP code [0-9]{3} from control plane/.test(error?.message))
      throw new CommitError('control plane response, SQLSTATE ' + code, code);
    if (/^Failed to perform curl request:/.test(error?.message))
      throw new CommitError('outbound request failure, SQLSTATE ' + code, code);
    if (/^Failed to get encrypted password:/.test(error?.message))
      throw new CommitError(
        'provider password lookup failure, SQLSTATE ' + code,
        code,
      );
    const reason =
      error?.message === 'Query read timeout'
        ? 'client timeout'
        : ['ECONNRESET', 'EPIPE', 'ETIMEDOUT'].includes(error?.code)
          ? 'transport error'
          : 'query failed, SQLSTATE ' + stateCode(error);
    throw new CommitError(reason, code);
  }
  if (result?.command !== 'COMMIT')
    throw new CommitError(
      result?.command === 'ROLLBACK'
        ? 'ROLLBACK response'
        : 'unexpected acknowledgement',
    );
}

async function passwords(ask, ownerPassword) {
  const values = [];
  for (const role of roles) {
    values.push(await confirmedPassword(ask, role));
  }
  distinct(values, ownerPassword);
  return values;
}

export function assess(r, pool) {
  return {
    routes: [r, pool].every(
      (x) =>
        x.owner_matches &&
        x.owner.server_version_num === 180007 &&
        x.owner.can_manage &&
        x.owner.present === r.owner.present &&
        x.owner.empty,
    ),
    ...catalogChecks(r),
  };
}

function catalogChecks(r) {
  const policy = r.default_policy?.[0],
    schema = r.schemas?.[0];
  const checks = {
    catalog_complete: !Object.values(r).some((v) => v?.query_error),
    provider_acl:
      r.default_acl === 2 &&
      policy?.exact_shape === true &&
      policy.provider_only &&
      policy.no_application_path,
    public_access:
      Array.isArray(r.public_database) &&
      r.public_database
        .map((x) => x.privilege_type)
        .sort()
        .join(',') === 'CONNECT,TEMPORARY',
    schema:
      r.schemas?.length === 1 &&
      schema.schemas === 1 &&
      schema.is_public &&
      schema.database_owner_role &&
      schema.public_usage &&
      schema.public_create === false,
    empty:
      r.relations?.length === 0 &&
      r.security_definer === 0 &&
      r.extra.no_history &&
      r.extra.no_objects,
    known_roles:
      r.extra_login === r.owner.present &&
      r.extra.provider_roles_match === true &&
      r.extra.safe_edges &&
      r.extra.safe_settings &&
      r.extra.no_grants,
    roles:
      Array.isArray(r.roles) &&
      r.roles.length === 3 &&
      roles.every((name) => r.roles.some((a) => a.role === name)) &&
      r.roles.filter((a) => a.present).length === r.owner.present &&
      r.roles.every((a) => {
        if (a.present === false) return true;
        if (a.present !== true) return false;
        const l = r.logins?.find?.((x) => x.category === a.role);
        return (
          l &&
          l.direct === 0 &&
          l.memberships === 0 &&
          l.inherited === 0 &&
          l.neon_member === false &&
          l.neon_inherited === false &&
          l.neon_set === false &&
          a.login &&
          a.inherit === false &&
          a.superuser === false &&
          a.createdb === false &&
          a.createrole === false &&
          a.replication === false &&
          a.bypassrls === false &&
          a.db_owner === false &&
          a.connect &&
          a.temp &&
          a.db_create === false &&
          a.public_usage &&
          a.public_create === false &&
          a.owned === 0 &&
          a.writable_schemas === 0 &&
          a.accessible_relations === 0 &&
          a.executable_definers === 0 &&
          a.readonly_default === (a.role === roles[1])
        );
      }),
  };
  return Object.fromEntries(
    Object.entries(checks).map(([k, v]) => [k, v === true]),
  );
}

export async function reconcile(ask, Connection = Client, emit = console.log) {
  const user = await ask('Replacement direct owner login (hidden): ');
  const secret = await ask('Replacement owner password (hidden): ');
  const { direct, checks } = await readPair(user, secret, Connection, emit);
  if (!Object.values(checks).every(Boolean) || direct.owner.present !== 3) {
    emit(
      direct.owner.present === 0 && Object.values(checks).every(Boolean)
        ? 'ALL ABSENT. Stop.'
        : 'INCONSISTENT OR INCOMPLETE. Stop.',
    );
    return false;
  }
  return checkLogins(await passwords(ask, secret), Connection, emit);
}

async function readPair(
  user,
  secret,
  Connection,
  emit,
  statusRequest,
  inspectChanges = true,
) {
  const direct = await diagnose(
    user,
    secret,
    Connection,
    verifiedProduction,
    false,
    inspectChanges,
    statusRequest,
  );
  const pooled = await diagnose(
    user,
    secret,
    Connection,
    verifiedProduction,
    true,
  ).catch((error) => {
    emit(
      JSON.stringify({
        direct_present: direct.owner.present,
        transaction: direct.transaction,
        pooled_check_failed: true,
        sqlstate: stateCode(error),
      }),
    );
    throw Error();
  });
  const checks = assess(direct, pooled);
  if (inspectChanges === 'binding') {
    try {
      checkBindingSettings(direct.settings);
      checks.binding_settings = true;
    } catch {
      checks.binding_settings = false;
    }
  }
  emit(
    JSON.stringify({
      project: direct.target,
      branch: verifiedProduction.branch,
      database: verifiedProduction.database,
      direct: direct.owner.server_version_num,
      pooled: pooled.owner.server_version_num,
      present: direct.owner.present,
      pooled_present: pooled.owner.present,
      checks,
      errors: Object.fromEntries(
        Object.entries(direct)
          .filter(([, v]) => v?.query_error)
          .map(([key, v]) => [key, v.query_error]),
      ),
      extra: direct.extra,
      roles: direct.roles,
      memberships: direct.logins?.filter?.((x) => roles.includes(x.category)),
      policy: direct.default_policy,
    }),
  );
  return { direct, checks };
}

async function checkLogins(values, Connection, emit) {
  for (const [i, role] of roles.entries()) {
    const result = await probe(role, role, values[i], Connection);
    emit(
      JSON.stringify({ role, route: i === 0 ? 'pooled' : 'direct', ...result }),
    );
    if (
      !result.baseline ||
      result.server_version_num !== 180007 ||
      !result.public_usage ||
      !result.temp ||
      result.readonly_default !== (i === 1)
    )
      return false;
  }
  emit('B07 read-only checks complete. Three independent logins verified.');
  return true;
}

async function requireRetryCatalog(db, owner, count) {
  const r = {
    owner,
    owner_matches: owner.db_owner,
    ...(await catalogReport(db, roles)),
    extra: await inspectCatalog(db),
  };
  const failed = Object.values(r).find((v) => v?.query_error);
  if (failed)
    throw Object.assign(Error('Catalog query failed'), {
      code: failed.query_error,
    });
  if (
    owner.present !== count ||
    !r.extra.status_allowed ||
    !owner.db_owner ||
    !owner.can_manage ||
    !owner.empty ||
    owner.server_version_num !== 180007 ||
    !Object.values(catalogChecks(r)).every(Boolean)
  )
    throw Error();
}

export async function confirmBindingInputs(before, ask, secret) {
  const { project, branch, database } = verifiedProduction;
  const { direct, checks } = before;
  if (
    checks.routes !== true ||
    checks.binding_settings !== true ||
    !Object.values(checks).every(Boolean) ||
    direct.owner.present !== 0 ||
    direct.extra.status_allowed !== true
  )
    return;
  const values = await passwords(ask, secret);
  const phrase = 'BIND B07 ' + project + '/' + branch + '/' + database;
  if ((await ask('Type ' + phrase + ' (hidden): ')) !== phrase) return;
  return values;
}

async function operatorBinding(ask, emit) {
  const gate = serverBindingGate();
  if (!gate.available()) {
    emit('Server binding unavailable or already consumed. Stop.');
    return false;
  }
  const pin = verifiedProduction;
  const path = pin.project + '/' + pin.branch + '/' + pin.database;
  const user = await ask('Replacement direct owner login (hidden): ');
  if (!user) {
    emit('Cancelled before connection.');
    return false;
  }
  const secret = await ask('Replacement owner password (hidden): ');
  const before = await readPair(
    user,
    secret,
    Client,
    emit,
    undefined,
    'binding',
  );
  const values = await confirmBindingInputs(before, ask, secret);
  if (!values) {
    emit('Preflight blocked or cancelled before write. Stop.');
    return false;
  }
  if (!gate.claim()) {
    emit(
      'Server binding unavailable. No write attempted by this process. Stop.',
    );
    return false;
  }
  emit('Server binding authorization consumed. Do not repeat.');
  return attemptOnce(
    (receipt) =>
      provision(
        user,
        secret,
        values,
        Client,
        pin,
        'CREATE B07 ' + path,
        operatorPermit,
        receipt,
      ),
    async (xid) => {
      const { direct, checks } = await readPair(user, secret, Client, emit, {
        xid,
      });
      return {
        transaction: direct.transaction,
        present: direct.owner.present,
        clean: Object.values(checks).every(Boolean),
      };
    },
    () => checkLogins(values, Client, emit),
    emit,
  );
}

async function main() {
  const mode = process.argv[2];
  if (['provision', 'provision-pg18', 'retry-pg18-once'].includes(mode)) {
    console.error('B07 blocked. Read-only diagnosis required.');
    process.exitCode = 1;
    return;
  }
  if (
    !process.stdin.isTTY ||
    !process.stderr.isTTY ||
    process.argv.length !== 3 ||
    ![
      'diagnose',
      'diagnose-former',
      'review-roles-pg18',
      'review-settings-pg18',
      'bind-pg18-once',
      'reconcile-pg18',
      'verify-pg18',
    ].includes(mode) ||
    process.execArgv.length ||
    process.env.NODE_OPTIONS ||
    process.env.NODE_EXTRA_CA_CERTS ||
    Object.keys(process.env).some(
      (k) =>
        k.startsWith('PG') ||
        k === 'NODE_DEBUG' ||
        k === 'NODE_TLS_REJECT_UNAUTHORIZED',
    )
  )
    throw Error();
  const input = hiddenInput(process.stdin, (text) =>
    process.stderr.write(text),
  );
  const { ask } = input;
  try {
    if (mode === 'bind-pg18-once') {
      if (!(await operatorBinding(ask, console.log))) process.exitCode = 1;
      return;
    }
    if (mode === 'review-roles-pg18' || mode === 'review-settings-pg18') {
      const user = await ask('Replacement direct owner login (hidden): ');
      const password = await ask('Replacement owner password (hidden): ');
      console.log(
        JSON.stringify(
          await diagnose(
            user,
            password,
            Client,
            verifiedProduction,
            false,
            mode === 'review-settings-pg18' ? 'settings' : 'review',
          ),
        ),
      );
      return;
    }
    if (mode === 'reconcile-pg18') {
      if (!(await reconcile(ask))) process.exitCode = 1;
      return;
    }
    if (mode === 'verify-pg18') {
      await verifyAll(await passwords(ask));
      return;
    }
    const oldUser = await ask(
      'Former PG17 direct owner login (hidden, Enter only if unavailable): ',
    );
    if (oldUser) {
      const password = await ask('Former owner password (hidden): ');
      await reportCheck('incident', () =>
        diagnose(oldUser, password, Client, incidentTarget),
      );
    }
    if (mode === 'diagnose-former') {
      if (!oldUser) {
        console.error(
          'Former owner unavailable. Inventory remains unverified.',
        );
        process.exitCode = 1;
      }
      return;
    }
    const target = verifiedProduction;
    const user = await ask('New owner login (hidden): ');
    const password = await ask('New owner password (hidden): ');
    if (
      await reportCheck('replacement', () =>
        diagnose(user, password, Client, target),
      )
    ) {
      if (
        await reportCheck('pool', () =>
          diagnose(user, password, Client, target, true),
        )
      ) {
        console.log(JSON.stringify({ matched_public_pins: target }));
      }
    }
  } finally {
    input.close();
  }
}

async function reportCheck(label, check) {
  try {
    const result = await check();
    console.log(JSON.stringify({ [label]: result }));
    if (Object.values(result).some((value) => value?.query_error))
      process.exitCode = 1;
    return true;
  } catch (error) {
    console.error(
      label + ' read-only check failed. SQLSTATE ' + stateCode(error),
    );
    process.exitCode = 1;
    return false;
  }
}
if (
  process.argv[1] &&
  import.meta.url === pathToFileURL(process.argv[1]).href
) {
  main().catch((error) => {
    console.error(
      error instanceof ProvisionFailure
        ? error.message
        : 'B07 incomplete. Stop. Do not retry. SQLSTATE ' + stateCode(error),
    );
    process.exitCode = 1;
  });
}
