// 生成途中的各种意外：node test/browser/interruptions.cjs
const path = require('node:path'), assert = require('node:assert/strict'), { pathToFileURL } = require('node:url'), { chromium } = require('playwright');
const mock = require('../mock-api.cjs'), { readBoardIn } = require('../read-board.cjs'), errors = [];
const url = pathToFileURL(path.resolve('dist/canvas/index.html')).href;

(async () => {
  const api = await mock(), browser = await chromium.launch({ channel: process.env.CHANNEL });
  try {
    const c = await browser.newContext({ viewport: { width: 1280, height: 800 } });
    const open = async keyed => {
      const p = await c.newPage(); p.setDefaultTimeout(20000); p.on('pageerror', e => errors.push(e.message));
      p.btn = x => p.getByRole('button', { name: x, exact: true });
      if (keyed) await p.addInitScript(k => { if (location.protocol === 'file:') sessionStorage.setItem('yg:canvas:key', k); }, api.key);
      await p.goto(url); await p.waitForSelector('.top .title:not(:disabled)'); await p.waitForTimeout(600); return p;
    };
    const setup = async (p, d) => { await p.btn('更多').click(); await p.getByRole('menuitem', { name: '接口设置' }).click(); for (const [k, v] of Object.entries(d)) await p.getByRole('textbox', { name: k }).fill(v); await p.btn('保存').click(); await p.getByText('接口已保存').waitFor(); };
    const ask = async (p, text, film) => { await p.btn('生成图片或视频').click(); await p.getByRole('radio', { name: film ? '视频' : '图片' }).check(); await p.getByLabel('画面描述').fill(text); await p.btn('生成').last().click(); await p.locator('.ghost.run').first().waitFor(); };
    const titles = async p => (await p.waitForTimeout(900), await readBoardIn(p)).nodes.map(n => n.title);

    // 生成途中换了画布：做好的图回到原来那张
    let p = await open(true); await setup(p, { 接口地址: api.base, 图片模型: 'pic-image-1', 视频模型: 'film-video-1' });
    api.slow(1500); await ask(p, '换画布的时候画好的'); await p.locator('.title').click(); await p.btn('新建画布').click(); await p.getByText('画布空了').waitFor(); assert.equal(await p.locator('.ghost').count(), 0);
    await p.getByText('放在“海月漂流”里').waitFor(); assert.deepEqual(await titles(p), []);
    await p.locator('.title').click(); await p.getByText('海月漂流', { exact: true }).click(); await p.waitForTimeout(700); assert.ok((await titles(p)).includes('换画布的时候画好的')); console.log('ok 换画布');

    // 空画布里生成：占位时不显示“画布空了”，做好后自动看全
    await p.locator('.title').click(); await p.getByText('未命名画布', { exact: true }).click(); await p.waitForTimeout(500); await ask(p, '第一张'); assert.equal(await p.getByText('画布空了').count(), 0); await p.waitForFunction(() => document.querySelectorAll('.react-flow__node').length === 1); console.log('ok 空画布');

    // 原画布被删掉：图放进眼前这张，不丢
    api.slow(2500); await ask(p, '原画布没了'); await p.locator('.title').click(); await p.btn('管理未命名画布').click(); await p.btn('删除').click(); await p.getByText('已删除').waitFor(); await p.btn('关闭').click();
    await p.waitForFunction(() => [...document.querySelectorAll('.scene h2')].some(h => h.textContent === '原画布没了')); console.log('ok 原画布已删');

    // 接口断线：说清楚，恢复后再试成功，且没有重复卡片
    api.slow(0); await setup(p, { 接口地址: 'http://127.0.0.1:1/v1' }); await ask(p, '断线').catch(() => {}); await p.getByText('连不上这个接口').waitFor(); await setup(p, { 接口地址: api.base }); await p.btn('再试一次').click(); await p.waitForFunction(() => !document.querySelector('.ghost')); assert.equal((await titles(p)).filter(t => t === '断线').length, 1); console.log('ok 断线重试');

    // 视频没做完就关掉；新窗口没有 Key，先停着，填上后接着取，不重新提交
    api.films.clear(); api.log.length = 0; await setup(p, { 视频模型: 'film-stuck' }); await ask(p, '关掉再回来', true); await p.waitForFunction(() => localStorage.getItem('yg:canvas:films')); const board = (await readBoardIn(p)).id;
    p.on('dialog', d => d.accept()); await p.close({ runBeforeUnload: false });
    p = await open(false); assert.equal((await readBoardIn(p)).id, board); await p.getByText('这个视频还没取回来').waitFor(); await p.screenshot({ path: 'test/shots/paused.png' });
    for (const f of api.films.values()) f.m = 'film-video-1';
    await p.locator('.ghost').getByRole('button', { name: '接口设置' }).click(); await p.getByRole('textbox', { name: 'Key' }).fill(api.key); await p.btn('保存').click();
    await p.waitForFunction(() => [...document.querySelectorAll('.scene h2')].some(h => h.textContent === '关掉再回来')); assert.equal(api.log.filter(l => l.method === 'POST').length, 1); console.log('ok 关掉再接着取');

    // 两个窗口都开着同一张画布：视频只放进来一次
    api.films.clear(); await setup(p, { 视频模型: 'film-video-1' }); await ask(p, '两个窗口', true); const q = await open(true);
    await p.waitForFunction(() => !document.querySelector('.ghost')); await p.waitForTimeout(1500); await q.close(); await p.bringToFront(); await p.waitForTimeout(500);
    const n = (await titles(p)).filter(t => t === '两个窗口').length; assert.equal(n, 1, '放了 ' + n + ' 次'); assert.equal(await p.evaluate(() => localStorage.getItem('yg:canvas:films')), null); console.log('ok 两个窗口');

    // 图片还在画时关页面会先问一句
    api.slow(4000); await ask(p, '别走'); let asked = false; p.once('dialog', d => { asked = d.type() === 'beforeunload'; void d.dismiss(); }); await p.mouse.click(300, 300); await p.close({ runBeforeUnload: true }); await p.waitForTimeout(600); assert.ok(asked, '没有提醒'); console.log('ok 离开提醒');
    assert.deepEqual(errors, []); console.log('PASS make-edge');
  } finally { await browser.close(); api.close(); }
})().catch(e => { console.error(String(e.stack).slice(0, 1500), errors); process.exitCode = 1; });
