// 画布的数据形状和几何计算。这里不碰存储和界面，方便单独测试。

export const narrow = () => innerWidth < 700

// randomUUID 只在 https 和本机可用；用局域网地址在手机上预览时走后备写法
export const uid = () => crypto.randomUUID?.() ??
  [...crypto.getRandomValues(new Uint8Array(16))].map(b => b.toString(16).padStart(2, '0')).join('')

export const card = (id, x, y, data) => ({ type: 'scene', id, position: { x, y }, data })

export const TONES = [['', '黄色'], ['green', '青色'], ['pink', '粉色'], ['white', '白色']]
export const TONE_IDS = TONES.map(t => t[0]).filter(Boolean)

/* ---------- 示例 ---------- */

const text = {
  idea: '一只透明的海月水母，漂浮在深蓝色的海水里。细长的触须闪着微光，阳光从右上方斜斜照进来。',
  blue: '光从右上角落下来，海月慢慢往上浮。',
  video: '镜头缓慢推近，蓝紫色的水母一张一合，发光的浮游生物随水流经过镜头。',
  amber: '同一只水母，换成日落的颜色。珊瑚橙的光穿过伞盖。'
}
// 电脑从左往右，手机从上往下
const wide = { idea: [0, 96, 300, 190], blue: [380, 30, 560, 350], video: [1020, 0, 360, 203], amber: [1020, 300, 360, 225] }
const tall = { idea: [0, 0, 360, 150], blue: [0, 236, 360, 225], video: [0, 582, 172, 108], amber: [188, 582, 172, 108] }
const place = () => narrow() ? tall : wide

export function example() {
  const at = place()
  const make = (id, data) => card(id, at[id][0], at[id][1], { ...data, prompt: text[id], w: at[id][2], h: at[id][3], sample: true, sized: true })
  return {
    title: '海月漂流',
    nodes: [
      make('idea', { kind: 'note', title: '灵感便签' }),
      make('blue', { kind: 'image', title: '蓝潮', src: './blue.webp' }),
      make('video', { kind: 'video', title: '极夜漫游', src: './sample.mp4', poster: './sample.jpg' }),
      make('amber', { kind: 'image', title: '落日余晖', src: './sunset.webp' })
    ],
    edges: [['idea', 'blue'], ['blue', 'video'], ['blue', 'amber']].map(([source, target]) => link(source, target))
  }
}
export const link = (source, target) => ({ id: `e-${source}-${target}`, source, target })

/* ---------- 图片与视频 ---------- */

const THUMB = 960

async function shrink(img, w, h, type) {
  const k = THUMB / Math.max(w, h)
  const canvas = document.createElement('canvas')
  canvas.width = Math.round(w * k)
  canvas.height = Math.round(h * k)
  const ctx = canvas.getContext('2d')
  ctx.imageSmoothingQuality = 'high'
  ctx.drawImage(img, 0, 0, canvas.width, canvas.height)
  const make = (t, q) => new Promise(done => canvas.toBlob(done, t, q))
  const out = await make('image/webp', .85)
  // Safari 不会写 webp，会退回很大的 png；照片改用 jpeg
  return out?.type === 'image/webp' || type === 'image/png' ? out : make('image/jpeg', .85)
}

// 按原图比例定卡片大小，面积相近。大图另存一份缩小版给画布显示，看大图、放映和下载仍用原图。
export async function measure(blob) {
  const url = URL.createObjectURL(blob)
  try {
    if (blob.type.startsWith('video/')) {
      const v = document.createElement('video')
      v.preload = 'metadata'
      v.muted = true
      await new Promise((ok, no) => { v.onloadedmetadata = ok; v.onerror = no; setTimeout(no, 5000); v.src = url })
      const out = sized(v.videoWidth, v.videoHeight)
      v.removeAttribute('src')
      v.load()
      return out
    }
    const img = new Image()
    img.src = url
    await img.decode()
    const w = img.naturalWidth, h = img.naturalHeight, out = sized(w, h)
    if (Math.max(w, h) > 1300 && blob.type !== 'image/gif') {
      const small = await shrink(img, w, h, blob.type)
      if (small && small.size < blob.size) out.thumb = small
    }
    return out
  } catch {
    return null
  } finally {
    URL.revokeObjectURL(url)
  }
}
export function sized(w, h) {
  const r = Math.min(3, Math.max(.42, w && h ? w / h : 16 / 9)), cw = Math.round(Math.sqrt(132000 * r))
  return { w: cw, h: Math.round(cw / r), sized: true }
}

// 最早的画布没有记录原图比例，也没有缩小版，搬家时补上
const first = { idea: [0, 143], blue: [318, 88], video: [862, 0], amber: [862, 255] }
export function upgrade(nodes) {
  const at = place()
  return Promise.all(nodes.map(async n => {
    const d = n.data
    if (d.blob) {
      if (d.sized && (d.thumb || d.kind === 'video')) return n
      const m = await measure(d.blob)
      if (!m) return n
      return { ...n, data: d.sized ? { ...d, ...(m.thumb && { thumb: m.thumb }) } : { ...d, ...m } }
    }
    if (d.sized || !d.sample) return n
    const old = first[n.id], p = at[n.id]
    if (!old || !p) return n
    if (old[0] === n.position.x && old[1] === n.position.y) return card(n.id, p[0], p[1], { ...d, w: p[2], h: p[3], sized: true })
    return { ...n, data: { ...d, h: d.kind === 'note' ? d.h : Math.round(d.w / (d.kind === 'video' ? 16 / 9 : 1.6)), sized: true } }
  }))
}

/* ---------- 位置 ---------- */

export const size = n => ({
  w: n.measured?.width ?? n.data.w,
  h: n.measured?.height ?? n.data.h + (n.data.kind === 'note' ? 40 : 62)
})
export const rect = n => ({ x: n.position.x, y: n.position.y, ...size(n) })

export function bounds(nodes) {
  let l = Infinity, t = Infinity, r = -Infinity, b = -Infinity
  for (const n of nodes) {
    const a = rect(n)
    l = Math.min(l, a.x); t = Math.min(t, a.y); r = Math.max(r, a.x + a.w); b = Math.max(b, a.y + a.h)
  }
  return { x: l, y: t, w: r - l, h: b - t }
}

// 从想放的位置向外找一块不压住别的卡片的空地
export function freeSpot(nodes, cx, cy, w, h) {
  const gap = 28, taken = nodes.map(rect), ox = cx - w / 2, oy = cy - h / 2
  const hit = (x, y) => taken.some(a => x < a.x + a.w + gap && x + w + gap > a.x && y < a.y + a.h + gap && y + h + gap > a.y)
  for (let ring = 0; ring < 60; ring++) {
    for (let i = 0; i < (ring ? 16 : 1); i++) {
      const a = i / 16 * Math.PI * 2 + Math.PI / 2, x = ox + Math.cos(a) * ring * 50, y = oy + Math.sin(a) * ring * 50
      if (!hit(x, y)) return { x: Math.round(x), y: Math.round(y) }
    }
  }
  const b = bounds(nodes)
  return { x: b.x, y: b.y + b.h + 60 }
}
// 接在来源右边；那里有卡片就往下挪，读起来始终从左到右、从上到下
export function beside(nodes, from, w, h) {
  const gap = 28, x = from.x + from.w + 80, taken = nodes.map(rect).filter(a => x < a.x + a.w + gap && x + w + gap > a.x)
  let y = from.y + (from.h - h) / 2
  for (let hit; (hit = taken.find(a => y < a.y + a.h + gap && y + h + gap > a.y));) y = hit.y + hit.h + gap
  return { x: Math.round(x), y: Math.round(y) }
}
export function after(nodes) {
  if (!nodes.length) return { x: 0, y: 0 }
  const b = bounds(nodes)
  return narrow() ? { x: b.x, y: b.y + b.h + 60 } : { x: b.x + b.w + 80, y: b.y + 30 }
}

// 分镜顺序：先沿着连线走，同级的和没连线的按画布上的先后
export function order(nodes, edges) {
  if (!nodes.length) return []
  const b = bounds(nodes), [main, cross] = b.w > b.h ? ['x', 'y'] : ['y', 'x']
  const placed = [...nodes].sort((m, n) => m.position[main] - n.position[main] || m.position[cross] - n.position[cross])
  const rank = new Map(placed.map((n, i) => [n.id, i])), next = new Map(), into = new Set()
  for (const { source, target } of edges) {
    if (!rank.has(source) || !rank.has(target)) continue
    if (!next.has(source)) next.set(source, [])
    next.get(source).push(target)
    into.add(target)
  }
  for (const list of next.values()) list.sort((m, n) => rank.get(m) - rank.get(n))
  const out = [], seen = new Set()
  const walk = start => {
    const queue = [start]
    for (let i = 0; i < queue.length; i++) {
      const n = queue[i]
      if (seen.has(n.id)) continue
      seen.add(n.id)
      out.push(n)
      for (const id of next.get(n.id) ?? []) queue.push(placed[rank.get(id)])
    }
  }
  placed.filter(n => next.has(n.id) && !into.has(n.id)).forEach(walk)
  placed.forEach(walk)
  return out
}

// 分镜居中对齐；手机上的网格固定两列
export function tidy(nodes, mode, to) {
  if (mode === 'grid') {
    if (!narrow()) return to
    const b = bounds(nodes), out = new Map(), y = [b.y, b.y]
    const left = Math.max(...nodes.filter((_, i) => i % 2 === 0).map(n => size(n).w))
    nodes.forEach((n, i) => {
      const c = i % 2
      out.set(n.id, { x: c ? b.x + left + 32 : b.x, y: y[c] })
      y[c] += size(n).h + 48
    })
    return out
  }
  const side = mode === 'row' ? 'h' : 'w', axis = mode === 'row' ? 'y' : 'x'
  const sizes = new Map(nodes.map(n => [n.id, size(n)[side]])), most = Math.max(...sizes.values())
  return new Map([...to].map(([id, p]) => [id, { ...p, [axis]: p[axis] + (most - sizes.get(id)) / 2 }]))
}

// 把卡片放进视野，底部留出工具条的位置
export function view(nodes, w, h, mode = 'all') {
  const b = bounds(nodes), small = w < 700
  const side = small ? 16 : 56, top = small ? 20 : 36, bottom = small ? 28 : innerHeight <= 500 ? 20 : 112
  const zx = (w - side * 2) / b.w, zy = (h - top - bottom) / b.h
  const zoom = Math.max(.08, Math.min(1.1, mode === 'width' ? zx : Math.min(zx, zy)))
  return {
    zoom,
    x: (w - b.w * zoom) / 2 - b.x * zoom,
    y: mode === 'width' ? top - b.y * zoom : top + (h - top - bottom - b.h * zoom) / 2 - b.y * zoom
  }
}

// 复制一组卡片：换新编号，保留组内连线
export function clone(nodes, edges, dx, dy) {
  const ids = new Map(nodes.map(n => [n.id, uid()]))
  return {
    nodes: nodes.map(n => ({ ...card(ids.get(n.id), n.position.x + dx, n.position.y + dy, n.data), selected: true })),
    edges: edges.filter(e => ids.has(e.source) && ids.has(e.target)).map(e => link(ids.get(e.source), ids.get(e.target)))
  }
}

/* ---------- 吸附与连线 ---------- */

// 拖动时与附近卡片的边、中线对齐。返回吸附后的偏移和要画的参考线。
export function snap(box, others, gap) {
  const best = { x: null, y: null }
  for (const o of others) {
    for (const [axis, len] of [['x', 'w'], ['y', 'h']]) {
      for (const from of [0, .5, 1]) for (const to of [0, .5, 1]) {
        // 边只和边对齐，中线只和中线对齐，否则参考线太多反而看不懂
        if ((from === .5) !== (to === .5)) continue
        const at = o[axis] + o[len] * to, d = at - (box[axis] + box[len] * from)
        if (Math.abs(d) <= gap && (!best[axis] || Math.abs(d) < Math.abs(best[axis].d))) best[axis] = { d, at, o }
      }
    }
  }
  const dx = best.x?.d ?? 0, dy = best.y?.d ?? 0, lines = []
  const moved = { ...box, x: box.x + dx, y: box.y + dy }
  if (best.x) {
    const { at, o } = best.x, y = Math.min(moved.y, o.y)
    lines.push({ axis: 'x', x: at, y, length: Math.max(moved.y + moved.h, o.y + o.h) - y })
  }
  if (best.y) {
    const { at, o } = best.y, x = Math.min(moved.x, o.x)
    lines.push({ axis: 'y', x, y: at, length: Math.max(moved.x + moved.w, o.x + o.w) - x })
  }
  return { dx, dy, lines }
}

// 连线从两张卡片相对的那一侧出发，怎么摆都不会绕圈
export function ends(a, b) {
  const mid = r => ({ x: r.x + r.w / 2, y: r.y + r.h / 2 }), ca = mid(a), cb = mid(b)
  const gapX = Math.max(b.x - a.x - a.w, a.x - b.x - b.w), gapY = Math.max(b.y - a.y - a.h, a.y - b.y - b.h)
  if (gapX >= gapY) {
    const right = cb.x >= ca.x
    return [
      { x: right ? a.x + a.w : a.x, y: ca.y, side: right ? 'right' : 'left' },
      { x: right ? b.x : b.x + b.w, y: cb.y, side: right ? 'left' : 'right' }
    ]
  }
  const down = cb.y >= ca.y
  return [
    { x: ca.x, y: down ? a.y + a.h : a.y, side: down ? 'bottom' : 'top' },
    { x: cb.x, y: down ? b.y : b.y + b.h, side: down ? 'top' : 'bottom' }
  ]
}
