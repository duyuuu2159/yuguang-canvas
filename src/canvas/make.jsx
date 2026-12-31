// 生成面板和鱼令港 Key
import React, { useEffect, useRef, useState } from 'react'
import { ArrowUpRight, ChevronDown, Eye, EyeOff, X } from 'lucide-react'
import { readKeys, saveKeys } from './keys.mjs'
import { Modal } from './panels.jsx'
import { listModels, PORT, quote, range, readBook, readMoney } from './provider.mjs'
import { Tool, useAsset } from './scene.jsx'

const RATIOS = { image: [['wide', '横图'], ['square', '方图'], ['tall', '竖图']], video: [['wide', '横屏', '16:9'], ['tall', '竖屏', '9:16'], ['square', '方形', '1:1']] }
const COUNTS = [1, 2, 4].map(n => [n, n + ' 张'])
const yuan = fen => '¥' + (fen / 100).toFixed(2)

/* ---------- 从鱼令港读来的型号、余额和价格 ---------- */

let port = null
/** 型号读不到就算失败；余额和价格读不到时照样能用，只是不显示 */
async function loadPort(cfg, signal) {
  const [list, money, book] = await Promise.all([listModels(cfg, signal), readMoney(cfg, signal).catch(() => null), readBook(undefined, signal).catch(() => null)])
  return port = { key: cfg.key, ...list, money, book }
}
// 先用上次读到的，同时在后面更新
function usePort(cfg) {
  const [state, setState] = useState({ data: port?.key === cfg.key ? port : null, error: null }), [turn, setTurn] = useState(0)
  useEffect(() => {
    if (!cfg.key) return
    const stop = new AbortController()
    loadPort(cfg, stop.signal).then(data => setState({ data, error: null }), error => error.kind !== 'cancel' && setState(old => ({ ...old, error })))
    return () => stop.abort()
  }, [cfg.key, turn])
  return { ...state, again: () => { setState({ data: null, error: null }); setTurn(turn + 1) } }
}

const NAMES = { gpt: 'GPT', gemini: 'Gemini', muse: 'Muse', grok: 'Grok', minimax: 'MiniMax', seedance: 'Seedance', kling: 'Kling', wan: 'Wan', happywan: 'HappyWan', pixverse: 'PixVerse', magi: 'Magi' }
const family = id => {
  const brand = /^[a-z]+/i.exec(id)?.[0].toLowerCase() ?? ''
  return NAMES[brand] ?? (brand ? brand[0].toUpperCase() + brand.slice(1) : '其他')
}
/** 能做这件事的型号，便宜的在前；价格一样时新的在前 */
function choices(data, kind, refs) {
  if (!data) return []
  const { book } = data, many = data[kind].map(m => {
    const lines = book?.video.get(m.id), r = kind === 'video' && book ? range(lines, refs) : null
    return { ...m, lines, range: r, price: kind === 'video' ? r?.rate / 10000 : book?.image.get(m.id), off: kind === 'video' ? book && !r : refs > 0 && !m.edits }
  })
  return many.filter(m => !m.off).sort((a, b) => (a.price || 1e9) - (b.price || 1e9) || b.id.localeCompare(a.id, 'en', { numeric: true }))
}

/* ---------- 小件 ---------- */

function Chips({ label, name, value, options, change, className = 'chips' }) {
  return (
    <div className={className} role="radiogroup" aria-label={label}>
      {options.map(([id, text]) => (
        <label key={id}><input type="radio" name={name} checked={value === id} onChange={() => change(id)} /><span>{text}</span></label>
      ))}
    </div>
  )
}
function Ref({ node, tag, remove }) {
  const d = node.data, url = useAsset(d, true)
  return (
    <li>{d.kind === 'video' ? <video muted playsInline preload="metadata" src={url} poster={d.poster} /> : <img src={url} alt={d.title} />}
      {tag && <em>{tag}</em>}
      <Tool label={'不用' + d.title} onClick={remove}><X /></Tool>
    </li>
  )
}
function Model({ list, value, unit, change }) {
  const groups = Map.groupBy ? Map.groupBy(list, m => family(m.id)) : list.reduce((all, m) => all.set(family(m.id), [...(all.get(family(m.id)) ?? []), m]), new Map())
  const now = list.find(m => m.id === value), price = m => m?.price ? `${yuan(m.price)}/${unit}${m.range?.res.length > 1 ? '起' : ''}` : ''
  return (
    <span className="model">
      <b>{value}</b><small>{price(now)}</small><ChevronDown />
      <select aria-label="型号" value={value} onChange={e => change(e.target.value)}>
        {[...groups].map(([name, some]) => <optgroup key={name} label={name}>{some.map(m => <option key={m.id} value={m.id}>{m.id}{m.price ? `　${price(m)}` : ''}</option>)}</optgroup>)}
      </select>
    </span>
  )
}
const Out = ({ href, children }) => <a className="out" href={href} target="_blank" rel="noopener noreferrer">{children}<ArrowUpRight /></a>

/* ---------- 生成 ---------- */

// 选项记到下一次；描述没提交就关掉时也留着
const last = { kind: 'image', image: 'wide', video: 'wide', count: 1, seconds: 5, res: '', prompt: '' }
/** 失败的任务要改描述时，把当时填的放回来 */
export const refill = ({ kind, prompt, ask }) => Object.assign(last, { kind, prompt, [kind]: ask.ratio, ...(ask.seconds && { seconds: ask.seconds, res: ask.res }) })

export const MOST = 6
const shape = ({ w, h }) => ({ image: w / h > 1.15 ? 'wide' : w / h < .87 ? 'tall' : 'square', video: w >= h ? 'wide' : 'tall' })
const clamp = (n, a, b) => Math.min(b, Math.max(a, n))
const usual = res => res.find(id => /k$/i.test(id) || parseInt(id) >= 720) ?? res.at(-1)

/** notes、refs：打开面板时选中的便签和画面；back：填完 Key 回来，或者在改失败的那次 */
export function Make({ notes, refs, back, close, setup, start }) {
  const [kind, setKind] = useState(last.kind), [ratios, setRatios] = useState(() => back || !refs.length ? { image: last.image, video: last.video } : shape(refs[0].data))
  const [count, setCount] = useState(last.count), [seconds, setSeconds] = useState(last.seconds), [res, setRes] = useState(last.res)
  const [prompt, setPrompt] = useState(() => !back && notes.map(n => n.data.prompt).join('\n\n').slice(0, 4000) || last.prompt), [used, setUsed] = useState(() => refs.slice(0, MOST))
  const [keys, setKeys] = useState(readKeys), { data, error, again } = usePort(keys), film = kind === 'video'
  useEffect(() => { Object.assign(last, { kind, ...ratios, count, seconds, res, prompt }) }, [kind, ratios, count, seconds, res, prompt])

  // 参考图：视频最多用两张，当首帧和尾帧；图片要看型号收不收
  const edits = !!data?.image.some(m => m.edits), shown = film ? used.slice(0, 2) : edits ? used : []
  const list = choices(data, kind, shown.length), model = list.find(m => m.id === keys[kind]) ?? list[0]
  const span = film && model ? model.range ?? { min: 4, max: 15, res: [], ratios: new Set(['16:9', '9:16']) } : null
  const frames = film ? RATIOS.video.filter(r => span?.ratios.has(r[2])) : RATIOS.image, ratio = frames.some(r => r[0] === ratios[kind]) ? ratios[kind] : 'wide'
  const time = span ? clamp(seconds, span.min, span.max) : seconds, size = span?.res.includes(res) ? res : span ? usual(span.res) : ''
  const wide = frames.find(r => r[0] === ratio)?.[2]
  const deal = film && model?.lines ? quote(model.lines, { model: model.id, seconds: time, res: size, ratio: wide, refs: shown.length }) : null
  const cost = film ? deal?.fen : model?.price && model.price * count, stuck = film && !!model?.lines && !deal
  const short = cost && data?.money != null && data.money * 100 < cost
  const pickModel = id => setKeys(saveKeys({ [kind]: id }))

  const send = e => {
    e?.preventDefault()
    if (!keys.key) return setup(used)
    if (!prompt.trim() || !model || stuck) return
    last.prompt = ''
    start({ kind, prompt: prompt.trim(), count: film ? 1 : count, refs: shown, notes,
      ask: { model: model.id, ratio, ...(film && { seconds: time, res: size || undefined, shape: deal ? deal.ratio : wide, fen: deal?.fen }) } })
  }
  const say = !keys.key ? <>图片和视频由鱼令港生成，用你账号里的余额。还没有 Key？<Out href={PORT.keys}>去建一把</Out></>
    : error ? <span className="bad" role="alert">{error.message}{error.detail && `。${error.detail}`}</span>
    : !data ? '正在读型号和价格'
    : !data[kind].length ? <>这把 Key 不能用来做{film ? '视频' : '图片'}。<Out href={PORT.keys}>建一把全站万能的</Out></>
    : !model ? '没有收参考图的型号了，去掉参考图再试'
    : stuck ? '这样搭配没有线路能做，换个时长、清晰度或画幅'
    : short ? <><span className="bad">这次要 {yuan(cost)}，余额不够了。</span><Out href={PORT.account}>去充值</Out></>
    : cost ? film ? `这次 ${yuan(cost)}，做成才扣` : `这次约 ${yuan(cost)}，没画出来不扣` : '费用从鱼令港余额里扣'
  return (
    <Modal title="生成" close={close} dirty={!!prompt.trim()}>
      <form className={'makeForm' + (film ? ' film' : '')} onSubmit={send} onKeyDown={e => { if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) send(e) }}>
        <Chips label="生成什么" name="kind" value={kind} options={[['image', '图片'], ['video', '视频']]} change={setKind} className="seg" />
        <div className="makeText">
          {shown.length > 0 && <ul className="refs" aria-label="参考图">{shown.map((n, i) => <Ref key={n.id} node={n} tag={film && ['首帧', '尾帧'][i]} remove={() => setUsed(all => all.filter(x => x !== n))} />)}</ul>}
          <textarea autoFocus value={prompt} maxLength={4000} rows="5" onChange={e => setPrompt(e.target.value)} aria-label="画面描述"
            placeholder={shown.length ? (film ? '这张图接下来怎么动' : '想怎么改，或者想照着它画什么') : film ? '写清楚画面和镜头怎么走' : '写清楚主体、光线和氛围'} />
          {!film && data && !edits && used.length > 0 && <p className="desc">图片暂时只按文字画，用不上选中的画面。想让它动起来，切到“视频”。</p>}
        </div>
        <div className="makeOpts">
          {model && <Model list={list} value={model.id} unit={film ? '秒' : '张'} change={pickModel} />}
          {frames.length > 0 && <Chips label="画幅" name="ratio" value={ratio} options={frames} change={r => setRatios(old => ({ ...old, [kind]: r }))} />}
          {!film && <Chips label="张数" name="count" value={count} options={COUNTS} change={setCount} />}
          {span?.res.length > 1 && <Chips label="清晰度" name="res" value={size} options={span.res.map(id => [id, id])} change={setRes} />}
          {span && (span.min < span.max
            ? <label className="time"><span>时长</span><input type="range" aria-label="时长" min={span.min} max={span.max} value={time} aria-valuetext={time + ' 秒'} onChange={e => setSeconds(Number(e.target.value))} /><output>{time} 秒</output></label>
            : <p className="time"><span>时长</span><output>{time} 秒</output></p>)}
        </div>
        <div className="actions">
          <p className="desc cost" role="status">{say}</p>
          {keys.key && <button type="button" className="sub purse" title="余额和 Key" onClick={() => setup(used)}>{data?.money != null ? `余额 ¥${data.money.toFixed(2)}` : '鱼令港 Key'}<ChevronDown /></button>}<i />
          {!keys.key ? <button className="primary" type="submit">填 Key</button>
            : error && !data ? <button type="button" className="primary" onClick={error.status === 401 ? () => setup(used) : again}>{error.status === 401 ? '换一把 Key' : '再试一次'}</button>
            : <button className="primary" disabled={!prompt.trim() || !model || stuck} type="submit">生成</button>}
        </div>
      </form>
    </Modal>
  )
}

/* ---------- Key ---------- */

export function Setup({ close, commit }) {
  const [d, setD] = useState(readKeys), [show, setShow] = useState(false), [note, setNote] = useState(null), [busy, setBusy] = useState(false)
  const stop = useRef(null), had = readKeys().key, money = port?.key === had ? port?.money : null
  useEffect(() => () => stop.current?.abort(), [])
  const patch = diff => { setNote(null); setD(old => ({ ...old, ...diff })) }
  // 先拿去问一声，能用才存
  const send = async e => {
    e.preventDefault()
    const key = d.key.trim()
    if (!/^[\x21-\x7e]{6,512}$/.test(key)) return setNote(key ? 'Key 里有空格或中文，重新粘贴一次' : '先粘贴 Key')
    setBusy(true)
    setNote(null)
    stop.current = new AbortController()
    try {
      const { image, video } = await loadPort({ base: d.base, key }, stop.current.signal)
      if (!image.length && !video.length) return setNote('这把 Key 只能用文字型号。去“我的 Key”建一把全站万能的，图片视频都能做')
      commit({ key, keep: d.keep }, `接上了，图片 ${image.length} 个型号，视频 ${video.length} 个`)
    } catch (e) {
      if (e.kind !== 'cancel') setNote(e.message + (e.detail && e.status !== 401 ? `。${e.detail}` : ''))
    } finally {
      setBusy(false)
    }
  }
  const clear = () => {
    port = null
    commit({ key: '', image: '', video: '', keep: false }, 'Key 已清除', true)
  }
  return (
    <Modal title="鱼令港 Key" close={close} dirty={d.key !== had}>
      <form className="setupForm" onSubmit={send} autoComplete="off">
        <p className="desc">图片和视频由鱼令港生成，费用从你账号的余额里扣。{had && money != null && <b>现在能用 ¥{money.toFixed(2)}。</b>}</p>
        <span className="combo">
          <input type={show ? 'text' : 'password'} aria-label="Key" value={d.key} spellCheck="false" autoCapitalize="off" autoComplete="off" data-1p-ignore data-lpignore="true" maxLength={600} placeholder="粘贴 Key" onChange={e => patch({ key: e.target.value })} />
          <Tool label={show ? '藏起 Key' : '看一眼 Key'} className="comboPick" onClick={() => setShow(!show)}>{show ? <EyeOff /> : <Eye />}</Tool>
        </span>
        {note && <p role="alert" className="desc bad">{note}</p>}
        <p className="desc">没有的话，<Out href={PORT.keys}>去“我的 Key”建一把</Out>选“全站万能”，图片视频都能做。</p>
        <label className="tick"><input type="checkbox" checked={d.keep} onChange={e => patch({ keep: e.target.checked })} /><span>在这台设备上记住 Key</span></label>
        <p className="desc">Key 只存在这个浏览器里，不会写进画布和备份文件。{!d.keep && '不勾“记住”，关掉页面就清除。'}</p>
        <div className="actions">{had && <button type="button" className="danger" onClick={clear}>清除</button>}<i /><button type="button" className="sub" onClick={close}>取消</button><button className="primary" disabled={busy} type="submit">{busy ? '正在核对' : '保存'}</button></div>
      </form>
    </Modal>
  )
}
