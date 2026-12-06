/**
 * Over the playground's animation: a coordinate grid with the mouse position, and
 * click-to-select: the object under the mouse is boxed, its properties shown, and `onSelect`
 * is told (the playground highlights its code).
 */
import * as anim from "./anim.js";
import * as lay from "./layout.js";
import * as r from "./render.js";
import * as player from "./player.js";
import { atom } from "./util.js";
                                                 

export const state = atom                                                                                       ({ grid: false, selected: undefined });

const canvas = ()                                => player.app.deref()?.renderer?.domElement;

                                                                              

/** How scene units map to the canvas: { w, h, scale (units per css px), cx, cy }. */
function view()                   {
  const c = canvas();
  const sc = player.currentScene();
  if (!c || !sc) return undefined;
  const w = c.clientWidth, h = c.clientHeight;
  const cam = anim.stateAt(sc, player.state.deref().t).camera;
  const fh = r.fitHeight(lay.formats[sc.format ?? "landscape"], w / Math.max(1, h));
  const [cx, cy] = cam.center ?? [0, 0, 0];
  return { w, h, scale: fh / (cam.zoom || 1) / h, cx, cy };
}

const toScene = ({ w, h, scale, cx, cy }      , px        , py        )                   =>
  [cx + scale * (px - w / 2), cy + scale * (h / 2 - py)];
const toPx = ({ w, h, scale, cx, cy }      , [x, y]          )                   =>
  [w / 2 + (x - cx) / scale, h / 2 - (y - cy) / scale];

const fmt = (v        )         => v.toFixed(2);
const hex = ([r_, g, b]          )         =>
  "#" + [r_, g, b].map(x => Math.round(255 * x).toString(16).padStart(2, "0")).join("");

/** The properties of a mobject, for the panel: [[label, value] ...]. */
export function describe(id        , m         )                              {
  const [[x0, y0], [x1, y1]] = lay.bbox(m);
  const out                              = [
    ["id", String(id)], ["kind", m.kind],
    ["at", `${fmt(m.pos[0])}, ${fmt(m.pos[1])}`],
    ["size", `${fmt(x1 - x0)} x ${fmt(y1 - y0)}`],
  ];
  const a = m       ;
  if (a.text) out.push(["text", a.text]);
  if (m.kind === "group") out.push(["parts", m.children?.length ?? 0]);
  if (a.strokeColor) out.push(["stroke", hex(a.strokeColor)]);
  if (a.fillColor && (a.fillOpacity ?? 0) > 0) out.push(["fill", `${hex(a.fillColor)} at ${fmt(a.fillOpacity)}`]);
  if (m.opacity !== 1) out.push(["opacity", fmt(m.opacity)]);
  if (m.scale !== 1) out.push(["scale", fmt(m.scale)]);
  if ((m.rot?.[2] ?? 0) !== 0) out.push(["rotation", `${Math.round(180 * m.rot[2] / Math.PI)}\u00b0`]);
  if (m.fixed) out.push(["fixed", "stays on screen"]);
  return out;
}

/** The id of the smallest visible object whose box contains scene point p. */
export function pick(st       , [x, y]          )                     {
  const pad = 0.12;
  let best                              ;
  for (const [id, m] of Object.entries(st.mobs)                       ) {
    if (id.includes("/") || m.kind === "value" || !((m.opacity ?? 1) > 0)) continue;
    const [[x0, y0], [x1, y1]] = lay.bbox(m);
    if (x0 - pad <= x && x <= x1 + pad && y0 - pad <= y && y <= y1 + pad) {
      const area = Math.max(0.05, x1 - x0) * Math.max(0.05, y1 - y0);
      if (!best || area < best[1]) best = [id, area];
    }
  }
  return best?.[0];
}

// --- drawing ------------------------------------------------------------------------------------
function draw(overlay                   , panel             , readout             )       {
  const v = view();
  const sc = player.currentScene();
  if (!v || !sc) return;
  const { w, h } = v;
  const dpr = window.devicePixelRatio || 1;
  const ctx = overlay.getContext("2d") ;
  const st = anim.stateAt(sc, player.state.deref().t);
  const { grid, selected, mouse } = state.deref();
  overlay.width = w * dpr; overlay.height = h * dpr;
  overlay.style.width = `${w}px`; overlay.style.height = `${h}px`;
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.clearRect(0, 0, w, h);
  if (grid) {
    const [x0, y1] = toScene(v, 0, 0), [x1, y0] = toScene(v, w, h);
    const [ox, oy] = toPx(v, [0, 0]);
    ctx.font = "11px sans-serif";
    for (let i = Math.ceil(x0); i <= Math.floor(x1); i++) {
      const [px] = toPx(v, [i, 0]);
      ctx.strokeStyle = i === 0 ? "rgba(255,255,255,.55)" : "rgba(88,196,221,.22)";
      ctx.beginPath(); ctx.moveTo(px, 0); ctx.lineTo(px, h); ctx.stroke();
      ctx.fillStyle = "rgba(200,210,220,.75)";
      ctx.fillText(String(i), px + 3, oy - 4);
    }
    for (let j = Math.ceil(y0); j <= Math.floor(y1); j++) {
      const [, py] = toPx(v, [0, j]);
      ctx.strokeStyle = j === 0 ? "rgba(255,255,255,.55)" : "rgba(88,196,221,.22)";
      ctx.beginPath(); ctx.moveTo(0, py); ctx.lineTo(w, py); ctx.stroke();
      if (j !== 0) { ctx.fillStyle = "rgba(200,210,220,.75)"; ctx.fillText(String(j), ox + 4, py - 3); }
    }
  }
  if (mouse) { const [x, y] = toScene(v, mouse[0], mouse[1]); readout.textContent = `x ${fmt(x)}   y ${fmt(y)}`; }
  else readout.textContent = "";
  readout.style.display = grid || selected ? "block" : "none";
  const m = selected ? (st.mobs[selected]                       ) : undefined;
  if (selected && m) {
    const [[bx0, by0], [bx1, by1]] = lay.bbox(m);
    const [px0, py0] = toPx(v, [bx0, by1]), [px1, py1] = toPx(v, [bx1, by0]);
    ctx.strokeStyle = "#FFEA00"; ctx.lineWidth = 1.5;
    ctx.setLineDash([5, 4]);
    ctx.strokeRect(px0 - 4, py0 - 4, 8 + (px1 - px0), 8 + (py1 - py0));
    ctx.setLineDash([]);
    panel.style.display = "block";
    const esc = (s         ) => String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;");
    panel.innerHTML = `<div style="display:flex;justify-content:space-between;gap:12px"><b>${esc(selected)}</b>` +
      `<a data-close style="cursor:pointer;color:#8a929c">\u2715</a></div>` +
      describe(selected, m).map(([k, val]) => `<div><span style="color:#8a929c;display:inline-block;width:62px">${k}</span>${esc(val)}</div>`).join("");
  } else {
    panel.style.display = "none";
  }
}

function loop(overlay                   , panel             , readout             )       {
  requestAnimationFrame(() => {
    const { grid, selected } = state.deref();
    if (grid || selected) draw(overlay, panel, readout);
    else {
      overlay.getContext("2d") .clearRect(0, 0, overlay.width, overlay.height);
      panel.style.display = "none";
      readout.style.display = "none";
    }
    loop(overlay, panel, readout);
  });
}

export function select(id                    , onSelect                                  )       {
  state.swap(s => ({ ...s, selected: id }));
  onSelect(id);
}

/** Put the inspector over the player inside `container`. onSelect gets an id or undefined. */
export function attach(container             , onSelect                                  )                                 {
  const mk = (tag        , css        )              => {
    const e = document.createElement(tag);
    e.style.cssText = css;
    container.appendChild(e);
    return e;
  };
  const overlay = mk("canvas", "position:absolute;left:0;top:0;pointer-events:none;z-index:5")                     ;
  const panel = mk("div", "display:none;position:absolute;left:10px;top:10px;z-index:6;min-width:170px;max-width:280px;" +
    "background:rgba(21,24,29,.92);border:1px solid #3a414b;border-radius:6px;padding:8px 10px;" +
    "font:12px Menlo,Consolas,monospace;color:#ddd;line-height:1.6");
  const readout = mk("div", "display:none;position:absolute;right:10px;top:10px;z-index:6;background:rgba(21,24,29,.85);" +
    "border-radius:4px;padding:2px 8px;font:12px Menlo,Consolas,monospace;color:#9cdcfe");
  let down                              ;
  container.addEventListener("mousemove", e => {
    const c = canvas();
    if (!c) return;
    const b = c.getBoundingClientRect();
    state.swap(s => ({ ...s, mouse: [e.clientX - b.left, e.clientY - b.top] }));
  });
  container.addEventListener("mouseleave", () => state.swap(s => ({ ...s, mouse: undefined })));
  container.addEventListener("mousedown", e => { down = [e.clientX, e.clientY]; });
  container.addEventListener("mouseup", e => {
    const c = canvas(), sc = player.currentScene(), v = view();
    if (down && c && sc && v && Math.hypot(e.clientX - down[0], e.clientY - down[1]) < 4 && e.target === c) {   // a click, not an orbit
      const b = c.getBoundingClientRect();
      const p = toScene(v, e.clientX - b.left, e.clientY - b.top);
      select(pick(anim.stateAt(sc, player.state.deref().t), p), onSelect);
    }
  });
  panel.addEventListener("click", e => { if ((e.target               ).closest("[data-close]")) select(undefined, onSelect); });
  loop(overlay, panel, readout);
  return { overlay };
}

/** Switch the grid on or off; returns whether it is on now. */
export function toggleGrid()          {
  state.swap(s => ({ ...s, grid: !s.grid }));
  return state.deref().grid;
}
