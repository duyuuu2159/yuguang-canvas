// 画布上的东西：卡片、改大小的角、连线、对齐参考线
import React, { createContext, memo, useContext, useEffect, useRef, useState } from 'react'
import { BaseEdge, EdgeLabelRenderer, getBezierPath, Handle, Position, useInternalNode, useReactFlow, ViewportPortal } from '@xyflow/react'
import { ImageOff, Play } from 'lucide-react'
import { ends, narrow } from './board.mjs'

export const Events = createContext(null)
export const Numbers = createContext(new Map())

export const Tool = ({ label, children, ...attrs }) => (
  <button type="button" title={label} aria-label={label} {...attrs}>{children}</button>
)

// 同一张图共用一个地址；不用了先留一会儿，卡片滚出再滚回时不会闪
const urls = new Map()
function hold(blob) {
  const hit = urls.get(blob) ?? { url: URL.createObjectURL(blob), users: 0, timer: 0 }
  clearTimeout(hit.timer)
  hit.users++
  urls.set(blob, hit)
  return hit.url
}
function release(blob) {
  const hit = urls.get(blob)
  if (!hit || --hit.users > 0) return
  hit.timer = setTimeout(() => {
    urls.delete(blob)
    URL.revokeObjectURL(hit.url)
  }, 20000)
}
export function useAsset(data, small = false) {
  const blob = (small && data.thumb) || data.blob
  const [url, setUrl] = useState(() => urls.get(blob)?.url)
  useEffect(() => {
    if (!blob) return setUrl(undefined)
    setUrl(hold(blob))
    return () => release(blob)
  }, [blob])
  return data.src || url
}

// 右下角拖动改大小，图片保持比例
function Grip({ id, data }) {
  const { mark, resize } = useContext(Events), flow = useReactFlow(), from = useRef(null)
  const stop = e => e.stopPropagation()
  const end = () => { from.current = null }
  const move = e => {
    const f = from.current
    if (!f) return
    const zoom = flow.getZoom(), dx = (e.clientX - f.x) / zoom, dy = (e.clientY - f.y) / zoom
    if (!f.moved) {
      if (Math.hypot(dx, dy) * zoom < 4) return
      f.moved = true
      mark()
    }
    const note = data.kind === 'note'
    const grow = note || Math.abs(dx) > Math.abs(dy) ? dx : dy * f.w / f.h
    const w = Math.round(Math.min(960, Math.max(note ? 180 : 140, f.w + grow)))
    resize(id, note ? { w } : { w, h: Math.round(f.h * w / f.w) })
  }
  return (
    <span
      className="grip nodrag nopan" title="拖动改大小" aria-hidden="true" onClick={stop} onDoubleClick={stop}
      onPointerDown={e => {
        stop(e)
        e.currentTarget.setPointerCapture(e.pointerId)
        from.current = { x: e.clientX, y: e.clientY, w: data.w, h: data.h, moved: false }
      }}
      onPointerMove={move} onPointerUp={end} onPointerCancel={end}
    />
  )
}

function Picture({ id, data }) {
  const { view } = useContext(Events), src = useAsset(data, true)
  if (!data.src && !data.blob) return <div className="lost"><ImageOff /><span>原图丢失</span></div>
  if (data.kind === 'image') return <img draggable="false" decoding="async" src={src} alt={data.title} />
  return (
    <>
      <video preload={data.poster ? 'none' : 'metadata'} src={src} muted playsInline poster={data.poster} aria-hidden="true" tabIndex={-1} />
      <Tool className="nodrag play" label={'播放' + data.title} onClick={() => view(id)}><Play /></Tool>
    </>
  )
}

export const Scene = memo(function Scene({ data, id, selected }) {
  const number = useContext(Numbers).get(id), down = narrow(), note = data.kind === 'note'
  return (
    <section className={`scene ${data.kind}${data.tone ? ' tone-' + data.tone : ''}`} style={{ width: data.w }}>
      {note ? <p>{data.prompt}</p> : (
        <>
          <div className="shot" style={{ aspectRatio: data.w + '/' + data.h }}><Picture id={id} data={data} /></div>
          <h2>{data.title}</h2>
        </>
      )}
      {number && <span className="number" aria-hidden="true">{number}</span>}
      <Handle type="target" position={down ? Position.Top : Position.Left} />
      <Handle type="source" position={down ? Position.Bottom : Position.Right} />
      {selected && <Grip id={id} data={data} />}
    </section>
  )
})

const place = n => ({ ...n.internals.positionAbsolute, w: n.measured.width, h: n.measured.height })
export const Thread = memo(function Thread({ id, source, target, selected }) {
  const a = useInternalNode(source), b = useInternalNode(target)
  if (!a?.measured?.width || !b?.measured?.width) return null
  const p = place(a), q = place(b), [from, to] = ends(p, q)
  // 两张叠在一起时线被盖住，端点也不单独浮在照片上
  const apart = p.x + p.w <= q.x || q.x + q.w <= p.x || p.y + p.h <= q.y || q.y + q.h <= p.y
  const [path] = getBezierPath({ sourceX: from.x, sourceY: from.y, sourcePosition: from.side, targetX: to.x, targetY: to.y, targetPosition: to.side, curvature: .3 })
  return (
    <>
      <BaseEdge id={id} path={path} interactionWidth={30} />
      <EdgeLabelRenderer>
        {apart && [from, to].map((at, i) => <i key={i} className={'pin' + (selected ? ' on' : '')} style={{ transform: `translate(${at.x}px,${at.y}px) translate(-50%,-50%)` }} />)}
      </EdgeLabelRenderer>
    </>
  )
})

export function Guides({ lines }) {
  const flow = useReactFlow()
  if (!lines.length) return null
  const thick = 1.5 / flow.getZoom()
  return (
    <ViewportPortal>
      {lines.map(l => (
        <i key={l.axis} className="guideline" style={{ transform: `translate(${l.x}px,${l.y}px)`, width: l.axis === 'x' ? thick : l.length, height: l.axis === 'x' ? l.length : thick }} />
      ))}
    </ViewportPortal>
  )
}
