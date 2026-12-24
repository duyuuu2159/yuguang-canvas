// 通用生成接口。地址、Key、模型都由使用者自己填，这里不内置任何服务商。
// 图片走 /images/generations，带参考图走 /images/edits；只支持对话出图的模型退到 /chat/completions。
// 视频走 /videos，老网关没有这条就走 /video/generations。
// 生成要花钱：超时和服务端出错都不自动重发，只有参数被拒（没有出图）时才去掉那个参数再试。

const MAX = 96 * 1024 * 1024

export class Refused extends Error {
  constructor(message, { status = 0, detail = '', link = '', kind = '' } = {}) {
    super(message)
    Object.assign(this, { status, detail, link, kind })
  }
}

/* ---------- 地址 ---------- */

const LOCAL = /^(localhost|127\.\d+\.\d+\.\d+|10\.\d+\.\d+\.\d+|192\.168\.\d+\.\d+|172\.(1[6-9]|2\d|3[01])\.\d+\.\d+|\[::1\]|[\w-]+\.local)$/i
const TAIL = /\/(images\/(generations|edits)|chat\/completions|videos|video\/generations|models|responses)$/

/** 把粘贴来的地址整理成 https://域名/v1 这种样子；不能用时返回空 */
export function tidyBase(raw) {
  let text = String(raw ?? '').trim()
  if (!text) return ''
  if (!/^[a-z]+:\/\//i.test(text)) text = (LOCAL.test(text.split(/[:/]/)[0]) ? 'http://' : 'https://') + text
  let url
  try { url = new URL(text) } catch { return '' }
  if (url.username || url.password || !/^https?:$/.test(url.protocol)) return ''
  // Key 不走明文，除非接口就在本机或局域网里
  if (url.protocol === 'http:' && !LOCAL.test(url.hostname)) return ''
  const path = url.pathname.replace(/\/+$/, '').replace(TAIL, '')
  return url.origin + (path || '/v1')
}

/* ---------- 请求 ---------- */

const hide = (text, key) => (key ? text.split(key).join('***') : text).replace(/\s+/g, ' ').trim().slice(0, 160)

function said(text) {
  try {
    const j = JSON.parse(text), e = j.error ?? j
    return String(typeof e === 'string' ? e : e.message ?? e.msg ?? j.message ?? j.detail ?? '')
  } catch {
    return /^\s*</.test(text) ? '' : text
  }
}
function reason(status, detail) {
  if (status === 402 || /quota|balance|insufficient|余额|额度|欠费/i.test(detail)) return '余额或额度不够了'
  if (status === 401) return 'Key 不对，或者已经失效'
  if (status === 403) return '这个 Key 没有权限用它'
  if (status === 404) return '接口没有这个模型或功能'
  if (status === 413) return '参考图太大了'
  if (status === 429) return '请求太频繁，等一会儿再试'
  if (status >= 500) return `对方接口出错了（${status}）`
  return '接口没有接受这次请求'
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
      headers: { Authorization: 'Bearer ' + cfg.key, ...(json && { 'Content-Type': 'application/json' }) },
      body: json ? JSON.stringify(json) : form,
      signal: stop.signal, credentials: 'omit', referrerPolicy: 'no-referrer', cache: 'no-store',
      // 只有取视频文件时允许跳转，其他请求带着 Key，不跟着走
      redirect: file ? 'follow' : 'error'
    })
    if (!r.ok) {
      const detail = hide(said(await r.text().catch(() => '')), cfg.key)
      throw new Refused(reason(r.status, detail), { status: r.status, detail })
    }
    if (file) return await r.blob()
    const text = await r.text()
    try { return JSON.parse(text) } catch { throw new Refused('这个地址返回的不是接口数据，看看是不是少了 /v1', { kind: 'address' }) }
  } catch (e) {
    if (e instanceof Refused) throw e
    if (signal?.aborted) throw new Refused('已取消', { kind: 'cancel' })
    if (late) throw new Refused('等太久了，没有等到结果', { kind: 'late' })
    throw new Refused('连不上这个接口', { kind: 'network', detail: '可能是地址不对、网络不通，或者它不允许网页直接调用' })
  } finally {
    clearTimeout(timer)
    signal?.removeEventListener('abort', cancel)
  }
}

/** 接口里有哪些模型，顺便当作连通测试 */
export async function listModels(cfg, signal) {
  const r = await call(cfg, '/models', { signal, wait: 20e3 })
  const list = Array.isArray(r) ? r : r.data ?? r.models
  if (!Array.isArray(list)) throw new Refused('连上了，但没有读到模型列表', { kind: 'address' })
  return [...new Set(list.map(m => typeof m === 'string' ? m : m?.id ?? m?.name).filter(Boolean).map(String))].sort()
}

/* ---------- 把结果变成文件 ---------- */

const SIGNS = [[/^\x89PNG/, 'image/png'], [/^\xff\xd8\xff/, 'image/jpeg'], [/^RIFF[^]{4}WEBP/, 'image/webp'], [/^GIF8/, 'image/gif'], [/^[^]{4}ftypavif/, 'image/avif'], [/^[^]{4}ftyp/, 'video/mp4'], [/^\x1aE\xdf\xa3/, 'video/webm']]

/** 看文件头认类型。有的接口不写类型，有的写错；认不出来的不要 */
async function known(blob, want) {
  const head = String.fromCharCode(...new Uint8Array(await blob.slice(0, 16).arrayBuffer()))
  const type = SIGNS.find(([sign]) => sign.test(head))?.[1]
  if (!type?.startsWith(want) || blob.size > MAX) throw new Refused(want === 'video' ? '返回的不是能播放的视频' : '返回的不是图片', { kind: 'final' })
  return blob.type === type ? blob : new Blob([blob], { type })
}
function decode(b64) {
  let raw
  try { raw = atob(b64.replace(/^data:[^,]*,/, '').replace(/\s/g, '')) } catch { throw new Refused('返回的图片不完整', { kind: 'final' }) }
  return new Blob([Uint8Array.from(raw, c => c.charCodeAt(0))])
}
async function download(url, want, signal) {
  if (/^data:/.test(url)) return known(decode(url), want)
  let r
  try {
    r = await fetch(url, { signal, credentials: 'omit', referrerPolicy: 'no-referrer' }) // 文件地址不带 Key
  } catch { /* 下面统一说明 */ }
  if (signal?.aborted) throw new Refused('已取消', { kind: 'cancel' })
  if (!r?.ok) throw new Refused(`${want === 'video' ? '视频' : '图'}做好了，但对方不让网页直接取回`, { kind: 'link', link: /^https?:/.test(url) ? url : '', detail: '打开原文件保存下来，再导入画布' })
  return known(await r.blob(), want)
}

/* ---------- 图片 ---------- */

const SIZES = { wide: ['1536x1024', '1792x1024'], square: ['1024x1024'], tall: ['1024x1536', '1024x1792'] }
const SHAPE = { wide: '横幅 3:2', square: '方形 1:1', tall: '竖幅 2:3' }
const bad = e => e.status === 400 || e.status === 422
const elsewhere = e => [404, 405, 501].includes(e.status) || (e.status >= 400 && /not (support|implement)|unsupported|不支持|convert_request|chat.?completions/i.test(e.detail))

function form(fields, files) {
  const f = new FormData()
  for (const [k, v] of Object.entries(fields)) if (v !== undefined) f.append(k, String(v))
  for (const [k, blob, i = 0] of files) f.append(k, blob, `ref-${i + 1}.${blob.type.split('/')[1].replace('jpeg', 'jpg')}`)
  return f
}
const dataUrl = blob => new Promise((ok, no) => {
  const r = new FileReader()
  r.onload = () => ok(r.result)
  r.onerror = () => no(r.error)
  r.readAsDataURL(blob)
})

export async function makeImage(cfg, { model, prompt, ratio = 'wide', refs = [], signal }) {
  const sizes = [...SIZES[ratio]]
  const ask = { model, prompt, n: 1, size: sizes.shift(), ...(!/gpt-image/i.test(model) && { response_format: 'b64_json' }) }
  let first
  for (let turn = 0; !first && turn < 6; turn++) {
    try {
      const r = refs.length
        ? await call(cfg, '/images/edits', { form: form(ask, refs.map((b, i) => [refs.length > 1 ? 'image[]' : 'image', b, i])), signal })
        : await call(cfg, '/images/generations', { json: ask, signal })
      const one = (r.data ?? r.images ?? r.output)?.[0] ?? r
      if (one.b64_json) return await known(decode(one.b64_json), 'image')
      const url = typeof one === 'string' ? one : one.url ?? one.image_url?.url ?? one.image_url
      if (url) return await download(url, 'image', signal)
      throw new Refused('接口没有返回图片', { kind: 'final', detail: hide(said(JSON.stringify(r)), cfg.key) })
    } catch (e) {
      if (bad(e) && ask.response_format && /response_format/i.test(e.detail)) delete ask.response_format
      else if (bad(e) && ask.size && /\bsize\b|resolution|尺寸|分辨率/i.test(e.detail)) ask.size = sizes.shift()
      else if (elsewhere(e)) first = e
      else throw e
    }
  }
  try {
    return await drawByChat(cfg, { model, prompt, ratio, refs, signal })
  } catch (e) {
    // 两条路都不通时，说第一条的原因
    throw e.kind === 'cancel' || e.kind === 'link' || e.kind === 'words' || !first ? e : first
  }
}

const pictures = m => {
  const parts = Array.isArray(m?.content) ? m.content : [], text = typeof m?.content === 'string' ? m.content : parts.map(p => p.text ?? '').join('\n')
  const url = [...(m?.images ?? []), ...parts].map(p => typeof p === 'string' ? p : p?.image_url?.url ?? p?.image_url ?? p?.url ?? (p?.b64_json && 'data:,' + p.b64_json)).find(Boolean)
  return [url ?? text.match(/data:image\/[\w.+-]+;base64,[\w+/=]+/)?.[0] ?? text.match(/!\[[^\]]*\]\((https?:[^)\s]+)/)?.[1] ?? text.match(/https?:\/\/[^\s"')\]]+\.(?:png|jpe?g|webp)(?:\?[^\s"')\]]*)?/i)?.[0], text]
}
async function drawByChat(cfg, { model, prompt, ratio, refs, signal }) {
  const content = [{ type: 'text', text: `${prompt}\n\n${SHAPE[ratio]}，只要图片。` }]
  for (const b of refs) content.push({ type: 'image_url', image_url: { url: await dataUrl(b) } })
  const ask = { model, stream: false, messages: [{ role: 'user', content }], modalities: ['text', 'image'] }
  let r
  try {
    r = await call(cfg, '/chat/completions', { json: ask, signal })
  } catch (e) {
    if (!bad(e) || !/modalit/i.test(e.detail)) throw e
    delete ask.modalities
    r = await call(cfg, '/chat/completions', { json: ask, signal })
  }
  const [url, text] = pictures(r.choices?.[0]?.message)
  if (!url) throw new Refused('这个模型只回了文字，没有出图', { kind: 'words', detail: hide(text, cfg.key) })
  return download(url, 'image', signal)
}

/* ---------- 视频 ---------- */

const FILM = { wide: '1280x720', tall: '720x1280' }

/** 提交任务，返回能存下来的编号；之后关掉页面也能凭它接着取 */
export async function startVideo(cfg, { model, prompt, ratio = 'wide', seconds = 5, ref, signal }) {
  const ask = { model, prompt, seconds: String(seconds), size: FILM[ratio] ?? FILM.wide }
  let r, route = '/videos'
  try {
    r = await call(cfg, route, ref ? { form: form(ask, [['input_reference', ref]]), signal } : { json: ask, signal })
  } catch (e) {
    if (![404, 405, 501].includes(e.status)) throw e
    route = '/video/generations'
    const image = ref && await dataUrl(ref)
    try {
      r = await call(cfg, route, { json: { ...ask, duration: Number(seconds), ...(image && { image, images: [image] }) }, signal })
    } catch (again) {
      throw [404, 405, 501].includes(again.status) ? e : again
    }
  }
  const id = r.id ?? r.task_id ?? r.data?.id ?? r.data?.task_id
  if (!id) throw new Refused('接口没有给出任务编号', { kind: 'final', detail: hide(said(JSON.stringify(r)), cfg.key) })
  return { id: String(id), route }
}

const nap = (ms, signal) => new Promise(ok => {
  const done = () => { clearTimeout(t); signal?.removeEventListener('abort', done); ok() }
  const t = setTimeout(done, ms)
  signal?.addEventListener('abort', done, { once: true })
})
// 各家放视频地址的字段不一样，按名字优先找
function address(o, depth = 0) {
  if (!o || typeof o !== 'object' || depth > 5) return ''
  for (const k of ['video_url', 'result_url', 'download_url', 'url', 'fail_reason']) {
    const v = o[k]?.url ?? o[k]
    if (typeof v === 'string' && /^https?:\/\//.test(v)) return v
  }
  for (const [k, v] of Object.entries(o)) {
    if (/cover|thumb|image|poster|input|request/i.test(k)) continue
    const hit = typeof v === 'string' && /^https?:\/\/\S+\.(mp4|webm|mov)(\?|$)/i.test(v) ? v : address(v, depth + 1)
    if (hit) return hit
  }
  return ''
}

/** 等任务做完并把视频取回来。网络断一会儿不算失败 */
export async function waitVideo(cfg, { id, route }, { signal, onProgress = () => {}, every = 5000, limit = 45 * 60e3 } = {}) {
  const at = `${route}/${encodeURIComponent(id)}`, until = Date.now() + limit
  let misses = 0, pause = every
  for (;;) {
    let r
    try {
      r = await call(cfg, at, { signal, wait: 30e3 })
      misses = 0
    } catch (e) {
      if (e.kind === 'cancel') throw e
      const passing = ['network', 'late'].includes(e.kind) || e.status === 429 || e.status >= 500
      if (!passing || ++misses > 10) throw e
    }
    if (r) {
      const task = r.data?.status ? r.data : r, status = String(task.status ?? '').toLowerCase()
      if (/^(completed|complete|succeeded|succeed|success|finished|done)$/.test(status)) return collect(cfg, at, task, route, signal)
      if (/^(failed|failure|fail|error|cancell?ed|expired|rejected)$/.test(status)) {
        const why = task.error?.message ?? task.error ?? task.fail_reason ?? task.message ?? ''
        throw new Refused('视频没有做成', { kind: 'final', detail: hide(typeof why === 'string' ? why : JSON.stringify(why), cfg.key) })
      }
      const done = parseFloat(task.progress)
      onProgress(done > 0 && done < 100 ? `${Math.round(done)}%` : /queue|pending|submitted/.test(status) ? '排队中' : '')
    }
    if (Date.now() > until) throw new Refused('等太久了，视频还没做完', { kind: 'late' })
    await nap(pause, signal)
    pause = Math.min(15e3, pause * 1.15)
    if (signal?.aborted) throw new Refused('已取消', { kind: 'cancel' })
  }
}
async function collect(cfg, at, task, route, signal) {
  const url = address(task)
  let failed
  if (url) {
    try { return await download(url, 'video', signal) } catch (e) { failed = e }
    if (failed.kind === 'cancel') throw failed
  }
  if (route === '/videos') {
    try { return await known(await call(cfg, at + '/content', { signal, file: true, wait: 600e3 }), 'video') } catch (e) { failed ??= e }
  }
  throw failed ?? new Refused('视频做完了，但没有找到文件地址', { kind: 'final' })
}
