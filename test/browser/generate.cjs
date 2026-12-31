// 生成功能的界面测试：node test/browser/generate.cjs [chromium|webkit|firefox] [尺寸名]
// chromium 用双击文件的方式打开，另外两个走本机静态服务；发往鱼令港的请求都由本地假接口接住
const path = require('node:path'), fs = require('node:fs'), assert = require('node:assert/strict'), { pathToFileURL } = require('node:url'), pw = require('playwright');
const mock = require('../mock-api.cjs'), serve = require('../../scripts/serve.cjs'), { readBoardIn } = require('../read-board.cjs');
const which = process.argv[2] || 'chromium', only = process.argv[3], errors = [];
const sizes = [['mobile', 390, 844], ['landscape', 844, 390], ['small', 320, 568], ['desktop', 1280, 800], ['dark', 390, 844], ['tablet', 720, 960]].filter(s => !only || s[0] === only);
fs.mkdirSync('test/shots', { recursive: true });

(async () => {
  const api = await mock(), web = which === 'chromium' ? null : await serve('dist');
  const url = web ? web.url + 'canvas/index.html' : pathToFileURL(path.resolve('dist/canvas/index.html')).href;
  const browser = await pw[which].launch({ ...(which === 'chromium' && { channel: process.env.CHANNEL }) });
  try {
    for (const [name, width, height] of sizes) {
      api.slow(0); api.log.length = 0; api.state.edits = false; api.state.money = 12.3;
      const touch = name !== 'desktop', c = await browser.newContext({ viewport: { width, height }, hasTouch: touch, ...(which !== 'firefox' && { isMobile: touch }), deviceScaleFactor: touch ? 2 : 1, acceptDownloads: true });
      if (name === 'dark') await c.addInitScript(() => localStorage.setItem('dy:r151:theme', 'dark'));
      await api.attach(c);
      const p = await c.newPage();
      const watch = pg => {
        pg.setDefaultTimeout(9000);
        pg.on('pageerror', e => errors.push(name + ' ' + e.message));
        pg.on('console', m => m.type() === 'error' && !/status of (400|401|402|403|404|409|502)/i.test(m.text()) && errors.push(name + ' ' + m.text()));
      };
      watch(p);
      const btn = x => p.getByRole('button', { name: x, exact: true }), wait = t => p.waitForTimeout(t), node = id => p.locator(`.react-flow__node[data-id="${id}"]`), count = s => p.locator(s).count();
      const snap = s => p.screenshot({ path: `test/shots/${which}-${name}-${s}.png` }), hit = l => touch ? l.tap() : l.click(), go = p.locator('.makeForm .primary'), say = p.locator('.cost');
      const inside = async (l, why) => { const r = await l.boundingBox(); assert.ok(r && r.x >= -1 && r.y >= -1 && r.x + r.width <= width + 1 && r.y + r.height <= height + 1, `${name} ${why} 在画面外 ${JSON.stringify(r)}`); };
      const flat = async () => assert.ok(await p.evaluate(() => [...document.querySelectorAll('dialog[open], dialog[open] .box')].every(e => e.scrollWidth <= e.clientWidth + 1)), name + ' 弹窗横向溢出');
      const done = n => p.waitForFunction(n => document.querySelectorAll('.react-flow__node .scene').length === n && !document.querySelector('.ghost.run'), n, { timeout: 15000 });
      await p.goto(url); await p.waitForSelector('.scene'); await wait(800); await snap('1-home');
      for (const b of await p.locator('.dock > button:visible, .dock > a:visible').all()) { const r = await b.boundingBox(); assert.ok(r.width >= 43.5 && r.height >= 43.5, `${name} 工具太小 ${r.width}x${r.height}`); }

      // 没有 Key：面板引导去拿、去填，填完回到面板，文字还在
      if (name === 'small') { await hit(btn('看全部卡片')); await wait(600); }
      await hit(node('idea').locator('p')); await wait(200);
      await hit(btn('生成图片或视频'));
      assert.match(await p.getByLabel('画面描述').inputValue(), /^一只透明的海月水母/);
      await p.getByLabel('画面描述').fill('夜里的海面，月光很碎'); await wait(150);
      assert.equal(await p.getByRole('link', { name: '去建一把' }).getAttribute('href'), 'https://duyuuu.com/desk/'); assert.equal(api.log.length, 0, name + ' 没有 Key 时不该发请求');
      await inside(btn('填 Key'), '填 Key'); await flat(); await snap('2-make-empty');
      await btn('填 Key').click(); await wait(200); await inside(btn('保存'), '保存'); await flat(); await snap('3-key');
      const field = p.getByRole('textbox', { name: 'Key' });
      await btn('保存').click(); await p.getByText('先粘贴 Key').waitFor();
      await field.fill('wrong-key-999'); await btn('保存').click(); await p.getByText('Key 不对').waitFor(); await inside(btn('保存'), '保存'); await snap('4-key-bad');
      assert.equal(await field.getAttribute('type'), 'password');
      await field.fill(api.textKey); await btn('保存').click(); await p.getByText('只能用文字型号').waitFor();
      await field.fill(api.key); await btn('保存').click(); await p.getByText('接上了，图片 5 个型号，视频 5 个').waitFor(); await wait(200);
      assert.equal(await p.getByLabel('画面描述').inputValue(), '夜里的海面，月光很碎', name + ' 描述丢了'); await p.getByText('余额 ¥12.30').waitFor();
      assert.equal(await p.getByLabel('型号').inputValue(), 'pic-one', '默认用最便宜的'); assert.match(await say.textContent(), /约 ¥0\.01/); await inside(go, '生成'); await flat(); await snap('5-make');

      // 出图：占位、放进画布、连线、撤销
      api.slow(1200); api.log.length = 0;
      await go.click(); await p.locator('.ghost.run').waitFor(); await wait(500); await snap('6-running');
      await inside(p.locator('.ghost'), '占位');
      await done(5); await p.getByText('扣了 ¥0.01').waitFor(); await wait(500); await snap('7-done');
      let b = await readBoardIn(p), n = b.nodes.find(x => x.title === '夜里的海面');
      assert.ok(n, name + ' 没有新卡片 ' + JSON.stringify(b.nodes.map(x => x.title))); assert.equal(b.edges.length, 4); assert.equal(api.log.length, 1);
      await hit(btn('撤销').first()); await wait(500); assert.equal((await readBoardIn(p)).nodes.length, 4); await hit(btn('重做')); await wait(500); assert.equal((await readBoardIn(p)).nodes.length, 5);
      const all = async () => { await hit(btn('看全部卡片').or(btn('看全部')).first()); await wait(600); };
      const old = b.nodes.find(x => x.id === 'idea'), link = b.edges.find(e => (e.source === 'idea') && e.target === n.id); assert.ok(link && (width < 700 ? n.y > old.y : n.x > old.x + old.w), name + ' 新卡片的位置和连线');
      await all();

      // 选中画面：图片暂时只按文字画，说清楚；出四张，取消一张
      api.slow(which === 'webkit' ? 6000 : 1500); api.log.length = 0;
      await hit(node('amber').locator('img')); await wait(200); await hit(btn('生成图片或视频')); await p.getByText('图片暂时只按文字画').waitFor();
      assert.equal(await count('.refs li'), 0); assert.equal(await p.getByLabel('画面描述').inputValue(), ''); assert.ok(await go.isDisabled());
      await p.getByLabel('画面描述').fill('换成清晨的光'); await p.getByRole('radio', { name: '4 张' }).check(); assert.match(await say.textContent(), /约 ¥0\.04/); await wait(100); await inside(go, '生成'); await snap('8-make-four');
      api.log.length = 0; await go.click(); await wait(500); assert.equal(await count('.ghost'), 4); await snap('9-four');
      await p.locator('.ghost').nth(3).getByRole('button', { name: '取消' }).click(); await p.getByText('已取消').waitFor();
      await done(8); await wait(400);
      assert.deepEqual([...new Set(api.log.map(l => l.at))], ['/images/generations']);

      // 失败：说清原因；余额不够给充值入口；改描述能回到面板
      const make = async (text, { film, model } = {}) => { await btn('生成图片或视频').click(); await p.getByRole('radio', { name: film ? '视频' : '图片' }).check(); await p.locator('.model b').waitFor(); if (model) await p.getByLabel('型号').selectOption(model); await p.getByRole('radio', { name: film ? '横屏' : '1 张' }).check(); await p.getByLabel('画面描述').fill(text); };
      const ask = async (...a) => { await make(...a); await go.click(); };
      api.slow(0); await p.mouse.click(4, height / 2); await wait(150);
      await ask('这句会被拒', { model: 'pic-refuse' }); await p.getByText('没有通过审核').or(p.getByText('这次没有被接受')).first().waitFor(); await wait(500); await snap('a-failed');
      await p.locator('.ghost').getByRole('button', { name: '改描述' }).click(); assert.equal(await p.getByLabel('画面描述').inputValue(), '这句会被拒'); assert.equal(await count('.ghost'), 0); await btn('关闭').click();
      await ask('没钱了', { model: 'pic-poor' }); await p.locator('.ghost').getByText('余额不够了').waitFor(); assert.equal(await p.locator('.ghost').getByRole('link', { name: '去充值' }).getAttribute('href'), 'https://duyuuu.com/account/'); await wait(400); await snap('b-poor'); await p.locator('.ghost').getByRole('button', { name: '移除' }).click();
      api.state.money = 0; await make('先看余额', { model: 'pic-one' }); await p.getByText('余额不够了').waitFor(); await inside(go, '生成'); await snap('c-short'); await btn('关闭').click(); api.state.money = 12.3;

      // 视频：选中的画面当首帧，价格随时长和清晰度变；等的时候刷新页面，Key 还在这个标签页，接着取，不重复提交
      await all(); await hit(node('amber').locator('img')); await wait(200);
      await make('镜头慢慢推近', { film: true, model: 'film-one' }); assert.equal(await count('.refs li'), 1); await p.locator('.refs').getByText('首帧').waitFor();
      assert.equal(await p.locator('.model option[value="film-words"]').count(), 0, '不收参考图的型号不该列出来');
      assert.match(await say.textContent(), /¥1\.05/); await p.getByLabel('时长').fill('10'); assert.match(await say.textContent(), /¥2\.10/); await p.getByRole('radio', { name: '480p' }).check(); assert.match(await say.textContent(), /¥1\.50/);
      await inside(go, '生成'); await flat(); await snap('d-film');
      api.log.length = 0; api.films.clear(); await go.click(); await p.waitForFunction(() => localStorage.getItem('yg:canvas:films')); await wait(300); await snap('e-film-running');
      assert.ok(!(await p.evaluate(() => JSON.stringify(localStorage))).includes(api.key), name + ' 没勾记住，Key 不该长期保存');
      const sent = api.log.find(l => l.at === '/videos').ask; assert.deepEqual([sent.seconds, sent.resolution, sent.fen], [10, '480p', 150]); assert.match(sent.first, /^data:image\//); assert.equal(sent.last, undefined);
      await p.reload(); await p.waitForSelector('.react-flow__node .scene'); await p.locator('.ghost').waitFor();
      await done(9).catch(async e => { console.log(await p.locator('.ghost').allTextContents(), api.log.map(l => l.method + l.at)); throw e; }); await wait(500);
      b = await readBoardIn(p); assert.equal(b.nodes.filter(x => x.kind === 'video').length, 2); assert.equal(api.log.filter(l => l.method === 'POST').length, 1, name + ' 视频重复提交'); assert.equal(await p.evaluate(() => localStorage.getItem('yg:canvas:films')), null);

      // 价格变了：没有扣费，回面板看新价格
      await p.mouse.click(4, height / 2); await wait(150); await all();
      await ask('涨价了', { film: true, model: 'film-moved' }).catch(e => { throw e; }); await p.getByText('价格刚刚变了').waitFor().catch(async () => { throw new Error(name + ' ' + await p.locator('.ghost').allTextContents()); }); await wait(300); await snap('f-moved');
      await p.locator('.ghost').getByRole('button', { name: '看新价格' }).click(); await btn('关闭').click(); await all(); await snap('g-all');

      // 工具条不出画面；电脑上的缩略地图看得清
      const dock = await p.locator('.dock').boundingBox(); assert.ok(dock.x >= 0 && dock.x + dock.width <= width + 1, name + ' 工具条溢出');
      if (name === 'desktop') { const m = await p.locator('.react-flow__minimap').boundingBox(); assert.ok(m.width > 160 && m.x + m.width < dock.x, '缩略地图 ' + JSON.stringify(m)); }

      // 鱼令港开放参考图之后，画布自己认出来，不用改版
      api.state.edits = true; api.log.length = 0; await hit(node('amber').locator('img')); await wait(200); await btn('生成图片或视频').click(); await p.getByRole('radio', { name: '图片' }).check(); await p.locator('.refs li').waitFor();
      await p.getByLabel('画面描述').fill('照着画'); await p.getByRole('radio', { name: '1 张' }).check(); await go.click(); await done(10); assert.ok(api.log.some(l => l.at === '/images/edits' && l.ask.image.length === 1)); api.state.edits = false;

      // 备份文件和本机画布里都没有 Key；不勾记住，新开标签页要重新填
      await btn('更多').click(); await wait(100); await snap('h-more');
      const [d] = await Promise.all([p.waitForEvent('download'), p.getByRole('menuitem', { name: '备份成文件' }).click()]);
      const raw = fs.readFileSync(await d.path()); assert.ok(raw.length > 1e5); assert.ok(!raw.includes(api.key), name + ' 备份里有 Key');
      const second = async () => { const q = await c.newPage(); watch(q); await q.goto(url); await q.waitForSelector('.scene'); await q.getByRole('button', { name: '更多' }).click(); await q.getByRole('menuitem', { name: '鱼令港 Key' }).click(); return q; };
      const q = await second(); assert.equal(await q.getByRole('textbox', { name: 'Key' }).inputValue(), '');
      await q.getByRole('textbox', { name: 'Key' }).fill(api.key); await q.getByText('在这台设备上记住 Key').click(); await q.getByRole('button', { name: '保存', exact: true }).click(); await q.getByText('接上了').waitFor(); await q.close();
      const r = await second(); assert.equal(await r.getByRole('textbox', { name: 'Key' }).inputValue(), api.key); await r.getByRole('button', { name: '清除' }).click(); await r.getByText('Key 已清除').waitFor();
      assert.ok(!(await r.evaluate(() => JSON.stringify(localStorage) + JSON.stringify(sessionStorage))).includes(api.key)); await r.close();
      assert.ok(api.log.every(l => !l.referer), name + ' 带了来源页');
      console.log('ok', which, name); await c.close();
    }
    assert.deepEqual(errors, []); console.log('PASS make', which);
  } finally { await browser.close(); api.close(); web?.close(); }
})().catch(e => { console.error(String(e.stack).slice(0, 1800), errors); process.exitCode = 1; });
