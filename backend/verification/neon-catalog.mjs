import { isDeepStrictEqual } from 'node:util';
// Same three exclusions as the original B07 preflight. Names here describe
// predicate matches only. They are not proof of ownership or provider trust.
const userSchema = "n.nspname !~ '^pg_' AND n.nspname <> 'information_schema'";
const excluded =
  "('cloud_admin','neon_superuser','postgres','neon_service','neon_replication')";
const extraLogin = `rolcanlogin AND rolname <> current_user AND rolname NOT IN ${excluded}`;
const definer = `FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace
  WHERE ${userSchema} AND p.prosecdef`;
const checks = {
  default_acl: 'SELECT count(*)::int AS matches FROM pg_default_acl',
  security_definer: `SELECT count(*)::int AS matches ${definer}`,
  extra_login: `SELECT count(*)::int AS matches FROM pg_roles WHERE ${extraLogin}`,
};

// Accept only the exact nine privileges in the observed PG18 shape,
// with independently checked principals. Do not treat a reserved name alone
// or a zero count of current tables as proof of isolation.
const defaultPolicy = `
 WITH grants AS (
   SELECT a.defaclobjtype::text AS kind, g.privilege_type AS privilege,
     coalesce(n.nspname='public' AND creator.rolname='cloud_admin'
       AND creator.rolsuper AND g.grantor=creator.oid
       AND recipient.rolname='neon_superuser' AND NOT recipient.rolcanlogin
       AND NOT recipient.rolsuper AND g.is_grantable,false) AS provider_only
   FROM pg_default_acl a
   LEFT JOIN pg_namespace n ON n.oid=a.defaclnamespace
   LEFT JOIN LATERAL aclexplode(a.defaclacl) g ON true
   LEFT JOIN pg_roles creator ON creator.oid=a.defaclrole
   LEFT JOIN pg_roles recipient ON recipient.oid=g.grantee
 )
 SELECT (SELECT count(*) FROM pg_default_acl)=2
    AND count(*)=9 AND count(DISTINCT (kind,privilege))=9
    AND bool_and((kind='r' AND privilege IN ('SELECT','INSERT','UPDATE','DELETE','TRUNCATE','MAINTAIN'))
      OR (kind='S' AND privilege IN ('USAGE','SELECT','UPDATE'))) AS exact_shape,
    coalesce(bool_and(provider_only),false) AS provider_only,
    NOT EXISTS(SELECT FROM pg_roles a CROSS JOIN pg_roles b
      WHERE a.rolname IN ('pidental_runtime','pidental_inspect','pidental_migrate')
        AND b.rolname IN ('cloud_admin','neon_superuser')
        AND (pg_has_role(a.oid,b.oid,'MEMBER') OR pg_has_role(a.oid,b.oid,'USAGE')
             OR pg_has_role(a.oid,b.oid,'SET'))) AS no_application_path
 FROM grants`;

export async function checkDefaults(db) {
  const {
    rows: [policy],
  } = await db.query(defaultPolicy);
  if (
    !policy?.exact_shape ||
    !policy.provider_only ||
    !policy.no_application_path
  )
    throw Error('default_acl not empty or untrusted');
}
export function stateCode(error) {
  const code = error?.code;
  return typeof code === 'string' &&
    code !== 'EPIPE' &&
    /^[0-9A-Z]{5}$/.test(code)
    ? code
    : 'unavailable';
}

export async function requireCleanCatalog(db) {
  for (const [name, sql] of Object.entries(checks)) {
    let result;
    try {
      result = await db.query(sql);
    } catch (error) {
      const code = stateCode(error);
      throw Object.assign(Error(name + ' query failed ' + code), { code });
    }
    if (result.rows[0]?.matches === 0) continue;
    if (name === 'default_acl' && result.rows[0]?.matches === 2) {
      await checkDefaults(db);
      continue;
    }
    throw Error(name + ' not empty');
  }
}

// Return fixed classifications only. Do not send names, definitions, bodies,
// connection details, role settings, ACL literals or data from application tables.
const roleClass = (oid) => `CASE
 WHEN ${oid}=0 THEN 'PUBLIC'
 WHEN ${oid}=(SELECT oid FROM pg_roles WHERE rolname=current_user) THEN 'owner'
 WHEN ${oid} IN (SELECT oid FROM pg_roles WHERE rolname IN ${excluded}) THEN 'excluded_name'
 WHEN ${oid} IN (SELECT oid FROM pg_roles WHERE rolname=ANY($1::name[])) THEN 'application'
 ELSE 'other' END`;
const details = {
  default_policy: defaultPolicy,
  roles: `WITH wanted AS (SELECT unnest($1::name[]) AS requested)
  SELECT requested::text AS role, a.oid IS NOT NULL AS present, a.rolcanlogin AS login,
    a.rolinherit AS inherit, a.rolsuper AS superuser, a.rolcreatedb AS createdb,
    a.rolcreaterole AS createrole, a.rolreplication AS replication,a.rolbypassrls AS bypassrls,
    coalesce('default_transaction_read_only=on'=ANY(a.rolconfig),false) AS readonly_default,
    d.datdba=a.oid AS db_owner,
    has_database_privilege(a.oid,d.oid,'CONNECT') AS connect,
    has_database_privilege(a.oid,d.oid,'TEMP') AS temp,
    has_database_privilege(a.oid,d.oid,'CREATE') AS db_create,
    has_schema_privilege(a.oid,'public','USAGE') AS public_usage,
    has_schema_privilege(a.oid,'public','CREATE') AS public_create,
    (SELECT count(*)::int FROM pg_shdepend WHERE refclassid='pg_authid'::regclass AND refobjid=a.oid AND deptype='o') AS owned,
    (SELECT count(*)::int FROM pg_namespace n WHERE ${userSchema} AND has_schema_privilege(a.oid,n.oid,'CREATE')) AS writable_schemas,
    (SELECT count(*)::int FROM pg_class c JOIN pg_namespace n ON c.relnamespace=n.oid
      WHERE ${userSchema} AND c.relkind IN ('r','p','f','m','v') AND has_schema_privilege(a.oid,n.oid,'USAGE')
        AND has_table_privilege(a.oid,c.oid,'SELECT,INSERT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER')) AS accessible_relations,
    (SELECT count(*)::int ${definer} AND has_schema_privilege(a.oid,n.oid,'USAGE')
      AND has_function_privilege(a.oid,p.oid,'EXECUTE')) AS executable_definers
    FROM wanted LEFT JOIN pg_roles a ON a.rolname=requested
    JOIN pg_database d ON d.datname=current_database() ORDER BY requested`,
  logins: `SELECT CASE WHEN a.rolname=current_user THEN 'owner'
    WHEN a.rolname=ANY($1::name[]) THEN a.rolname::text
    WHEN a.rolname IN ${excluded} THEN 'excluded_name' ELSE 'extra_login' END AS category,
    a.rolsuper AS superuser,a.rolcreaterole AS manage,a.rolcreatedb AS createdb,
    a.rolbypassrls AS bypassrls,a.rolreplication AS replication,
    has_database_privilege(a.oid,d.oid,'CONNECT') AS connect,
    has_database_privilege(a.oid,d.oid,'CREATE') AS db_create,
    has_schema_privilege(a.oid,'public','CREATE') AS public_create,
    (SELECT count(*)::int FROM pg_auth_members WHERE member=a.oid) AS direct,
    (SELECT count(*)::int FROM pg_auth_members WHERE roleid=a.oid) AS incoming,
    (SELECT count(*)::int FROM pg_roles b WHERE b.oid<>a.oid AND pg_has_role(a.oid,b.oid,'MEMBER')) AS memberships,
    (SELECT count(*)::int FROM pg_roles b WHERE b.oid<>a.oid AND pg_has_role(a.oid,b.oid,'USAGE')) AS inherited,
    pg_has_role(a.oid,s.oid,'MEMBER') AS neon_member,pg_has_role(a.oid,s.oid,'USAGE') AS neon_inherited,
    pg_has_role(a.oid,s.oid,'SET') AS neon_set
    FROM pg_roles a JOIN pg_database d ON d.datname=current_database()
    LEFT JOIN pg_roles s ON s.rolname='neon_superuser'
    WHERE a.rolcanlogin OR a.rolname=ANY($1::name[]) ORDER BY category`,
  memberships: `SELECT ${roleClass('m.member')} AS member_class,${roleClass('m.roleid')} AS parent_class,
    m.admin_option,m.inherit_option,m.set_option,count(*)::int AS edges FROM pg_auth_members m
    WHERE EXISTS (SELECT FROM pg_roles a WHERE (a.rolcanlogin OR a.rolname=ANY($1::name[]))
      AND a.oid IN (m.member,m.roleid)) GROUP BY 1,2,3,4,5`,
  defaults: `SELECT ${roleClass('a.defaclrole')} AS creator,
    CASE WHEN a.defaclnamespace=0 THEN 'global' WHEN n.nspname='public' THEN 'public' ELSE 'other' END AS scope,
    a.defaclobjtype AS kind, CASE WHEN g.grantee IS NULL THEN 'empty' ELSE ${roleClass('g.grantee')} END AS recipient,
    g.privilege_type,g.is_grantable,count(*)::int AS entries
    FROM pg_default_acl a LEFT JOIN pg_namespace n ON n.oid=a.defaclnamespace
    LEFT JOIN LATERAL aclexplode(a.defaclacl) g ON true GROUP BY 1,2,3,4,5,6`,
  definers: `SELECT ${roleClass('p.proowner')} AS owner_class,
    n.nspname='public' AS in_public,
    EXISTS(SELECT FROM pg_depend WHERE classid='pg_proc'::regclass AND objid=p.oid AND deptype='e') AS extension_owned,
    EXISTS(SELECT FROM aclexplode(coalesce(p.proacl,acldefault('f',p.proowner))) g
      WHERE g.grantee=0 AND g.privilege_type='EXECUTE') AS public_execute,
    EXISTS(SELECT FROM aclexplode(coalesce(n.nspacl,acldefault('n',n.nspowner))) g
      WHERE g.grantee=0 AND g.privilege_type='USAGE') AS public_schema_usage,
    count(*)::int AS routines ${definer} GROUP BY 1,2,3,4,5`,
  schemas: `SELECT n.nspname='public' AS is_public,${roleClass('n.nspowner')} AS owner_class,
    b.rolname='pg_database_owner' AS database_owner_role,
    EXISTS(SELECT FROM aclexplode(coalesce(n.nspacl,acldefault('n',n.nspowner))) g
      WHERE g.grantee=0 AND g.privilege_type='USAGE') AS public_usage,
    EXISTS(SELECT FROM aclexplode(coalesce(n.nspacl,acldefault('n',n.nspowner))) g
      WHERE g.grantee=0 AND g.privilege_type='CREATE') AS public_create,
    count(*)::int AS schemas FROM pg_namespace n JOIN pg_roles b ON b.oid=n.nspowner
    WHERE ${userSchema} GROUP BY 1,2,3,4,5`,
  relations: `SELECT c.relkind,${roleClass('c.relowner')} AS owner_class,
    EXISTS(SELECT FROM pg_depend WHERE classid='pg_class'::regclass AND objid=c.oid AND deptype='e') AS extension_owned,
    EXISTS(SELECT FROM aclexplode(c.relacl) g WHERE g.grantee=0) AS public_grant,
    count(*)::int AS objects FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace
    WHERE ${userSchema} GROUP BY 1,2,3,4`,
  public_database: `SELECT g.privilege_type FROM pg_database d,
    aclexplode(coalesce(d.datacl,acldefault('d',d.datdba))) g WHERE d.datname=current_database() AND g.grantee=0`,
};

export async function catalogReport(db, roles) {
  const report = {};
  for (const [name, sql] of Object.entries({ ...checks, ...details })) {
    await db.query('SAVEPOINT diagnostic');
    try {
      const { rows } = await db.query(sql, sql.includes('$1') ? [roles] : []);
      report[name] = Object.hasOwn(checks, name) ? rows[0].matches : rows;
    } catch (error) {
      await db.query('ROLLBACK TO SAVEPOINT diagnostic');
      report[name] = { query_error: stateCode(error) };
    }
    await db.query('RELEASE SAVEPOINT diagnostic');
  }
  return report;
}

// Diagnostic labels from https://neon.com/docs/manage/roles#reserved-role-names.
// A name match is not an exemption or evidence of who created a role.
export async function roleReview(db, roles) {
  const { rows } = await db.query(
    `
 WITH candidates AS (
 SELECT a.* FROM pg_roles a WHERE a.rolname<>current_user AND a.rolname !~ '^pg_'
 AND a.rolname NOT IN ${excluded} AND a.rolname<>ALL($1::name[])
 )
 SELECT CASE WHEN a.rolname IN ('zenith_admin','public','none','web_access','token_roles','neon_extension_manager')
 THEN a.rolname::text ELSE 'unclassified' END AS category,
 a.rolcanlogin AS login,a.rolinherit AS inherit,a.rolsuper AS superuser,
 a.rolcreaterole AS manage,a.rolcreatedb AS createdb,a.rolreplication AS replication,
 a.rolbypassrls AS bypassrls,a.rolconfig IS NOT NULL AS settings,
 a.oid=d.datdba AS db_owner, has_database_privilege(a.oid,d.oid,'CONNECT') AS connect,
 has_database_privilege(a.oid,d.oid,'CREATE') AS db_create,
 has_schema_privilege(a.oid,'public','CREATE') AS public_create,
 (SELECT count(*)::int FROM pg_shdepend WHERE refclassid='pg_authid'::regclass AND refobjid=a.oid AND deptype='o') AS owned,
 (SELECT count(*)::int FROM pg_shdepend WHERE refclassid='pg_authid'::regclass AND refobjid=a.oid AND deptype IN ('a','i')) AS acl_dependencies,
 EXISTS(SELECT FROM pg_roles b WHERE b.rolname IN ('cloud_admin','neon_superuser')
 AND (pg_has_role(a.oid,b.oid,'MEMBER') OR pg_has_role(a.oid,b.oid,'USAGE') OR pg_has_role(a.oid,b.oid,'SET'))) AS admin_path,
 (SELECT count(*)::int FROM pg_roles b WHERE b.oid<>a.oid AND pg_has_role(a.oid,b.oid,'MEMBER')) AS memberships,
 (SELECT count(*)::int FROM pg_roles b WHERE b.oid<>a.oid AND pg_has_role(a.oid,b.oid,'USAGE')) AS inherited,
 (SELECT coalesce(json_agg(json_build_object(
 'direction',CASE WHEN m.member=a.oid THEN 'parent' ELSE 'member' END,
 'peer',${roleClass('peer.oid')},
 'peer_class',CASE WHEN peer.rolname IN ('cloud_admin','neon_superuser') THEN peer.rolname::text ELSE 'other' END,
 'peer_superuser',peer.rolsuper,'peer_login',peer.rolcanlogin,
 'grantor',${roleClass('m.grantor')},
 'admin',m.admin_option,'inherit',m.inherit_option,'set',m.set_option)), '[]'::json)
 FROM pg_auth_members m JOIN pg_roles peer ON peer.oid=CASE WHEN m.member=a.oid THEN m.roleid ELSE m.member END
 WHERE a.oid IN(m.member,m.roleid)) AS edges
 FROM candidates a JOIN pg_database d ON d.datname=current_database() ORDER BY category,login`,
    [roles],
  );
  return {
    extra_logins: rows.filter((r) => r.login).length,
    extra_nonlogins: rows.filter((r) => !r.login).length,
    candidates: rows,
  };
}

// Pin the observed DEV and replacement PG18 metadata, including edge direction.
// No role is trusted by name alone. Missing provider roles also require review.
export function matchesProviderRoles(rows) {
  if (!Array.isArray(rows) || rows.length !== 2) return false;
  const attributes = {
    login: false,
    inherit: true,
    superuser: false,
    manage: false,
    createdb: false,
    replication: false,
    bypassrls: false,
    settings: false,
    db_owner: false,
    connect: true,
    db_create: false,
    public_create: false,
    owned: 0,
    acl_dependencies: 0,
    admin_path: false,
    memberships: 0,
    inherited: 0,
  };
  return (
    isDeepStrictEqual(
      rows.find((r) => r.category === 'token_roles'),
      { ...attributes, category: 'token_roles', edges: [] },
    ) &&
    isDeepStrictEqual(
      rows.find((r) => r.category === 'neon_extension_manager'),
      {
        ...attributes,
        category: 'neon_extension_manager',
        edges: [
          {
            direction: 'member',
            peer: 'excluded_name',
            peer_class: 'neon_superuser',
            peer_superuser: false,
            peer_login: false,
            grantor: 'excluded_name',
            admin: true,
            inherit: true,
            set: true,
          },
        ],
      },
    )
  );
}
