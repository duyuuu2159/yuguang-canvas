// 本机存储。一个 IndexedDB 仓库，几类键：
//   index        画布清单 { active, boards: [{ id, title, updated, count }] }
//   board:<id>   画布内容，照片只记编号，每次保存很小
//   asset:<id>   照片视频原件和缩小版，只写一次
//   cover:<id>   画布列表里的封面
//   gone:<id>    刚删掉的画布，留十分钟给撤销用
//   current      旧版的单张画布，第一次打开时搬成 board，再删掉
import { createStore, get, del } from 'idb-keyval'
import { after, card, example, measure, sized, uid, upgrade } from './board.mjs'

// 线上早先那一版用的是另一个仓库，只有一张画布
const ELDER = 'yg-studio-v1'
const BOARD = 'board:', ASSET = 'asset:', COVER = 'cover:', GONE = 'gone:', INDEX = 'index', LEGACY = 'current'
const db = createStore('yg-r151-studio-v1', 'boards')
const range = prefix => IDBKeyRange.bound(prefix, prefix + '\uffff')

// 一次事务做完一件事：要么全部写入，要么完全不变
const run = (mode, work) => db(mode, store => new Promise((ok, no) => {
  const tx = store.transaction
  const req = r => new Promise((yes, fail) => { r.onsuccess = () => yes(r.result); r.onerror = () => fail(r.error) })
  let out
  tx.oncomplete = () => ok(out)
  tx.onabort = () => no(tx.error || new Error('aborted'))
  work(store, req).then(v => { out = v }, e => { no(e); try { tx.abort() } catch { /* 已经结束 */ } })
}))

// 同一个 Blob 始终对应同一个编号，复制卡片不会多存一份
const keys = new WeakMap()
const keyOf = blob => {
  if (!keys.has(blob)) keys.set(blob, uid())
  return keys.get(blob)
}

function flatten(nodes) {
  const assets = new Map()
  const list = nodes.map(({ id, position, data }) => {
    const { blob, thumb, ...rest } = data
    if (!blob) return { id, position, data: rest }
    const asset = keyOf(blob)
    assets.set(asset, thumb ? { blob, thumb } : { blob })
    return { id, position, data: { ...rest, asset } }
  })
  return { list, assets }
}
const slim = edges => edges.map(({ id, source, target }) => ({ id, source, target }))
const entry = r => ({ id: r.id, title: r.title, updated: r.updated, count: r.nodes.length })

async function write(store, req, record, assets) {
  const [have, index] = await Promise.all([req(store.getAllKeys(range(ASSET))), req(store.get(INDEX))])
  const known = new Set(have)
  for (const [key, value] of assets) if (!known.has(ASSET + key)) store.put(value, ASSET + key)
  store.put(record, BOARD + record.id)
  const boards = index?.boards ?? [], at = boards.findIndex(b => b.id === record.id)
  if (at < 0) boards.unshift(entry(record))
  else boards[at] = entry(record)
  store.put({ active: record.id, boards }, INDEX)
}

// Safari 无痕浏览不肯存 Blob，这时改存字节
const bytes = async blob => blob && { data: await blob.arrayBuffer(), type: blob.type }
const revive = v => !v || v instanceof Blob ? v : new Blob([v.data], { type: v.type })
let asBytes = false

/** 保存。rev 对不上说明另一个窗口改过，返回 conflict，由界面另存一份。 */
export async function saveBoard(board) {
  try {
    return await save(board)
  } catch (error) {
    // 存满了就先清掉已删除的内容，再试一次
    if (error.name !== 'QuotaExceededError' || !await sweep(true).catch(() => 0)) throw error
    return save(board)
  }
}
async function save({ id, title, nodes, edges, rev }) {
  const { list, assets } = flatten(nodes)
  const attempt = files => run('readwrite', async (store, req) => {
    const old = await req(store.get(BOARD + id))
    if (old && old.rev !== rev) return { conflict: true }
    const record = { id, title, nodes: list, edges: slim(edges), rev: (rev || 0) + 1, updated: Date.now() }
    await write(store, req, record, files)
    return { rev: record.rev }
  })
  if (!asBytes) {
    try {
      return await attempt(assets)
    } catch (error) {
      if (!assets.size || error.name === 'QuotaExceededError') throw error
    }
  }
  const files = new Map()
  for (const [key, { blob, thumb }] of assets) files.set(key, { blob: await bytes(blob), thumb: await bytes(thumb) })
  const done = await attempt(files)
  asBytes = true
  return done
}

export async function createBoard({ title, nodes = [], edges = [] }) {
  const id = uid(), { rev } = await saveBoard({ id, title, nodes, edges, rev: 0 })
  return { id, title, nodes, edges, rev }
}

export async function readBoard(id) {
  const found = await run('readonly', async (store, req) => {
    const record = await req(store.get(BOARD + id))
    if (!record) return null
    const wanted = [...new Set(record.nodes.map(n => n.data.asset).filter(Boolean))]
    const files = await Promise.all(wanted.map(k => req(store.get(ASSET + k))))
    return { record, assets: new Map(wanted.map((k, i) => [k, files[i]])) }
  })
  if (!found) return null
  const { record, assets } = found
  for (const [key, value] of assets) {
    if (!value) continue
    const blob = revive(value.blob), thumb = revive(value.thumb)
    keys.set(blob, key)
    assets.set(key, thumb ? { blob, thumb } : { blob })
  }
  const nodes = record.nodes.map(({ id, position, data }) => {
    const { asset, ...rest } = data, file = assets.get(asset)
    // 原件丢失时保留编号，不把卡片一起抹掉
    return card(id, position.x, position.y, file ? { ...rest, ...file } : data)
  })
  return { id, title: record.title, nodes, edges: record.edges, rev: record.rev }
}
export const revOf = id => run('readonly', async (store, req) => (await req(store.get(BOARD + id)))?.rev)

export const listBoards = () => run('readonly', async (store, req) => {
  const { boards = [] } = await req(store.get(INDEX)) ?? {}
  const covers = await Promise.all(boards.map(b => req(store.get(COVER + b.id))))
  return boards.map((b, i) => ({ ...b, cover: revive(covers[i]) })).sort((a, b) => b.updated - a.updated)
})
export async function setCover(id, blob) {
  const attempt = value => run('readwrite', async (store, req) => {
    if (await req(store.getKey(BOARD + id))) store.put(value, COVER + id)
  })
  await attempt(blob).catch(async () => attempt(await bytes(blob)))
}
export const renameBoard = (id, title) => run('readwrite', async (store, req) => {
  const [record, index] = await Promise.all([req(store.get(BOARD + id)), req(store.get(INDEX))])
  if (!record) return
  store.put({ ...record, title, rev: record.rev + 1 }, BOARD + id)
  store.put({ ...index, boards: index.boards.map(b => b.id === id ? { ...b, title } : b) }, INDEX)
})
export const copyBoard = id => run('readwrite', async (store, req) => {
  const [record, index, cover] = await Promise.all([req(store.get(BOARD + id)), req(store.get(INDEX)), req(store.get(COVER + id))])
  if (!record) return
  const next = { ...record, id: uid(), title: record.title.slice(0, 29) + ' 副本', rev: 1, updated: Date.now() }
  store.put(next, BOARD + next.id)
  if (cover) store.put(cover, COVER + next.id)
  store.put({ ...index, boards: [entry(next), ...index.boards] }, INDEX)
})
/** 删除只是移到 gone:<id>，照片原件也先留着，restoreBoard 可以完整找回 */
export const deleteBoard = id => run('readwrite', async (store, req) => {
  const [record, index, cover] = await Promise.all([req(store.get(BOARD + id)), req(store.get(INDEX)), req(store.get(COVER + id))])
  if (record) store.put({ record, cover, at: Date.now() }, GONE + id)
  store.delete(BOARD + id)
  store.delete(COVER + id)
  const boards = index.boards.filter(b => b.id !== id)
  store.put({ active: index.active === id ? boards[0]?.id : index.active, boards }, INDEX)
})
export const restoreBoard = id => run('readwrite', async (store, req) => {
  const [gone, index] = await Promise.all([req(store.get(GONE + id)), req(store.get(INDEX))])
  if (!gone) return false
  store.put(gone.record, BOARD + id)
  if (gone.cover) store.put(gone.cover, COVER + id)
  store.delete(GONE + id)
  store.put({ ...index, boards: [entry(gone.record), ...index.boards] }, INDEX)
  return true
})

/** 清掉删了超过十分钟的画布，以及没有任何画布在用的照片原件。空间不够时 now 传 true，立刻全清。 */
export const sweep = (now = false) => run('readwrite', async (store, req) => {
  const [boards, gone, files] = await Promise.all([req(store.getAll(range(BOARD))), req(store.getAll(range(GONE))), req(store.getAllKeys(range(ASSET)))])
  const old = gone.filter(g => now || Date.now() - g.at > 600e3)
  const alive = [...boards, ...gone.filter(g => !old.includes(g)).map(g => g.record)]
  const used = new Set(alive.flatMap(b => b.nodes.map(n => ASSET + n.data.asset)))
  const loose = [...old.map(g => GONE + g.record.id), ...files.filter(k => !used.has(k))]
  loose.forEach(k => store.delete(k))
  return loose.length
})

/** still：真正写入前再看一眼要不要搬，两个窗口同时打开时只搬一次 */
async function migrate(old, still) {
  const nodes = await upgrade(old.nodes)
  const edges = old.edges ?? old.nodes.filter(n => n.data.parent).map(n => ({ id: `e-${n.data.parent}-${n.id}`, source: n.data.parent, target: n.id }))
  const { list, assets } = flatten(nodes), id = uid()
  await run('readwrite', async (store, req) => {
    if (!await still(store, req)) return
    await write(store, req, { id, title: old.title || '未命名画布', nodes: list, edges: slim(edges), rev: 1, updated: Date.now() }, assets)
    store.delete(LEGACY)
  })
}

async function takeTide(board) {
  const store = createStore('dy-r151-tide', 'frames')
  const blob = await get('latest', store).catch(() => null)
  if (!(blob instanceof Blob) || blob.type !== 'image/jpeg') return { ...board, alert: '没有读到定格画面，请在暗房保存图片后再导入' }
  const shape = await measure(blob) || sized(), p = after(board.nodes), id = uid()
  const nodes = [...board.nodes, card(id, p.x, p.y, { ...shape, kind: 'image', title: '潮汐暗房 · 定格', blob })]
  const { rev } = await saveBoard({ ...board, nodes })
  await del('latest', store).catch(() => {})
  return { ...board, nodes, rev, focus: id }
}

// 只读不删，万一搬得不对，原来那份还在
async function readElder() {
  try {
    if (indexedDB.databases && !(await indexedDB.databases()).some(d => d.name === ELDER)) return null
    const old = await get('current', createStore(ELDER, 'boards'))
    return Array.isArray(old?.nodes) && old.nodes.length ? old : null
  } catch {
    return null
  }
}

/** 打开应用：先看这个窗口上次开的画布，再看全局最近一张，都没有就放示例 */
export async function boot(preferred) {
  const { index, legacy } = await run('readonly', async (store, req) => ({ index: await req(store.get(INDEX)), legacy: await req(store.get(LEGACY)) }))
  const elder = !legacy && !index && await readElder()
  if (legacy) await migrate(legacy, (store, req) => req(store.getKey(LEGACY)))
  if (elder) await migrate(elder, async (store, req) => !await req(store.getKey(INDEX)))
  if (legacy || elder) preferred = null
  const list = legacy || elder ? await run('readonly', (store, req) => req(store.get(INDEX))) : index
  let board = null
  for (const id of [preferred, list?.active, ...(list?.boards ?? []).map(b => b.id)]) {
    if (id && (board = await readBoard(id))) break
  }
  board ??= await createBoard(example())
  if (new URLSearchParams(location.search).get('tide') !== '1') return board
  try {
    return await takeTide(board)
  } catch {
    return { ...board, alert: '浏览器存储不足，定格没能放进来' }
  } finally {
    history.replaceState(null, '', location.pathname)
  }
}
