// 本地假接口：只监听本机，按模型名演出各种情况，不花钱也不联网
const http = require('node:http'), fs = require('node:fs'), path = require('node:path');
const pic = n => fs.readFileSync(path.resolve('static/canvas', n));
const KEY = 'test-key-123456';

module.exports = ({ cors = '*' } = {}) => new Promise(done => {
  const log = [], films = new Map();
  let base = '', hold = 0;
  const server = http.createServer((req, res) => {
    const parts = [];
    req.on('data', c => parts.push(c)).on('end', async () => {
      const body = Buffer.concat(parts), url = new URL(req.url, base), at = url.pathname.replace(/^\/v1/, '');
      const head = { ...(cors && { 'access-control-allow-origin': cors, 'access-control-allow-headers': 'authorization,content-type', 'access-control-allow-methods': 'GET,POST,OPTIONS' }) };
      const send = (code, data, type = 'application/json') => { if (!res.writableEnded) { res.writeHead(code, { ...head, 'content-type': type }); res.end(type === 'application/json' ? JSON.stringify(data) : data); } };
      if (req.method === 'OPTIONS') return send(204, '', 'text/plain');
      // 表单和 JSON 都整理成同一种样子，方便断言
      let ask = {};
      const type = req.headers['content-type'] || '';
      if (/json/.test(type)) ask = JSON.parse(body.toString());
      else if (/multipart/.test(type)) {
        const f = await new Response(body, { headers: { 'content-type': type } }).formData();
        for (const [k, v] of f) ask[k] = typeof v === 'string' ? v : [...(ask[k] || []), { name: v.name, type: v.type, size: v.size }];
      }
      const file = at.startsWith('/files/');
      log.push({ method: req.method, at, ask, auth: req.headers.authorization || '', referer: req.headers.referer || '', url: req.url });
      if (file) return at.includes('nocors') ? (res.writeHead(200, { 'content-type': 'image/webp' }), res.end(pic('blue.webp'))) : send(200, pic(at.slice(7)), at.endsWith('mp4') ? 'video/mp4' : 'image/webp');
      if (req.headers.authorization !== 'Bearer ' + KEY) return send(401, { error: { message: 'Incorrect API key provided: ' + (req.headers.authorization || '').slice(7) } });
      if (at === '/models') return send(200, { data: ['chat-large', 'pic-image-1', 'pic-image-url', 'old-video-1', 'film-video-1'].map(id => ({ id })) });
      const fail = (code, message) => send(code, { error: { message } }), m = ask.model;
      const wait = ms => new Promise(r => setTimeout(r, ms));
      if (at === '/images/generations' || at === '/images/edits') {
        await wait(hold);
        if (m === 'pic-image-url') return send(200, { data: [{ url: base + '/files/sunset.webp' }] });
        if (m === 'pic-nocors') return send(200, { data: [{ url: base + '/files/nocors.webp' }] });
        if (m === 'pic-strict' && ask.response_format) return fail(400, "Unknown parameter: 'response_format'.");
        if (m === 'pic-strict' && ask.size === '1536x1024') return fail(400, 'Invalid size 1536x1024');
        if (m === 'pic-chat') return fail(404, 'model does not support this endpoint');
        if (m === 'pic-words') return fail(404, 'model does not support this endpoint');
        if (m === 'pic-poor') return fail(403, '用户额度不足');
        if (m === 'pic-refuse') return fail(400, 'Your request was rejected by the safety system.');
        if (m === 'pic-broken') return fail(502, 'bad gateway');
        if (m === 'pic-html') return send(200, '<html>hi</html>', 'text/html');
        if (m === 'pic-junk') return send(200, { data: [{ b64_json: Buffer.from('<svg onload=alert(1)>').toString('base64') }] });
        return send(200, { data: [{ b64_json: pic(ask.size === '1024x1536' ? 'sunset.webp' : 'blue.webp').toString('base64') }] });
      }
      if (at === '/chat/completions') {
        if (m === 'pic-words') return send(200, { choices: [{ message: { content: '我只能聊天。' } }] });
        return send(200, { choices: [{ message: { content: '好了 ![图](data:image/webp;base64,' + pic('blue.webp').toString('base64') + ')' } }] });
      }
      const route = at.startsWith('/videos') ? '/videos' : at.startsWith('/video/generations') ? '/video/generations' : '';
      if (route && req.method === 'POST') {
        if (route === '/videos' && m === 'old-video-1') return fail(404, 'Invalid URL (POST /v1/videos)');
        const id = 'task_' + (films.size + 1);
        films.set(id, { m, left: 3 });
        return send(200, route === '/videos' ? { id, status: 'queued', progress: 0 } : { task_id: id });
      }
      const [, id, tail] = at.slice(route.length).split('/'), film = films.get(id);
      if (route && film) {
        if (tail === 'content') return send(200, pic('sample.mp4'), 'video/mp4');
        if (film.m === 'film-stuck') return send(200, { id, status: 'in_progress', progress: 40 });
        if (--film.left > 0) return send(200, route === '/videos' ? { id, status: 'in_progress', progress: 60 - film.left * 10 } : { code: 'success', data: { status: 'IN_PROGRESS', progress: '40%' } });
        if (film.m === 'film-bad') return send(200, { id, status: 'failed', error: { message: '画面没有通过审核' } });
        return send(200, route === '/videos' ? { id, status: 'completed', progress: 100 } : { code: 'success', data: { status: 'SUCCESS', progress: '100%', fail_reason: base + '/files/sample.mp4' } });
      }
      send(404, { error: { message: 'not found' } });
    });
  });
  server.listen(0, '127.0.0.1', () => {
    base = `http://127.0.0.1:${server.address().port}/v1`;
    done({ base, key: KEY, log, films, slow: ms => { hold = ms; }, close: () => { server.closeAllConnections(); server.close(); } });
  });
});
