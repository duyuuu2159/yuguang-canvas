// 生成面板和接口设置
import React, { useEffect, useRef, useState } from 'react'
import { ChevronDown, Eye, EyeOff, X } from 'lucide-react'
import { ready, readKeys } from './keys.mjs'
import { Modal } from './panels.jsx'
import { listModels, tidyBase } from './provider.mjs'
import { Tool, useAsset } from './scene.jsx'

const RATIOS = { image: [['wide', '横图'], ['square', '方图'], ['tall', '竖图']], video: [['wide', '横屏'], ['tall', '竖屏']] }
const COUNTS = [1, 2, 4].map(n => [n, n + ' 张']), SECONDS = [4, 5, 8, 10, 12].map(n => [n, n + ' 秒'])

function Chips({ label, name, value, options, change, className = 'chips' }) {
  return (
    <div className={className} role="radiogroup" aria-label={label}>
      {options.map(([id, text]) => (
        <label key={id}><input type="radio" name={name} checked={value === id} onChange={() => change(id)} /><span>{text}</span></label>
      ))}
    </div>
  )
}
function Ref({ node, remove }) {
  const d = node.data, url = useAsset(d, true)
  return (
    <li>{d.kind === 'video' ? <video muted playsInline preload="metadata" src={url} poster={d.poster} /> : <img src={url} alt={d.title} />}
      <Tool label={'不用' + d.title} onClick={remove}><X /></Tool>
    </li>
  )
}

// 选项记到下一次；描述没提交就关掉时也留着
const last = { kind: 'image', image: 'wide', video: 'wide', count: 1, seconds: 5, prompt: '' }
/** 失败的任务要改描述时，把当时填的放回来 */
export const refill = ({ kind, prompt, ask }) => Object.assign(last, { kind, prompt, [kind]: ask.ratio, ...(ask.seconds && { seconds: ask.seconds }) })

export const MOST = 6
const shape = ({ w, h }) => ({ image: w / h > 1.15 ? 'wide' : w / h < .87 ? 'tall' : 'square', video: w >= h ? 'wide' : 'tall' })

/** notes、refs：打开面板时选中的便签和画面；back：从接口设置回来，或者在改失败的那次 */
export function Make({ notes, refs, back, close, setup, start }) {
  const [kind, setKind] = useState(last.kind), [ratio, setRatio] = useState(() => back || !refs.length ? { image: last.image, video: last.video } : shape(refs[0].data))
  const [count, setCount] = useState(last.count), [seconds, setSeconds] = useState(last.seconds)
  const [prompt, setPrompt] = useState(() => !back && notes.map(n => n.data.prompt).join('\n\n').slice(0, 4000) || last.prompt), [used, setUsed] = useState(() => refs.slice(0, MOST))
  const film = kind === 'video', keys = readKeys(), ok = ready(keys, kind), shown = film ? used.slice(0, 1) : used
  useEffect(() => { Object.assign(last, { kind, ...ratio, count, seconds, prompt }) }, [kind, ratio, count, seconds, prompt])
  const send = e => {
    e?.preventDefault()
    if (!ok) return setup(used)
    if (!prompt.trim()) return
    last.prompt = ''
    start({ kind, prompt: prompt.trim(), ratio: ratio[kind], count: film ? 1 : count, seconds, model: keys[kind], refs: shown, notes })
  }
  return (
    <Modal title="生成" close={close} dirty={!!prompt.trim()}>
      <form className="makeForm" onSubmit={send} onKeyDown={e => { if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) send(e) }}>
        <Chips label="生成什么" name="kind" value={kind} options={[['image', '图片'], ['video', '视频']]} change={setKind} className="seg" />
        <div className="makeText">
        {shown.length > 0 && <ul className="refs" aria-label="参考图">{shown.map(n => <Ref key={n.id} node={n} remove={() => setUsed(all => all.filter(x => x !== n))} />)}</ul>}
        <textarea autoFocus value={prompt} maxLength={4000} rows="5" onChange={e => setPrompt(e.target.value)} aria-label="画面描述"
          placeholder={shown.length ? (film ? '这张图接下来怎么动' : '想怎么改，或者想照着它画什么') : film ? '写清楚画面和镜头怎么走' : '写清楚主体、光线和氛围'} />
        </div>
        <div className="makeOpts">
        <Chips label="画幅" name="ratio" value={ratio[kind]} options={RATIOS[kind]} change={r => setRatio(old => ({ ...old, [kind]: r }))} />
        {film
          ? <Chips label="时长" name="seconds" value={seconds} options={SECONDS} change={setSeconds} />
          : <Chips label="张数" name="count" value={count} options={COUNTS} change={setCount} />}
        </div>
        <p className="desc">{ok ? `描述${shown.length ? '和参考图' : ''}会发到你填的接口，费用由它结算。` : `还没有填${film ? '视频' : '图片'}模型的接口，用你自己的 Key。`}{refs.length > MOST && !film && `参考图最多 ${MOST} 张。`}</p>
        <div className="actions">
          {ok && <button type="button" className="sub model" title="换模型或接口" onClick={() => setup(used)}><span>{keys[kind]}</span><ChevronDown /></button>}<i />
          {ok ? <button className="primary" disabled={!prompt.trim()} type="submit">生成</button> : <button className="primary" type="submit">去填接口</button>}
        </div>
      </form>
    </Modal>
  )
}

const LIKELY = { image: /image|banana|imagen|dream|flux|dall|draw|paint|diffusion|kontext/i, video: /video|sora|veo|kling|wan|hailuo|dance|vidu|runway|t2v|i2v/i }
/** 能手填，也能从接口给的列表里挑 */
function Model({ label, kind, value, list, change }) {
  const likely = list.filter(m => LIKELY[kind].test(m)), rest = list.filter(m => !likely.includes(m))
  return (
    <label>{label}
      <span className="combo">
        <input value={value} aria-label={label} spellCheck="false" autoCapitalize="off" autoCorrect="off" maxLength={120} placeholder={list.length ? '点右边选，或者自己填' : '接口里的模型名'} onChange={e => change(e.target.value)} />
        {list.length > 0 && (
          <span className="comboPick"><ChevronDown />
            <select aria-label={`从列表选${label}`} value={list.includes(value) ? value : ''} onChange={e => change(e.target.value)}>
              <option value="" disabled>选一个模型</option>
              {likely.length > 0 && <optgroup label={kind === 'video' ? '看名字像视频模型' : '看名字像图片模型'}>{likely.map(m => <option key={m}>{m}</option>)}</optgroup>}
              {rest.length > 0 && <optgroup label={likely.length ? '其他' : '全部'}>{rest.map(m => <option key={m}>{m}</option>)}</optgroup>}
            </select>
          </span>
        )}
      </span>
    </label>
  )
}

let models = { base: '', list: [] }
export function Setup({ close, commit }) {
  const [d, setD] = useState(readKeys), [show, setShow] = useState(false), [note, setNote] = useState(null), [busy, setBusy] = useState(false)
  const base = tidyBase(d.base), [list, setList] = useState(models.base === base ? models.list : [])
  const stop = useRef(null)
  useEffect(() => () => stop.current?.abort(), [])
  const patch = diff => { if ('base' in diff || 'key' in diff || note?.bad) setNote(null); setD(old => ({ ...old, ...diff })) }
  const wrong = () => {
    if (!base) return d.base.trim() ? '地址不对，要以 https 开头' : '先填接口地址'
    if (!/^[\x21-\x7e]{6,512}$/.test(d.key.trim())) return d.key.trim() ? 'Key 里有空格或中文，重新粘贴一次' : '先填 Key'
    return ''
  }
  const check = async () => {
    const bad = wrong()
    if (bad) return setNote({ bad: true, text: bad })
    setBusy(true)
    setNote(null)
    stop.current = new AbortController()
    try {
      const found = await listModels({ base, key: d.key.trim() }, stop.current.signal)
      models = { base, list: found }
      setList(found)
      setD(old => ({ ...old, base }))
      setNote({ text: found.length ? `连上了，有 ${found.length} 个模型` : '连上了，但列表是空的，模型名请自己填' })
    } catch (e) {
      if (e.kind === 'cancel') return
      setNote({ bad: true, text: e.message + (e.detail ? `。${e.detail}` : '') })
    } finally {
      setBusy(false)
    }
  }
  const send = e => {
    e.preventDefault()
    const bad = wrong() || (!d.image.trim() && !d.video.trim() && '图片模型和视频模型至少填一个')
    if (bad) return setNote({ bad: true, text: bad })
    commit({ base, key: d.key.trim(), image: d.image.trim(), video: d.video.trim(), keep: d.keep })
  }
  const clear = () => {
    models = { base: '', list: [] }
    setList([])
    commit({ base: '', key: '', image: '', video: '', keep: false }, true)
  }
  const had = readKeys().base || readKeys().key
  return (
    <Modal title="接口设置" close={close} dirty>
      <form className="fields setupForm" onSubmit={send} autoComplete="off">
        <label>接口地址<input value={d.base} inputMode="url" spellCheck="false" autoCapitalize="off" autoCorrect="off" maxLength={300} placeholder="https://你的接口地址/v1" onChange={e => patch({ base: e.target.value })} /></label>
        <label>Key
          <span className="combo">
            <input type={show ? 'text' : 'password'} aria-label="Key" value={d.key} spellCheck="false" autoCapitalize="off" autoComplete="off" data-1p-ignore data-lpignore="true" maxLength={600} placeholder="粘贴你自己的 Key" onChange={e => patch({ key: e.target.value })} />
            <Tool label={show ? '藏起 Key' : '看一眼 Key'} className="comboPick" onClick={() => setShow(!show)}>{show ? <EyeOff /> : <Eye />}</Tool>
          </span>
        </label>
        <div className="probe"><button type="button" className="sub" disabled={busy} onClick={() => void check()}>{busy ? '正在读取' : '读取模型列表'}</button>{note && <p role={note.bad ? 'alert' : 'status'} className={note.bad ? 'bad' : ''}>{note.text}</p>}</div>
        <Model label="图片模型" kind="image" value={d.image} list={list} change={image => patch({ image })} />
        <Model label="视频模型" kind="video" value={d.video} list={list} change={video => patch({ video })} />
        <label className="tick"><input type="checkbox" checked={d.keep} onChange={e => patch({ keep: e.target.checked })} /><span>在这台设备上记住 Key</span></label>
        <p className="desc">通用 /v1 格式的接口都能填。Key 只存在这个浏览器里，直接发到上面的地址，不经过本站，也不会写进备份文件。{!d.keep && '没勾“记住”，关掉页面就清除。'}</p>
        <div className="actions">{had && <button type="button" className="danger" onClick={clear}>清除</button>}<i /><button type="button" className="sub" onClick={close}>取消</button><button className="primary" type="submit">保存</button></div>
      </form>
    </Modal>
  )
}
