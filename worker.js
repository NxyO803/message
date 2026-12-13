// 같은 IP는 몇 번 접속해도 1명으로 세는 방문자 카운터 (IP는 해시로만 저장)
let ready = false;

export default {
  async fetch(request, env) {
    const headers = {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'no-store',
      'Access-Control-Allow-Origin': '*'
    };

    const ip = request.headers.get('CF-Connecting-IP') || 'unknown';
    const salt = env.IP_SALT || 'messenger-visitor-salt:';
    const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(salt + ip));
    const h = [...new Uint8Array(buf)].map(b => b.toString(16).padStart(2, '0')).join('');

    let total = 0, rank = null, err = null;
    try {
      if (!ready) {
        await env.DB.prepare('CREATE TABLE IF NOT EXISTS messenger_visitors (h TEXT PRIMARY KEY)').run();
        ready = true;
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

    return new Response(JSON.stringify({ total, rank, err }), { headers });
  }
};
