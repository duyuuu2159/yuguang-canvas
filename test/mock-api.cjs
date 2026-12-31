// 本地假的鱼令港：只监听本机，按型号名演出各种情况，不花钱也不联网
const http = require('node:http'), fs = require('node:fs'), path = require('node:path');
const pic = n => fs.readFileSync(path.resolve('static/canvas', n));
const KEY = 'test-key-123456', TEXT_KEY = 'text-key-123456';
const IMAGES = { 'pic-one': 1, 'pic-poor': 3, 'pic-refuse': 4, 'pic-broken': 5, 'pic-junk': 6 };
const res = (...all) => all.map(([id, rate]) => ({ id, rate }));
const FILMS = [
  { model: 'film-one', time: [4, 15], ratios: ['16:9', '9:16', '1:1'], frame: 'yes', last: 'yes', res: res(['480p', 150000], ['768p', 210000], ['1080p', 450000]) },
  { model: 'film-one', time: [4, 30], ratios: ['16:9', '9:16'], frame: 'no', last: 'no', res: res(['768p', 180000]) },
  { model: 'film-words', time: [10, 10], ratios: [], frame: 'no', last: 'no', res: res(['默认', 300000]) },
  { model: 'film-bad', time: [4, 15], ratios: ['16:9', '9:16'], frame: 'yes', last: 'pair', res: res(['720p', 400000]) },
  { model: 'film-stuck', time: [4, 15], ratios: ['16:9', '9:16'], frame: 'yes', last: 'no', res: res(['720p', 500000]) },
  { model: 'film-moved', time: [4, 15], ratios: ['16:9', '9:16'], frame: 'yes', last: 'no', res: res(['720p', 600000]) }
];

module.exports = () => new Promise(done => {
  const log = [], films = new Map(), asked = new Map(), state = { edits: false, money: 12.3 };
  let origin = '', hold = 0;
  const server = http.createServer((req, res) => {
    const parts = [];
    req.on('data', c => parts.push(c)).on('end', async () => {
      const body = Buffer.concat(parts), at = new URL(req.url, origin).pathname;
      const head = { 'access-control-allow-origin': '*', 'access-control-allow-headers': 'authorization,content-type', 'access-control-allow-methods': 'GET,POST,OPTIONS' };
      const send = (code, data, type = 'application/json') => { if (!res.writableEnded) { res.writeHead(code, { ...head, 'content-type': type }); res.end(type === 'application/json' ? JSON.stringify(data) : data); } };
      if (req.method === 'OPTIONS') return send(204, '', 'text/plain');
      if (at === '/catalog/live') return send(200, { images: [...Object.entries(IMAGES), ['pic-one', 9]].map(([model, fen]) => ({ model, fen })) });
      if (at === '/catalog/video') return send(200, { open: true, options: FILMS });

      let ask = {};
      const type = req.headers['content-type'] || '', path = at.replace(/^\/api\/v1/, '');
      if (/json/.test(type)) ask = JSON.parse(body.toString());
      else if (/multipart/.test(type)) for (const [k, v] of await new Response(body, { headers: { 'content-type': type } }).formData()) ask[k] = typeof v === 'string' ? v : [...(ask[k] || []), { type: v.type, size: v.size }];
      log.push({ method: req.method, at: path, ask, auth: req.headers.authorization || '', referer: req.headers.referer || '' });
      const fail = (code, message) => send(code, { error: { message } }), m = ask.model, key = (req.headers.authorization || '').slice(7);
      if (key === TEXT_KEY && path === '/models') return send(200, { object: 'list', data: [{ id: 'chat-large', fishport: { kinds: ['text'], endpoints: ['/api/v1/chat/completions'] } }] });
      if (key !== KEY) return fail(401, 'Key 无效：' + key);
      if (path === '/usage') return send(200, { isValid: true, remaining: state.money, unit: 'CNY' });
      if (path === '/models') {
        const row = (id, kind, ends) => ({ id, object: 'model', fishport: { kinds: [kind], endpoints: ends.map(e => '/api/v1/' + e) } });
        return send(200, { object: 'list', data: [row('chat-large', 'text', ['chat/completions']), row('film-NSFW', 'video', ['videos']),
          ...Object.keys(IMAGES).map(id => row(id, 'image', ['images/generations', ...(state.edits ? ['images/edits'] : [])])), ...[...new Set(FILMS.map(f => f.model))].map(id => row(id, 'video', ['videos']))] });
      }
      if (path === '/images/generations' || (path === '/images/edits' && state.edits)) {
        await new Promise(r => setTimeout(r, hold));
        if (m === 'pic-poor') return fail(402, '余额不足以预留当前规格的费用，未提交。');
        if (m === 'pic-refuse') return fail(400, '描述没有通过审核，没有扣费。');
        if (m === 'pic-broken') return fail(502, 'bad gateway');
        if (m === 'pic-junk') return send(200, { data: [{ b64_json: Buffer.from('<svg onload=alert(1)>').toString('base64') }] });
        return send(200, { model: m, data: [{ b64_json: pic(ask.size === '1024x1536' ? 'sunset.webp' : 'blue.webp').toString('base64') }], usage: { generated_images: 1, cost: .01 } });
      }
      const show = f => ({ id: f.id, object: 'video', status: f.state, state: f.state, progress: f.progress, model: f.m, fen: f.fen, paid: f.state === 'done', ...(f.error && { error: f.error }) });
      if (path === '/videos' && req.method === 'POST') {
        if (asked.has(ask.request)) return send(200, show(asked.get(ask.request)));
        if (m === 'film-moved' && ask.fen === 300) return fail(409, '当前规格的报价已变，请核对后再提交。没有扣费。');
        const f = { id: 'task-' + String(films.size + 1).padStart(6, '0'), m, fen: ask.fen, left: 3, state: 'waiting', progress: 0 };
        films.set(f.id, f); asked.set(ask.request, f);
        return send(200, show(f));
      }
      const [, id, tail] = /^\/videos\/([\w-]+)(\/content)?$/.exec(path) || [], film = films.get(id);
      if (film && tail) return send(200, pic('sample.mp4'), 'video/mp4');
      if (film) {
        if (film.m === 'film-stuck') Object.assign(film, { state: 'running', progress: 40 });
        else if (--film.left > 0) Object.assign(film, { state: 'running', progress: 60 - film.left * 10 });
        else Object.assign(film, film.m === 'film-bad' ? { state: 'failed', error: '画面没有通过审核，没有扣费。' } : { state: 'done', progress: 100 });
        return send(200, show(film));
      }
      fail(404, '接口不存在。');
    });
  });
  server.listen(0, '127.0.0.1', () => {
    origin = `http://127.0.0.1:${server.address().port}`;
    /** 浏览器里发往鱼令港的请求都转到这里，页面代码不用为测试改地址 */
    const attach = async (context, broken = () => false) => {
      for (const [real, fake] of [['https://duyuuu.com/api/v1/', '/api/v1/'], ['https://studio.duyuuu.com/catalog/', '/catalog/']]) await context.route(real + '**', async route => {
        const r = route.request();
        if (broken()) return route.abort('connectionfailed');
        try {
          const h = await r.allHeaders(), out = await fetch(origin + fake + r.url().slice(real.length), { method: r.method(), headers: Object.fromEntries(['authorization', 'content-type', 'referer'].filter(k => h[k]).map(k => [k, h[k]])), body: r.postDataBuffer() ?? undefined });
          await route.fulfill({ status: out.status, headers: Object.fromEntries(out.headers), body: Buffer.from(await out.arrayBuffer()) });
        } catch { await route.abort().catch(() => {}); }
      });
    };
    done({ base: origin + '/api/v1', book: origin + '/catalog', key: KEY, textKey: TEXT_KEY, log, films, state, attach, slow: ms => { hold = ms; }, close: () => { server.closeAllConnections(); server.close(); } });
  });
});
