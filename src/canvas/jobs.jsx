// 正在生成的卡片。它们只是画布上的占位，不进画布数据，做好了才变成真正的卡片
import React, { useCallback, useEffect, useRef, useState } from 'react'
import { ViewportPortal } from '@xyflow/react'
import { LoaderCircle } from 'lucide-react'
import { card, link, measure, sized, uid } from './board.mjs'
import { dropFilm, films, keepFilm, readKeys } from './keys.mjs'
import { makeImage, PORT, Refused, startVideo, waitVideo } from './provider.mjs'
import { snapshot } from './sheet.mjs'
import { readBoard, saveBoard } from './store.mjs'

const short = text => {
  const line = text.trim().split(/[\n，。！？；,.!?;]/)[0].trim() || '新画面'
  return [...line].length > 14 ? [...line].slice(0, 14).join('') + '…' : line
}

// 同一个任务只由一个窗口去取，免得两边各放一份
async function alone(id, work) {
  let asked = false
  try {
    return await navigator.locks.request('yg-film-' + id, { ifAvailable: true }, lock => { asked = true; return lock ? work() : 'taken' })
  } catch (e) {
    if (asked) throw e
    return work() // 这个浏览器没有锁，或者本地文件不让用
  }
}
// 鱼令港一次最多收 9 MB，几张一起发时每张分到的大小要跟着减
const send = async (d, i, all) => {
  const blob = await snapshot(d, Math.min(3e6, 8e6 / all.length))
  if (!blob) throw new Refused('参考图读不出来', { kind: 'ref' })
  return blob
}
// 做出来的比例和要的不一样时，缩进占位的范围里，不压到旁边
const inside = (m, w, h) => {
  const k = Math.min(w / m.w, h / m.h)
  return { ...m, w: Math.round(m.w * k), h: Math.round(m.h * k) }
}

/** 画布已经换走了，就直接写进存储里的那一张 */
async function store(job, data) {
  for (let turn = 0; turn < 3; turn++) {
    const b = await readBoard(job.board)
    if (!b) return false
    const one = card(uid(), job.x, job.y, data), have = new Set(b.nodes.map(n => n.id))
    const done = await saveBoard({ ...b, nodes: [...b.nodes, one], edges: [...b.edges, ...job.from.filter(id => have.has(id)).map(id => link(id, one.id))] })
    if (!done.conflict) return b.title
  }
  return false
}

export function useJobs({ board, current, put, say }) {
  const [jobs, setJobs] = useState([]), list = useRef(jobs), stops = useRef(new Map())
  const update = useCallback(change => {
    list.current = change(list.current)
    setJobs(list.current)
  }, [])
  const patch = (id, diff) => update(all => all.map(j => j.id === id ? { ...j, ...diff } : j))
  const drop = id => {
    dropFilm(id)
    update(all => all.filter(j => j.id !== id))
  }

  const finish = async (job, { blob, yuan }) => {
    const data = { ...inside(await measure(blob) || sized(job.w, job.h), job.w, job.h), kind: job.kind, title: short(job.prompt), prompt: job.prompt.slice(0, 1000), blob }
    if (current() !== job.board) {
      const title = await store(job, data).catch(() => false)
      if (title !== false) {
        drop(job.id)
        return say(`${job.kind === 'video' ? '视频' : '图片'}做好了，放在“${title}”里${yuan ? `，扣了 ¥${yuan.toFixed(2)}` : ''}`, null, 5000)
      }
      job = { ...job, from: [], stray: true } // 原来那张画布没了，放进眼前这张
    }
    put(job, data, yuan)
    drop(job.id)
  }

  const run = async job => {
    const stop = new AbortController(), { signal } = stop
    stops.current.set(job.id, stop)
    patch(job.id, { state: 'run', note: '', since: job.since ?? Date.now(), error: null })
    try {
      const cfg = readKeys()
      if (job.kind === 'image') {
        const refs = await Promise.all(job.refs.map(send))
        return await finish(job, await makeImage(cfg, { ...job.ask, prompt: job.prompt, refs, signal }))
      }
      let { remote } = job
      if (!remote) {
        const refs = await Promise.all(job.refs.map(send)), { shape: ratio, ...ask } = job.ask
        remote = await startVideo(cfg, { ...ask, ratio, request: job.request, prompt: job.prompt, refs, signal })
        patch(job.id, { remote })
        const { id, board, x, y, w, h, prompt, from } = job
        keepFilm({ id, board, x, y, w, h, prompt, from, remote, base: cfg.base, at: Date.now() })
      }
      const took = await alone(job.id, async () => finish(job, await waitVideo(cfg, remote, { signal, onProgress: note => patch(job.id, { note }) })))
      if (took === 'taken') update(all => all.filter(j => j.id !== job.id))
    } catch (e) {
      if (e.kind === 'cancel') return drop(job.id)
      console.warn(e.message, e.detail ?? '')
      if (e.kind === 'final') dropFilm(job.id)
      const sure = e.kind === 'final' || e.status >= 400 && e.status < 500
      patch(job.id, {
        state: 'failed', since: null, error: { message: e.kind || e.status ? e.message : '没能放进画布，浏览器可能存不下了', detail: e.detail, status: e.status },
        // 任务还在鱼令港那里时，再试只是接着取，不会重新提交
        ...(e.kind === 'final' && { remote: null }),
        // 断线时不知道有没有交上去，沿用原来的请求编号，再试也只算一次；确定没做成才换新的
        ...(sure && { request: uid() })
      })
    } finally {
      stops.current.delete(job.id)
    }
  }

  const start = fresh => {
    const all = fresh.map(j => ({ refs: [], from: [], ...j, id: uid(), request: uid(), state: 'run', since: Date.now(), note: '' }))
    update(old => [...old, ...all])
    all.forEach(j => void run(j))
  }
  const again = id => {
    const job = list.current.find(j => j.id === id)
    if (job) void run(job)
  }
  const cancel = id => {
    const stop = stops.current.get(id)
    if (stop) {
      stop.abort()
      say('已取消，已经交上去的可能照样扣费', null, 4000)
    }
    drop(id)
  }
  // 上次没等完的视频接着取；没有 Key 时先停着
  const resume = () => {
    const ok = !!readKeys().key
    for (const f of films()) {
      const have = list.current.find(j => j.id === f.id)
      if (have && have.state !== 'paused') continue
      const job = { ...f, kind: 'video', refs: [], ask: null }
      if (!have) update(old => [...old, { ...job, state: ok ? 'run' : 'paused', since: f.at, note: '' }])
      if (ok) void run({ ...job, since: f.at })
    }
  }
  const open = !!board
  useEffect(() => { if (open) resume() }, [open])
  useEffect(() => {
    // 图片没有任务编号，关掉页面就真丢了，先拦一下
    const warn = e => { if (list.current.some(j => j.state === 'run' && !j.remote)) e.preventDefault() }
    addEventListener('beforeunload', warn)
    return () => removeEventListener('beforeunload', warn)
  }, [])
  return { jobs, list, start, again, cancel, resume }
}

function Clock({ since }) {
  const [now, tick] = useState(Date.now())
  useEffect(() => {
    const t = setInterval(() => tick(Date.now()), 1000)
    return () => clearInterval(t)
  }, [])
  const s = Math.max(0, Math.round((now - since) / 1000))
  return <span>{s < 60 ? `${s} 秒` : `${Math.floor(s / 60)} 分 ${s % 60} 秒`}</span>
}

/** 占位卡片 */
export function Ghosts({ jobs, again, cancel, setup, edit }) {
  if (!jobs.length) return null
  return (
    <ViewportPortal>
      {jobs.map(j => {
        const film = j.kind === 'video', e = j.error
        return (
          <section key={j.id} className={'scene image ghost ' + j.state} style={{ width: j.w, transform: `translate(${j.x}px,${j.y}px)` }} aria-label={film ? '正在生成的视频' : '正在生成的图片'}>
            <div className="shot" style={{ minHeight: Math.round((j.w - 20) * j.h / j.w) }}>
              {j.state === 'run' && <><LoaderCircle className="spin" /><b role="status">{film ? '正在做视频' : '正在画'}</b><small>{j.note && j.note + '，'}<Clock since={j.since} /></small></>}
              {j.state === 'paused' && <><b>这个视频还没取回来</b><small>填上当时那把 Key，就能接着取</small></>}
              {j.state === 'failed' && <><b role="alert">{e.message}</b>{e.detail && j.w > 240 && <small>{e.detail}</small>}</>}
            </div>
            <div className="ghostActs nopan">
              <button type="button" onClick={() => cancel(j.id)}>{j.state === 'run' ? '取消' : '移除'}</button>
              <i />
              {j.state === 'failed' && j.ask && !j.remote && <button type="button" className={e.status === 409 ? 'go' : undefined} onClick={() => edit(j)}>{e.status === 409 ? '看新价格' : '改描述'}</button>}
              {j.state === 'failed' && e.status === 402 && <a href={PORT.account} target="_blank" rel="noopener noreferrer">去充值</a>}
              {(j.state === 'paused' || [401, 403].includes(e?.status)) && <button type="button" onClick={setup}>换 Key</button>}
              {j.state === 'failed' && e.status !== 409 && (j.ask || j.remote) && <button type="button" className="go" onClick={() => again(j.id)}>{j.remote ? '接着取' : '再试一次'}</button>}
            </div>
          </section>
        )
      })}
    </ViewportPortal>
  )
}
