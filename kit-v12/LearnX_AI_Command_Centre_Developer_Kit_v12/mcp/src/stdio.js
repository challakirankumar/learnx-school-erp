// stdio transport: newline-delimited JSON-RPC on stdin/stdout (logs go to stderr only).
// Server→client requests (elicitation/create in the handshake era) are sent on stdout and matched by id.
import { createInterface } from 'node:readline';
export function serveStdio(mcp, { input = process.stdin, output = process.stdout, log = m => process.stderr.write(m + '\n') } = {}) {
  const pending = new Map(); let next = 1;
  const write = m => output.write(JSON.stringify(m) + '\n');
  const sendRequest = (method, params) => new Promise((resolve, reject) => { const id = `learnx-${next++}`; pending.set(id, { resolve, reject }); write({ jsonrpc: '2.0', id, method, params }); });
  const rl = createInterface({ input, crlfDelay: Infinity });
  rl.on('line', line => {
    if (!line.trim()) return;
    let msg; try { msg = JSON.parse(line); } catch { return write({ jsonrpc: '2.0', id: null, error: { code: -32700, message: 'Parse error' } }); }
    if (!msg.method && msg.id !== undefined && pending.has(msg.id)) { const p = pending.get(msg.id); pending.delete(msg.id); return msg.error ? p.reject(Object.assign(new Error(msg.error.message), { rpcError: msg.error })) : p.resolve(msg.result); }
    mcp.handle(msg, { sessionId: 'stdio', sendRequest }).then(r => r && write(r)).catch(e => log('mcp error: ' + e.stack));
  });
  rl.on('close', () => log('stdin closed'));
  return { close: () => rl.close() };
}
