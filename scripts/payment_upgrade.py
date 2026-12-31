"""Replay payment SQL against a disposable copy of the runner's procedure invoices."""


def verify(run, cid, migration, checkpoint, check):
    def docker(*args):
        return run('docker', 'exec', cid, *args)

    def sql(statement):
        return docker('psql', '-U', 'postgres', '-d', 'payment_upgrade',
                      '-v', 'ON_ERROR_STOP=1', '-Atqc', statement)

    # Clone the synthetic public schema before the first posting. Reconstruct
    # the prior billing schema only inside this new, private database.
    checkpoint()
    docker('createdb', '-U', 'postgres', 'payment_upgrade')
    # The archive creates public. Require an empty default schema in the new clone.
    sql('DROP SCHEMA public RESTRICT')
    docker('sh', '-ec', 'pg_dump -U postgres -n public -Fc auth_test > /tmp/fixture.dump && '
           'pg_restore -U postgres --exit-on-error -d payment_upgrade /tmp/fixture.dump')
    check(sql('SELECT count(*) FROM financial_entries') == '0', 'Unexpected financial fixture')
    sql("""DROP TRIGGER payment_guard ON financial_entries;
        DROP TRIGGER payment_cancel_guard ON invoices;
        DROP FUNCTION payment_cancel(), payment_post(), payment_summary(uuid,uuid,uuid),
          payment_invoice(invoices), payment_remaining(uuid), payment_settled(uuid);
        DROP TABLE financial_entries""")
    digest = """SELECT md5(string_agg(to_jsonb(i)::text,'' ORDER BY id)) FROM invoices i;
        SELECT md5(string_agg(to_jsonb(l)::text,'' ORDER BY id)) FROM invoice_items l;
        SELECT md5(string_agg(to_jsonb(e)::text,'' ORDER BY request_id)) FROM invoice_events e"""
    before = sql(digest)
    check(sql("SELECT count(*)>0 FROM invoice_items WHERE procedure_id IS NOT NULL") == 't',
          'Missing procedure fixture')
    checkpoint()
    sql(migration.read_text())
    checkpoint()
    check(sql(digest) == before, 'Invoice upgrade changed snapshots')
    check(sql("""SELECT bool_and(CASE WHEN status='ISSUED' THEN
          payment_invoice(i)->>'outstanding'=total::text ELSE payment_invoice(i) IS NULL END)
          FROM invoices i""") == 't', 'Upgrade settlement mismatch')
    print('PASS populated procedure invoice upgrade')
