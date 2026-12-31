import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Background, BackgroundVariant, experimental_useOnNodesChangeMiddleware as useChangeMiddleware, MiniMap, Panel, ReactFlow, useEdgesState, useNodesState, useReactFlow, useReactFlowStoreApi, useViewport } from '@xyflow/react'
import { ArrowLeft, Archive, Check, ChevronDown, CircleHelp, Columns3, Copy, Ellipsis, GalleryVertical, ImagePlus, KeyRound, LayoutGrid, ListChecks, Maximize, Minus, Paintbrush, Pencil, Play, Plus, Redo2, Rows3, Scissors, Spline, StickyNote, Trash2, Undo2, Waves, ZoomIn } from 'lucide-react'
import { animatePositions, ARRANGE_DURATION, arrangeNodes } from './arrange.mjs'
import { pack, unpack } from './backup.mjs'
import { after, beside, bounds, card, clone, example, freeSpot, link, measure, narrow, order, rect, size, sized, snap, tidy, uid, view } from './board.mjs'
import { Boards } from './boards.jsx'
import { Ghosts, useJobs } from './jobs.jsx'
import { saveKeys } from './keys.mjs'
import { Make, refill, Setup } from './make.jsx'
import { Asset, Details, Help, Menu, Note, Sheet } from './panels.jsx'
import { Events, Guides, Numbers, Scene, Thread, Tool } from './scene.jsx'
import { createSaver } from './saver.mjs'
import { makeCover } from './sheet.mjs'
import { Show } from './show.jsx'
import { boot, createBoard, listBoards, readBoard, revOf, saveBoard, setCover, sweep } from './store.mjs'

const HOME = __HOME__ // 放进自己的网站时，构建时填返回地址；不填就不显示返回按钮
const nodeTypes = { scene: Scene }, edgeTypes = { default: Thread }
const LIMIT = 48 * 1024 * 1024, STEPS = 50, CLIP = 'application/x-yu-cards', LAST = 'yg:canvas:board'
const calm = matchMedia('(prefers-reduced-motion: reduce)').matches
const coarse = matchMedia('(pointer: coarse)').matches
const typing = () => /^(TEXTAREA|INPUT)$/.test(document.activeElement?.tagName)
const isMedia = f => f.type.startsWith('image/') || f.type.startsWith('video/')
// 有的系统认不出 webp、heic 之类的文件，类型是空的，就按扩展名补上
const TYPES = { jpg: 'image/jpeg', jpeg: 'image/jpeg', png: 'image/png', webp: 'image/webp', gif: 'image/gif', avif: 'image/avif', heic: 'image/heic', heif: 'image/heif', mp4: 'video/mp4', m4v: 'video/mp4', mov: 'video/quicktime', webm: 'video/webm' }
const typed = f => {
  const type = !f.type && TYPES[f.name?.split('.').pop().toLowerCase()]
  return type ? new File([f], f.name, { type }) : f
}
const plain = list => list.map(x => ({ ...x, selected: false, dragging: false }))
const remember = id => { try { sessionStorage.setItem(LAST, id) } catch { /* 无痕模式 */ } }
const recall = () => { try { return sessionStorage.getItem(LAST) } catch { return null } }
const aria = {
  'node.a11yDescription.default': '按回车选中，方向键移动，Delete 移除，Esc 取消选中',
  'node.a11yDescription.keyboardDisabled': '按回车选中，Delete 移除，Esc 取消选中',
  'node.a11yDescription.ariaLiveMessage': ({ x, y }) => `已移动，横 ${Math.round(x)}，纵 ${Math.round(y)}`,
  'edge.a11yDescription.default': '按回车选中连线，Delete 剪断，Esc 取消',
  'minimap.ariaLabel': '缩略地图',
  'handle.ariaLabel': '连线圆点'
}
const FRAME = { image: { wide: [3, 2], square: [1, 1], tall: [2, 3] }, video: { wide: [16, 9], tall: [9, 16], square: [1, 1] } }
const KIND = { note: '便签', image: '图片', video: '视频' }
const nameOf = n => n.data.kind === 'note' ? (n.data.prompt || '').slice(0, 24) : n.data.title

// 给卡片补上朗读名称。原对象没变就返回同一份，拖一张不会连累其他卡片重画
const spoken = new WeakMap()
const speak = n => {
  if (!spoken.has(n)) spoken.set(n, { ...n, ariaLabel: `${KIND[n.data.kind]}：${nameOf(n)}`, domAttributes: { 'aria-roledescription': '卡片' } })
  return spoken.get(n)
}

export function saveFile(blob, name) {
  const a = document.createElement('a'), url = URL.createObjectURL(blob)
  a.href = url
  a.download = name.replace(/[\\/:*?"<>|]/g, '-')
  a.click()
  setTimeout(() => URL.revokeObjectURL(url), 60000)
}

function Zoom({ fit }) {
  const flow = useReactFlow(), { zoom } = useViewport()
  return (
    <div className="zoom">
      <Tool label="缩小" onClick={() => flow.zoomOut()}><Minus /></Tool>
      <span>{Math.round(zoom * 100)}%</span>
      <Tool label="放大" onClick={() => flow.zoomIn()}><Plus /></Tool>
      <Tool label="看全部" onClick={fit}><Maximize /></Tool>
    </div>
  )
}

export function App() {
  const flow = useReactFlow()
  const [nodes, setNodes, onNodesChange] = useNodesState([]), [edges, setEdges, onEdgesChange] = useEdgesState([])
  const [title, setTitle] = useState(''), [board, setBoard] = useState(null)
  const [state, setState] = useState('saved'), [toast, setToast] = useState(null)
  const [picked, setPicked] = useState({ nodes: [], edges: [] })
  const [mode, setMode] = useState(null) // null | { type: 'link', from, back } | { type: 'multi' }
  const [modal, setModal] = useState(null), [menu, setMenu] = useState(''), [pulling, setPulling] = useState(false)
  const [guides, setGuides] = useState([]), [steps, setSteps] = useState({ undo: 0, redo: 0 })
  const canvas = useRef(null), photos = useRef(null), backups = useRef(null)
  const now = useRef({}), rev = useRef(0), past = useRef([]), future = useRef([])
  const opened = useRef(false), focus = useRef(null), dragged = useRef(null), nudged = useRef(0), moving = useRef(0), clip = useRef(null), timer = useRef(0)
  now.current = { ...now.current, nodes, edges, title, id: board }
  const linking = mode?.type === 'link' ? mode : null, multi = mode?.type === 'multi'
  // 多选模式等同于一直按着多选键：点一下加入或移出，拖动时整组一起走
  const { optionsStore } = useReactFlowStoreApi()
  useEffect(() => { optionsStore.setState({ multiSelectionActive: multi }) }, [multi])

  const say = useCallback((text, action, hold = action ? 5200 : 2600) => {
    clearTimeout(timer.current)
    setToast({ text, action })
    timer.current = setTimeout(() => setToast(null), hold)
  }, [])
  const box = () => canvas.current.getBoundingClientRect()
  const move = v => flow.setViewport(v, { duration: calm ? 0 : 360 })

  /* ---------- 保存 ---------- */

  const saver = useMemo(() => createSaver({
    onState: (s, error) => {
      setState(s)
      if (s === 'failed') say(error?.name === 'QuotaExceededError' ? '这台设备存不下了，请备份后删掉一些画布' : '没存上，请先备份成文件', null, 8000)
    },
    write: async s => {
      const done = await saveBoard({ ...s, rev: rev.current })
      if (!done.conflict) return void (rev.current = done.rev)
      // 另一个窗口也改了：两份都留下
      const copy = await createBoard({ ...s, title: s.title.slice(0, 26) + '（本窗口）' })
      rev.current = copy.rev
      now.current.id = copy.id
      remember(copy.id)
      setBoard(copy.id)
      setTitle(copy.title)
      say('另一个窗口也改了这张画布，这里的改动已另存一份', null, 7000)
    }
  }), [say])

  const show = useCallback((b, seen = true) => {
    rev.current = b.rev
    focus.current = b.focus ?? null
    opened.current = false
    past.current = []
    future.current = []
    setSteps({ undo: 0, redo: 0 })
    setMode(null)
    setGuides([])
    setNodes(b.nodes)
    setEdges(b.edges)
    setTitle(b.title)
    setBoard(b.id)
    remember(b.id)
    if (seen) saver.reset({ id: b.id, title: b.title, nodes: b.nodes, edges: b.edges })
  }, [saver])

  useEffect(() => {
    let alive = true
    boot(recall()).then(b => {
      if (!alive) return
      show(b)
      if (b.alert) say(b.alert, null, 7000)
      else if (b.focus) say('暗房定格已放进画布')
      setTimeout(() => sweep().catch(() => {}), 4000)
    }).catch(() => {
      if (!alive) return
      // 存储被禁用时仍然能用，只是关掉就没了
      show({ id: uid(), rev: 0, ...example() })
      setState('failed')
      say('这个浏览器不让网页保存内容，做完请备份成文件', null, 9000)
    })
    return () => { alive = false }
  }, [])

  const dragging = nodes.some(n => n.dragging)
  useEffect(() => {
    if (board && !dragging) saver.update({ id: board, title, nodes, edges })
  }, [board, title, nodes, edges, dragging])
  useEffect(() => {
    const visible = async () => {
      if (document.hidden) return void saver.flush()
      // 回到这个窗口时，如果别处改过而这里没有，直接换成新的
      const { id } = now.current
      if (!id || saver.dirty() || await revOf(id).catch(() => rev.current) === rev.current) return
      const fresh = await readBoard(id).catch(() => null)
      if (!fresh || saver.dirty() || fresh.rev === rev.current) return
      show(fresh)
      opened.current = true
      say('已同步另一个窗口的改动')
    }
    const leave = () => { if (saver.dirty()) void saver.flush() }
    const warn = e => { if (saver.dirty() && state === 'failed') e.preventDefault() }
    document.addEventListener('visibilitychange', visible)
    addEventListener('focus', visible)
    addEventListener('pagehide', leave)
    addEventListener('beforeunload', warn)
    return () => {
      document.removeEventListener('visibilitychange', visible)
      removeEventListener('focus', visible)
      removeEventListener('pagehide', leave)
      removeEventListener('beforeunload', warn)
    }
  }, [saver, state])

  // 封面在离开画布和打开列表时才画，平时编辑不受影响
  const settle = async () => {
    const { id, nodes: list } = now.current
    await saver.flush()
    const cover = await makeCover(list).catch(() => null)
    if (cover) await setCover(id, cover).catch(() => {})
  }
  // 先读好清单再弹出，弹窗里的按钮不会因为内容后到而跳动
  const browse = async () => {
    const ready = settle(), list = await listBoards().catch(() => [])
    setModal({ type: 'boards', ready, list })
  }
  const openBoard = async id => {
    if (!await saver.flush()) return
    const b = await readBoard(id).catch(() => null)
    if (!b) return say('这张画布打不开了', null, 4000)
    show(b)
    setModal(null)
  }
  const newBoard = async (content = { title: '未命名画布' }) => {
    if (!await saver.flush()) return
    show(await createBoard(content))
    setModal(null)
  }

  // 列表会马上重读存储，所以改名要写完才算数
  const rename = async title => {
    mark()
    setTitle(title)
    const { id, nodes, edges } = now.current
    saver.update({ id, title, nodes, edges })
    await saver.flush()
  }

  /* ---------- 撤销与重做 ---------- */

  const count = () => setSteps({ undo: past.current.length, redo: future.current.length })
  const mark = useCallback(() => {
    const { nodes, edges, title } = now.current
    past.current = [...past.current.slice(1 - STEPS), { nodes, edges, title }]
    future.current = []
    count()
  }, [])
  const travel = useCallback((from, to) => {
    const step = from.current.pop()
    if (!step) return
    const { nodes, edges, title } = now.current
    to.current.push({ nodes, edges, title })
    moving.current++ // 打断正在播放的整理动画
    setMode(null)
    setTitle(step.title)
    setNodes(plain(step.nodes))
    setEdges(plain(step.edges))
    setToast(null)
    count()
  }, [])
  const undo = useCallback(() => travel(past, future), []), redo = useCallback(() => travel(future, past), [])
  const undoable = { label: '撤销', run: undo }

  /* ---------- 视野 ---------- */

  const fitAll = useCallback(() => {
    const r = box(), list = placed()
    if (list.length) move(view(list, r.width, r.height))
  }, [])
  const home = useCallback(() => {
    const r = box(), list = now.current.nodes
    if (!list.length) return
    const one = list.find(n => n.id === focus.current)
    if (narrow()) {
      if (one) return move(view([one], r.width, r.height))
      if (view(list, r.width, r.height).zoom < .55) {
        const v = view(list, r.width, r.height, 'width')
        return move(v.zoom >= .5 ? v : view([order(list, now.current.edges)[0]], r.width, r.height))
      }
    }
    fitAll()
  }, [])
  const measured = nodes.length > 0 && nodes.every(n => n.measured?.height)
  useEffect(() => {
    if (!measured || opened.current) return
    opened.current = true
    home()
  }, [measured, board])
  useEffect(() => {
    let width = box().width, t
    const watch = new ResizeObserver(() => {
      const next = box().width
      if (Math.abs(next - width) < 2) return
      width = next
      clearTimeout(t)
      t = setTimeout(home, 160)
    })
    watch.observe(canvas.current)
    return () => { clearTimeout(t); watch.disconnect() }
  }, [])
  const inView = b => {
    const r = box(), a = flow.flowToScreenPosition(b), z = flow.flowToScreenPosition({ x: b.x + b.w, y: b.y + b.h })
    return a.x >= r.left && a.y >= r.top && z.x <= r.right && z.y <= r.bottom - (narrow() ? 0 : 90)
  }
  const reveal = (b, whole) => {
    if (inView(b)) return
    const r = box(), tall = whole ? (r.height - (narrow() ? 32 : 180)) / b.h : 9
    flow.setCenter(b.x + b.w / 2, b.y + b.h / 2, { zoom: Math.min(flow.getZoom(), (r.width - 32) / b.w, tall), duration: calm ? 0 : 360 })
  }

  /* ---------- 卡片 ---------- */

  // 正在生成的占位也算占了地方
  const placed = () => [...now.current.nodes, ...now.current.jobs.list.current.filter(j => j.board === now.current.id).map(j => card(j.id, j.x, j.y, j))]
  const spot = (w, h, point) => {
    const r = box(), list = placed()
    if (narrow() && !point) return after(list)
    const c = point || flow.screenToFlowPosition({ x: r.left + r.width / 2, y: r.top + r.height * .42 })
    return freeSpot(list, c.x, c.y, w, h)
  }
  const add = (data, point) => {
    const n = card(uid(), 0, 0, data), s = size(n)
    n.position = spot(s.w, s.h, point)
    now.current = { ...now.current, nodes: [...now.current.nodes, n] }
    setNodes(list => [...list, n])
    reveal(rect(n))
  }
  const importFiles = async (files, point) => {
    const good = files.map(typed).filter(isMedia)
    if (!good.length) return files.length && say('只能放图片和视频')
    let done = 0, big = 0, bad = 0
    if (good.length > 3) say(`正在放进 ${good.length} 张`, null, 60000)
    for (const f of good) {
      if (f.size > LIMIT) { big++; continue }
      const shape = await measure(f)
      if (!shape && f.type.startsWith('image/')) { bad++; continue }
      if (!done++) mark()
      add({ ...(shape || sized()), kind: f.type.startsWith('video/') ? 'video' : 'image', title: f.name.replace(/\.[^.]+$/, '').slice(0, 36) || '本地作品', blob: f }, point)
    }
    if (done) navigator.storage?.persist?.().catch(() => {})
    say([done && `放进 ${done} 张`, big && `${big} 个超过 48 MB`, bad && `${bad} 张浏览器打不开`].filter(Boolean).join('，'))
  }
  const putNote = (prompt, tone) => {
    mark()
    add({ kind: 'note', title: '灵感便签', w: 300, h: Math.min(306, Math.max(68, Math.ceil(prompt.length / 14) * 34)), prompt, ...(tone && { tone }) })
  }
  const change = (id, diff) => {
    mark()
    setNodes(list => list.map(n => n.id === id ? { ...n, data: { ...n.data, ...diff } } : n))
  }
  const remove = ids => {
    const gone = new Set(ids)
    mark()
    setNodes(list => list.filter(n => !gone.has(n.id)))
    setEdges(list => list.filter(e => !gone.has(e.source) && !gone.has(e.target)))
    setModal(null)
    setMode(null)
    say(ids.length > 1 ? `已移除 ${ids.length} 张卡片` : '已移除卡片', undoable)
  }
  const cut = ids => {
    mark()
    setEdges(list => list.filter(e => !ids.includes(e.id)))
    say('连线已剪断', undoable)
  }
  const place = group => {
    if (!group.nodes.length) return
    const b = bounds(group.nodes), to = spot(b.w, b.h, narrow() ? null : { x: b.x + b.w / 2 + 40, y: b.y + b.h / 2 + 40 })
    const fresh = clone(group.nodes, group.edges, to.x - b.x, to.y - b.y)
    mark()
    setMode(null)
    setNodes(list => [...plain(list), ...fresh.nodes])
    setEdges(list => [...plain(list), ...fresh.edges])
    reveal({ ...b, ...to })
    say(`已复制 ${fresh.nodes.length} 张`, undoable)
  }
  const pickAll = () => setNodes(list => list.map(n => n.selected ? n : { ...n, selected: true }))

  const arrange = (how, some) => {
    const list = order(some ?? now.current.nodes, now.current.edges)
    if (!list.length) return
    const b = bounds(list), raw = arrangeNodes(list.map((n, i) => ({ ...n, position: { x: i, y: i } })), how)
    const to = tidy(list, how, new Map([...raw].map(([id, p]) => [id, { x: p.x + b.x, y: p.y + b.y }])))
    const run = ++moving.current
    mark()
    animatePositions({ getNodes: () => now.current.nodes, setNodes: f => run === moving.current && setNodes(f) }, to)
    focus.current = null
    setTimeout(() => {
      if (run !== moving.current) return
      const r = box(), all = now.current.nodes, shown = some ? all.filter(n => to.has(n.id)) : all
      move(view(shown, r.width, r.height, narrow() && how === 'column' ? 'width' : 'all'))
    }, ARRANGE_DURATION + 60)
  }

  /* ---------- 生成 ---------- */

  const land = (job, data, yuan) => {
    const n = card(uid(), job.x, job.y, data), have = new Set(now.current.nodes.map(x => x.id))
    if (job.stray) n.position = spot(size(n).w, size(n).h)
    const lines = job.from.filter(id => have.has(id)).map(id => link(id, n.id))
    mark()
    now.current = { ...now.current, nodes: [...now.current.nodes, n], edges: [...now.current.edges, ...lines] }
    setNodes(list => [...list, n])
    setEdges(list => [...list, ...lines])
    navigator.storage?.persist?.().catch(() => {})
    const paid = yuan ? `，扣了 ¥${yuan.toFixed(2)}` : ''
    if (!inView(rect(n))) say(`“${data.title}”做好了${paid}`, { label: '去看看', run: () => { setToast(null); reveal(rect(n), true) } })
    else if (paid) say('做好了' + paid)
  }
  const jobs = useJobs({ board, current: () => now.current.id, put: land, say })
  now.current.jobs = jobs
  const making = jobs.jobs.filter(j => j.board === board)

  const generate = ({ kind, prompt, count, refs, notes, ask }) => {
    setModal(null)
    const small = narrow(), gap = small ? 16 : 28, cols = count > 1 ? 2 : 1, rows = Math.ceil(count / cols)
    const full = sized(...FRAME[kind][ask.ratio]), k = small ? Math.min(1, (360 - gap * (cols - 1)) / cols / full.w) : 1
    const w = Math.round(full.w * k), h = Math.round(full.h * k), step = h + 62 + gap
    const group = { w: w * cols + gap * (cols - 1), h: step * rows - gap }
    // 放在来源的右边；手机上接在最下面
    const from = [...new Set([...notes, ...refs].map(n => n.id))], src = now.current.nodes.filter(n => from.includes(n.id)), b = src.length && bounds(src)
    const at = small || !b ? spot(group.w, group.h) : beside(placed(), b, group.w, group.h)
    jobs.start(Array.from({ length: count }, (_, i) => ({
      board, kind, prompt, from, w, h, x: at.x + i % cols * (w + gap), y: at.y + Math.floor(i / cols) * step,
      refs: refs.map(n => n.data), ask
    })))
    setNodes(plain) // 来源不再选中，操作条和高亮的连线不挡新卡片
    const r = box(), to = { ...at, ...group }, both = view([...src, { position: at, measured: { width: group.w, height: group.h } }], r.width, r.height)
    if (!small && both.zoom >= .5 && !inView(to)) move(both)
    else reveal(to, true)
  }
  const sources = list => ({ notes: list.filter(n => n.data.kind === 'note'), refs: list.filter(n => n.data.src || n.data.blob) })
  const make = () => {
    setMode(null)
    setModal({ type: 'make', ...sources(order(chosen, edges)) })
  }
  const redo2 = job => {
    refill(job)
    jobs.cancel(job.id)
    setModal({ type: 'make', back: true, ...sources(job.from.map(id => now.current.nodes.find(n => n.id === id)).filter(Boolean)) })
  }
  const setKeys = (keys, note, cleared) => {
    saveKeys(keys)
    jobs.resume()
    setModal(!cleared && modal.make ? { ...modal.make, back: true } : null)
    say(note)
  }

  /* ---------- 拖动吸附 ---------- */

  const onMove = useCallback(changes => {
    const moves = changes.filter(c => c.type === 'position' && c.position)
    if (moves.some(c => c.dragging)) {
      const { nodes } = now.current, to = new Map(moves.map(c => [c.id, c.position]))
      const group = nodes.filter(n => to.has(n.id)).map(n => ({ ...n, position: to.get(n.id) }))
      const r = box(), a = flow.screenToFlowPosition({ x: r.left, y: r.top }), z = flow.screenToFlowPosition({ x: r.right, y: r.bottom })
      const near = nodes.filter(n => !to.has(n.id)).map(rect).filter(o => o.x < z.x && o.x + o.w > a.x && o.y < z.y && o.y + o.h > a.y)
      const { dx, dy, lines } = group.length ? snap(bounds(group), near, 7 / flow.getZoom()) : { dx: 0, dy: 0, lines: [] }
      dragged.current = new Map(moves.map(c => [c.id, { x: c.position.x + dx, y: c.position.y + dy }]))
      changes = changes.map(c => dragged.current.has(c.id) && c.type === 'position' ? { ...c, position: dragged.current.get(c.id) } : c)
      setGuides(old => old.length || lines.length ? lines : old)
    } else if (moves.length && dragged.current) {
      // 松手时沿用吸附后的位置，不弹回原处
      const last = dragged.current
      changes = changes.map(c => c.type === 'position' && last.has(c.id) ? { ...c, position: last.get(c.id) } : c)
    } else if (moves.length) {
      // 方向键微调：连续按算一步
      if (Date.now() - nudged.current > 700) mark()
      nudged.current = Date.now()
    }
    return changes
  }, [])
  useChangeMiddleware(onMove)
  const dropped = () => {
    dragged.current = null
    setGuides([])
  }

  /* ---------- 连线与选择 ---------- */

  const connect = useCallback((source, target) => {
    setMode(null)
    if (!source || !target || source === target) return
    if (now.current.edges.some(e => e.source === source && e.target === target)) return say('这两张已经连上了')
    mark()
    setEdges(list => [...list, link(source, target)])
  }, [])
  // 拉线时不用对准圆点，松在卡片任何地方都算
  const onConnectEnd = (e, s) => {
    setPulling(false)
    if (s.isValid || !s.fromNode) return
    const p = e.changedTouches?.[0] ?? e
    const id = document.elementFromPoint(p.clientX, p.clientY)?.closest('.react-flow__node')?.dataset.id
    if (id && id !== s.fromNode.id) s.fromHandle?.type === 'target' ? connect(id, s.fromNode.id) : connect(s.fromNode.id, id)
  }
  const onNodeClick = (e, n) => {
    if (linking) return linking.back ? connect(n.id, linking.from) : connect(linking.from, n.id)
    if (multi) return
    const dot = e.target.closest?.('.react-flow__handle')
    if (dot) setMode({ type: 'link', from: n.id, back: dot.classList.contains('target') })
  }
  const onSelectionChange = useCallback(s => setPicked({ nodes: s.nodes.map(n => n.id), edges: s.edges.map(e => e.id) }), [])
  const open = useCallback(id => {
    const n = now.current.nodes.find(x => x.id === id)
    if (n) setModal({ type: n.data.kind === 'note' ? 'note' : 'asset', id })
  }, [])
  const events = useMemo(() => ({
    view: open,
    mark,
    resize: (id, diff) => setNodes(list => list.map(n => n.id === id ? { ...n, data: { ...n.data, ...diff } } : n))
  }), [])

  const chosen = nodes.filter(n => n.selected), lines = edges.filter(e => picked.edges.includes(e.id)), one = chosen.length === 1 ? chosen[0] : null
  const group = () => ({ nodes: chosen, edges })

  /* ---------- 备份 ---------- */

  const backup = async id => {
    const b = id && id !== board ? await readBoard(id).catch(() => null) : now.current
    if (!b) return say('这张画布读不出来', null, 4000)
    saveFile(pack(b), b.title + '.yuboard')
    say('画布已备份成文件')
  }
  const restore = async file => {
    if (!file) return
    try {
      await newBoard(await unpack(file))
      say('备份已打开，放在一张新画布里')
    } catch {
      say('这个文件不是画布备份，或者已经损坏', null, 4000)
    }
  }

  /* ---------- 键盘与剪贴板 ---------- */

  // 第一次回车只选中，已经选中再按才打开；所以要先记下按键之前选中的是谁
  const before = useRef(null)
  useEffect(() => {
    const note = () => {
      const list = now.current.nodes.filter(n => n.selected)
      before.current = list.length === 1 ? list[0].id : null
    }
    addEventListener('keydown', note, true)
    return () => removeEventListener('keydown', note, true)
  }, [])

  useEffect(() => {
    const key = e => {
      const mod = e.metaKey || e.ctrlKey, k = e.key.toLowerCase()
      if (mod && k === 's') {
        e.preventDefault()
        void saver.flush().then(ok => ok && say('已保存在这台设备'))
      }
      if (typing() || modal) return
      const act = mod
        ? { z: e.shiftKey ? redo : undo, y: redo, a: pickAll, d: () => place(group()), 0: fitAll }[k]
        : { '?': () => setModal({ type: 'help' }), escape: () => { setMenu(''); setMode(null) } }[k]
      if (act) {
        if (mod) e.preventDefault()
        act()
      } else if (k === 'enter' && before.current && document.activeElement?.dataset.id === before.current) {
        e.preventDefault() // 否则同一次回车会接着按下弹窗里的关闭按钮
        open(before.current)
      }
    }
    const copy = e => {
      if (typing() || modal || !chosen.length || String(getSelection())) return
      e.preventDefault()
      clip.current = { key: uid(), ...group() }
      e.clipboardData.setData('text/plain', chosen.map(n => n.data.prompt || n.data.title).join('\n\n'))
      e.clipboardData.setData(CLIP, clip.current.key)
      if (e.type === 'cut') remove(chosen.map(n => n.id))
      else say(`已复制 ${chosen.length} 张，可以粘贴到别的画布`)
    }
    const paste = e => {
      if (typing() || modal) return
      const files = [...e.clipboardData.files], text = e.clipboardData.getData('text/plain').trim()
      if (clip.current && e.clipboardData.getData(CLIP) === clip.current.key) place(clip.current)
      else if (files.length) void importFiles(files)
      else if (text) putNote(text.slice(0, 4000))
      else return
      e.preventDefault()
    }
    addEventListener('keydown', key)
    addEventListener('copy', copy)
    addEventListener('cut', copy)
    addEventListener('paste', paste)
    return () => {
      removeEventListener('keydown', key)
      removeEventListener('copy', copy)
      removeEventListener('cut', copy)
      removeEventListener('paste', paste)
    }
  })

  /* ---------- 给界面用的派生数据 ---------- */

  const sequence = useRef(new Map())
  const numbers = useMemo(() => {
    if (dragging) return sequence.current
    const list = order(nodes, edges), old = sequence.current
    if (list.length !== old.size || list.some((n, i) => old.get(n.id) !== i + 1)) sequence.current = new Map(list.map((n, i) => [n.id, i + 1]))
    return sequence.current
  }, [nodes, edges, dragging])
  const shown = useMemo(() => nodes.map(speak), [nodes])
  const names = nodes.map(n => n.id + nameOf(n)).join('|')
  const threads = useMemo(() => {
    const by = new Map(nodes.map(n => [n.id, nameOf(n)]))
    return edges.map(e => ({ ...e, ariaLabel: `连线：从${by.get(e.source)}到${by.get(e.target)}` }))
  }, [edges, names])

  const node = modal?.id ? nodes.find(n => n.id === modal.id) : null
  const close = () => setModal(null)
  // 选中的卡片在下方时，操作条换到上面，不挡住它
  const low = chosen.length > 0 && canvas.current && chosen.some(n => flow.flowToScreenPosition({ x: 0, y: n.position.y + size(n).h }).y > box().bottom - (innerWidth < 700 || innerHeight <= 500 ? 80 : 152))
  const play = () => {
    setMode(null)
    const frames = order(nodes, edges)
    setModal({ type: 'show', frames, start: one ? frames.findIndex(n => n.id === one.id) : 0 })
  }
  const status = { saved: '已保存', saving: '保存中', failed: '没存上' }[state]
  const none = !nodes.length

  return (
    <Events.Provider value={events}><Numbers.Provider value={numbers}>
      <div className={'app' + (linking || pulling ? ' linking' : '') + (multi ? ' multi' : '')}>
        <header className="top">
          {HOME && <a href={HOME} className="back" aria-label="回到作品页"><ArrowLeft /><span>作品页</span></a>}
          <div className="name">
            <strong>鱼光画布</strong>
            <button type="button" className="title" aria-haspopup="dialog" aria-label={title + '，打开画布列表'} disabled={!board} onClick={() => void browse()}><span>{title}</span><ChevronDown /></button>
          </div>
          <button type="button" className={'save ' + state} aria-label={status + '，保存画布'} title="只保存在这台设备的浏览器里" onClick={() => void saver.flush().then(ok => ok && say('已保存在这台设备'))}>{status}</button>
          <Tool label="撤销" disabled={!steps.undo} onClick={undo}><Undo2 /></Tool>
          <Tool label="重做" disabled={!steps.redo} onClick={redo}><Redo2 /></Tool>
          <Tool label="更多" aria-haspopup="menu" aria-expanded={menu === 'more'} onClick={() => setMenu(menu === 'more' ? '' : 'more')}><Ellipsis /></Tool>
          {menu === 'more' && (
            <Menu className="more" label="更多" close={() => setMenu('')} items={[
              [LayoutGrid, '我的画布', () => void browse()],
              [GalleryVertical, '导出分镜长图', () => setModal({ type: 'sheet', nodes: order(nodes, edges) }), none],
              [Archive, '备份成文件', () => void backup(), none],
              [KeyRound, '鱼令港 Key', () => setModal({ type: 'setup' })],
              [CircleHelp, '使用帮助', () => setModal({ type: 'help' })]
            ]} />
          )}
        </header>

        <section className="canvas" ref={canvas} aria-label="画布">
          <ReactFlow
            nodes={shown} edges={threads} nodeTypes={nodeTypes} edgeTypes={edgeTypes} ariaLabelConfig={aria}
            onNodesChange={onNodesChange} onEdgesChange={onEdgesChange} onSelectionChange={onSelectionChange}
            onNodeDragStart={mark} onNodeDragStop={dropped} onSelectionDragStart={mark} onSelectionDragStop={dropped}
            onNodeClick={onNodeClick} onNodeDoubleClick={(_, n) => !mode && open(n.id)}
            onConnect={c => connect(c.source, c.target)} onConnectStart={() => setPulling(true)} onConnectEnd={onConnectEnd} connectOnClick={false} connectionRadius={36}
            onBeforeDelete={async () => { mark(); return true }} onDelete={() => say('已移除', undoable)} deleteKeyCode={modal ? null : ['Backspace', 'Delete']}
            onPaneClick={() => setMode(null)}
            onDragOver={e => { e.preventDefault(); e.dataTransfer.dropEffect = 'copy' }}
            onDrop={e => { e.preventDefault(); void importFiles([...e.dataTransfer.files], flow.screenToFlowPosition({ x: e.clientX, y: e.clientY })) }}
            minZoom={.08} maxZoom={2.4} nodeDragThreshold={coarse ? 6 : 2} panOnScroll={!coarse} zoomOnDoubleClick={false}
            onlyRenderVisibleElements={nodes.length > 60} elevateNodesOnSelect elevateEdgesOnSelect={false} proOptions={{ hideAttribution: true }}
          >
            <Background variant={BackgroundVariant.Dots} gap={32} size={2} color="var(--dot)" />
            <Guides lines={guides} />
            <Ghosts jobs={making} again={jobs.again} cancel={jobs.cancel} edit={redo2} setup={() => setModal({ type: 'setup' })} />
            {nodes.length > 8 && <Panel position="bottom-left" className="mapBox"><MiniMap pannable zoomable style={{ width: 168, height: 112 }} nodeColor="var(--mapnode)" maskColor="var(--mapmask)" /></Panel>}
          </ReactFlow>
          {!board && <p className="opening" role="status">正在打开</p>}
          {board && none && !making.length && (
            <div className="welcome">
              <h1>画布空了</h1><p>放一张照片，或者写下第一个镜头</p>
              <button type="button" className="sub" onClick={() => { mark(); const e = example(); setNodes(e.nodes); setEdges(e.edges); opened.current = false }}>放入示例分镜</button>
            </div>
          )}
          {!linking && (chosen.length > 0 || lines.length > 0) && (
            <div className={'pick' + (low ? ' up' : '')} role="toolbar" aria-label="选中的内容">
              {one && !multi && <Tool label={{ note: '编辑便签', image: '看大图', video: '播放视频' }[one.data.kind]} onClick={() => open(one.id)}>{one.data.kind === 'note' ? <Pencil /> : one.data.kind === 'video' ? <Play /> : <ZoomIn />}{{ note: '编辑', image: '看大图', video: '播放' }[one.data.kind]}</Tool>}
              {one && !multi && nodes.length > 1 && <Tool label="连线到另一张" onClick={() => setMode({ type: 'link', from: one.id })}><Spline />连线</Tool>}
              {chosen.length > 1 && <Tool label="竖排选中的卡片" onClick={() => arrange('column', chosen)}><Rows3 />竖排</Tool>}
              {chosen.length > 1 && <Tool label="横排选中的卡片" onClick={() => arrange('row', chosen)}><Columns3 />横排</Tool>}
              {chosen.length > 1 && <Tool label="用选中的卡片生成" onClick={make}><Paintbrush />生成</Tool>}
              {chosen.length > 0 && <Tool label="复制一份" onClick={() => place(group())}><Copy />复制</Tool>}
              {one && !multi && nodes.length > 1 && <Tool label="多选卡片" onClick={() => setMode({ type: 'multi' })}><ListChecks />多选</Tool>}
              {chosen.length > 0
                ? <Tool label="移除选中卡片" className="cut" onClick={() => remove(chosen.map(n => n.id))}><Trash2 />移除</Tool>
                : <Tool label="剪断连线" className="cut" onClick={() => cut(lines.map(e => e.id))}><Scissors />剪断</Tool>}
            </div>
          )}
        </section>

        {linking ? (
          <div className="dock guide" role="toolbar" aria-label="连线"><Spline /><span role="status">点一下要连到的卡片</span><Tool label="取消连线" onClick={() => setMode(null)}>取消</Tool></div>
        ) : multi ? (
          <div className="dock guide" role="toolbar" aria-label="多选"><Check /><span role="status">选了 {chosen.length} 张</span><Tool label="全选" onClick={pickAll}>全选</Tool><Tool label="完成多选" onClick={() => { setMode(null); setNodes(plain) }}>完成</Tool></div>
        ) : (
          <div className="dock" role="toolbar" aria-label="工具">
            {menu === 'arrange' && (
              <Menu label="整理" close={() => setMenu('')} items={[
                [Rows3, '竖排分镜', () => arrange('column')], [Columns3, '横排分镜', () => arrange('row')], [LayoutGrid, '排成网格', () => arrange('grid')]
              ]} />
            )}
            <Tool label="添加便签" onClick={() => setModal({ type: 'note' })}><StickyNote />便签</Tool>
            <Tool label="导入照片或视频" onClick={() => photos.current.click()}><ImagePlus />导入</Tool>
            <Tool label="生成图片或视频" disabled={!board} onClick={make}><Paintbrush />生成</Tool>
            <a href="../tide/index.html" aria-label="去潮汐暗房定格一张"><Waves />暗房</a>
            <Tool label="整理卡片" aria-haspopup="menu" aria-expanded={menu === 'arrange'} disabled={none} onClick={() => setMenu(menu === 'arrange' ? '' : 'arrange')}><LayoutGrid />整理</Tool>
            <Tool label="看全部卡片" className="all" disabled={none} onClick={fitAll}><Maximize />全部</Tool>
            <Tool label="放映分镜" disabled={none} onClick={play}><Play />放映</Tool>
            <Zoom fit={fitAll} />
          </div>
        )}
        <input ref={photos} hidden type="file" accept="image/*,video/*" multiple onChange={e => { const list = [...e.target.files]; e.target.value = ''; void importFiles(list) }} />
        <input ref={backups} hidden type="file" onChange={e => { const f = e.target.files[0]; e.target.value = ''; void restore(f) }} />

        {modal?.type === 'boards' && (
          <Boards current={board} ready={modal.ready} first={modal.list} close={close} open={openBoard} create={() => newBoard()} backup={backup}
            renamed={rename} importFile={() => backups.current.click()}
            removed={async () => { const next = await boot(null).catch(() => null); show(next ?? await createBoard({ title: '未命名画布' })) }} />
        )}
        {modal?.type === 'show' && <Show frames={modal.frames} start={Math.max(0, modal.start)} close={close} />}
        {modal?.type === 'sheet' && <Sheet title={title} nodes={modal.nodes} edges={edges} close={close} />}
        {modal?.type === 'asset' && node && <Asset node={node} close={close} rename={() => setModal({ type: 'details', id: node.id })} remove={id => remove([id])} />}
        {modal?.type === 'details' && node && <Details node={node} close={close} commit={d => { change(node.id, d); close() }} />}
        {modal?.type === 'note' && (!modal.id || node) && <Note node={node} close={close} remove={id => remove([id])} commit={(prompt, tone) => { node ? change(node.id, { prompt, tone: tone || undefined }) : putNote(prompt, tone); close() }} />}
        {modal?.type === 'make' && <Make notes={modal.notes} refs={modal.refs} back={modal.back} close={close} start={generate} setup={refs => setModal({ type: 'setup', make: { ...modal, refs } })} />}
        {modal?.type === 'setup' && <Setup close={() => setModal(modal.make ? { ...modal.make, back: true } : null)} commit={setKeys} />}
        {modal?.type === 'help' && <Help close={close} />}
        <div className={'toast' + (toast && !menu ? ' visible' : '')} role="status">{toast?.text}{toast?.action && <button type="button" onClick={toast.action.run}>{toast.action.label}</button>}</div>
      </div>
    </Numbers.Provider></Events.Provider>
  )
}
