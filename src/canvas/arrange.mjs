/*!
Adapted from 连镜 (zaylora/video-canvas)
arrangeNodes: https://github.com/zaylora/video-canvas/blob/14e688ab03f42f67934fdf9d2e4133ad187de029/web/src/utils/canvas/arrange.ts
DEFAULT_NODE_SIZE: https://github.com/zaylora/video-canvas/blob/14e688ab03f42f67934fdf9d2e4133ad187de029/web/src/utils/canvas/placement.ts
animatePositions: https://github.com/zaylora/video-canvas/blob/14e688ab03f42f67934fdf9d2e4133ad187de029/web/src/components/canvas-editor/arrange-animation.ts
Changes: JS module with inline default size and stripped type declarations.

MIT License

Copyright (c) 2026 Smooth

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.

*/
export const DEFAULT_NODE_SIZE = {
    width: 576,
    height: 324
};
export const ARRANGE_GAP = {
    x: 120,
    y: 80
};
const FALLBACK = DEFAULT_NODE_SIZE;
const sizeOf = (node)=>({
        width: node.measured?.width ?? node.width ?? FALLBACK.width,
        height: node.measured?.height ?? node.height ?? FALLBACK.height
    });
export function arrangeNodes(nodes, mode) {
    const result = new Map();
    if (nodes.length === 0) return result;
    const left = Math.min(...nodes.map((node)=>node.position.x));
    const top = Math.min(...nodes.map((node)=>node.position.y));
    const sorted = [
        ...nodes
    ].sort((a, b)=>mode === "row" ? a.position.x - b.position.x || a.position.y - b.position.y : a.position.y - b.position.y || a.position.x - b.position.x);
    if (mode === "row" || mode === "column") {
        let cursor = mode === "row" ? left : top;
        for (const node of sorted){
            const size = sizeOf(node);
            result.set(node.id, mode === "row" ? {
                x: cursor,
                y: top
            } : {
                x: left,
                y: cursor
            });
            cursor += mode === "row" ? size.width + ARRANGE_GAP.x : size.height + ARRANGE_GAP.y;
        }
        return result;
    }
    const columns = Math.ceil(Math.sqrt(sorted.length));
    const colWidth = [];
    const rowHeight = [];
    sorted.forEach((node, index)=>{
        const size = sizeOf(node);
        const col = index % columns;
        const row = Math.floor(index / columns);
        colWidth[col] = Math.max(colWidth[col] ?? 0, size.width);
        rowHeight[row] = Math.max(rowHeight[row] ?? 0, size.height);
    });
    sorted.forEach((node, index)=>{
        const col = index % columns;
        const row = Math.floor(index / columns);
        const x = left + colWidth.slice(0, col).reduce((sum, w)=>sum + w + ARRANGE_GAP.x, 0);
        const y = top + rowHeight.slice(0, row).reduce((sum, h)=>sum + h + ARRANGE_GAP.y, 0);
        result.set(node.id, {
            x,
            y
        });
    });
    return result;
}
export const ARRANGE_DURATION = 260;
export function animatePositions({ getNodes, setNodes }, targets, onDone) {
    const from = new Map(getNodes().filter((node)=>targets.has(node.id)).map((node)=>[
            node.id,
            node.position
        ]));
    const start = performance.now();
    const step = (now)=>{
        const t = Math.min(1, (now - start) / ARRANGE_DURATION);
        const eased = 1 - Math.pow(1 - t, 3);
        setNodes((nodes)=>{
            const moved = nodes.map((node)=>{
                const to = targets.get(node.id);
                const origin = from.get(node.id);
                if (!to || !origin) return node;
                return {
                    ...node,
                    dragging: t < 1,
                    position: {
                        x: origin.x + (to.x - origin.x) * eased,
                        y: origin.y + (to.y - origin.y) * eased
                    }
                };
            });
            return t >= 1 && onDone ? onDone(moved) : moved;
        });
        if (t < 1) requestAnimationFrame(step);
    };
    requestAnimationFrame(step);
}
