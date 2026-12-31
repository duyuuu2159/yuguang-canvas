import React, { Component } from 'react'
import { createRoot } from 'react-dom/client'
import { ReactFlowProvider } from '@xyflow/react'
import '@xyflow/react/dist/style.css'
import './design.css'
import { App, saveFile } from './app.jsx'
import { pack } from './backup.mjs'
import { boot, createBoard } from './store.mjs'

// 放在网站的子目录里时跟随网站的浅色、深色设置，单独使用时跟随系统
try {
  const theme = localStorage.getItem('dy:r151:theme') ?? (!__HOME__.startsWith('/') && matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : '')
  if (theme === 'dark') {
    document.documentElement.dataset.theme = 'dark'
    document.querySelector('meta[name=theme-color]')?.setAttribute('content', '#182d31')
  }
} catch { /* 存储不可用时用浅色 */ }

const reopen = () => location.replace(location.pathname)

/** 界面出错时不留白屏：内容还在本机，可以重开、备份或换一张画布 */
class Guard extends Component {
  state = { broken: false, note: '' }
  static getDerivedStateFromError() { return { broken: true } }
  componentDidCatch(error) { console.error(error) }
  backup = async () => {
    try {
      const b = await boot(sessionStorage.getItem('yg:canvas:board'))
      saveFile(pack(b), b.title + '.yuboard')
      this.setState({ note: '已备份成文件' })
    } catch {
      this.setState({ note: '这张画布读不出来' })
    }
  }
  fresh = async () => {
    try {
      const b = await createBoard({ title: '未命名画布' })
      sessionStorage.setItem('yg:canvas:board', b.id)
    } finally {
      reopen()
    }
  }
  render() {
    if (!this.state.broken) return this.props.children
    return (
      <div className="broken" role="alert">
        <h1>画布出了点问题</h1>
        <p>最后一次保存的内容还在这台设备上</p>
        <button type="button" className="primary" onClick={reopen}>重新打开</button>
        <div><button type="button" className="sub" onClick={this.backup}>备份成文件</button><button type="button" className="sub" onClick={this.fresh}>换一张新画布</button></div>
        <p role="status">{this.state.note}</p>
      </div>
    )
  }
}

createRoot(document.getElementById('root')).render(<Guard><ReactFlowProvider><App /></ReactFlowProvider></Guard>)
