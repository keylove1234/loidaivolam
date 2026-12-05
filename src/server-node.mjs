/* Chạy thử trên máy tính / VPS (không dùng Cloudflare):  node src/server-node.mjs  */
import http from 'node:http'; import fs from 'node:fs'; import path from 'node:path'; import crypto from 'node:crypto'; import zlib from 'node:zlib';
import { fileURLToPath } from 'node:url';
import { createHub } from './hub-core.mjs';
const dir = path.dirname(fileURLToPath(import.meta.url));
const PORT = +process.env.PORT || 3000, DATA = path.join(process.env.DATA_DIR || path.join(dir, '..'), 'data.json');
let db = { players: {} }; try { db = JSON.parse(fs.readFileSync(DATA, 'utf8')); } catch (e) {}
const hub = createHub({ db, save: d => { try { fs.writeFileSync(DATA, JSON.stringify(d)); } catch (e) { console.error('Lỗi lưu', e.message); } } });
const HTML = fs.readFileSync(path.join(dir, '..', 'public', 'index.html')), GZ = zlib.gzipSync(HTML);
const GUID = '258EAFA5-E914-47DA-95CA-C5AB0DC85B11';
const frame = (text, op = 1) => { const p = Buffer.from(text), n = p.length; let h; if (n < 126) h = Buffer.from([0x80 | op, n]); else if (n < 65536) { h = Buffer.alloc(4); h[0] = 0x80 | op; h[1] = 126; h.writeUInt16BE(n, 2); } else { h = Buffer.alloc(10); h[0] = 0x80 | op; h[1] = 127; h.writeBigUInt64BE(BigInt(n), 2); } return Buffer.concat([h, p]); };
const server = http.createServer((req, res) => {
  const u = (req.url || '/').split('?')[0];
  if (u === '/healthz') { res.writeHead(200); return res.end('ok'); }
  if (u === '/' || u === '/index.html') { const gz = /\bgzip\b/.test(req.headers['accept-encoding'] || ''); res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', ...(gz ? { 'Content-Encoding': 'gzip' } : {}) }); return res.end(gz ? GZ : HTML); }
  res.writeHead(404); res.end('Not found');
});
server.on('upgrade', (req, sock) => {
  if (!/^\/ws\b/.test(req.url || '') || !req.headers['sec-websocket-key']) return sock.destroy();
  sock.write('HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Accept: ' + crypto.createHash('sha1').update(req.headers['sec-websocket-key'] + GUID).digest('base64') + '\r\n\r\n');
  sock.setNoDelay(true);
  const conn = hub.connect(s => { if (!sock.destroyed) sock.write(frame(s)); });
  let buf = Buffer.alloc(0), frag = null, alive = true;
  const iv = setInterval(() => { if (!alive) return sock.destroy(); alive = false; try { sock.write(frame('', 9)); } catch (e) {} }, 25000);
  sock.on('data', chunk => {
    buf = Buffer.concat([buf, chunk]);
    for (;;) {
      if (buf.length < 2) return; const fin = buf[0] & 0x80, op = buf[0] & 15, mk = buf[1] & 0x80; let len = buf[1] & 0x7f, off = 2;
      if (len === 126) { if (buf.length < 4) return; len = buf.readUInt16BE(2); off = 4; } else if (len === 127) { if (buf.length < 10) return; len = Number(buf.readBigUInt64BE(2)); off = 10; }
      if (len > 65536) return sock.destroy(); const need = off + (mk ? 4 : 0) + len; if (buf.length < need) return;
      const pl = Buffer.from(buf.subarray(off + (mk ? 4 : 0), need)); if (mk) { const k = buf.subarray(off, off + 4); for (let i = 0; i < pl.length; i++) pl[i] ^= k[i & 3]; }
      buf = buf.subarray(need);
      if (op === 8) return sock.end(frame('', 8)); if (op === 9) { sock.write(frame(pl.toString(), 10)); continue; } if (op === 10) { alive = true; continue; }
      if (op === 1 || op === 0) { frag = op === 1 ? pl : Buffer.concat([frag || Buffer.alloc(0), pl]); if (fin) { const t = frag.toString('utf8'); frag = null; conn.message(t); } }
    }
  });
  sock.on('close', () => { clearInterval(iv); conn.close(); }); sock.on('error', () => sock.destroy());
});
process.on('SIGTERM', () => { hub.flush(); process.exit(0); });
server.listen(PORT, () => console.log('Lôi Đài Võ Lâm đang chạy: http://localhost:' + PORT));
