// 自动保存：内容真的变了才写；同一时间只有一次写入；写的过程中又有改动，写完接着写。
const print = s => [s.id, s.title, ...s.nodes.flatMap(n => [n.id, n.position.x, n.position.y, n.data]), ...s.edges.map(e => e.id)]
const same = (a, b) => !!a && !!b && a.length === b.length && a.every((x, i) => x === b[i])

export function createSaver({ write, onState, wait = 220 }) {
  let latest = null, saved = null, busy = null, timer = 0
  const dirty = () => !!latest && !same(saved, print(latest))

  async function loop() {
    while (dirty()) {
      const snapshot = latest
      try {
        await write(snapshot)
      } catch (error) {
        onState('failed', error)
        return false
      }
      saved = print(snapshot)
    }
    onState('saved')
    return true
  }
  function flush() {
    clearTimeout(timer)
    busy ??= loop().finally(() => { busy = null })
    return busy
  }
  return {
    dirty,
    flush,
    /** 刚从存储读出来的内容，不需要再写 */
    reset(snapshot) {
      clearTimeout(timer)
      latest = snapshot
      saved = print(snapshot)
      onState('saved')
    },
    update(snapshot) {
      latest = snapshot
      clearTimeout(timer)
      if (!dirty()) return
      onState('saving')
      timer = setTimeout(flush, wait)
    }
  }
}
