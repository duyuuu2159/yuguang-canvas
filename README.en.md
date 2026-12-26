<img src="./docs/duyu-cover.webp" width="100%" alt="Storyboards">

# Yuguang Canvas · 鱼光画布

[简体中文](README.md)　·　**[Run it](#start-here)**　·　[All projects](https://github.com/duyuuu2159/duyuuu2159/blob/main/PROJECTS.md)

The interface is in Chinese. A storyboard canvas that works well on a phone. Lay out photos, videos and sticky notes on one table, connect them with threads, and play them in order.

![The canvas on a desktop](docs/desktop.webp)

- Snapping, multi-select, group layout, undo and redo, by touch or keyboard
- Several boards, saved automatically, each exportable as a single backup file
- Full-screen playback in card order, or one long storyboard image
- Image and video generation through an API you bring yourself
- A small darkroom: stir a glowing sea and send a frame to the canvas

No account, no server, no analytics. Without an API configured, everything works offline.

<a name="start-here"></a>

## Run it

Requires Node 22 or later.

```sh
npm install
npm run build
```

Then double-click `dist/index.html`, or run `npm start` for a local preview server. `dist` is fully static. To embed it in your own site with a back button, build with `HOME_LINK=/works npm run build`.

## Generation

Open “更多” (More) → “接口设置” (API settings) and enter a base URL, your own key and model names. Any API that follows the common `/v1` format can be used, and no provider is built in.

| Purpose | Request |
|---|---|
| List models | `GET /models` |
| Text to image | `POST /images/generations` |
| With reference images | `POST /images/edits` |
| Models that only draw in chat | `POST /chat/completions` |
| Video | `POST /videos`, falling back to `POST /video/generations` |

- **The key stays in your browser.** It is cleared when the tab closes unless you choose to remember it. It is never written to boards or backup files, and requests go straight to the address you entered.
- **The API must allow cross-origin browser requests.**
- **Nothing is resent automatically after a failure**, so you are not billed twice by accident. A cancelled request may still be billed by the provider.
- **Unfinished videos can be resumed** within 24 hours after closing the page, without submitting again.
- Automated tests run against a local mock API. Implementations differ, especially for video, so try a short clip first.

Boards and media live in this browser's IndexedDB. Clearing browser data removes them, so back up anything important.

## Development

```sh
npm test
npx playwright install chromium
npm run build && npm run test:browser
```

## License

Code and sample media are under the [MIT License](LICENSE). The sample images and video are rendered by the darkroom code. Card arrangement is partly adapted from [video-canvas](https://github.com/zaylora/video-canvas) (MIT, [full text](licenses/video-canvas.txt)). The title font is a subset of Noto Serif SC under the [SIL OFL 1.1](licenses/OFL.txt). Full license texts of bundled dependencies are written to `dist/canvas/NOTICE.txt` at build time.

---

Explore next　·　[FramePort](https://github.com/duyuuu2159/duyu-offline/tree/main/apps/frameport) — Video to frames
