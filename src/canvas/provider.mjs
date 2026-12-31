// 图片和视频都由鱼令港（duyuuu.com）生成，用使用者自己的 Key 和余额。
// 图片：POST /images/generations，直接返回图片。视频：POST /videos 提交，GET /videos/:id 查进度，做好后取 /content。
// 生成要花钱：超时和服务端出错都不自动重发；视频带着请求编号，再试同一条也只算一次。

export const PORT = {
  base: 'https://duyuuu.com/api/v1',
  keys: 'https://duyuuu.com/desk/',
  account: 'https://duyuuu.com/account/',
  // 公开的型号规格和价格，不用 Key 就能读
  book: 'https://studio.duyuuu.com/catalog'
}
const MAX = 96 * 1024 * 1024

export class Refused extends Error {
  constructor(message, { status = 0, detail = '', kind = '' } = {}) {
    super(message)
    Object.assign(this, { status, detail, kind })
  }
}

/* ---------- 请求 ---------- */

const hide = (text, key) => (key ? text.split(key).join('***') : text).replace(/\s+/g, ' ').trim().slice(0, 160)

function said(text) {
  try {
    const j = JSON.parse(text), e = j.error ?? j
    return String(typeof e === 'string' ? e : e.message ?? j.message ?? '')
  } catch {
    return /^\s*</.test(text) ? '' : text
  }
}
function reason(status, detail) {
  if (status === 402) return /上限|共用额度/.test(detail) ? '这把 Key 的消费上限到了' : '余额不够了'
  if (status === 401) return 'Key 不对，或者已经停用'
  if (status === 403) return '这把 Key 不能用这个型号'
  if (status === 404) return '这个型号现在用不了'
  if (status === 409) return '价格刚刚变了，没有扣费'
  if (status === 413) return '参考图太大了'
  if (status === 429) return '请求太频繁，等一会儿再试'
  if (status >= 500) return '这条线路暂时出错了'
  return '这次没有被接受'
}

async function call(cfg, path, { json, form, signal, wait = 300e3, file = false } = {}) {
  const stop = new AbortController()
  let late = false
  const cancel = () => stop.abort()
  const timer = setTimeout(() => { late = true; stop.abort() }, wait)
  if (signal?.aborted) stop.abort()
  signal?.addEventListener('abort', cancel, { once: true })
  try {
    const r = await fetch(cfg.base + path, {
      method: json || form ? 'POST' : 'GET',
      headers: { ...(cfg.key && { Authorization: 'Bearer ' + cfg.key }), ...(json && { 'Content-Type': 'application/json' }) },
      body: json ? JSON.stringify(json) : form,
      signal: stop.signal, credentials: 'omit', referrerPolicy: 'no-referrer', cache: 'no-store', redirect: 'error'
    })
    if (!r.ok) {
      const detail = hide(said(await r.text().catch(() => '')), cfg.key)
      throw new Refused(reason(r.status, detail), { status: r.status, detail })
    }
    if (file) return await r.blob()
    const text = await r.text()
    try { return JSON.parse(text) } catch { throw new Refused('鱼令港没有正常回应，等一会儿再试', { kind: 'reply' }) }
  } catch (e) {
    if (e instanceof Refused) throw e
    if (signal?.aborted) throw new Refused('已取消', { kind: 'cancel' })
    if (late) throw new Refused('等太久了，没有等到结果', { kind: 'late' })
    throw new Refused('连不上鱼令港', { kind: 'network', detail: '看看网络，过一会儿再试' })
  } finally {
    clearTimeout(timer)
    signal?.removeEventListener('abort', cancel)
  }
}

/* ---------- 型号、余额和价格 ---------- */

/** 这把 Key 能用哪些图片、视频型号。edits：型号收不收参考图，由鱼令港的列表说了算 */
export async function listModels(cfg, signal) {
  const r = await call(cfg, '/models', { signal, wait: 20e3 })
  if (!Array.isArray(r.data)) throw new Refused('没有读到型号列表，等一会儿再试', { kind: 'reply' })
  const pick = kind => r.data.filter(m => typeof m?.id === 'string' && m.fishport?.kinds?.includes(kind) && !/nsfw/i.test(m.id))
  return {
    image: pick('image').map(m => ({ id: m.id, edits: !!m.fishport.endpoints?.some(e => e.endsWith('/images/edits')) })),
    video: pick('video').map(m => ({ id: m.id }))
  }
}
/** 还能花多少（元）：余额和这把 Key 的上限里更小的那个 */
export async function readMoney(cfg, signal) {
  const { remaining } = await call(cfg, '/usage', { signal, wait: 20e3 })
  return Number.isFinite(remaining) ? remaining : null
}

/** 公开价目：图片按张（分），视频按线路列出时长、清晰度和每秒价格 */
export async function readBook(cfg = { base: PORT.book }, signal) {
  const [live, films] = await Promise.all([call(cfg, '/live', { signal, wait: 20e3 }), call(cfg, '/video', { signal, wait: 20e3 })])
  const image = new Map(), video = new Map()
  for (const { model, fen } of live.images ?? []) if (fen > 0) image.set(model, Math.min(fen, image.get(model) ?? Infinity))
  for (const o of films.options ?? []) if (o.res?.length && o.time?.length === 2) video.set(o.model, [...(video.get(o.model) ?? []), o])
  return { image, video }
}

// 报价已经不作数的线路，这一页里不再拿来报价
const stale = new Set()
const mark = (model, res, seconds, fen) => `${model} ${res} ${seconds} ${fen}`

/** 和鱼令港同一套算法：同时满足时长、清晰度、画幅和首尾帧的线路里，最便宜的一条 */
export function quote(lines, { model, seconds, res, ratio, refs = 0 }) {
  let best = null
  for (const o of lines ?? []) {
    const price = o.res.find(r => r.id === res), shape = o.ratios?.length ? o.ratios.includes(ratio) : true
    if (!price || !shape || seconds < o.time[0] || seconds > o.time[1]) continue
    if (refs ? o.frame === 'no' || seconds > (o.frameMax ?? o.time[1]) : o.frame === 'must') continue
    if (refs > 1 ? o.last === 'no' : refs && o.last === 'pair') continue
    const fen = Math.max(1, Math.ceil(price.rate * seconds / 10000))
    if (stale.has(mark(model, res, seconds, fen)) || best && best.fen <= fen) continue
    best = { fen, ratio: o.ratios?.length ? ratio : undefined }
  }
  return best
}
/** 一个型号在当前参考图数量下，能选的时长、清晰度和画幅 */
export function range(lines, refs = 0) {
  const fit = (lines ?? []).filter(o => refs ? o.frame !== 'no' && (refs > 1 ? o.last !== 'no' : o.last !== 'pair') : o.frame !== 'must')
  if (!fit.length) return null
  const size = id => /^\d+k$/i.test(id) ? parseInt(id) * 1000 : parseInt(id) || 0
  return {
    min: Math.min(...fit.map(o => o.time[0])), max: Math.max(...fit.map(o => refs ? o.frameMax ?? o.time[1] : o.time[1])),
    res: [...new Set(fit.flatMap(o => o.res.map(r => r.id)))].sort((a, b) => size(a) - size(b)),
    ratios: new Set(fit.flatMap(o => o.ratios ?? [])),
    rate: Math.min(...fit.flatMap(o => o.res.map(r => r.rate)))
  }
}

/* ---------- 把结果变成文件 ---------- */

const SIGNS = [[/^\x89PNG/, 'image/png'], [/^\xff\xd8\xff/, 'image/jpeg'], [/^RIFF[^]{4}WEBP/, 'image/webp'], [/^GIF8/, 'image/gif'], [/^[^]{4}ftypavif/, 'image/avif'], [/^[^]{4}ftyp/, 'video/mp4'], [/^\x1aE\xdf\xa3/, 'video/webm']]

/** 看文件头认类型，认不出来的不要 */
async function known(blob, want) {
  const head = String.fromCharCode(...new Uint8Array(await blob.slice(0, 16).arrayBuffer()))
  const type = SIGNS.find(([sign]) => sign.test(head))?.[1]
  if (!type?.startsWith(want) || blob.size > MAX) throw new Refused(want === 'video' ? '返回的不是能播放的视频' : '返回的不是图片', { kind: 'final' })
  return blob.type === type ? blob : new Blob([blob], { type })
}
function decode(b64) {
  let raw
  try { raw = atob(b64.replace(/\s/g, '')) } catch { throw new Refused('返回的图片不完整', { kind: 'final' }) }
  return new Blob([Uint8Array.from(raw, c => c.charCodeAt(0))])
}
const dataUrl = blob => new Promise((ok, no) => {
  const r = new FileReader()
  r.onload = () => ok(r.result)
  r.onerror = () => no(r.error)
  r.readAsDataURL(blob)
})

/* ---------- 图片 ---------- */

const SIZES = { wide: '1536x1024', square: '1024x1024', tall: '1024x1536' }

function form(fields, files) {
  const f = new FormData()
  for (const [k, v] of Object.entries(fields)) f.append(k, String(v))
  files.forEach((blob, i) => f.append(files.length > 1 ? 'image[]' : 'image', blob, `ref-${i + 1}.${blob.type.split('/')[1].replace('jpeg', 'jpg')}`))
  return f
}

/** 返回 { blob, yuan }，yuan 是这一张实际扣了多少 */
export async function makeImage(cfg, { model, prompt, ratio = 'wide', refs = [], signal }) {
  const ask = { model, prompt, n: 1, size: SIZES[ratio] ?? SIZES.wide }
  const r = refs.length
    ? await call(cfg, '/images/edits', { form: form(ask, refs), signal })
    : await call(cfg, '/images/generations', { json: ask, signal })
  const b64 = r.data?.[0]?.b64_json
  if (!b64) throw new Refused('没有拿到图片', { kind: 'final', detail: hide(said(JSON.stringify(r)), cfg.key) })
  return { blob: await known(decode(b64), 'image'), yuan: Number(r.usage?.cost) || 0 }
}

/* ---------- 视频 ---------- */

/**
 * 提交任务，返回能存下来的编号；之后关掉页面也能凭它接着取。
 * fen 是面板上显示的价格，鱼令港只按这个价做，对不上就退回来，不会多扣。
 */
export async function startVideo(cfg, { model, prompt, ratio, seconds, res, fen, request, refs = [], signal }) {
  const [first, last] = await Promise.all(refs.slice(0, 2).map(dataUrl))
  const ask = { model, prompt, seconds, resolution: res, ratio, fen, request, first, last }
  try {
    const r = await call(cfg, '/videos', { json: ask, signal })
    if (!r.id) throw new Refused('没有拿到任务编号', { kind: 'final', detail: hide(said(JSON.stringify(r)), cfg.key) })
    return { id: String(r.id) }
  } catch (e) {
    if (e.status === 409 && fen) stale.add(mark(model, res, seconds, fen))
    throw e
  }
}

const nap = (ms, signal) => new Promise(ok => {
  const done = () => { clearTimeout(t); signal?.removeEventListener('abort', done); ok() }
  const t = setTimeout(done, ms)
  signal?.addEventListener('abort', done, { once: true })
})

/** 等任务做完并把视频取回来，返回 { blob, yuan }。网络断一会儿不算失败 */
export async function waitVideo(cfg, { id }, { signal, onProgress = () => {}, every = 5000, limit = 45 * 60e3 } = {}) {
  const at = `/videos/${encodeURIComponent(id)}`, until = Date.now() + limit
  let misses = 0, pause = every
  for (;;) {
    let r
    try {
      r = await call(cfg, at, { signal, wait: 30e3 })
      misses = 0
    } catch (e) {
      if (e.kind === 'cancel') throw e
      if (e.status === 404) throw new Refused('这条视频是用另一把 Key 做的', { status: 403, detail: '换回当时那把 Key，就能接着取' })
      const passing = ['network', 'late', 'reply'].includes(e.kind) || e.status === 429 || e.status >= 500
      if (!passing || ++misses > 10) throw e
    }
    if (r) {
      const state = r.state ?? r.status
      if (state === 'done') return { blob: await known(await call(cfg, at + '/content', { signal, file: true, wait: 600e3 }), 'video'), yuan: r.paid ? r.fen / 100 : 0 }
      if (state === 'failed') throw new Refused('视频没有做成', { kind: 'final', detail: hide(String(r.error ?? ''), cfg.key) })
      const done = parseFloat(r.progress)
      onProgress(state === 'saving' ? '快好了' : done > 0 && done < 100 ? `${Math.round(done)}%` : state === 'waiting' ? '排队中' : '')
    }
    if (Date.now() > until) throw new Refused('等太久了，视频还没做完', { kind: 'late' })
    await nap(pause, signal)
    pause = Math.min(15e3, pause * 1.15)
    if (signal?.aborted) throw new Refused('已取消', { kind: 'cancel' })
  }
}
