// 弹窗：看大图、改名与说明、便签、长图、帮助；以及带键盘操作的菜单
import React, { useEffect, useRef, useState } from 'react'
import { Check, Download, Pencil, Share, Trash2, X } from 'lucide-react'
import { TONES } from './board.mjs'
import { Tool, useAsset } from './scene.jsx'
import { makeSheet } from './sheet.mjs'

// dirty：写了还没保存，这时误点弹窗外面不关
export function Modal({ title, close, children, wide = false, rename, dirty = false }) {
  const ref = useRef(null)
  useEffect(() => {
    const el = ref.current
    el.showModal()
    // 手机键盘弹出时，把弹窗托到键盘上面，保存按钮不被挡住
    const vv = window.visualViewport
    const lift = () => {
      const gap = vv.scale > 1.05 ? 0 : innerHeight - vv.height - vv.offsetTop
      el.style.setProperty('--kb', (gap > 60 ? Math.round(gap) : 0) + 'px')
    }
    vv?.addEventListener('resize', lift)
    vv?.addEventListener('scroll', lift)
    return () => {
      vv?.removeEventListener('resize', lift)
      vv?.removeEventListener('scroll', lift)
      el.close()
    }
  }, [])
  return (
    <dialog ref={ref} aria-label={title} onCancel={e => { if (e.target === ref.current) close() }} onClick={e => { if (e.target === ref.current && !dirty) close() }} className={wide ? 'wide' : ''}>
      <div className="box">
        <div className="modalHead">
          {rename
            ? <h2><button type="button" className="rename" aria-label={'改名：' + title} onClick={rename}><span>{title}</span><Pencil /></button></h2>
            : <h2>{title}</h2>}
          <Tool label="关闭" onClick={close}><X /></Tool>
        </div>
        {children}
      </div>
    </dialog>
  )
}

/** 菜单：打开后焦点进第一项，上下键移动，Esc 关闭并把焦点还回去 */
export function Menu({ items, close, className = '', label }) {
  const ref = useRef(null)
  useEffect(() => {
    const back = document.activeElement
    ref.current.querySelector('button:not(:disabled)')?.focus({ preventScroll: true })
    const outside = e => { if (!ref.current?.contains(e.target) && !back?.contains(e.target)) close(false) }
    addEventListener('pointerdown', outside, true)
    return () => {
      removeEventListener('pointerdown', outside, true)
      if (ref.current?.contains(document.activeElement) || document.activeElement === document.body) back?.focus({ preventScroll: true })
    }
  }, [])
  const key = e => {
    if (e.key === 'Escape' || e.key === 'Tab') {
      e.preventDefault()
      e.stopPropagation()
      return close()
    }
    const step = { ArrowDown: 1, ArrowUp: -1 }[e.key]
    if (!step) return
    e.preventDefault()
    e.stopPropagation()
    const all = [...ref.current.querySelectorAll('button:not(:disabled)')]
    all[(all.indexOf(document.activeElement) + step + all.length) % all.length]?.focus()
  }
  return (
    <div ref={ref} className={'menu ' + className} role="menu" aria-label={label} onKeyDown={key}>
      {items.map(([Icon, text, act, disabled]) => (
        <button key={text} type="button" role="menuitem" disabled={disabled} onClick={() => { close(); act() }}><Icon />{text}</button>
      ))}
    </div>
  )
}

const suffix = d => (d.blob?.type.split('/')[1] || d.src?.split('.').pop() || 'jpg').replace('jpeg', 'jpg').replace('quicktime', 'mov')

export function Asset({ node, close, remove, rename }) {
  const d = node.data, url = useAsset(d)
  return (
    <Modal wide title={d.title} close={close} rename={rename}>
      <div className="viewer">
        {d.kind === 'video' ? <video controls autoPlay muted playsInline loop src={url} /> : <img alt={d.title} src={url} />}
      </div>
      {d.prompt && <p className="desc">{d.prompt}</p>}
      <div className="actions">
        <button type="button" className="danger" onClick={() => remove(node.id)}><Trash2 />移除</button><i />
        <button type="button" className="sub" onClick={rename}>{d.prompt ? '改说明' : '加说明'}</button>
        <a download={d.title + '.' + suffix(d)} href={url} className="primary"><Download />下载</a>
      </div>
    </Modal>
  )
}

/** 图片和视频的名称、画面说明 */
export function Details({ node, close, commit }) {
  const [title, setTitle] = useState(node.data.title), [prompt, setPrompt] = useState(node.data.prompt ?? '')
  const send = e => {
    e.preventDefault()
    if (title.trim()) commit({ title: title.trim(), prompt: prompt.trim() || undefined })
  }
  return (
    <Modal title="名称和说明" close={close} dirty={title !== node.data.title || prompt !== (node.data.prompt ?? '')}>
      <form className="fields" onSubmit={send}>
        <label>名称<input autoFocus value={title} maxLength={36} onChange={e => setTitle(e.target.value)} /></label>
        <label>画面说明<textarea value={prompt} maxLength={1000} rows="4" placeholder="这个镜头拍什么，会印在分镜长图里" onChange={e => setPrompt(e.target.value)} /></label>
        <div className="actions"><i /><button type="button" className="sub" onClick={close}>取消</button><button className="primary" disabled={!title.trim()} type="submit">保存</button></div>
      </form>
    </Modal>
  )
}

// 新便签没保存就被关掉时留着草稿，下次打开接着写；点“取消”才丢弃
let draft = null
export function Note({ node, close, commit, remove }) {
  const first = node ? node.data : draft ?? {}
  const [value, setValue] = useState(first.prompt ?? ''), [tone, setTone] = useState(first.tone ?? '')
  useEffect(() => { if (!node) draft = value.trim() ? { prompt: value, tone } : null }, [value, tone])
  const send = e => {
    e?.preventDefault()
    if (!value.trim()) return
    if (!node) draft = null
    commit(value.trim(), tone)
  }
  return (
    <Modal title={node ? '编辑便签' : '添加便签'} close={close} dirty={value !== (node?.data.prompt ?? '')}>
      <form className="noteForm" onSubmit={send} onKeyDown={e => { if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) send(e) }}>
        <textarea autoFocus value={value} onChange={e => setValue(e.target.value)} maxLength={4000} rows="6" placeholder="写一个镜头，或者一句想法" aria-label="便签内容" />
        <div className="tones" role="radiogroup" aria-label="便签颜色">
          {TONES.map(([id, name]) => (
            <label key={id} title={name}><input type="radio" name="tone" checked={tone === id} onChange={() => setTone(id)} aria-label={name} /><span className={'swatch tone-' + (id || 'yellow')}>{tone === id && <Check />}</span></label>
          ))}
        </div>
        <div className="actions">
          {node && <button type="button" className="danger" onClick={() => remove(node.id)}><Trash2 />移除</button>}<i />
          <button type="button" className="sub" onClick={() => { if (!node) draft = null; close() }}>取消</button>
          <button className="primary" disabled={!value.trim()} type="submit">保存</button>
        </div>
      </form>
    </Modal>
  )
}

export function Sheet({ title, nodes, edges, close }) {
  const [out, setOut] = useState(null), [failed, setFailed] = useState(false)
  useEffect(() => {
    let alive = true, url
    makeSheet(title, nodes, edges).then(r => {
      if (!alive) return
      url = URL.createObjectURL(r.blob)
      setOut({ ...r, url, file: new File([r.blob], title + '-分镜.jpg', { type: 'image/jpeg' }) })
    }).catch(() => alive && setFailed(true))
    return () => {
      alive = false
      if (url) URL.revokeObjectURL(url)
    }
  }, [])
  const share = out && matchMedia('(pointer: coarse)').matches && navigator.canShare?.({ files: [out.file] })
  return (
    <Modal wide title="分镜长图" close={close}>
      <div className="viewer long" tabIndex={0} role="group" aria-label="长图预览">
        {out ? <img src={out.url} alt={title + '的分镜长图'} /> : <p role="status">{failed ? '没拼成，可能是照片太多，移走几张再试' : '正在拼图'}</p>}
      </div>
      {out?.missing > 0 && <p className="desc">有 {out.missing} 张画面没读出来，长图里留了空位</p>}
      <div className="actions"><i />
        {share && <button type="button" className="sub" onClick={() => navigator.share({ files: [out.file] }).catch(() => {})}><Share />分享</button>}
        {out && <a className="primary" download={out.file.name} href={out.url}><Download />保存图片</a>}
      </div>
    </Modal>
  )
}

const KEYS = [['Ctrl Z', '撤销'], ['Ctrl Shift Z', '重做'], ['Ctrl D', '复制一份'], ['Ctrl C / V', '复制、粘贴'], ['Ctrl A', '全选'], ['Shift 拖动', '框选'], ['方向键', '微调位置'], ['Enter', '打开选中的卡片'], ['Delete', '移除'], ['Ctrl 0', '看全部']]

export function Help({ close }) {
  const mouse = matchMedia('(pointer: fine)').matches
  return (
    <Modal title="使用画布" close={close}>
      <dl>
        <dt>移动</dt><dd>按住卡片拖动，靠近别的卡片会自动对齐。拖空白处移动画布，双指缩放。</dd>
        <dt>连线</dt><dd>选中卡片，点“连线”，再点要连到的卡片。点中连线可以剪断。</dd>
        <dt>多选</dt><dd>选中卡片，点“多选”，再点其他卡片，可以一起移动、排列、复制和移除。</dd>
        <dt>大小</dt><dd>选中卡片后，拖右下角的圆角。</dd>
        <dt>生成</dt><dd>先选中便签或画面，再点“生成”，会用上选中的文字，做视频时选中的画面当首帧和尾帧。图片和视频由鱼令港生成，先在“更多”里填一把 Key，费用从你的余额里扣。</dd>
        <dt>放映</dt><dd>按卡片上的编号一张张播放。点左右两侧切换，点中间暂停。</dd>
        <dt>保存</dt><dd>改动会自动存在这台设备的浏览器里，只有点“生成”时才会把描述和参考图发到鱼令港。清理浏览器数据会一起清掉，重要的画布请备份成文件。</dd>
      </dl>
      {mouse && <><h3>键盘</h3><dl className="keys">{KEYS.map(([k, v]) => <div key={k}><dt><kbd>{k}</kbd></dt><dd>{v}</dd></div>)}</dl></>}
      <div className="actions"><a className="sub" href="./NOTICE.txt" target="_blank" rel="noreferrer">开源许可</a><i /><button type="button" className="primary" onClick={close}>知道了</button></div>
    </Modal>
  )
}
