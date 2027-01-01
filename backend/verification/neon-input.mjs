import { createInterface } from 'node:readline/promises';
import { Writable } from 'node:stream';

// No echo or history. One submitted line per prompt. Do not silently drop
// pasted lines or carry input from an earlier prompt into a later one.
export function hiddenInput(input, show) {
  const rl = createInterface({
    input,
    terminal: true,
    historySize: 0,
    crlfDelay: Infinity,
    output: new Writable({
      write(_chunk, _encoding, done) {
        done();
      },
    }),
  });
  let pending,
    failed = false;
  function cancel() {
    failed = true;
    pending?.reject(Error('Input cancelled'));
    pending = undefined;
  }
  rl.on('SIGINT', cancel);
  rl.on('close', cancel);
  rl.on('line', (line) => {
    if (!pending || pending.submitted) return cancel();
    pending.submitted = true;
    const current = pending;
    setImmediate(() => {
      if (current !== pending) return;
      if (rl.line.length || failed) return cancel();
      pending = undefined;
      show('\n');
      current.resolve(line);
    });
  });
  return {
    ask(prompt) {
      if (failed || pending || rl.line.length) throw Error('Unexpected input');
      return new Promise((resolve, reject) => {
        pending = { resolve, reject, submitted: false };
        show(prompt);
      });
    },
    close() {
      rl.close();
    },
  };
}

export async function confirmedPassword(ask, role) {
  const value = await ask('PiDental PROD Neon / ' + role + ' (hidden): ');
  if (
    !/^[A-Za-z0-9_-]{40}$/.test(value) ||
    value !== (await ask('Repeat ' + role + ' (hidden): '))
  )
    throw Error('Input rejected');
  return value;
}
