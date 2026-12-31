// 生成途中的各种意外，以及旧数据搬家：node test/browser/interruptions.cjs
const path = require('node:path'), assert = require('node:assert/strict'), { pathToFileURL } = require('node:url'), { chromium } = require('playwright');
const mock = require('../mock-api.cjs'), { readBoardIn } = require('../read-board.cjs'), errors = [];
const url = pathToFileURL(path.resolve('dist/canvas/index.html')).href;

(async () => {
  const api = await mock(), browser = await chromium.launch({ channel: process.env.CHANNEL });
  let down = false;
  try {
    const c = await browser.newContext({ viewport: { width: 1280, height: 800 } }); await api.attach(c, () => down);
    const open = async (keyed, on = c) => {
      const p = await on.newPage(); p.setDefaultTimeout(20000); p.on('pageerror', e => errors.push(e.message));
      p.btn = x => p.getByRole('button', { name: x, exact: true });
      if (keyed) await p.addInitScript(k => { if (location.protocol === 'file:') sessionStorage.setItem('yg:canvas:key', k); }, api.key);
      await p.goto(url); await p.waitForSelector('.top .title:not(:disabled)'); await p.waitForTimeout(600); return p;
    };
    const ask = async (p, text, model) => { await p.btn('生成图片或视频').click(); await p.getByRole('radio', { name: model ? '视频' : '图片' }).check(); await p.locator('.model b').waitFor(); if (model) await p.getByLabel('型号').selectOption(model); await p.getByLabel('画面描述').fill(text); await p.locator('.makeForm .primary').click(); await p.locator('.ghost').first().waitFor(); };
    const titles = async p => (await p.waitForTimeout(900), await readBoardIn(p)).nodes.map(n => n.title);

    // 生成途中换了画布：做好的图回到原来那张
    let p = await open(true);
    api.slow(1500); await ask(p, '换画布的时候画好的'); await p.locator('.title').click(); await p.btn('新建画布').click(); await p.getByText('画布空了').waitFor(); assert.equal(await p.locator('.ghost').count(), 0);
    await p.getByText('放在“海月漂流”里').waitFor(); assert.deepEqual(await titles(p), []);
    await p.locator('.title').click(); await p.getByText('海月漂流', { exact: true }).click(); await p.waitForTimeout(700); assert.ok((await titles(p)).includes('换画布的时候画好的')); console.log('ok 换画布');

    // 空画布里生成：占位时不显示“画布空了”，做好后自动看全
    await p.locator('.title').click(); await p.getByText('未命名画布', { exact: true }).click(); await p.waitForTimeout(500); await ask(p, '第一张'); assert.equal(await p.getByText('画布空了').count(), 0); await p.waitForFunction(() => document.querySelectorAll('.react-flow__node').length === 1); console.log('ok 空画布');

    // 原画布被删掉：图放进眼前这张，不丢
    api.slow(2500); await ask(p, '原画布没了'); await p.locator('.title').click(); await p.btn('管理未命名画布').click(); await p.btn('删除').click(); await p.getByText('已删除').waitFor(); await p.btn('关闭').click();
    await p.waitForFunction(() => [...document.querySelectorAll('.scene h2')].some(h => h.textContent === '原画布没了')); console.log('ok 原画布已删');

    // 断线：说清楚，恢复后再试成功，且没有重复卡片；视频沿用同一个请求编号
    api.slow(0); await p.btn('生成图片或视频').click(); await p.getByText('余额 ¥').waitFor(); await p.getByRole('radio', { name: '图片' }).check(); await p.getByLabel('画面描述').fill('断线'); down = true; await p.locator('.makeForm .primary').click(); await p.getByText('连不上鱼令港').waitFor();
    down = false; await p.btn('再试一次').click(); await p.waitForFunction(() => !document.querySelector('.ghost')); assert.equal((await titles(p)).filter(t => t === '断线').length, 1);
    // 已经交上去、回信丢了：再试不会多做一条
    api.log.length = 0; api.films.clear(); let lost = 0; const films = 'https://duyuuu.com/api/v1/videos', drop = async r => {
      const q = r.request(); if (q.method() !== 'POST' || lost++) return r.fallback();
      await fetch(api.base + '/videos', { method: 'POST', headers: { authorization: 'Bearer ' + api.key, 'content-type': 'application/json' }, body: q.postData() }); await r.abort('connectionfailed');
    };
    await c.route(films, drop); await ask(p, '回信丢了', 'film-one'); await p.getByText('连不上鱼令港').waitFor(); await p.btn('再试一次').click(); await p.waitForFunction(() => !document.querySelector('.ghost')); await c.unroute(films, drop);
    const posts = api.log.filter(l => l.method === 'POST'); assert.equal(posts.length, 2); assert.equal(posts[0].ask.request, posts[1].ask.request); assert.equal(api.films.size, 1); console.log('ok 断线重试');

    // 视频没做完就关掉；新窗口没有 Key，先停着，填上后接着取，不重新提交
    api.films.clear(); api.log.length = 0; await ask(p, '关掉再回来', 'film-stuck'); await p.waitForFunction(() => localStorage.getItem('yg:canvas:films')); const board = (await readBoardIn(p)).id;
    p.on('dialog', d => d.accept()); await p.close({ runBeforeUnload: false });
    p = await open(false); assert.equal((await readBoardIn(p)).id, board); await p.getByText('这个视频还没取回来').waitFor(); await p.screenshot({ path: 'test/shots/paused.png' });
    for (const f of api.films.values()) f.m = 'film-one';
    await p.locator('.ghost').getByRole('button', { name: '换 Key' }).click(); await p.getByRole('textbox', { name: 'Key' }).fill(api.key); await p.btn('保存').click();
    await p.waitForFunction(() => [...document.querySelectorAll('.scene h2')].some(h => h.textContent === '关掉再回来')); assert.equal(api.log.filter(l => l.method === 'POST').length, 1); console.log('ok 关掉再接着取');

    // 两个窗口都开着同一张画布：视频只放进来一次
    api.films.clear(); await ask(p, '两个窗口', 'film-one'); const q = await open(true);
    await p.waitForFunction(() => !document.querySelector('.ghost')); await p.waitForTimeout(1500); await q.close(); await p.bringToFront(); await p.waitForTimeout(500);
    const n = (await titles(p)).filter(t => t === '两个窗口').length; assert.equal(n, 1, '放了 ' + n + ' 次'); assert.equal(await p.evaluate(() => localStorage.getItem('yg:canvas:films')), null); console.log('ok 两个窗口');

    // 图片还在画时关页面会先问一句
    api.slow(4000); await ask(p, '别走'); let asked = false; p.once('dialog', d => { asked = d.type() === 'beforeunload'; void d.dismiss(); }); await p.mouse.click(300, 300); await p.close({ runBeforeUnload: true }); await p.waitForTimeout(600); assert.ok(asked, '没有提醒'); console.log('ok 离开提醒');

    // 线上早先那一版的画布搬过来，原来那份不删；别家接口的 Key 清掉，不发给鱼令港
    const old = await browser.newContext({ viewport: { width: 1280, height: 800 } }); await api.attach(old); api.log.length = 0;
    const seed = await old.newPage(); await seed.goto(pathToFileURL(path.resolve('dist/tide/shell.svg')).href);
    await seed.evaluate(async () => {
      localStorage.setItem('yg:canvas:api', JSON.stringify({ base: 'https://api.example.com/v1', image: 'x', video: 'y' })); localStorage.setItem('yg:canvas:key', 'someone-elses-key');
      const db = await new Promise((yes, no) => { const o = indexedDB.open('yg-studio-v1'); o.onupgradeneeded = () => o.result.createObjectStore('boards'); o.onsuccess = () => yes(o.result); o.onerror = no; });
      const tx = db.transaction('boards', 'readwrite'); tx.objectStore('boards').put({ title: '旧画布', nodes: [{ id: 'n1', type: 'scene', position: { x: 40, y: 40 }, data: { kind: 'note', title: '便签', w: 238, h: 177, prompt: '以前写的' } }, { id: 'n2', type: 'scene', position: { x: 400, y: 40 }, data: { kind: 'note', title: '便签', w: 238, h: 177, prompt: '第二张' } }], edges: [{ id: 'e1', source: 'n1', target: 'n2', type: 'smoothstep' }] }, 'current');
      await new Promise(yes => { tx.oncomplete = yes; }); db.close();
    });
    const m = await open(false, old), got = await readBoardIn(m); assert.equal(got.title, '旧画布'); assert.deepEqual(got.nodes.map(x => x.prompt), ['以前写的', '第二张']); assert.equal(got.edges.length, 1);
    await m.reload(); await m.waitForSelector('.scene'); assert.deepEqual((await readBoardIn(m)).boards, ['旧画布'], '搬了两次');
    await m.btn('更多').click(); await m.getByRole('menuitem', { name: '鱼令港 Key' }).click(); assert.equal(await m.getByRole('textbox', { name: 'Key' }).inputValue(), ''); assert.ok(!(await m.evaluate(() => JSON.stringify(localStorage))).includes('someone')); assert.equal(api.log.length, 0); console.log('ok 旧画布搬家');
    assert.deepEqual(errors, []); console.log('PASS make-edge');
  } finally { await browser.close(); api.close(); }
})().catch(e => { console.error(String(e.stack).slice(0, 1500), errors); process.exitCode = 1; });
