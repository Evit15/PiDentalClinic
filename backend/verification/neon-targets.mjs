// Former PROD is reachable only from the incident read-only command.
export const incidentTarget = Object.freeze({
  host: 'ep-sweet-waterfall-bryuo3w3.c-6.ap-southeast-1.aws.neon.tech',
  project: 'icy-water-91218654',
  branch: 'br-lingering-block-br6e5ch6',
  database: 'neondb',
  major: 17,
});

// Both read-only routes matched. This pin is not live provisioning approval.
export const verifiedProduction = discoveryTarget(
  'br-broad-field-brbm4cjm',
  'neondb',
  'ep-sweet-cell-br696yem.c-6.ap-southeast-1.aws.neon.tech',
  'ep-sweet-cell-br696yem-pooler.c-6.ap-southeast-1.aws.neon.tech',
);

export function discoveryTarget(branch, database, host, pool) {
  if (
    !/^br-[a-z0-9]+(?:-[a-z0-9]+)+$/.test(branch) ||
    [incidentTarget.branch, 'br-quiet-recipe-br6bc6e1'].includes(branch) ||
    !/^[a-zA-Z_][a-zA-Z_0-9-]{0,62}$/.test(database) ||
    !/^ep-[a-z0-9]+(?:-[a-z0-9]+)+(?:\.c-\d+)?\.ap-southeast-1\.aws\.neon\.tech$/.test(
      host,
    ) ||
    host.includes('-pooler.') ||
    host.split('.')[0] === incidentTarget.host.split('.')[0] ||
    host.startsWith('ep-polished-sky-brzuw8ps.') ||
    pool !== host.replace('.', '-pooler.')
  )
    throw Error('Invalid discovery fields');
  return Object.freeze({
    project: 'old-boat-02048738',
    branch,
    database,
    host,
    pool,
    major: 18,
  });
}

export function requireReplacement(t) {
  if (!t || t.major !== 18 || t.project !== 'old-boat-02048738')
    throw Error('Unverified replacement');
  if (
    Object.keys(verifiedProduction).some((k) => t[k] !== verifiedProduction[k])
  )
    throw Error('Replacement identity mismatch');
  return verifiedProduction;
}
