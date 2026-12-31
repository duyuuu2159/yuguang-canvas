// 鱼令港接口的单元测试，只连本机的假接口：npm test
import test, { after, before, beforeEach } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import mock from './mock-api.cjs'
import { listModels, makeImage, PORT, quote, range, readBook, readMoney, startVideo, waitVideo } from '../src/canvas/provider.mjs'

let api, cfg
before(async () => { api = await mock(); cfg = { base: api.base, key: api.key } })
beforeEach(() => { api.log.length = 0; api.slow(0); api.state.edits = false })
after(() => api.close())
globalThis.FileReader ??= class { readAsDataURL(b) { b.arrayBuffer().then(a => { this.result = `data:${b.type};base64,${Buffer.from(a).toString('base64')}`; this.onload() }) } }
const photo = () => new Blob([fs.readFileSync('static/canvas/blue.webp')], { type: 'image/webp' })
const calls = () => api.log.map(l => l.method + ' ' + l.at)
const film = { model: 'film-one', prompt: '推近', ratio: '16:9', seconds: 5, res: '768p', fen: 105 }

test('只连鱼令港，走 https', () => {
  for (const url of Object.values(PORT)) assert.match(url, /^https:\/\/(studio\.)?duyuuu\.com\//)
})
test('型号按图片、视频分开，文字型号不混进来', async () => {
  const { image, video } = await listModels(cfg)
  assert.ok(image.some(m => m.id === 'pic-one' && !m.edits) && video.some(m => m.id === 'film-one'))
  assert.ok(![...image, ...video].some(m => /chat|nsfw/i.test(m.id)))
  api.state.edits = true
  assert.ok((await listModels(cfg)).image.every(m => m.edits))
  assert.deepEqual(await listModels({ ...cfg, key: api.textKey }), { image: [], video: [] })
})
test('Key 不对时说清楚，且不把 Key 带进提示', async () => {
  await assert.rejects(listModels({ ...cfg, key: 'wrong-key-999' }), e => e.status === 401 && e.message.includes('Key') && !e.detail.includes('wrong-key-999'))
})
test('余额和价目', async () => {
  assert.equal(await readMoney(cfg), 12.3)
  const book = await readBook({ base: api.book })
  assert.equal(book.image.get('pic-one'), 1, '同一型号取最便宜的线路')
  assert.equal(book.video.get('film-one').length, 2)
  assert.ok(api.log.every(l => !l.at.includes('catalog') || !l.auth), '读价目不带 Key')
})
test('报价和鱼令港一致：满足全部条件的线路里取最便宜的', async () => {
  const { video } = await readBook({ base: api.book }), one = video.get('film-one'), ask = { model: 'film-one', seconds: 5, res: '768p', ratio: '16:9' }
  assert.deepEqual(quote(one, ask), { fen: 90, ratio: '16:9' })
  assert.equal(quote(one, { ...ask, refs: 1 }).fen, 105, '要参考图时换到收参考图的线路')
  assert.equal(quote(one, { ...ask, ratio: '1:1' }).fen, 105)
  assert.equal(quote(one, { ...ask, seconds: 20 }).fen, 360)
  assert.equal(quote(one, { ...ask, seconds: 20, refs: 1 }), null)
  assert.equal(quote(one, { ...ask, res: '4k' }), null)
  assert.deepEqual(quote(video.get('film-words'), { seconds: 10, res: '默认', ratio: '16:9' }), { fen: 300, ratio: undefined }, '不分画幅的型号不带画幅')
  assert.equal(quote(video.get('film-bad'), { seconds: 5, res: '720p', ratio: '16:9', refs: 1 }), null, '首尾帧要成对的，只给一张不行')
  assert.equal(quote(video.get('film-bad'), { seconds: 5, res: '720p', ratio: '16:9', refs: 2 }).fen, 200)
  assert.deepEqual([range(one).min, range(one).max, range(one, 1).max, range(one).res], [4, 30, 15, ['480p', '768p', '1080p']])
  assert.equal(range(video.get('film-words'), 1), null)
})
test('文生图：一次请求，返回图片和实际花费', async () => {
  const out = await makeImage(cfg, { model: 'pic-one', prompt: '海', ratio: 'tall' })
  assert.equal(out.blob.type, 'image/webp')
  assert.equal(out.yuan, .01)
  assert.deepEqual(calls(), ['POST /images/generations'])
  assert.deepEqual(api.log[0].ask, { model: 'pic-one', prompt: '海', n: 1, size: '1024x1536' })
})
test('开放参考图以后走 edits，一张用 image，多张用 image[]', async () => {
  api.state.edits = true
  await makeImage(cfg, { model: 'pic-one', prompt: '改', refs: [photo()] })
  await makeImage(cfg, { model: 'pic-one', prompt: '改', refs: [photo(), photo()] })
  assert.deepEqual(calls(), ['POST /images/edits', 'POST /images/edits'])
  assert.equal(api.log[0].ask.image[0].type, 'image/webp')
  assert.equal(api.log[1].ask['image[]'].length, 2)
})
test('出错不自动重发，原因说得清', async () => {
  const cases = { 'pic-poor': /余额不够/, 'pic-refuse': /没有被接受/, 'pic-broken': /线路/, 'pic-junk': /不是图片/ }
  for (const [model, why] of Object.entries(cases)) {
    api.log.length = 0
    await assert.rejects(makeImage(cfg, { model, prompt: '海' }), e => why.test(e.message), model)
    assert.equal(api.log.length, 1, model + ' 只发一次')
  }
})
test('取消立刻停下；连不上时说清楚', async () => {
  api.slow(3000)
  const stop = new AbortController(), t = Date.now()
  setTimeout(() => stop.abort(), 80)
  await assert.rejects(makeImage(cfg, { model: 'pic-one', prompt: '海', signal: stop.signal }), e => e.kind === 'cancel')
  assert.ok(Date.now() - t < 1000)
  await assert.rejects(listModels({ base: 'http://127.0.0.1:9/v1', key: 'x' }), e => e.kind === 'network')
})
test('视频：带上报价和首尾帧，等待，取回', async () => {
  const seen = [], job = await startVideo(cfg, { ...film, request: 'request-0001', refs: [photo(), photo()] }), { ask } = api.log[0]
  assert.deepEqual([ask.seconds, ask.resolution, ask.ratio, ask.fen, ask.request], [5, '768p', '16:9', 105, 'request-0001'])
  assert.match(ask.first, /^data:image\/webp;base64,/)
  assert.match(ask.last, /^data:image\/webp;base64,/)
  const out = await waitVideo(cfg, job, { every: 5, onProgress: p => seen.push(p) })
  assert.equal(out.blob.type, 'video/mp4')
  assert.equal(out.yuan, 1.05)
  assert.ok(seen.some(s => /%/.test(s)))
})
test('同一个请求编号再交一次，还是那一条', async () => {
  const a = await startVideo(cfg, { ...film, request: 'request-0002' }), b = await startVideo(cfg, { ...film, request: 'request-0002' })
  assert.deepEqual(a, b)
})
test('价格变了会退回来，之后不再报那个价', async () => {
  const lines = (await readBook({ base: api.book })).video.get('film-moved'), ask = { model: 'film-moved', seconds: 5, res: '720p', ratio: '16:9' }
  assert.equal(quote(lines, ask).fen, 300)
  await assert.rejects(startVideo(cfg, { ...film, ...ask, fen: 300, request: 'request-0003' }), e => e.status === 409 && /没有扣费/.test(e.message))
  assert.equal(quote(lines, ask), null)
})
test('视频失败带上说明；换了 Key 说清楚；取消不再查询', async () => {
  const bad = await startVideo(cfg, { ...film, model: 'film-bad', request: 'request-0004' })
  await assert.rejects(waitVideo(cfg, bad, { every: 5 }), e => e.kind === 'final' && /审核/.test(e.detail))
  await assert.rejects(waitVideo(cfg, { id: 'task-999999' }, { every: 5 }), e => /另一把 Key/.test(e.message))
  const stuck = await startVideo(cfg, { ...film, model: 'film-stuck', request: 'request-0005' }), stop = new AbortController()
  setTimeout(() => stop.abort(), 60)
  await assert.rejects(waitVideo(cfg, stuck, { every: 10, signal: stop.signal }), e => e.kind === 'cancel')
  await new Promise(r => setTimeout(r, 60)) // 取消的瞬间可能有一次查询已经在路上，等它落地再数
  const n = api.log.length
  await new Promise(r => setTimeout(r, 60))
  assert.equal(api.log.length, n)
})
