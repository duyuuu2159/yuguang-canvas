<img src="./docs/duyu-cover.webp" width="100%" alt="多媒体分镜">

# 鱼光画布

[English](README.en.md)　·　**[运行](#start-here)**　·　[项目目录](https://github.com/duyuuu2159/duyuuu2159/blob/main/PROJECTS.zh-CN.md)

手机上也好用的分镜画布。把照片、视频和便签摆在一张桌面上，用线连起来，排好顺序直接放映。

![电脑上的画布](docs/desktop.webp)

- 拖动时自动对齐，可以多选、整组排列、撤销重做，触屏和键盘都能操作
- 可以建多张画布，自动保存，也能备份成一个文件带走
- 按卡片编号全屏放映，或者导出一张分镜长图
- 用[鱼令港](https://duyuuu.com/)的 Key 在画布里生成图片和视频，动手前先看到价格
- 附带一个小暗房：拨动一片发光的深海，把喜欢的一帧送进画布

没有账号，没有服务器，没有统计代码。不填 Key 时，整个画布都能离线用。

在线用：[studio.duyuuu.com](https://studio.duyuuu.com/)

<a name="start-here"></a>

## 运行

需要 Node 22 或更新的版本。

```sh
npm install
npm run build
```

然后双击 `dist/index.html`。想用本地网址预览就运行 `npm start`。

`dist` 是纯静态文件，放到任何静态空间都能用。如果要放进自己的网站，构建时可以加上返回地址，左上角会出现返回按钮：

```sh
HOME_LINK=/works npm run build
```

## 生成图片和视频

![手机上的画布、生成面板和生成中的卡片](docs/phone.webp)

在“更多”里打开“鱼令港 Key”，粘贴一把 Key 就行。没有的话去[“我的 Key”](https://duyuuu.com/desk/)建一把，选“全站万能”，图片和视频都能做。费用从你的鱼令港余额里扣。

选中便签再点“生成”，便签上的字就是描述。做视频时，选中的画面会当首帧，选两张就是首帧和尾帧。做好的画面会变成一张新卡片，并连到来源上。

| 用途 | 请求 |
|---|---|
| 能用的型号 | `GET /models` |
| 余额 | `GET /usage` |
| 图片 | `POST /images/generations` |
| 视频 | `POST /videos`，再用 `GET /videos/:id` 查进度，做好后取 `/content` |

几件要知道的事：

- **Key 存在浏览器里。** 默认关掉标签页就清除，勾选“记住”才会长期保留。它不会写进画布和备份文件，请求直接发到鱼令港。
- **视频按面板上的价格扣，做成才扣。** 价格变了会退回来让你重新看，不会多扣。图片的价格是最低的那条线路，实际扣了多少，做好时会告诉你。
- **不会自动重发。** 出错后由你决定要不要再试。取消之后，已经交上去的可能照样扣费。
- **视频可以接着取。** 没做完就关掉页面，24 小时内再打开会继续等，不会重新提交。
- **选中画面再点生成，就是拿它改图。** 一次最多带 6 张；哪些型号收参考图由鱼令港的型号列表说了算，不收的不会列出来。没画出来不扣费。
- 自动测试用的是本地假接口，不花钱。

想改接别的地址，改 `src/canvas/provider.mjs` 开头的 `PORT`。

## 数据存在哪里

画布和素材都在这个浏览器的 IndexedDB 里，清理浏览器数据会一起清掉。重要的画布请用“更多”里的“备份成文件”。

## 开发

```
src/canvas     画布
src/tide       潮汐暗房
static         页面、示例素材和字体
scripts        构建、本地预览、标题字体子集
test           测试，mock-api.cjs 是本地假接口
```

```sh
npm test                        # 单元测试，不需要浏览器
npx playwright install chromium
npm run build && npm run test:browser
```

也可以换浏览器跑：`node test/browser/generate.cjs webkit`，或者 `firefox`，要先装好对应的浏览器。

## 许可

代码和示例素材使用 [MIT](LICENSE) 许可。示例图片和视频都由暗房的代码渲染。

- 卡片排列的部分代码改自 [video-canvas](https://github.com/zaylora/video-canvas)，MIT，全文在 [licenses/video-canvas.txt](licenses/video-canvas.txt)
- 标题字体是 Noto Serif SC 的子集，使用 [SIL OFL 1.1](licenses/OFL.txt)
- 构建时会把打包进去的每个依赖的许可全文写进 `dist/canvas/NOTICE.txt`

---

接着逛　·　[FramePort](https://github.com/duyuuu2159/duyu-offline/tree/main/apps/frameport) — 视频抽帧
