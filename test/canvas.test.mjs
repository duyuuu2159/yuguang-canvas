// 纯逻辑测试：npm test
import test from 'node:test'
import assert from 'node:assert/strict'
import { beside, bounds, card, clone, ends, freeSpot, link, order, snap, tidy } from '../src/canvas/board.mjs'
import { pack, unpack } from '../src/canvas/backup.mjs'
import { createSaver } from '../src/canvas/saver.mjs'

globalThis.innerWidth = 1280
globalThis.innerHeight = 800
const note = (id, x, y, w = 200, h = 60) => card(id, x, y, { kind: 'note', title: '便签', prompt: id, w, h })
const ids = list => list.map(n => n.id).join('')

test('分镜顺序先沿连线，再按位置', () => {
  const list = [note('a', 0, 0), note('b', 300, 0), note('c', 600, 0), note('d', 900, 0)]
  assert.equal(ids(order(list, [])), 'abcd')
  assert.equal(ids(order(list, [link('a', 'c'), link('c', 'b')])), 'acbd')
  assert.equal(ids(order(list, [link('c', 'a')])), 'cabd')
})
test('连成圈或指向不存在的卡片时不会卡死、不丢卡片', () => {
  const list = [note('a', 0, 0), note('b', 300, 0), note('c', 600, 0)]
  assert.equal(order(list, [link('a', 'b'), link('b', 'c'), link('c', 'a'), link('x', 'a')]).length, 3)
  assert.deepEqual(order([], []), [])
})
test('一千张卡片排序在 50 毫秒内', () => {
  const list = Array.from({ length: 1000 }, (_, i) => note('n' + i, i % 40 * 300, Math.floor(i / 40) * 200))
  const edges = list.slice(1).map((n, i) => link(list[i].id, n.id)), start = performance.now()
  assert.equal(order(list, edges).length, 1000)
  assert.ok(performance.now() - start < 50)
})
test('新卡片不压住已有卡片', () => {
  const list = Array.from({ length: 30 }, (_, i) => note('n' + i, i % 6 * 240, Math.floor(i / 6) * 140))
  const p = freeSpot(list, 600, 300, 200, 100)
  for (const n of list) assert.ok(p.x >= n.position.x + 200 || p.x + 200 <= n.position.x || p.y >= n.position.y + 100 || p.y + 100 <= n.position.y)
})
test('生成的卡片接在来源右边，被占了就往下', () => {
  const from = { x: 0, y: 100, w: 300, h: 200 }
  assert.deepEqual(beside([], from, 400, 200), { x: 380, y: 100 })
  const list = [note('a', 400, 0, 300, 400), note('b', 380, 460, 100, 60), note('c', 900, 0, 100, 900)]
  assert.deepEqual(beside(list, from, 400, 200), { x: 380, y: 588 })
})
test('横排居中对齐', () => {
  const list = [note('a', 0, 0, 200, 60), note('b', 300, 0, 200, 160)]
  const to = tidy(list, 'row', new Map([['a', { x: 0, y: 0 }], ['b', { x: 300, y: 0 }]]))
  assert.equal(to.get('a').y, 50)
  assert.equal(to.get('b').y, 0)
})
test('吸附：边对边、中线对中线，超出距离不动', () => {
  const o = { x: 100, y: 0, w: 200, h: 100 }
  const near = snap({ x: 104, y: 300, w: 80, h: 50 }, [o], 6)
  assert.equal(near.dx, -4)
  assert.equal(near.lines[0].x, 100)
  assert.equal(snap({ x: 163, y: 300, w: 80, h: 50 }, [o], 6).dx, -3)
  assert.deepEqual(snap({ x: 120, y: 300, w: 80, h: 50 }, [o], 6), { dx: 0, dy: 0, lines: [] })
})
test('连线从相对的一侧出发', () => {
  const a = { x: 0, y: 0, w: 100, h: 100 }
  assert.deepEqual(ends(a, { x: 300, y: 0, w: 100, h: 100 }).map(p => p.side), ['right', 'left'])
  assert.deepEqual(ends(a, { x: -300, y: 0, w: 100, h: 100 }).map(p => p.side), ['left', 'right'])
  assert.deepEqual(ends(a, { x: 20, y: 300, w: 100, h: 100 }).map(p => p.side), ['bottom', 'top'])
})
test('复制一组：编号全换，只保留组内连线', () => {
  const out = clone([note('a', 0, 0), note('b', 300, 0)], [link('a', 'b'), link('b', 'c')], 10, 20)
  assert.equal(out.edges.length, 1)
  assert.deepEqual(out.edges[0], link(out.nodes[0].id, out.nodes[1].id))
  assert.ok(!out.nodes.some(n => 'ab'.includes(n.id)))
  assert.equal(bounds(out.nodes).x, 10)
})

const photo = new Blob([new Uint8Array(5000).fill(7)], { type: 'image/png' })
const sample = () => ({
  title: '测试', edges: [link('a', 'p')],
  nodes: [
    { ...note('a', 0, 0), data: { kind: 'note', title: '便签', prompt: '第一个镜头', tone: 'pink', w: 200, h: 60 } },
    card('p', 300, 0, { kind: 'image', title: '照片', prompt: '说明', w: 200, h: 100, blob: photo }),
    card('q', 600, 0, { kind: 'image', title: '同一张', w: 200, h: 100, blob: photo })
  ]
})
test('备份读回一致，同一张图只存一份', async () => {
  const file = pack(sample()), back = await unpack(file)
  assert.ok(file.size < 7000)
  assert.deepEqual(back.nodes.map(n => [n.id, n.data.kind, n.data.title, n.data.prompt, n.data.tone]), [['a', 'note', '便签', '第一个镜头', 'pink'], ['p', 'image', '照片', '说明', undefined], ['q', 'image', '同一张', undefined, undefined]])
  assert.equal(back.nodes[1].data.blob, back.nodes[2].data.blob)
  assert.deepEqual(new Uint8Array(await back.nodes[1].data.blob.arrayBuffer()), new Uint8Array(5000).fill(7))
  assert.deepEqual(back.edges, [link('a', 'p')])
})
test('坏文件和恶意内容整份拒绝', async () => {
  const forge = head => {
    const h = new TextEncoder().encode(JSON.stringify(head)), len = new Uint8Array(4)
    new DataView(len.buffer).setUint32(0, h.length)
    return new Blob(['YGB1', len, h])
  }
  const n = data => ({ title: 'x', edges: [], nodes: [{ id: 'a', position: { x: 0, y: 0 }, data: { title: 't', w: 200, h: 100, ...data } }] })
  await assert.rejects(unpack(new Blob(['hello'])))
  await assert.rejects(unpack(pack(sample()).slice(0, 3000)))
  await assert.rejects(unpack(forge(n({ kind: 'image', src: 'https://example.com/x.png' }))))
  await assert.rejects(unpack(forge(n({ kind: 'script' }))))
  await assert.rejects(unpack(forge(n({ kind: 'note', w: null }))))
  assert.equal((await unpack(forge(n({ kind: 'note', prompt: 'ok', tone: 'evil' })))).nodes[0].data.tone, undefined)
})

const board = (title, nodes = []) => ({ id: 'b', title, nodes, edges: [] })
test('保存：不重复写、不并发写、写时又改会接着写', async () => {
  const log = [], states = []
  let active = 0
  const saver = createSaver({
    wait: 5, onState: s => states.push(s),
    write: async s => { assert.equal(++active, 1); await new Promise(r => setTimeout(r, 20)); active--; log.push(s.title) }
  })
  saver.reset(board('一'))
  saver.update(board('一'))
  assert.equal(await saver.flush(), true)
  assert.deepEqual(log, [])
  saver.update(board('二'))
  const first = saver.flush()
  saver.update(board('三'))
  await Promise.all([first, saver.flush()])
  assert.deepEqual(log, ['二', '三'])
  assert.equal(saver.dirty(), false)
  assert.equal(states.at(-1), 'saved')
})
test('保存失败会报告，之后可以重试', async () => {
  let fail = true
  const states = [], saver = createSaver({ onState: s => states.push(s), write: async () => { if (fail) throw new Error('full') } })
  saver.reset(board('一'))
  saver.update(board('二'))
  assert.equal(await saver.flush(), false)
  assert.equal(states.at(-1), 'failed')
  assert.equal(saver.dirty(), true)
  fail = false
  assert.equal(await saver.flush(), true)
  assert.equal(states.at(-1), 'saved')
})
