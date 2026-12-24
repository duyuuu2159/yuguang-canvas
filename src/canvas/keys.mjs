// 接口设置和没做完的视频任务。都只存在这台设备的浏览器里，不进画布、不进备份文件。
const SET = 'yg:canvas:api', KEY = 'yg:canvas:key', FILMS = 'yg:canvas:films', DAY = 864e5

const read = (box, name) => { try { return box().getItem(name) } catch { return null } }
const write = (box, name, value) => {
  try {
    if (value) box().setItem(name, value)
    else box().removeItem(name)
  } catch { /* 存储不可用时只在这一页有效 */ }
}
const local = () => localStorage, tab = () => sessionStorage
const parse = (text, or) => { try { return JSON.parse(text) ?? or } catch { return or } }

let live = null
/** { base, key, image, video, keep }。没勾“记住”时 Key 只留在这个标签页，关掉就没了 */
export function readKeys() {
  if (live) return live
  const s = parse(read(local, SET), {}), kept = read(local, KEY)
  live = { base: s.base ?? '', image: s.image ?? '', video: s.video ?? '', key: kept ?? read(tab, KEY) ?? '', keep: !!kept }
  return live
}
export function saveKeys(next) {
  live = { ...next }
  const { base, image, video, key, keep } = live
  write(local, SET, base || image || video ? JSON.stringify({ base, image, video }) : '')
  write(local, KEY, keep ? key : '')
  write(tab, KEY, keep ? '' : key)
}
export const ready = (k, kind) => !!(k.base && k.key && k[kind])

/* 视频要等几分钟，任务编号先记下来，关掉页面再打开还能接着取 */
export const films = () => parse(read(local, FILMS), []).filter(f => f?.remote?.id && Date.now() - f.at < DAY)
export const keepFilm = film => write(local, FILMS, JSON.stringify([...films().filter(f => f.id !== film.id), film]))
export const dropFilm = id => {
  const rest = films().filter(f => f.id !== id)
  write(local, FILMS, rest.length ? JSON.stringify(rest) : '')
}
