// 分镜长图和画布封面，全程在本机绘制
import blue from './sheet-blue.webp'
import sunset from './sheet-sunset.webp'
import night from './sheet-night.webp'
import { bounds, rect } from './board.mjs'

// 双击打开的本地页面不能把示例图读回来，所以内置一份小图
const own = { './blue.webp': blue, './sunset.webp': sunset, './sample.mp4': night }
const PAPER = '#f3f2ea', INK = '#182f32', SOFT = '#516363', THREAD = '#df6039', DARK = '#0c2030'
const NOTE_FILL = { '': '#f5e7b8', green: '#d3e6dc', pink: '#f6d9cd', white: '#fffefa' }
const SANS = '"PingFang SC","Microsoft YaHei UI","Microsoft YaHei","Noto Sans CJK SC",sans-serif'

const W = 1080, PAD = 56, INNER = W - PAD * 2, MAT = 16, CAP = 76, GAP = 64, TALL = 1280
const NOTE = '400 34px ' + SANS, LINE = 60, DESC = '400 28px ' + SANS, DESC_LINE = 46

async function picture(src) {
  const img = new Image()
  img.src = src
  await img.decode()
  return { el: img, w: img.naturalWidth, h: img.naturalHeight }
}
async function still(url) {
  const v = document.createElement('video')
  v.muted = true
  v.playsInline = true
  v.preload = 'auto'
  await new Promise((ok, no) => { v.onloadeddata = ok; v.onerror = no; setTimeout(no, 6000); v.src = url })
  await new Promise(ok => { v.onseeked = ok; setTimeout(ok, 1500); v.currentTime = Math.min(.1, (v.duration || 1) / 2) })
  const c = document.createElement('canvas'), k = Math.min(1, 1280 / v.videoWidth)
  c.width = v.videoWidth * k
  c.height = v.videoHeight * k
  c.getContext('2d').drawImage(v, 0, 0, c.width, c.height)
  v.removeAttribute('src')
  v.load()
  return { el: c, w: c.width, h: c.height }
}
async function load(d) {
  if (own[d.src]) return picture(own[d.src])
  const blob = d.thumb || d.blob
  if (!blob) return null
  const url = URL.createObjectURL(blob)
  try {
    return await (d.kind === 'video' ? still(url) : picture(url))
  } catch {
    return null
  } finally {
    URL.revokeObjectURL(url)
  }
}

const SEND = 1536
/** 生成时发出去的参考图：超过 most 字节的先缩小，视频取一帧。读不出来时返回 null */
export async function snapshot(d, most = 3e6) {
  const { blob } = d
  if (blob && blob.size < most && /^image\/(png|jpeg|webp)$/.test(blob.type) && !d.thumb) return blob
  const pic = await load({ ...d, thumb: null })
  if (!pic) return null
  const c = document.createElement('canvas'), k = Math.min(1, SEND / Math.max(pic.w, pic.h))
  c.width = Math.round(pic.w * k)
  c.height = Math.round(pic.h * k)
  const ctx = c.getContext('2d')
  ctx.imageSmoothingQuality = 'high'
  ctx.fillStyle = '#fff'
  ctx.fillRect(0, 0, c.width, c.height)
  ctx.drawImage(pic.el, 0, 0, c.width, c.height)
  return new Promise(done => c.toBlob(done, 'image/jpeg', .92))
}

const CLOSING = /^[，。、！？；：”’）》,.!?;:)]$/
export function wrap(ctx, text, width) {
  const out = []
  for (const para of text.split('\n')) {
    let line = ''
    for (const part of para.match(/[\w'’-]+|\s|./gu) || ['']) {
      // 句末标点不放到行首
      if (line && ctx.measureText(line + part).width > width && !CLOSING.test(part)) {
        out.push(line)
        line = part.trim()
      } else line += part
      while (ctx.measureText(line).width > width * 1.08) {
        let k = line.length - 1
        while (k > 1 && ctx.measureText(line.slice(0, k)).width > width) k--
        out.push(line.slice(0, k))
        line = line.slice(k)
      }
    }
    out.push(line)
  }
  return out
}
function short(ctx, text, width) {
  if (ctx.measureText(text).width <= width) return text
  const t = [...text]
  while (t.length && ctx.measureText(t.join('') + '…').width > width) t.pop()
  return t.join('') + '…'
}

export async function makeSheet(title, nodes, edges) {
  const canvas = document.createElement('canvas'), rows = [], links = new Set(edges.map(e => e.source + '>' + e.target))
  let ctx = canvas.getContext('2d'), y = PAD + 150
  for (const [i, n] of nodes.entries()) {
    const d = n.data, row = { d, y, linked: i > 0 && links.has(nodes[i - 1].id + '>' + n.id) }
    if (d.kind === 'note') {
      ctx.font = NOTE
      row.lines = wrap(ctx, d.prompt || '', INNER - 96)
      row.w = INNER
      row.h = row.lines.length * LINE + 88
    } else {
      row.pic = await load(d)
      const r = row.pic ? row.pic.w / row.pic.h : 16 / 9
      let w = INNER - MAT * 2, h = w / r
      if (h > TALL) { h = TALL; w = h * r }
      row.pw = Math.round(w)
      row.ph = Math.round(h)
      row.w = row.pw + MAT * 2
      ctx.font = DESC
      row.desc = d.prompt ? wrap(ctx, d.prompt, row.pw - 12) : []
      row.h = row.ph + MAT + CAP + (row.desc.length ? row.desc.length * DESC_LINE + 14 : 0)
    }
    row.x = Math.round((W - row.w) / 2)
    rows.push(row)
    y += row.h + GAP
  }
  const H = y - GAP + PAD
  // 手机浏览器的画布有上限，太长时整体缩小
  const k = Math.min(1, 16000 / H, Math.sqrt(16e6 / (W * H)))
  canvas.width = Math.round(W * k)
  canvas.height = Math.round(H * k)
  ctx = canvas.getContext('2d')
  ctx.scale(k, k)
  ctx.imageSmoothingQuality = 'high'
  ctx.fillStyle = PAPER
  ctx.fillRect(0, 0, W, H + 2)
  ctx.textBaseline = 'middle'
  const put = (text, x, at, font, color) => { ctx.font = font; ctx.fillStyle = color; ctx.fillText(text, x, at) }
  ctx.font = '600 52px ' + SANS
  put(short(ctx, title, INNER), PAD, PAD + 40, '600 52px ' + SANS, INK)
  put(`共 ${nodes.length} 个分镜`, PAD, PAD + 100, DESC, SOFT)

  rows.forEach((r, i) => {
    if (r.linked) {
      ctx.fillStyle = THREAD
      ctx.fillRect(W / 2 - 2, r.y - GAP, 4, GAP)
    }
    ctx.save()
    ctx.shadowColor = 'rgba(24,47,50,.16)'
    ctx.shadowBlur = 22 * k
    ctx.shadowOffsetY = 8 * k
    ctx.fillStyle = r.lines ? NOTE_FILL[r.d.tone || ''] : '#fffefa'
    ctx.fillRect(r.x, r.y, r.w, r.h)
    ctx.restore()
    const caption = r.y + MAT + (r.ph || 0) + CAP / 2
    if (r.lines) r.lines.forEach((t, j) => put(t, r.x + 48, r.y + 44 + LINE * (j + .5), NOTE, INK))
    else {
      ctx.fillStyle = DARK
      ctx.fillRect(r.x + MAT, r.y + MAT, r.pw, r.ph)
      if (r.pic) ctx.drawImage(r.pic.el, r.x + MAT, r.y + MAT, r.pw, r.ph)
      ctx.font = '500 32px ' + SANS
      put(short(ctx, r.d.title || '', r.pw - 80), r.x + MAT + 6, caption, '500 32px ' + SANS, INK)
      r.desc.forEach((t, j) => put(t, r.x + MAT + 6, caption + CAP / 2 + DESC_LINE * (j + .5) - 6, DESC, SOFT))
    }
    ctx.textAlign = 'right'
    put(String(i + 1), r.x + r.w - MAT - 6, r.lines ? r.y + r.h - 30 : caption, '600 28px ' + SANS, '#b84928')
    ctx.textAlign = 'left'
  })
  const blob = await new Promise(done => canvas.toBlob(done, 'image/jpeg', .9))
  if (!blob) throw new Error('sheet')
  return { blob, missing: rows.filter(r => !r.lines && !r.pic).length }
}

/** 画布列表里的封面：把整张画布缩成一张小图 */
export async function makeCover(nodes) {
  if (!nodes.length) return null
  const CW = 320, CH = 214, b = bounds(nodes), k = Math.min(.5, (CW - 24) / b.w, (CH - 24) / b.h)
  const canvas = document.createElement('canvas')
  canvas.width = CW
  canvas.height = CH
  const ctx = canvas.getContext('2d')
  ctx.imageSmoothingQuality = 'high'
  ctx.fillStyle = PAPER
  ctx.fillRect(0, 0, CW, CH)
  const ox = (CW - b.w * k) / 2 - b.x * k, oy = (CH - b.h * k) / 2 - b.y * k
  let drawn = 0
  for (const n of nodes) {
    const a = rect(n), d = n.data, x = ox + a.x * k, y = oy + a.y * k, w = a.w * k, h = a.h * k
    ctx.fillStyle = d.kind === 'note' ? NOTE_FILL[d.tone || ''] : '#fffefa'
    ctx.fillRect(x, y, w, h)
    if (d.kind === 'note') continue
    const m = 10 * k, ph = (a.w - 20) * d.h / d.w * k
    ctx.fillStyle = DARK
    ctx.fillRect(x + m, y + m, w - m * 2, ph)
    // 只取前几十张，卡片再多也不卡；视频不为封面单独解码
    if (drawn >= 24 || (d.kind === 'video' && !own[d.src])) continue
    const pic = await load(d)
    if (pic) {
      ctx.drawImage(pic.el, x + m, y + m, w - m * 2, ph)
      drawn++
    }
  }
  return new Promise(done => canvas.toBlob(done, 'image/jpeg', .85))
}
