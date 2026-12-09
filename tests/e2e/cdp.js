// Minimal CDP-over-pipe client for Chrome (no dependencies).
const { spawn } = require('node:child_process');

function launch(chromePath, args) {
  const proc = spawn(chromePath, args, { stdio: ['ignore', 'ignore', 'pipe', 'pipe', 'pipe'] });
  const out = proc.stdio[3], inp = proc.stdio[4];
  let buf = Buffer.alloc(0), seq = 0;
  const pending = new Map(), listeners = [];
  inp.on('data', (d) => {
    buf = Buffer.concat([buf, d]);
    let i;
    while ((i = buf.indexOf(0)) >= 0) {
      const msg = JSON.parse(buf.slice(0, i).toString('utf8'));
      buf = buf.slice(i + 1);
      if (msg.id && pending.has(msg.id)) {
        const { resolve, reject } = pending.get(msg.id);
        pending.delete(msg.id);
        msg.error ? reject(new Error(JSON.stringify(msg.error))) : resolve(msg.result);
      } else listeners.forEach((l) => l(msg));
    }
  });
  let stderr = '';
  proc.stderr.on('data', (d) => { stderr += d; });
  function send(method, params, sessionId) {
    const id = ++seq;
    const m = { id, method, params: params || {} };
    if (sessionId) m.sessionId = sessionId;
    out.write(JSON.stringify(m) + '\0');
    return new Promise((resolve, reject) => {
      pending.set(id, { resolve, reject });
      setTimeout(() => { if (pending.has(id)) { pending.delete(id); reject(new Error('timeout ' + method)); } }, 30000);
    });
  }
  return { proc, send, on: (l) => listeners.push(l), stderr: () => stderr };
}

module.exports = { launch };
