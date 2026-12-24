// 画布文件：YGB1 + 说明长度 + 说明(JSON) + 原始照片视频依次相接。读入时逐项校验，坏文件整份拒绝。
import { link, TONE_IDS } from './board.mjs'

const MAGIC = 'YGB1', SOURCES = ['./blue.webp', './sunset.webp', './sample.mp4'], KINDS = ['note', 'image', 'video']

export function pack({ title, nodes, edges }) {
  const parts = [], places = new Map()
  let at = 0
  // 同一张图被复制过多次，文件里只放一份
  const put = blob => {
    if (!places.has(blob)) {
      places.set(blob, { at, size: blob.size, type: blob.type })
      parts.push(blob)
      at += blob.size
    }
    return places.get(blob)
  }
  // 原件已经丢失的卡片没有内容可备份
  const list = nodes.filter(n => n.data.kind === 'note' || n.data.src || n.data.blob).map(({ id, position, data }) => {
    const { blob, thumb, ...rest } = data
    return { id, position, data: rest, ...(blob && { blob: put(blob) }), ...(thumb && { thumb: put(thumb) }) }
  })
  const head = new TextEncoder().encode(JSON.stringify({ title, nodes: list, edges: edges.map(({ source, target }) => ({ source, target })) }))
  const length = new Uint8Array(4)
  new DataView(length.buffer).setUint32(0, head.length)
  return new Blob([MAGIC, length, head, ...parts], { type: 'application/octet-stream' })
}

const text = (v, max) => typeof v === 'string' ? v.slice(0, max) : ''
const number = (v, low, high) => {
  if (!Number.isFinite(v)) throw new Error('number')
  return Math.min(high, Math.max(low, v))
}

export async function unpack(file) {
  const top = await file.slice(0, 8).arrayBuffer()
  if (top.byteLength < 8 || new TextDecoder().decode(top.slice(0, 4)) !== MAGIC) throw new Error('magic')
  const length = new DataView(top).getUint32(4), base = 8 + length
  if (base > file.size || length > 32e6) throw new Error('length')
  const raw = JSON.parse(await file.slice(8, base).text()), read = new Map()
  // 读进内存再存，原文件之后移走也不影响
  const cut = async (r, kind) => {
    if (!r || !kind.test(r.type) || !Number.isInteger(r.at) || !Number.isInteger(r.size) || r.at < 0 || r.size < 1 || base + r.at + r.size > file.size) throw new Error('blob')
    const key = r.at + ':' + r.size + r.type
    if (!read.has(key)) read.set(key, new Blob([await file.slice(base + r.at, base + r.at + r.size).arrayBuffer()], { type: r.type }))
    return read.get(key)
  }
  const ids = new Set(), nodes = []
  for (const n of raw.nodes) {
    const d = n.data, id = text(n.id, 80)
    if (!id || ids.has(id) || !KINDS.includes(d.kind)) throw new Error('node')
    ids.add(id)
    const data = { kind: d.kind, title: text(d.title, 60), w: number(d.w, 100, 1200), h: number(d.h, 30, 3000), sized: true }
    if (d.prompt) data.prompt = text(d.prompt, 4000)
    if (d.kind === 'note') {
      if (TONE_IDS.includes(d.tone)) data.tone = d.tone
    } else if (n.blob) {
      data.blob = await cut(n.blob, d.kind === 'video' ? /^video\// : /^image\//)
      if (n.thumb) data.thumb = await cut(n.thumb, /^image\//)
    } else if (SOURCES.includes(d.src)) {
      data.src = d.src
      if (d.kind === 'video') data.poster = './sample.jpg'
    } else throw new Error('source')
    nodes.push({ type: 'scene', id, position: { x: number(n.position.x, -1e6, 1e6), y: number(n.position.y, -1e6, 1e6) }, data })
  }
  const edges = new Map()
  for (const e of raw.edges) if (ids.has(e.source) && ids.has(e.target) && e.source !== e.target) edges.set(e.source + '>' + e.target, link(e.source, e.target))
  return { title: text(raw.title, 32) || '未命名画布', nodes, edges: [...edges.values()] }
}
