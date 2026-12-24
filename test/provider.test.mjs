// 通用接口的单元测试，只连本机的假接口：npm test
import test, { after, before, beforeEach } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import mock from './mock-api.cjs'
import { listModels, makeImage, startVideo, tidyBase, waitVideo } from '../src/canvas/provider.mjs'

let api, cfg
before(async () => { api = await mock(); cfg = { base: api.base, key: api.key } })
beforeEach(() => { api.log.length = 0; api.slow(0) })
after(() => api.close())
globalThis.FileReader ??= class { readAsDataURL(b) { b.arrayBuffer().then(a => { this.result = `data:${b.type};base64,${Buffer.from(a).toString('base64')}`; this.onload() }) } }
const photo = () => new Blob([fs.readFileSync('static/canvas/blue.webp')], { type: 'image/webp' })
const calls = () => api.log.map(l => l.method + ' ' + l.at)

test('地址整理：补 https 和 /v1，去掉多粘的路径，不收明文和带密码的地址', () => {
  const same = { 'api.example.com': 'https://api.example.com/v1', ' https://api.example.com/ ': 'https://api.example.com/v1', 'https://api.example.com/v1/chat/completions': 'https://api.example.com/v1', 'https://x.example.com/api/v3/images/generations': 'https://x.example.com/api/v3', 'localhost:3000': 'http://localhost:3000/v1', 'http://192.168.1.8:8080/v1/': 'http://192.168.1.8:8080/v1', 'https://api.example.com/v1?key=1#x': 'https://api.example.com/v1' }
  for (const [raw, out] of Object.entries(same)) assert.equal(tidyBase(raw), out, raw)
  for (const raw of ['', 'http://api.example.com', 'javascript:alert(1)', 'https://a:b@example.com', '你好 世界', 'file:///c:/x', 'http://10.evil.com', 'http://127.0.0.1.evil.com']) assert.equal(tidyBase(raw), '', raw)
})
test('读模型列表；Key 错误时说清楚，且不把 Key 带进提示', async () => {
  assert.ok((await listModels(cfg)).includes('pic-image-1'))
  await assert.rejects(listModels({ ...cfg, key: 'wrong-key-999' }), e => e.status === 401 && e.message.includes('Key') && !e.detail.includes('wrong-key-999'))
})
test('文生图：一次请求，返回认得出类型的图片', async () => {
  const out = await makeImage(cfg, { model: 'pic-image-1', prompt: '海', ratio: 'wide' })
  assert.equal(out.type, 'image/webp')
  assert.deepEqual(calls(), ['POST /images/generations'])
  assert.deepEqual(api.log[0].ask, { model: 'pic-image-1', prompt: '海', n: 1, size: '1536x1024', response_format: 'b64_json' })
})
test('gpt-image 一类不发 response_format', async () => {
  await makeImage(cfg, { model: 'gpt-image-x', prompt: '海', ratio: 'tall' })
  assert.equal(api.log[0].ask.response_format, undefined)
  assert.equal(api.log[0].ask.size, '1024x1536')
})
test('带参考图走 edits，一张用 image，多张用 image[]', async () => {
  await makeImage(cfg, { model: 'pic-image-1', prompt: '改', refs: [photo()] })
  await makeImage(cfg, { model: 'pic-image-1', prompt: '改', refs: [photo(), photo()] })
  assert.deepEqual(calls(), ['POST /images/edits', 'POST /images/edits'])
  assert.equal(api.log[0].ask.image.length, 1)
  assert.equal(api.log[1].ask['image[]'].length, 2)
  assert.equal(api.log[0].ask.image[0].type, 'image/webp')
})
test('返回地址时去取文件，但不把 Key 带过去', async () => {
  assert.equal((await makeImage(cfg, { model: 'pic-image-url', prompt: '海' })).type, 'image/webp')
  assert.equal(api.log.at(-1).at, '/files/sunset.webp')
  assert.equal(api.log.at(-1).auth, '')
})
test('参数被拒时去掉那个参数再试', async () => {
  await makeImage(cfg, { model: 'pic-strict', prompt: '海', ratio: 'wide' })
  assert.deepEqual(api.log.map(l => [l.ask.size, l.ask.response_format]), [['1536x1024', 'b64_json'], ['1536x1024', undefined], ['1792x1024', undefined]])
})
test('只会对话出图的模型退到 chat', async () => {
  assert.equal((await makeImage(cfg, { model: 'pic-chat', prompt: '海', refs: [photo()] })).type, 'image/webp')
  assert.deepEqual(calls(), ['POST /images/edits', 'POST /chat/completions'])
  assert.match(api.log[1].ask.messages[0].content[1].image_url.url, /^data:image\/webp;base64,/)
})
test('出错不自动重发，原因说得清', async () => {
  const cases = { 'pic-poor': /余额|额度/, 'pic-refuse': /没有接受/, 'pic-broken': /502/, 'pic-html': /\/v1/, 'pic-junk': /不是图片/ }
  for (const [model, why] of Object.entries(cases)) {
    api.log.length = 0
    await assert.rejects(makeImage(cfg, { model, prompt: '海' }), e => why.test(e.message), model)
    assert.equal(api.log.length, 1, model + ' 只发一次')
  }
  await assert.rejects(makeImage(cfg, { model: 'pic-words', prompt: '海' }), e => e.kind === 'words' && /只回了文字/.test(e.message))
})
test('取消立刻停下', async () => {
  api.slow(3000)
  const stop = new AbortController(), t = Date.now()
  setTimeout(() => stop.abort(), 80)
  await assert.rejects(makeImage(cfg, { model: 'pic-image-1', prompt: '海', signal: stop.signal }), e => e.kind === 'cancel')
  assert.ok(Date.now() - t < 1000)
})
test('连不上时说明可能的原因', async () => {
  await assert.rejects(listModels({ base: 'http://127.0.0.1:9/v1', key: 'x' }), e => e.kind === 'network' && /网页/.test(e.detail))
})
test('视频：新旧两种接口都能提交、等待、取回', async () => {
  for (const [model, route] of [['film-video-1', '/videos'], ['old-video-1', '/video/generations']]) {
    api.log.length = 0
    const job = await startVideo(cfg, { model, prompt: '推近', ratio: 'tall', seconds: 5, ref: photo() }), seen = []
    assert.equal(job.route, route)
    assert.equal((await waitVideo(cfg, job, { every: 5, onProgress: p => seen.push(p) })).type, 'video/mp4')
    assert.ok(seen.some(s => /%/.test(s)), model + ' 有进度')
    assert.equal(api.log.filter(l => l.method === 'POST' && l.at === route).length, 1, model + ' 只提交一次')
  }
})
test('视频失败带上对方的说明；取消不再查询', async () => {
  const bad = await startVideo(cfg, { model: 'film-bad', prompt: '推近' })
  await assert.rejects(waitVideo(cfg, bad, { every: 5 }), e => e.kind === 'final' && /审核/.test(e.detail))
  const stuck = await startVideo(cfg, { model: 'film-stuck', prompt: '推近' }), stop = new AbortController()
  setTimeout(() => stop.abort(), 60)
  await assert.rejects(waitVideo(cfg, stuck, { every: 10, signal: stop.signal }), e => e.kind === 'cancel')
  const n = api.log.length
  await new Promise(r => setTimeout(r, 60))
  assert.equal(api.log.length, n)
})
