// Small helper functions that every "How Things Work" scene starts with. They are plain JavaScript, sent to the
// tsanim engine in front of each scene's own code (see public/tsanim-game/host.js). Only API names that exist in
// public/tsanim/src/clanim/api-docs.json are used: scene, add, play, wait, create, fadeIn, indicate, flash, wiggle,
// moveTo, setColor, always, setCamera, setBackground, laggedStart, and the shapes text, rectangle, circle, ellipse,
// dot, line, dashedLine, arrow, polygon, path. S() wraps scene() with the background and camera.
//
// Shapes: R box, C circle, T text, A arrow, L line, D dashed line, P closed outline, Z zigzag coil.
// Motion: along() finds a point on a closed loop, flow() makes a stream of dots that goes round it.

export const PRELUDE = `
const INK = "#e2e8f0"
const HOT = "#ef4444"
const WARM = "#fb923c"
const COLD = "#38bdf8"
const GOLD = "#fde047"
const GREEN = "#4ade80"
const GREY = "#64748b"
const PINK = "#f472b6"
function S(...steps) {
  return scene(setBackground("#0b1220"), setCamera({ zoom: 0.92, center: [0, -0.35, 0] }), ...steps)
}
function T(s, x, y, size, color) {
  return text(s, { at: [x, y], fontSize: size || 26, color: color || INK })
}
function R(x, y, w, h, color, op) {
  return rectangle({ width: w, height: h, at: [x, y], color: color || INK, fill: color || INK, fillOpacity: op === undefined ? 0.25 : op })
}
function C(x, y, r, color, op) {
  return circle({ radius: r, at: [x, y], color: color || INK, fill: color || INK, fillOpacity: op === undefined ? 0.3 : op })
}
function A(x1, y1, x2, y2, color) {
  return arrow([x1, y1], [x2, y2], { color: color || INK, tip: 0.25 })
}
function L(x1, y1, x2, y2, color) {
  return line([x1, y1], [x2, y2], { color: color || INK })
}
function D(x1, y1, x2, y2, color) {
  return dashedLine([x1, y1], [x2, y2], { color: color || GREY })
}
function P(pts, color, op) {
  return polygon(pts, { color: color || INK, fill: color || INK, fillOpacity: op === undefined ? 0 : op })
}
function Z(x, y, w, h, n, color) {
  const pts = [[x, y]]
  for (let i = 0; i < n; i++) {
    pts.push([x + w * (i % 2 === 0 ? 0.5 : -0.5), y - (h * (i + 0.5)) / n])
  }
  pts.push([x, y - h])
  return path(pts, { color: color || INK })
}
function H(s) {
  return text(s, { at: [0, 3.55], fontSize: 30, color: GOLD })
}
function along(pts, u) {
  const n = pts.length
  const lens = pts.map((p, i) => Math.hypot(pts[(i + 1) % n][0] - p[0], pts[(i + 1) % n][1] - p[1]))
  const total = lens.reduce((a, b) => a + b, 0)
  let d = (((u % 1) + 1) % 1) * total
  for (let i = 0; i < n; i++) {
    if (d <= lens[i] || i === n - 1) {
      const a = pts[i]
      const b = pts[(i + 1) % n]
      const k = lens[i] === 0 ? 0 : d / lens[i]
      return [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k]
    }
    d -= lens[i]
  }
  return pts[0]
}
function flow(id, count, pts, colorAt, speed, size, from) {
  const steps = []
  for (let i = 0; i < count; i++) {
    steps.push(always(id + i, (s, t) => {
      if (t < (from || 0)) return undefined
      const u = ((t - (from || 0)) * speed + i / count) % 1
      return dot({ at: along(pts, u), radius: size || 0.12, color: colorAt(u) })
    }))
  }
  return steps
}
function alongOpen(pts, u) {
  const k = Math.max(0, Math.min(1, u))
  const lens = []
  for (let i = 0; i < pts.length - 1; i++) lens.push(Math.hypot(pts[i + 1][0] - pts[i][0], pts[i + 1][1] - pts[i][1]))
  const total = lens.reduce((a, b) => a + b, 0)
  let d = k * total
  for (let i = 0; i < lens.length; i++) {
    if (d <= lens[i] || i === lens.length - 1) {
      const f = lens[i] === 0 ? 0 : d / lens[i]
      return [pts[i][0] + (pts[i + 1][0] - pts[i][0]) * f, pts[i][1] + (pts[i + 1][1] - pts[i][1]) * f]
    }
    d -= lens[i]
  }
  return pts[pts.length - 1]
}
function sinePts(x0, x1, y, amp, cycles, n) {
  const pts = []
  for (let i = 0; i <= n; i++) {
    const k = i / n
    pts.push([x0 + (x1 - x0) * k, y + amp * Math.sin(2 * Math.PI * cycles * k)])
  }
  return pts
}
function W(x0, x1, y, amp, cycles, color) {
  return path(sinePts(x0, x1, y, amp, cycles, Math.max(60, cycles * 24)), { color: color || GOLD })
}
function addAll(items) {
  return items.map((it) => add(it[0], it[1]))
}
function fadeAll(items, secs, lag) {
  return play({ runTime: secs || 2 }, laggedStart(items.map((it) => fadeIn(it[0], it[1])), { lagRatio: lag || 0.3 }))
}
function mix(a, b, k) {
  const p = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16))
  const x = p(a)
  const y = p(b)
  const kk = Math.max(0, Math.min(1, k))
  return "#" + x.map((v, i) => Math.round(v + (y[i] - v) * kk).toString(16).padStart(2, "0")).join("")
}
function arcPts(cx, cy, r, a0, a1) {
  const pts = []
  for (let i = 0; i <= 16; i++) {
    const a = a0 + ((a1 - a0) * i) / 16
    pts.push([cx + r * Math.cos(a), cy + r * Math.sin(a)])
  }
  return pts
}
function ARC(cx, cy, r, a0, a1, color) {
  return path(arcPts(cx, cy, r, a0, a1), { color: color || GOLD })
}
function waves(id, x, y, n, dir, color, gap) {
  const out = []
  for (let i = 0; i < n; i++) {
    out.push([id + i, ARC(x, y, 0.5 + i * (gap || 0.5), dir - 0.6, dir + 0.6, color)])
  }
  return out
}
`;
