/* Cloudflare Worker + Durable Object cho Lôi Đài Võ Lâm.
 * - Trang game (thư mục public) do Workers Static Assets phục vụ.
 * - Đường dẫn /ws được chuyển vào một Durable Object duy nhất ("main") để mọi người chơi gặp nhau.
 */
import { createHub } from './hub-core.mjs';

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (url.pathname === '/ws') {
      if ((request.headers.get('Upgrade') || '').toLowerCase() !== 'websocket') return new Response('Cần kết nối WebSocket', { status: 426 });
      return env.HUB.get(env.HUB.idFromName('main')).fetch(request);
    }
    if (url.pathname === '/healthz') return new Response('ok');
    return new Response('Not found', { status: 404 });
  },
};

export class Hub {
  constructor(state, env) {
    this.state = state;
    this.ready = state.blockConcurrencyWhile(async () => {
      const db = (await state.storage.get('db')) || { players: {} };
      this.hub = createHub({ db, save: (d) => state.storage.put('db', d) });
    });
  }
  async fetch(request) {
    await this.ready;
    const pair = new WebSocketPair();
    const [client, server] = Object.values(pair);
    server.accept();
    const conn = this.hub.connect((s) => server.send(s));
    server.addEventListener('message', (e) => conn.message(typeof e.data === 'string' ? e.data : ''));
    const end = () => conn.close();
    server.addEventListener('close', end);
    server.addEventListener('error', end);
    return new Response(null, { status: 101, webSocket: client });
  }
}
