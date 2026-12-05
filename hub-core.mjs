/* Lõi máy chủ Lôi Đài Võ Lâm — dùng chung cho Cloudflare Workers và Node.js.
 * Không phụ thuộc thư viện nào. Mỗi kết nối: const conn = hub.connect(send); conn.message(text); conn.close();
 */
const rnd = (n) => Math.floor(Math.random() * n);
const hex = (n) => Array.from({ length: n }, () => rnd(16).toString(16)).join('');
const num = (v, lo, hi) => { v = +v; return Number.isFinite(v) ? Math.max(lo, Math.min(hi, v)) : lo; };
const str = (v, n) => String(v == null ? '' : v).replace(/[\u0000-\u001f<>]/g, '').slice(0, n);

export function createHub({ db, save } = {}) {
  const DB = db && db.players ? db : { players: {} };
  let dirty = false, timer = null;
  const markDirty = () => {
    dirty = true;
    if (timer || !save) return;
    timer = setTimeout(() => { timer = null; if (!dirty) return; dirty = false; try { save(DB); } catch (e) {} }, 4000);
  };
  const prune = () => { // giữ tối đa 600 người cao điểm nhất để dữ liệu gọn
    const ids = Object.keys(DB.players); if (ids.length <= 700) return;
    ids.sort((a, b) => DB.players[b].elo - DB.players[a].elo).slice(600).forEach(id => delete DB.players[id]);
  };

  const clients = new Set(), queue = [], rooms = new Map(), chats = [];
  const out = (c, o) => { try { c.send(JSON.stringify(o)); } catch (e) {} };
  const online = () => [...clients].filter(c => c.p).length;
  const bcast = o => clients.forEach(c => c.p && out(c, o));
  const rec = c => DB.players[c.p.id] || (DB.players[c.p.id] = { n: c.p.name, hero: c.p.hero, elo: 1250, w: 0, l: 0 });
  const dequeue = c => { const i = queue.indexOf(c); if (i >= 0) queue.splice(i, 1); };
  const leaveRoom = c => { for (const [k, r] of rooms) if (r.host === c) rooms.delete(k); };
  const endMatch = (c, notify) => {
    const o = c.opp; c.opp = null; c.match = null;
    if (o && o.opp === c) { o.opp = null; o.match = null; if (notify) out(o, { t: 'opp_left' }); }
  };
  const startMatch = (a, b, map) => {
    a.opp = b; b.opp = a; a.match = b.match = { done: new Set() };
    const info = x => ({ name: x.p.name, hero: x.p.hero, elo: rec(x).elo, lv: x.p.lv, map });
    out(a, { t: 'matched', slot: 0, opp: info(b) });
    out(b, { t: 'matched', slot: 1, opp: info(a) });
  };

  function handle(c, txt) {
    const now = Date.now();
    if (now - c.rate.t > 1000) { c.rate.t = now; c.rate.n = 0; }
    if (++c.rate.n > 90) return; // chống spam
    let m; try { m = JSON.parse(txt); } catch (e) { return; }
    if (!m || typeof m.t !== 'string') return;
    if (m.t === 'hello') {
      const id = str(m.id, 16).replace(/[^a-z0-9]/gi, '') || hex(10);
      c.p = { id, name: str(m.name, 14) || 'Đại Hiệp', hero: num(m.hero, 0, 30) | 0, lv: num(m.lv, 1, 999) | 0 };
      const r = rec(c); r.n = c.p.name; r.hero = c.p.hero; markDirty();
      clients.add(c);
      out(c, { t: 'welcome', n: online(), chats: chats.slice(-30) }); out(c, { t: 'elo', elo: r.elo });
      bcast({ t: 'online', n: online() }); return;
    }
    if (!c.p) return;
    switch (m.t) {
      case 'queue': {
        if (c.opp) return; dequeue(c); c.p.hero = num(m.hero, 0, 30) | 0; c.p.name = str(m.name, 14) || c.p.name;
        c.map = str(m.map, 8) === 'day' ? 'day' : 'night';
        const o = queue.shift(); if (o && o !== c && !o.opp) startMatch(o, c, o.map); else queue.push(c); break;
      }
      case 'unqueue': dequeue(c); leaveRoom(c); break;
      case 'create': {
        if (c.opp) return; dequeue(c); leaveRoom(c); let code; do { code = String(1000 + rnd(9000)); } while (rooms.has(code));
        c.p.hero = num(m.hero, 0, 30) | 0; c.p.name = str(m.name, 14) || c.p.name;
        rooms.set(code, { host: c, map: str(m.map, 8) === 'day' ? 'day' : 'night' }); out(c, { t: 'room', code }); break;
      }
      case 'join': {
        if (c.opp) return; const code = str(m.code, 4), r = rooms.get(code);
        if (!r || r.host === c || r.host.opp) { out(c, { t: 'err', m: 'Không tìm thấy phòng #' + code }); return; }
        c.p.hero = num(m.hero, 0, 30) | 0; c.p.name = str(m.name, 14) || c.p.name; rooms.delete(code); dequeue(c); startMatch(r.host, c, r.map); break;
      }
      case 'leave': endMatch(c, true); break;
      case 'st': if (c.opp) out(c.opp, { t: 'st', x: num(m.x, -2000, 2000), y: num(m.y, -2000, 2000), hp: num(m.hp, 0, 30000), rg: num(m.rg, 0, 100) }); break;
      case 'act': if (c.opp) out(c.opp, { t: 'act', i: num(m.i, 0, 5) | 0 }); break;
      case 'hit': if (c.opp) out(c.opp, { t: 'hit', d: num(m.d, 0, 900), kb: num(m.kb, 0, 400), s: num(m.s, 0, 2), p: num(m.p, 0, 4), l: m.l ? str(m.l, 20) : null }); break;
      case 'result': {
        if (!c.match || c.match.done.has(c)) return; c.match.done.add(c);
        const r = rec(c); if (m.win) { r.w++; r.elo += 25; } else { r.l++; r.elo = Math.max(800, r.elo - 15); }
        prune(); markDirty(); if (save) { try { save(DB); dirty = false; } catch (e) {} } out(c, { t: 'elo', elo: r.elo }); break;
      }
      case 'chat': {
        if (now - c.lastChat < 800) return; c.lastChat = now; const msg = str(m.m, 100).trim(); if (!msg) return;
        const e = { n: c.p.name, m: msg }; chats.push(e); if (chats.length > 60) chats.shift(); bcast({ t: 'chat', ...e }); break;
      }
      case 'rank': {
        const rows = Object.entries(DB.players).map(([id, r]) => ({ n: r.n, hero: r.hero, elo: r.elo, w: r.w, l: r.l, me: id === c.p.id }))
          .sort((a, b) => b.elo - a.elo).slice(0, 30);
        if (!rows.some(r => r.me)) { const r = rec(c); rows.push({ n: r.n, hero: r.hero, elo: r.elo, w: r.w, l: r.l, me: true }); }
        out(c, { t: 'rank', rows }); break;
      }
    }
  }

  return {
    connect(send) {
      const c = { send, p: null, opp: null, match: null, map: 'night', rate: { t: 0, n: 0 }, lastChat: 0 };
      return {
        message(txt) { try { handle(c, String(txt)); } catch (e) {} },
        close() { if (!clients.has(c)) return; clients.delete(c); dequeue(c); leaveRoom(c); endMatch(c, true); bcast({ t: 'online', n: online() }); },
      };
    },
    stats: () => ({ online: online(), queue: queue.length, rooms: rooms.size, players: Object.keys(DB.players).length }),
    flush() { if (save && dirty) { dirty = false; try { save(DB); } catch (e) {} } },
    DB,
  };
}
