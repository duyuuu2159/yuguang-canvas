// 生成功能的界面测试：node test/browser/generate.cjs [chromium|webkit|firefox] [尺寸名]
// chromium 用双击文件的方式打开，另外两个走本机静态服务
const path = require('node:path'), fs = require('node:fs'), assert = require('node:assert/strict'), { pathToFileURL } = require('node:url'), pw = require('playwright');
const mock = require('../mock-api.cjs'), serve = require('../../scripts/serve.cjs'), { readBoardIn } = require('../read-board.cjs');
const which = process.argv[2] || 'chromium', only = process.argv[3], errors = [];
const sizes = [['mobile', 390, 844], ['landscape', 844, 390], ['small', 320, 568], ['desktop', 1280, 800], ['dark', 390, 844], ['tablet', 720, 960]].filter(s => !only || s[0] === only);

(async () => {
  const api = await mock(), web = which === 'chromium' ? null : await serve('dist');
  const url = web ? web.url + 'canvas/index.html' : pathToFileURL(path.resolve('dist/canvas/index.html')).href;
  const browser = await pw[which].launch({ ...(which === 'chromium' && { channel: process.env.CHANNEL }) });
  try {
    for (const [name, width, height] of sizes) {
      api.slow(0); api.log.length = 0;
      const touch = name !== 'desktop', c = await browser.newContext({ viewport: { width, height }, hasTouch: touch, ...(which !== 'firefox' && { isMobile: touch }), deviceScaleFactor: touch ? 2 : 1, acceptDownloads: true });
      if (name === 'dark') await c.addInitScript(() => localStorage.setItem('dy:r151:theme', 'dark'));
      const p = await c.newPage();
      const watch = pg => {
        pg.setDefaultTimeout(9000);
        pg.on('pageerror', e => !/nocors/.test(e.message) && errors.push(name + ' ' + e.message));
        pg.on('console', m => m.type() === 'error' && !/status of (401|403|404|502)|CORS|Failed to load resource|access control|Access-Control-Allow-Origin|nocors/i.test(m.text()) && errors.push(name + ' ' + m.text()));
      };
      watch(p);
      const btn = x => p.getByRole('button', { name: x, exact: true }), wait = t => p.waitForTimeout(t), node = id => p.locator(`.react-flow__node[data-id="${id}"]`), count = s => p.locator(s).count();
      const snap = s => p.screenshot({ path: `test/shots/${which}-${name}-${s}.png` }), hit = l => touch ? l.tap() : l.click();
      const inside = async (l, why) => { const r = await l.boundingBox(); assert.ok(r && r.x >= -1 && r.y >= -1 && r.x + r.width <= width + 1 && r.y + r.height <= height + 1, `${name} ${why} 在画面外 ${JSON.stringify(r)}`); };
      const done = n => p.waitForFunction(n => document.querySelectorAll('.react-flow__node .scene').length === n && !document.querySelector('.ghost.run'), n, { timeout: 15000 });
      await p.goto(url); await p.waitForSelector('.scene'); await wait(800); await snap('1-home');
      for (const b of await p.locator('.dock > button:visible, .dock > a:visible').all()) { const r = await b.boundingBox(); assert.ok(r.width >= 43.5 && r.height >= 43.5, `${name} 工具太小 ${r.width}x${r.height}`); }

      // 没填接口：面板引导去填，填完回到面板，文字还在
      if (name === 'small') { await hit(btn('看全部卡片')); await wait(600); }
      await hit(node('idea').locator('p')); await wait(200);
      await hit(btn('生成图片或视频'));
      assert.match(await p.getByLabel('画面描述').inputValue(), /^一只透明的海月水母/);
      await p.getByLabel('画面描述').fill('夜里的海面，月光很碎'); await wait(150);
      await inside(btn('去填接口'), '去填接口'); await snap('2-make-empty');
      await btn('去填接口').click(); await wait(200); await inside(btn('保存'), '保存接口'); await snap('3-setup');
      await btn('保存').click(); await p.getByText('先填接口地址').waitFor();
      await p.getByLabel('接口地址').fill('http://example.com/v1'); await btn('读取模型列表').click(); await p.getByText('地址不对').waitFor();
      await p.getByLabel('接口地址').fill(api.base.replace('/v1', '')); await p.getByRole('textbox', { name: 'Key' }).fill('wrong-key-999'); await btn('读取模型列表').click(); await p.getByText('Key 不对').waitFor(); await snap('4-setup-bad');
      assert.equal(await p.getByRole('textbox', { name: 'Key' }).getAttribute('type'), 'password');
      await p.getByRole('textbox', { name: 'Key' }).fill(api.key); await btn('读取模型列表').click(); await p.getByText('有 5 个模型').waitFor();
      await p.getByLabel('从列表选图片模型').selectOption('pic-image-1'); await p.getByLabel('从列表选视频模型').selectOption('film-video-1'); await wait(100); await snap('5-setup-ok');
      await btn('保存').click(); await wait(200);
      assert.equal(await p.getByLabel('画面描述').inputValue(), '夜里的海面，月光很碎', name + ' 描述丢了'); await inside(btn('生成'), '生成'); await snap('6-make');

      // 出图：占位、放进画布、连线、撤销
      api.slow(1200); api.log.length = 0;
      await btn('生成').last().click(); await p.locator('.ghost.run').waitFor(); await wait(500); await snap('7-running');
      await inside(p.locator('.ghost'), '占位');
      await done(5); await wait(500); await snap('8-done');
      let b = await readBoardIn(p), n = b.nodes.find(x => x.title === '夜里的海面');
      assert.ok(n, name + ' 没有新卡片 ' + JSON.stringify(b.nodes.map(x => x.title))); assert.equal(b.edges.length, 4); assert.equal(api.log.length, 1);
      await hit(btn('撤销').first()); await wait(500); assert.equal((await readBoardIn(p)).nodes.length, 4); await hit(btn('重做')); await wait(500); assert.equal((await readBoardIn(p)).nodes.length, 5);
      const all = async () => { await hit(btn('看全部卡片').or(btn('看全部')).first()); await wait(600); };
      const old = b.nodes.find(x => x.id === 'idea'), link = b.edges.find(e => (e.source === 'idea') && e.target === n.id); assert.ok(link && (width < 700 ? n.y > old.y : n.x > old.x + old.w), name + ' 新卡片的位置和连线');
      await all();

      // 参考图加四张；一张取消
      api.slow(which === 'webkit' ? 6000 : 1500); api.log.length = 0;
      await hit(node('amber').locator('img')); await wait(200); await hit(btn('生成图片或视频')); await wait(200);
      assert.equal(await count('.refs li'), 1); assert.equal(await p.getByLabel('画面描述').inputValue(), '');
      assert.ok(await btn('生成').last().isDisabled());
      await p.getByLabel('画面描述').fill('换成清晨的光'); await p.getByRole('radio', { name: '4 张' }).check(); await wait(100); await snap('9-make-ref');
      await btn('生成').last().click(); await wait(500); assert.equal(await count('.ghost'), 4); await snap('a-four');
      await p.locator('.ghost').nth(3).getByRole('button', { name: '取消' }).click(); await p.getByText('已取消').waitFor();
      await done(8); await wait(400); await snap('b-four-done');
      assert.deepEqual([...new Set(api.log.map(l => l.at))], ['/images/edits']); assert.equal(api.log[0].ask.image.length, 1);
      b = await readBoardIn(p); assert.equal(b.edges.filter(e => String(e.source ?? e).includes('amber')).length, 3, name + ' 参考图连线');

      // 失败：说清原因，改描述能回到面板；跨域拿不回来时给原文件
      const pick = async (image, video) => { await btn('更多').click(); await p.getByRole('menuitem', { name: '接口设置' }).click(); if (image) await p.getByRole('textbox', { name: '图片模型' }).fill(image); if (video) await p.getByRole('textbox', { name: '视频模型' }).fill(video); await btn('保存').click(); await p.getByText('接口已保存').waitFor(); };
      const ask = async (text, video) => { await btn('生成图片或视频').click(); await p.getByRole('radio', { name: video ? '视频' : '图片' }).check(); await p.getByRole('radio', { name: video ? '横屏' : '1 张' }).check(); await p.getByLabel('画面描述').fill(text); await btn('生成').last().click(); };
      api.slow(0); await p.mouse.click(4, height / 2); await wait(150);
      await pick('pic-refuse'); await ask('这句会被拒'); await p.getByText('接口没有接受这次请求').waitFor(); await wait(500); await snap('c-failed');
      await p.locator('.ghost').getByRole('button', { name: '改描述' }).click(); assert.equal(await p.getByLabel('画面描述').inputValue(), '这句会被拒'); assert.equal(await count('.ghost'), 0); await btn('关闭').click();
      await pick('pic-nocors'); await ask('拿不回来'); await p.getByText('对方不让网页直接取回').waitFor(); await wait(400); await snap('d-link');
      assert.match(await p.getByRole('link', { name: '打开原文件' }).getAttribute('href'), /nocors\.webp$/); await p.locator('.ghost').getByRole('button', { name: '移除' }).click();

      // 视频：等的时候刷新页面，Key 还在这个标签页，接着取，不重复提交
      api.log.length = 0; api.films.clear();
      await ask('镜头慢慢推近', true); await p.waitForFunction(() => localStorage.getItem('yg:canvas:films')); await wait(300); await snap('e-video');
      assert.ok(!(await p.evaluate(() => JSON.stringify(localStorage))).includes(api.key), name + ' 没勾记住，Key 不该长期保存');
      await p.reload(); await p.waitForSelector('.react-flow__node .scene'); await p.locator('.ghost').waitFor();
      await done(9).catch(async e => { console.log(await p.locator('.ghost').allTextContents(), api.log.map(l => l.method + l.at)); throw e; }); await wait(500);
      b = await readBoardIn(p); assert.equal(b.nodes.filter(x => x.kind === 'video').length, 2); assert.equal(api.log.filter(l => l.method === 'POST').length, 1, name + ' 视频重复提交'); assert.equal(await p.evaluate(() => localStorage.getItem('yg:canvas:films')), null);
      await all(); await snap('f-all');

      // 工具条不出画面；电脑上的缩略地图看得清
      const dock = await p.locator('.dock').boundingBox(); assert.ok(dock.x >= 0 && dock.x + dock.width <= width + 1, name + ' 工具条溢出');
      if (name === 'desktop') { const m = await p.locator('.react-flow__minimap').boundingBox(); assert.ok(m.width > 160 && m.x + m.width < dock.x, '缩略地图 ' + JSON.stringify(m)); }
      // 多选便签和画面一起用
      if (height > 500) {
        await hit(node('idea').locator('p')); await wait(200); await btn('多选卡片').click(); await hit(node('blue').locator('h2')); await wait(200); await snap('h-multi');
        await btn('用选中的卡片生成').click(); await wait(200); assert.match(await p.getByLabel('画面描述').inputValue(), /^一只透明的海月水母/); assert.equal(await count('.refs li'), 1); await btn('关闭').click(); await wait(100);
      }

      // 备份文件和本机画布里都没有 Key；不勾记住，新开标签页要重新填
      await btn('更多').click(); await wait(100); await snap('g-more');
      const [d] = await Promise.all([p.waitForEvent('download'), p.getByRole('menuitem', { name: '备份成文件' }).click()]);
      const raw = fs.readFileSync(await d.path()); assert.ok(raw.length > 1e5); assert.ok(!raw.includes(api.key) && !raw.includes('127.0.0.1'), name + ' 备份里有接口信息');
      const q = await c.newPage(); watch(q); await q.goto(url); await q.waitForSelector('.scene'); await q.getByRole('button', { name: '更多' }).click(); await q.getByRole('menuitem', { name: '接口设置' }).click();
      assert.equal(await q.getByRole('textbox', { name: 'Key' }).inputValue(), ''); assert.equal(await q.getByRole('textbox', { name: '接口地址' }).inputValue(), api.base);
      await q.getByRole('textbox', { name: 'Key' }).fill(api.key); await q.getByText('在这台设备上记住 Key').click(); await q.getByRole('button', { name: '保存', exact: true }).click(); await q.close();
      const r = await c.newPage(); watch(r); await r.goto(url); await r.waitForSelector('.scene'); await r.getByRole('button', { name: '更多' }).click(); await r.getByRole('menuitem', { name: '接口设置' }).click();
      assert.equal(await r.getByRole('textbox', { name: 'Key' }).inputValue(), api.key); await r.getByRole('button', { name: '清除' }).click(); await r.getByText('接口和 Key 已清除').waitFor();
      assert.ok(!(await r.evaluate(() => JSON.stringify(localStorage) + JSON.stringify(sessionStorage))).includes(api.key)); await r.close();
      assert.ok(api.log.every(l => !l.referer), name + ' 带了来源页');
      console.log('ok', which, name); await c.close();
    }
    assert.deepEqual(errors, []); console.log('PASS make', which);
  } finally { await browser.close(); api.close(); web?.close(); }
})().catch(e => { console.error(String(e.stack).slice(0, 1800), errors); process.exitCode = 1; });
