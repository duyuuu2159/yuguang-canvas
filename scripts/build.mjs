// 打包到 dist/，双击 dist/index.html 就能用。
// 放进自己的网站时可以带上返回地址：HOME_LINK=/works npm run build
import fs from 'node:fs'
import path from 'node:path'
import { buildSync } from 'esbuild'

const home = process.env.HOME_LINK || '', used = new Set()
fs.rmSync('dist', { recursive: true, force: true })
fs.cpSync('static', 'dist', { recursive: true })
for (const [name, entry] of [['canvas', 'main.jsx'], ['tide', 'app.js']]) {
  const { metafile } = buildSync({
    entryPoints: [`src/${name}/${entry}`], outfile: `dist/${name}/app.js`, bundle: true, minify: true, metafile: true,
    platform: 'browser', format: 'iife', target: ['chrome107', 'firefox112', 'safari16'], charset: 'utf8', legalComments: 'eof',
    external: ['*.woff2'], loader: { '.webp': 'dataurl' },
    define: { 'process.env.NODE_ENV': '"production"', __HOME__: JSON.stringify(home) }
  })
  for (const f of Object.keys(metafile.inputs)) {
    const m = f.match(/.*node_modules\/((?:@[^/]+\/)?[^/]+)\//)
    if (m) used.add(m[0])
  }
}

// 打进包里的每个依赖都附上许可全文，少一份就停下
const parts = [fs.readFileSync('licenses/video-canvas.txt', 'utf8'), '标题字体 Yu Canvas SC：由 Noto Serif SC Bold 取子集并改名，© 2017-2024 Adobe\n\n' + fs.readFileSync('licenses/OFL.txt', 'utf8')]
for (const dir of [...used].sort()) {
  const { name, version, license } = JSON.parse(fs.readFileSync(path.join(dir, 'package.json'), 'utf8'))
  const own = fs.readdirSync(dir).find(f => /^licen[cs]e/i.test(f)), spare = `licenses/${name.replace('/', '-')}.txt`
  const file = own ? path.join(dir, own) : spare // 有的包漏带许可全文，从上游仓库补一份
  if (!fs.existsSync(file)) throw new Error(name + ' 没有许可文件')
  parts.push(`${name} ${version} (${license})\n\n` + fs.readFileSync(file, 'utf8'))
}
fs.writeFileSync('dist/canvas/NOTICE.txt', parts.map(p => p.trim()).join('\n\n' + '='.repeat(72) + '\n\n') + '\n')
for (const name of ['canvas', 'tide']) console.log(name, Math.round(fs.statSync(`dist/${name}/app.js`).size / 1024) + ' KB')
console.log('许可', used.size + ' 个依赖')
