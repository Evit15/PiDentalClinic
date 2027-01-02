// Preload only for the isolated staff verification server.
import { Server } from 'node:http';
import { performance } from 'node:perf_hooks';
import pg from 'pg';
const samples = new Map();
const emit = Server.prototype.emit;
let peak = 0;
const connect = pg.Pool.prototype.connect;
pg.Pool.prototype.connect = function (...args) {
  const result = connect.apply(this, args);
  peak = Math.max(peak, this.totalCount);
  return result;
};
const groups = new Set([
  'appointments',
  'queue',
  'daily',
  'clinical',
  'billing',
  'reports',
  'inbox',
  'patients',
  'schedule',
  'encounters',
  'procedures',
  'notifications',
]);
Server.prototype.emit = function (name, ...args) {
  if (name === 'request' && args[0].url.startsWith('/api/v1/')) {
    const [req, res] = args;
    const start = performance.now();
    const group = req.url.split('/')[5];
    const action = req.url.split('/').at(-1);
    const operations = new Set([
      'appointments/create',
      'appointments/daily',
      'clinical/sign',
      'billing/payment',
      'billing/issue',
      'billing/draft',
    ]);
    const operation = group + '/' + action;
    const label = operations.has(operation)
      ? operation
      : groups.has(group)
        ? group
        : 'other';
    res.once('finish', () => {
      if (res.statusCode >= 400) return;
      if (!samples.has(label)) samples.set(label, []);
      samples.get(label).push(performance.now() - start);
    });
  }
  return emit.call(this, name, ...args);
};
process.on('exit', () => {
  for (const [group, data] of samples) {
    const first = data[0];
    data.sort((a, b) => a - b);
    console.info(
      'SAMPLE',
      group,
      data.length,
      Math.round(first),
      Math.round(data[Math.floor(data.length / 2)]),
      Math.round(data[Math.ceil(data.length * 0.95) - 1]),
    );
  }
  console.info(
    'SAMPLE process',
    process.resourceUsage().maxRSS,
    process.cpuUsage(),
    peak,
  );
});
