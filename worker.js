// 같은 IP는 몇 번 접속해도 1명으로 세는 방문자 카운터 (IP는 해시로만 저장)
// + 이스터에그 완주 순서(/api/complete)
let ready = false;

export default {
  async fetch(request, env) {
    const headers = {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'no-store',
      'Access-Control-Allow-Origin': '*',
      'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
      'Access-Control-Allow-Headers': 'Content-Type'
    };

    if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers });

    const url = new URL(request.url);
    const isComplete = url.pathname === '/api/complete';

    const ip = request.headers.get('CF-Connecting-IP') || 'unknown';
    const salt = env.IP_SALT || 'messenger-visitor-salt:';
    const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(salt + ip));
    const h = [...new Uint8Array(buf)].map(b => b.toString(16).padStart(2, '0')).join('');

    let total = 0, rank = null, err = null;
    try {
      if (!ready) {
        await env.DB.prepare('CREATE TABLE IF NOT EXISTS messenger_visitors (h TEXT PRIMARY KEY)').run();
        await env.DB.prepare('CREATE TABLE IF NOT EXISTS messenger_finders (h TEXT PRIMARY KEY)').run();
        ready = true;
      }

      // 이스터에그 완주: 먼저 완주한 순서. 같은 IP는 처음 받은 순번 그대로
      if (isComplete) {
        if (request.method !== 'POST') return new Response(JSON.stringify({ rank: null, err: 'POST only' }), { status: 405, headers });
        await env.DB.prepare('INSERT OR IGNORE INTO messenger_finders (h) VALUES (?)').bind(h).run();
        const me = await env.DB.prepare(
          'SELECT COUNT(*) AS r FROM messenger_finders WHERE rowid <= (SELECT rowid FROM messenger_finders WHERE h = ?)'
        ).bind(h).first();
        if (me && me.r > 0) rank = me.r;
        const cnt = await env.DB.prepare('SELECT COUNT(*) AS n FROM messenger_finders').first();
        total = cnt ? cnt.n : 0;
        return new Response(JSON.stringify({ rank, total, err }), { headers });
      }

      await env.DB.prepare('INSERT OR IGNORE INTO messenger_visitors (h) VALUES (?)').bind(h).run();
      total = (await env.DB.prepare('SELECT COUNT(*) AS n FROM messenger_visitors').first()).n;
      // 내 순번: 먼저 들어온 순서(rowid)로 센 누적 순서. 같은 IP는 처음 받은 순번 그대로
      const me = await env.DB.prepare(
        'SELECT COUNT(*) AS r FROM messenger_visitors WHERE rowid <= (SELECT rowid FROM messenger_visitors WHERE h = ?)'
      ).bind(h).first();
      if (me && me.r > 0) rank = me.r;
    } catch (e) {
      err = String(e);
    }

    return new Response(JSON.stringify(isComplete ? { rank, total, err } : { total, rank, err }), { headers });
  }
};
