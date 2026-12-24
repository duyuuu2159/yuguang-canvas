// 画布列表：新建、打开、改名、复制、备份、删除（可撤销）
import React, { useEffect, useRef, useState } from 'react'
import { Archive, Copy, Ellipsis, FolderOpen, Pencil, Plus, Trash2 } from 'lucide-react'
import { Modal } from './panels.jsx'
import { Tool } from './scene.jsx'
import { copyBoard, deleteBoard, listBoards, renameBoard, restoreBoard } from './store.mjs'

const pad = n => String(n).padStart(2, '0')
export function when(time, now = Date.now()) {
  const gone = now - time, d = new Date(time), clock = pad(d.getHours()) + ':' + pad(d.getMinutes())
  if (gone < 60e3) return '刚刚'
  if (gone < 3600e3) return Math.floor(gone / 60e3) + ' 分钟前'
  const day = t => new Date(t).setHours(0, 0, 0, 0), days = Math.round((day(now) - day(time)) / 864e5)
  if (days === 0) return '今天 ' + clock
  if (days === 1) return '昨天 ' + clock
  return `${d.getFullYear() === new Date(now).getFullYear() ? '' : d.getFullYear() + '年'}${d.getMonth() + 1}月${d.getDate()}日`
}

function Cover({ blob }) {
  const [url, setUrl] = useState('')
  useEffect(() => {
    if (!blob) return
    const uri = URL.createObjectURL(blob)
    setUrl(uri)
    return () => URL.revokeObjectURL(uri)
  }, [blob])
  return <span className="cover">{url && <img src={url} alt="" />}</span>
}

export function Boards({ current, ready, first, close, open, create, renamed, removed, backup, importFile }) {
  const [list, setList] = useState(first), [more, setMore] = useState(null), [naming, setNaming] = useState(null)
  const [gone, setGone] = useState(null), [used, setUsed] = useState(null), [busy, setBusy] = useState(false)
  const name = useRef(null)
  const load = () => listBoards().then(setList, () => {})
  useEffect(() => {
    // 当前画布写完、封面画好后再刷新一次
    ready.then(load, load)
    navigator.storage?.estimate?.().then(e => setUsed(e.usage), () => {})
  }, [])
  const act = async work => {
    if (busy) return
    setBusy(true)
    try { await work() } finally { setBusy(false) }
  }
  const saveName = async (b, value) => {
    setNaming(null)
    const title = value.trim()
    if (!title || title === b.title) return
    if (b.id === current) await renamed(title)
    else await renameBoard(b.id, title)
    setList(all => all.map(x => x.id === b.id ? { ...x, title } : x))
  }
  const erase = b => act(async () => {
    setMore(null)
    await deleteBoard(b.id)
    if (b.id === current) await removed()
    await load()
    setGone({ title: b.title, id: b.id })
  })
  return (
    <Modal wide title="我的画布" close={close}>
      <div className="boardsTop">
        <button type="button" className="primary" disabled={busy} onClick={() => act(create)}><Plus />新建画布</button>
        <button type="button" className="sub" onClick={importFile}><FolderOpen />打开备份</button>
      </div>
      {gone && (
        <p className="undoRow" role="status"><span>{gone.lost ? `“${gone.title}”已经清理，找不回来了` : `已删除“${gone.title}”`}</span>
          {!gone.lost && <button type="button" onClick={() => act(async () => { setGone(await restoreBoard(gone.id) ? null : { ...gone, lost: true }); await load() })}>撤销</button>}
        </p>
      )}
      <ul className="boards">
        {list.map(b => (
          <li key={b.id} className={b.id === current ? 'now' : ''}>
            {naming === b.id ? (
              <form className="nameForm" onSubmit={e => { e.preventDefault(); void saveName(b, name.current.value) }}>
                <input ref={name} autoFocus defaultValue={b.title} maxLength={32} aria-label="画布名称" onFocus={e => e.target.select()} onKeyDown={e => { if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); setNaming(null) } }} />
                <button className="primary" type="submit">保存</button>
              </form>
            ) : (
              <>
                <button type="button" className="boardOpen" disabled={busy} aria-current={b.id === current || undefined} onClick={() => b.id === current ? close() : act(() => open(b.id))}>
                  <Cover blob={b.cover} />
                  <span><b>{b.title}</b><small>{b.count ? b.count + ' 张卡片' : '还没有卡片'}，{when(b.updated)}</small></span>
                </button>
                <Tool label={'管理' + b.title} aria-expanded={more === b.id} onClick={() => setMore(more === b.id ? null : b.id)}><Ellipsis /></Tool>
              </>
            )}
            {more === b.id && (
              <div className="boardActs">
                <button type="button" onClick={() => { setMore(null); setNaming(b.id) }}><Pencil />改名</button>
                <button type="button" onClick={() => act(async () => { setMore(null); await copyBoard(b.id); await load() })}><Copy />复制</button>
                <button type="button" onClick={() => { setMore(null); void backup(b.id) }}><Archive />备份</button>
                <button type="button" className="danger" onClick={() => erase(b)}><Trash2 />删除</button>
              </div>
            )}
          </li>
        ))}
      </ul>
      <p className="used">只存在这台设备的浏览器里{used > 0 && `，本站共占用${used < 1e6 ? '不到 1' : ' ' + Math.round(used / 1e6)} MB`}</p>
    </Modal>
  )
}
