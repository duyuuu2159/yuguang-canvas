<img src="./docs/duyu-cover.webp" width="100%" alt="Storyboards">

# Yuguang Canvas · 鱼光画布

[简体中文](README.md)　·　**[Run it](#start-here)**　·　[All projects](https://github.com/duyuuu2159/duyuuu2159/blob/main/PROJECTS.md)

The interface is in Chinese. A storyboard canvas that works well on a phone. Lay out photos, videos and sticky notes on one table, connect them with threads, and play them in order.

![The canvas on a desktop](docs/desktop.webp)

- Snapping, multi-select, group layout, undo and redo, by touch or keyboard
- Several boards, saved automatically, each exportable as a single backup file
- Full-screen playback in card order, or one long storyboard image
- Image and video generation through [Fishport](https://duyuuu.com/), with the price shown before you start
- A small darkroom: stir a glowing sea and send a frame to the canvas

No account, no server, no analytics. Without a key, everything works offline.

Try it online: [studio.duyuuu.com](https://studio.duyuuu.com/)

<a name="start-here"></a>

## Run it

Requires Node 22 or later.

```sh
npm install
npm run build
```

Then double-click `dist/index.html`, or run `npm start` for a local preview server. `dist` is fully static. To embed it in your own site with a back button, build with `HOME_LINK=/works npm run build`.

## Generation

Open “更多” (More) → “鱼令港 Key” and paste a Fishport key. Create one at [duyuuu.com/desk](https://duyuuu.com/desk/) and choose “全站万能” (all models) to cover both images and video. Costs come out of your Fishport balance.

| Purpose | Request |
|---|---|
| Available models | `GET /models` |
| Balance | `GET /usage` |
| Images | `POST /images/generations` |
| Video | `POST /videos`, then `GET /videos/:id` and `/content` |

- **The key stays in your browser.** It is cleared when the tab closes unless you choose to remember it. It is never written to boards or backup files.
- **Video is charged at the price shown, and only when it succeeds.** If the price has changed, the request is returned instead of costing more. Image prices are the lowest available line; the amount actually charged is shown when the image arrives.
- **Nothing is resent automatically after a failure.** A cancelled request may still be billed.
- **Unfinished videos can be resumed** within 24 hours after closing the page, without submitting again.
- **Selected pictures become the first and last frames of a video.** For images, the selected pictures are sent along as references, up to six at a time. Models that do not take references are left out of the list, and nothing is charged when no picture comes back.
- Automated tests run against a local mock API.

To point it somewhere else, edit `PORT` at the top of `src/canvas/provider.mjs`.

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
