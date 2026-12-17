/**
 * Draw a scene state { mobs, camera } with three.js.
 *
 * Each mobject gets a "node": a three.js Group plus the meshes for its kind.
 * Every frame we create, update or remove nodes to match the data (a tiny
 * reconciler). Fixed mobjects (`fixed: true`) go in an overlay scene drawn with
 * a 2D camera, so titles stay put while the 3D camera moves.
 */
import * as THREE from "three";
import { Line2 } from "three/examples/jsm/lines/Line2.js";
import { LineGeometry } from "three/examples/jsm/lines/LineGeometry.js";
import { LineMaterial } from "three/examples/jsm/lines/LineMaterial.js";
import * as g from "./geom.js";
import * as code from "./code.js";
import { toRgb } from "./color.js";
import { clamp01 } from "./rate.js";
import { atom, equal, keyOf } from "./util.js";
                                                                                   

export const frameHeight = 8;   // Manim frame: 8 units tall, origin at the centre

/** Everything setup creates: renderer, scenes, cameras, lights and the node table. */
                      
                
             
               
           
               
            
             
             
              
                          
                   
 

// ---------------------------------------------------------------
// Setup / teardown
// ---------------------------------------------------------------
/** Create renderer, scenes, cameras and lights. Returns the app. */
export function setup(parent             )      {
  const isBody = parent === document.body;
  const w = isBody ? window.innerWidth : parent.clientWidth;
  const h = isBody ? window.innerHeight : parent.clientHeight;
  const renderer = new THREE.WebGLRenderer({ antialias: true });
  const world = new THREE.Scene();
  const overlay = new THREE.Scene();
  const key = new THREE.DirectionalLight(0xffffff, 2.2);
  const ambient = new THREE.AmbientLight(0xffffff, 0.9);
  const spot = new THREE.SpotLight(0xffffff, 0);
  spot.decay = 0;
  spot.penumbra = 0.45;
  renderer.setPixelRatio(window.devicePixelRatio);
  renderer.setSize(Math.max(w, 1), Math.max(h, 1));
  renderer.setClearColor(0x000000);
  renderer.autoClear = false;
  key.position.set(-7, -9, 10);              // Manim's default light position
  world.add(key);
  world.add(ambient);
  world.add(key.target);
  world.add(spot);
  world.add(spot.target);
  parent.appendChild(renderer.domElement);
  const hudCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0.1, 200);
  hudCam.position.set(0, 0, 50);
  return {
    renderer, world, overlay, key, ambient, spot,
    ortho: new THREE.OrthographicCamera(-1, 1, 1, -1, 0.1, 200),
    persp: new THREE.PerspectiveCamera(30, 1, 0.1, 200),
    hudCam,
    nodes: new Map(),
  };
}

function disposeTree(root     )       {
  root.parent?.remove(root);
  root.traverse((o     ) => {
    o.geometry?.dispose();
    const m = o.material;
    if (m) {
      const t = m.map;
      if (t && !t.userData.shared) t.dispose();     // shared textures stay
      m.dispose();
    }
  });
}

/** Free GPU resources and remove the canvas, so hot reload doesn't leak. */
export function teardown({ renderer, nodes }     )       {
  for (const n of nodes.values()) disposeTree(n.root);
  nodes.clear();
  renderer.dispose();
  renderer.domElement.remove();
}

/**
 * Resize the drawing buffer (e.g. 1920x1080 for export) without changing
 * how big the canvas looks on the page.
 */
export function setSize({ renderer }     , w        , h        , pixelRatio        )       {
  renderer.setPixelRatio(pixelRatio);
  renderer.setSize(w, h, false);
}

// ---------------------------------------------------------------
// Camera
// ---------------------------------------------------------------
function setOrtho(cam     , halfH        , aspect        )       {
  cam.left = -(halfH * aspect);
  cam.right = halfH * aspect;
  cam.top = halfH;
  cam.bottom = -halfH;
  cam.updateProjectionMatrix();
}

let viewH = frameHeight;   // scene units the canvas shows top to bottom

/**
 * How tall a view must be (scene units) to show the whole w x h frame in a canvas
 * of this aspect: letterboxed, never cropped.
 */
export function fitHeight([w, h]          , aspect        )         {
  return Math.max(h, w / aspect);
}

/** Point the camera from Manim-style angles. Returns the active camera. */
function updateCamera(
  { ortho, persp, hudCam }                                         ,
  { projection, phi, theta, zoom, center, fov }        ,
  aspect        ,
  frame          ,
)      {
  const isPersp = projection === "persp";
  const cam = isPersp ? persp : ortho;
  const fh = fitHeight(frame, aspect);
  const d = isPersp ? (fh / 2) / Math.tan(g.deg(fov) / 2) / zoom : 50;
  const [cx, cy, cz] = center;
  const sp = Math.sin(phi), cp = Math.cos(phi);
  const st = Math.sin(theta), ct = Math.cos(theta);
  if (isPersp) {
    cam.fov = fov;
    cam.aspect = aspect;
    cam.updateProjectionMatrix();
  } else {
    setOrtho(cam, fh / 2 / zoom, aspect);
  }
  cam.position.set(cx + d * sp * ct, cy + d * sp * st, cz + d * cp);
  cam.up.set(-(cp * ct), -(cp * st), sp);   // screen-up; +y in the 2D view
  cam.lookAt(cx, cy, cz);
  setOrtho(hudCam, fh / 2, aspect);
  return cam;
}

// ---------------------------------------------------------------
// Nodes: one per mobject
// ---------------------------------------------------------------
/** Nodes are rebuilt when this changes (kind, surface grid, group shape). */
export function nodeKey(mob         )      {
  switch (mob.kind) {
    case "group": return ["group", (mob.children ?? []).map(nodeKey)];
    case "surface": return ["surface", mob.grid, mob.flat, mob.unlit];
    default: return [mob.kind];
  }
}

function gridGeometry([nu, nv]                  )      {
  const geom = new THREE.BufferGeometry();
  const n = (nu + 1) * (nv + 1);
  const idx           = [];
  for (let j = 0; j < nv; j++) for (let i = 0; i < nu; i++) {
    const a = j * (nu + 1) + i, b = a + 1, c = a + (nu + 1), d = c + 1;
    idx.push(a, b, d, a, d, c);
  }
  const uv           = [];
  for (let j = 0; j <= nv; j++) for (let i = 0; i <= nu; i++) uv.push(i / nu, j / nv);
  geom.setAttribute("position", new THREE.BufferAttribute(new Float32Array(3 * n), 3));
  geom.setAttribute("uv", new THREE.BufferAttribute(new Float32Array(uv), 2));
  geom.setIndex(idx);
  return geom;
}

// ---------------------------------------------------------------
// Textures: loaded or generated once, shared by every mesh that uses them
// ---------------------------------------------------------------
const textures = new Map             ();
/** Image textures still loading (export waits for them). */
export const loading = atom(0);

const css = (c       ) => {
  const [r, gg, b] = toRgb(c);
  return `rgb(${255 * r},${255 * gg},${255 * b})`;
};

function checkerCanvas([c1, c2]         , [nu, nv]          )                    {
  const cv = document.createElement("canvas");
  const ctx = cv.getContext("2d") ;
  const cell = 32;
  cv.width = nu * cell;
  cv.height = nv * cell;
  for (let i = 0; i < nu; i++) for (let j = 0; j < nv; j++) {
    ctx.fillStyle = css((i + j) % 2 === 0 ? c1 : c2);
    ctx.fillRect(i * cell, j * cell, cell, cell);
  }
  return cv;
}

/** Canvas from f(u, v) -> [r, g, b] (0..1), u left to right, v bottom to top. */
function pixelCanvas(f                                    , [w, h]          )                    {
  const cv = document.createElement("canvas");
  const ctx = cv.getContext("2d") ;
  const img = ctx.createImageData(w, h);
  const data = img.data;
  cv.width = w;
  cv.height = h;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const [r, gg, b] = f(x / (w - 1), 1 - y / (h - 1));
    const i = 4 * (x + y * w);
    data[i] = 255 * r; data[i + 1] = 255 * gg; data[i + 2] = 255 * b; data[i + 3] = 255;
  }
  ctx.putImageData(img, 0, 0);
  return cv;
}

// --- video textures: one <video> per clip, driven by the mobject's mediaT -------------
const videos = new Map                          ();    // texture spec key -> <video> element
const touched = new Set                  ();           // elements used by the frame being drawn
let videoMode                  = "seek";

/**
 * How videos follow the scene: "seek" (paused, jump to the exact time; scrubbing and
 * export) or "play" (let the browser play them; realtime preview, with sound).
 */
export function setVideoMode(mode                 )       {
  videoMode = mode;
}

/** The <video> element for a { video: src, key } spec (created once, shared). */
function videoEl(spec                                 )                   {
  const k = keyOf(spec);
  const found = videos.get(k);
  if (found) return found;
  const el = document.createElement("video");
  const done = (msg               ) => {
    loading.swap(n => n - 1);
    if (msg) console.warn(msg, spec.video);
  };
  el.crossOrigin = "anonymous";
  el.muted = true;
  el.playsInline = true;
  el.preload = "auto";
  loading.swap(n => n + 1);
  el.addEventListener("loadeddata", () => done(null), { once: true });
  el.addEventListener("error", () => done("clanim: could not load video"), { once: true });
  el.src = spec.video;
  videos.set(k, el);
  return el;
}

function seekVideo(el     , t        )       {
  if (Math.abs(el.currentTime - t) > 0.001) {
    if (!el.clanimSeeking) {
      el.clanimSeeking = true;
      loading.swap(n => n + 1);
      const fin = () => {                        // once, by "seeked" or the 5 s fallback
        if (el.clanimSeeking) {
          el.clanimSeeking = false;
          loading.swap(n => n - 1);
        }
      };
      el.addEventListener("seeked", fin, { once: true });
      setTimeout(fin, 5000);
    }
    el.currentTime = t;
  }
}

/** Put the element at media time t (seconds into the file). */
function driveVideo(el                  , t0        , volume         )       {
  if (el.readyState >= 1) {
    const d = el.duration;
    const t = Number.isFinite(d) && d > 0 ? Math.max(0, Math.min(t0, d - 0.001)) : Math.max(0, t0);
    const vol = Math.max(0, Math.min(1, volume ?? 1));
    touched.add(el);
    if (videoMode === "play") {
      el.muted = vol === 0;
      el.volume = vol;
      if (el.paused) {
        seekVideo(el, t);
        Promise.resolve(el.play()).catch(() => undefined);
      } else if (Math.abs(el.currentTime - t) > 0.3) {
        el.currentTime = t;
      }
    } else {
      if (!el.paused) el.pause();
      el.muted = true;
      seekVideo(el, t);
    }
  }
}

function pauseUnusedVideos()       {
  for (const el of videos.values()) if (!touched.has(el) && !el.paused) el.pause();
  touched.clear();
}

/**
 * The canvas a video's frames are copied into (WebGL can't always read a <video> directly,
 * e.g. headless Chrome; a 2D copy works everywhere).
 */
function videoCanvas(el     )                    {
  if (el.clanimCanvas) return el.clanimCanvas;
  const cv = document.createElement("canvas");
  cv.width = 2;
  cv.height = 2;
  el.clanimCanvas = cv;
  return cv;
}

/**
 * Copy the video's current frame into its canvas (at most 1920 px wide). Returns undefined (nothing
 * copied), "copied", or "resized" (the canvas changed size: the GPU texture must be made again).
 */
function copyFrame(el                  )                                   {
  const vw = el.videoWidth, vh = el.videoHeight;
  if (el.readyState >= 2 && vw > 0 && !el.seeking) {
    const cv = videoCanvas(el);
    const k = Math.min(1, 1920 / vw);
    const w = Math.round(k * vw), h = Math.round(k * vh);
    const resized = w !== cv.width || h !== cv.height;
    if (resized) { cv.width = w; cv.height = h; }
    cv.getContext("2d") .drawImage(el, 0, 0, w, h);
    return resized ? "resized" : "copied";
  }
  return undefined;
}

function videoTexture(spec                                 )      {
  const t = new THREE.CanvasTexture(videoCanvas(videoEl(spec)));
  t.minFilter = THREE.LinearFilter;
  t.generateMipmaps = false;
  return t;
}

/**
 * [sx, sy] for a mesh built as a [bw, bh] box, to show a picture of the file's shape:
 * "contain" fits it inside the box, "width" keeps the width (box built square), "height" the height.
 */
function fitScale(vw                    , vh                    , [bw, bh, mode]                           )                   {
  if (vw && vh && vw > 0 && vh > 0) {
    const a = vw / vh, b = bw / bh;
    switch (mode) {
      case "width": return [1, 1 / a];
      case "height": return [a, 1];
      default: return a > b ? [1, b / a] : [a / b, 1];
    }
  }
  return [1, 1];
}

/** The three.js texture for a texture spec (cached). */
function texture(spec             )      {
  const k = keyOf(spec);
  const found = textures.get(k);
  if (found) return found;
  let t     ;
  const s      = spec;
  if (typeof spec === "string") {
    loading.swap(n => n + 1);
    t = new THREE.TextureLoader().load(
      spec,
      () => loading.swap(n => n - 1),
      undefined,
      () => { loading.swap(n => n - 1); console.warn("clanim: could not load texture", spec); });
  } else if (s.video) {
    t = videoTexture(s);
  } else if (s.pixels) {
    t = new THREE.CanvasTexture(pixelCanvas(s.pixels, s.size ?? [256, 256]));
    if (s.nearest) t.magFilter = THREE.NearestFilter;
  } else {
    t = new THREE.CanvasTexture(checkerCanvas(s.checker, s.n ?? [16, 8]));
    t.magFilter = THREE.NearestFilter;
  }
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  t.userData.shared = true;
  textures.set(k, t);
  return t;
}

function makeNode(mob         )      {
  const root = new THREE.Group();
  const add = (o     ) => { o.frustumCulled = false; root.add(o); return o; };
  const lineMat = () => new LineMaterial({ transparent: true, depthWrite: false, linewidth: 4 }       );
  let node     ;
  switch (mob.kind) {
    case "curve":
      node = {
        fill: add(new THREE.Mesh(new THREE.BufferGeometry(),
                                 new THREE.MeshBasicMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide }))),
        stroke: add(new Line2(new LineGeometry(), lineMat())),
        holes: [],                           // extra strokes for holes (glyphs)
      };
      break;
    case "surface":
      node = {
        mesh: add(new THREE.Mesh(gridGeometry(mob.grid ),
                                 mob.unlit
                                   ? new THREE.MeshBasicMaterial({ side: THREE.DoubleSide })
                                   : new THREE.MeshStandardMaterial({ side: THREE.DoubleSide, flatShading: !!mob.flat, roughness: 0.55, metalness: 0.1 }))),
        last: undefined,
      };
      break;
    case "text":
    case "code":
      node = {
        mesh: add(new THREE.Mesh(new THREE.PlaneGeometry(1, 1),
                                 new THREE.MeshBasicMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide }))),
        cache: undefined,
      };
      break;
    case "group":
      node = {
        children: (mob.children ?? []).map(c => { const n = makeNode(c); root.add(n.root); return n; }),
      };
      break;
    default:
      throw new Error(`clanim render: no node for kind ${String(mob.kind)}`);
  }
  return { ...node, root, kind: mob.kind };
}

// --- curves ---------------------------------------------------------------
/** The first `draw` fraction (0..1) of a path, ending exactly at that fraction. */
function partialPath(path        , draw        )         {
  const f = clamp01(draw) * (path.length - 1);
  const k = Math.floor(f);
  const frac = f - k;
  const head = path.slice(0, k + 1);
  if (frac > 0 && k + 1 < path.length) head.push(g.lerpVec(path[k], path[k + 1], frac));
  return head;
}

/** Swap in a new geometry and dispose the old one (GPU memory is not GC'd). */
function setGeometry(obj     , geom     )       {
  const old = obj.geometry;
  obj.geometry = geom;
  old.dispose();
}

/**
 * True when this object was last built from the identical points (and draw
 * amount), so its GPU geometry can be kept. Shapes that don't move keep the
 * same points value from frame to frame.
 */
function unchanged(obj     , points     , extra     )          {
  const ud = obj.userData;
  if (points === ud.pts && equal(extra, ud.extra)) return true;
  ud.pts = points;
  ud.extra = extra;
  return false;
}

function updateLine(stroke     , points        , closed                     , mob         , op        , dr        , z        , px        )       {
  const strokeWidth = mob.strokeWidth ?? 0;
  const show = points.length >= 2 && strokeWidth > 0 && op > 0 && dr > 0;
  stroke.visible = show;
  stroke.renderOrder = z + 1;
  if (show) {
    const mat = stroke.material;
    const [r, gg, b] = mob.strokeColor ;
    if (!unchanged(stroke, points, [dr, closed])) {
      const path = partialPath(closed ? [...points, points[0]] : points, dr);
      const geom = new LineGeometry();
      geom.setPositions(new Float32Array(path.flat()));
      setGeometry(stroke, geom);
    }
    mat.color.setRGB(r, gg, b, THREE.SRGBColorSpace);
    mat.linewidth = strokeWidth * px;
    mat.opacity = op;
  }
}

function updateCurve(node     , mob         , op        , dr        , z        , px        )       {
  const { root, stroke, fill, holes } = node;
  const { points = [], closed, fillOpacity = 0, fillColor } = mob;
  const holePts = mob.holes ?? [];
  // stroke: the first `dr` of the outline, and of each hole
  updateLine(stroke, points, closed, mob, op, dr, z, px);
  const want = holePts.length;
  while (holes.length < want) {
    const l = new Line2(new LineGeometry(), new LineMaterial({ transparent: true, depthWrite: false, linewidth: 4 }       ));
    l.frustumCulled = false;
    root.add(l);
    holes.push(l);
  }
  holes.forEach((l     , i        ) => {
    if (i < want) updateLine(l, holePts[i], true, mob, op, dr, z, px);
    else l.visible = false;
  });
  // fill: fades in during the second half of the draw (like Manim's Create)
  const alpha = fillOpacity * op * clamp01(2 * dr - 1);
  const show = !!closed && alpha > 0;
  fill.visible = show;
  fill.renderOrder = z;
  if (show) {
    const v2 = (pts        ) => pts.map(([x, y]) => new THREE.Vector2(x, y));
    const mat = fill.material;
    const [r, gg, b] = fillColor ;
    if (!unchanged(fill, points, holePts)) {
      const shape = new THREE.Shape(v2(points));
      for (const h of holePts) shape.holes.push(new THREE.Path(v2(h)));
      setGeometry(fill, new THREE.ShapeGeometry(shape));
    }
    mat.color.setRGB(r, gg, b, THREE.SRGBColorSpace);
    mat.opacity = alpha;
  }
}

// --- surfaces -------------------------------------------------------------
function updateSurface(node     , mob         , op        , dr        , z        )       {
  const { mesh } = node;
  const { verts, fillColor, mediaT, volume, fit, texture: tex } = mob;
  const geom = mesh.geometry;
  const mat = mesh.material;
  const alpha = op * clamp01(dr);
  const transp = alpha < 0.999;
  const [r, gg, b] = fillColor ;
  if (verts !== node.last) {              // only re-upload when the shape changed
    const attr = geom.attributes.position;
    const arr = attr.array;
    (verts ?? []).forEach(([x, y, vz]      , i        ) => {
      arr[3 * i] = x; arr[3 * i + 1] = y; arr[3 * i + 2] = vz;
    });
    attr.needsUpdate = true;
    geom.computeVertexNormals();
    node.last = verts;
  }
  if (transp !== mat.transparent) {
    mat.transparent = transp;
    mat.depthWrite = !transp;
    mat.needsUpdate = true;
  }
  const want = tex ? texture(tex) : null;
  if (want !== (mat.map ?? null)) {
    mat.map = want;
    mat.needsUpdate = true;
  }
  if (want && (tex       ).video) {       // a video: show the frame at media time
    const el = videoEl(tex       );
    driveVideo(el, mediaT ?? 0, volume);
    const res = copyFrame(el);
    if (res) {
      if (res === "resized") want.dispose();   // three.js keeps a texture's first size on the GPU
      want.needsUpdate = true;
    }
    if (fit) {
      const [sx, sy] = fitScale(el.videoWidth, el.videoHeight, fit);
      mesh.scale.set(sx, sy, 1);
    }
  }
  if (fit && want && !(tex       ).video) {   // a picture: fit its shape once loaded
    const im = want.image;
    const [sx, sy] = fitScale(im?.naturalWidth, im?.naturalHeight, fit);
    mesh.scale.set(sx, sy, 1);
  }
  mat.color.setRGB(r, gg, b, THREE.SRGBColorSpace);
  mat.opacity = alpha;
  mesh.visible = alpha > 0;
  mesh.renderOrder = z;
}

// --- text and code ----------------------------------------------------------
const canvasPx = 96;   // font size used to draw into the texture

                            

function textLines(mob         )          {
  if (mob.kind === "code") return code.highlight(mob.code ?? "", mob.language)           ;
  return (mob.text ?? "").split("\n").map(l => [[l, "#ffffff"]       ]);
}

/** Draw a line's runs; returns how many characters of the budget are left. */
function drawLine(ctx                          , runs       , x0        , y        , budget        )         {
  let x = x0, b = budget;
  for (const [s, col] of runs) {
    if (b <= 0) break;
    ctx.fillStyle = col;
    ctx.fillText(s.substring(0, Math.min(b, s.length)), x, y);
    x += ctx.measureText(s).width;
    b -= s.length;
  }
  return b;
}

/**
 * Draw the first nVis characters onto a canvas. The canvas is sized for the
 * full text, so text types on left to right without moving.
 */
function textCanvas(lines         , nVis        , isCode         )                                                      {
  const c = document.createElement("canvas");
  const ctx = c.getContext("2d") ;
  const font = `${canvasPx}px ${isCode ? "Menlo, Consolas, 'Courier New', monospace" : "sans-serif"}`;
  ctx.font = font;
  const wid = (runs       ) => runs.reduce((a, r) => a + ctx.measureText(r[0]).width, 0);
  const pad = isCode ? 0.6 * canvasPx : 0.1 * canvasPx;
  const lh = 1.3 * canvasPx;
  const w = Math.ceil(Math.max(1, ...lines.map(wid)) + 2 * pad);
  const h = Math.ceil(lh * lines.length + (isCode ? 2 * pad : 0));
  const top = isCode ? pad : 0;
  c.width = w;
  c.height = h;
  if (isCode) {
    ctx.fillStyle = "#1E1E1E";
    ctx.beginPath();
    ctx.roundRect(0, 0, w, h, 0.25 * canvasPx);
    ctx.fill();
  }
  ctx.font = font;
  ctx.textBaseline = "middle";
  let b = nVis;
  for (let i = 0; i < lines.length; i++) {
    if (b <= 0) break;
    b = drawLine(ctx, lines[i], pad, top + lh * (i + 0.5), b) - 1;
  }
  return { canvas: c, w, h };
}

function updateText(node     , mob         , op        , dr        , z        )       {
  const { mesh } = node;
  const isCode = mob.kind === "code";
  const src = [mob.text, mob.code, mob.language];
  const lines          = node.cache && equal(src, node.cache.src) ? node.cache.lines : textLines(mob);
  let total = lines.length - 1;
  for (const rs of lines) for (const r of rs) total += r[0].length;
  const n = Math.ceil(clamp01(dr) * total);
  const mat = mesh.material;
  if (!node.cache || !equal([src, n], [node.cache.src, node.cache.n])) {
    const { canvas, w, h } = textCanvas(lines, n, isCode);
    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    mat.map?.dispose();
    mat.map = tex;
    mat.needsUpdate = true;
    node.cache = { src, lines, n, w, h };
  }
  // world size: font-size 48 -> about 0.6 units per line
  const { w, h } = node.cache;
  const k = ((mob.fontSize ?? 48) * 0.0125) / canvasPx;
  const [r, gg, b] = isCode ? [1, 1, 1] : mob.fillColor ;
  mesh.scale.set(w * k, h * k, 1);
  mat.color.setRGB(r, gg, b, THREE.SRGBColorSpace);
  mat.opacity = op;
  mesh.visible = op > 0 && dr > 0 && (isCode || n > 0);
  mesh.renderOrder = z;
}

// --- any node ---------------------------------------------------------------
                                                                                            

/**
 * ctx.order is a counter: every leaf gets the next pair of draw slots, so
 * shapes are drawn in creation order (fill, then outline) within a z level.
 */
function updateNode(node     , mob         , ctx     )       {
  const { root } = node;
  const [x, y, vz] = mob.pos;
  const [rx, ry, rz] = mob.rot;
  const s = mob.scale;
  const op = ctx.opacity * mob.opacity;
  const dr = ctx.draw * mob.draw;
  const zl = ctx.z + mob.z;
  const z = node.kind === "group" ? zl : zl * 1000000 + 2 * ++ctx.order.n;
  root.position.set(x, y, vz);
  root.rotation.set(rx, ry, rz);
  root.scale.set(s, s, s);
  switch (node.kind) {
    case "curve": updateCurve(node, mob, op, dr, z, ctx.px); break;
    case "surface": updateSurface(node, mob, op, dr, z); break;
    case "text":
    case "code": updateText(node, mob, op, dr, z); break;
    case "group":
      node.children.forEach((cn     , i        ) =>
        updateNode(cn, mob.children [i], { ...ctx, opacity: op, draw: dr, z: zl }));
      break;
  }
}

// ---------------------------------------------------------------
// Per frame
// ---------------------------------------------------------------
let nodeSeq = 0;   // creation counter for draw order

let zoomCam     ;

/** Draw the world again, magnified: what is inside `frame`, into `display`. */
function renderZoom({ renderer, world }     , cam     , { frame, display }         )       {
  zoomCam ??= new THREE.OrthographicCamera(-1, 1, 1, -1, 0.1, 200);
  const size = new THREE.Vector2();
  renderer.getSize(size);
  const [dx, dy, dw, dh] = display;
  const corner = (x        , y        ) => {
    const v = new THREE.Vector3(x, y, 0).project(cam);
    return [((v.x + 1) / 2) * size.x, ((v.y + 1) / 2) * size.y];
  };
  const [x0, y0] = corner(dx - dw / 2, dy - dh / 2);
  const [x1, y1] = corner(dx + dw / 2, dy + dh / 2);
  const [fx, fy, fw, fh] = frame;
  const zc = zoomCam;
  if (x1 - x0 > 1 && y1 - y0 > 1) {
    zc.left = -fw / 2; zc.right = fw / 2;
    zc.top = fh / 2; zc.bottom = -fh / 2;
    zc.position.set(fx, fy, 50);
    zc.lookAt(fx, fy, 0);
    zc.updateProjectionMatrix();
    renderer.setScissorTest(true);
    renderer.setScissor(x0, y0, x1 - x0, y1 - y0);
    renderer.setViewport(x0, y0, x1 - x0, y1 - y0);
    renderer.clear();
    renderer.render(world, zc);
    renderer.setScissorTest(false);
    renderer.setViewport(0, 0, size.x, size.y);
  }
}

const viewCams = new Map                                                 ();   // view id -> its own cameras

/** Draw the world again through a view's own camera, into its screen rectangle. */
function renderView({ renderer, world }     , id        , { display, camera, background }         , bg                      )       {
  const size = new THREE.Vector2();
  renderer.getSize(size);
  const [dx, dy, dw, dh] = display;
  const sw = size.x, sh = size.y;
  const hh = viewH / 2, hw = hh * (sw / sh);
  const px = (x        ) => ((x + hw) / (2 * hw)) * sw;
  const py = (y        ) => ((y + hh) / (2 * hh)) * sh;
  const x0 = px(dx - dw / 2), x1 = px(dx + dw / 2);
  const y0 = py(dy - dh / 2), y1 = py(dy + dh / 2);
  let cams = viewCams.get(id);
  if (!cams) {
    cams = {
      ortho: new THREE.OrthographicCamera(-1, 1, 1, -1, 0.1, 200),
      persp: new THREE.PerspectiveCamera(30, 1, 0.1, 200),
      hudCam: new THREE.OrthographicCamera(-1, 1, 1, -1, 0.1, 200),
    };
    viewCams.set(id, cams);
  }
  if (x1 - x0 > 1 && y1 - y0 > 1) {
    const cam = updateCamera(cams, camera, (x1 - x0) / (y1 - y0), [frameHeight * ((x1 - x0) / (y1 - y0)), frameHeight]);
    renderer.setScissorTest(true);
    renderer.setScissor(x0, y0, x1 - x0, y1 - y0);
    renderer.setViewport(x0, y0, x1 - x0, y1 - y0);
    const c = background ?? bg;
    if (c) renderer.setClearColor(new THREE.Color().setRGB(c[0], c[1], c[2], THREE.SRGBColorSpace));
    renderer.clear();
    renderer.render(world, cam);
    renderer.setScissorTest(false);
    renderer.setViewport(0, 0, sw, sh);
    if (bg) renderer.setClearColor(new THREE.Color().setRGB(bg[0], bg[1], bg[2], THREE.SRGBColorSpace));
  }
}

/** Make the three.js scenes match `state` ({ mobs, camera, ... }) and draw them. */
export function render(app     , state       )       {
  const { renderer, world, overlay, hudCam, nodes, key } = app;
  const { mobs, camera, light, background } = state;
  const size = new THREE.Vector2();
  renderer.getSize(size);
  const aspect = size.x / size.y;
  const px = renderer.domElement.height / 800;   // stroke width 4 ~ Manim at 1080p
  // remove nodes whose mobject is gone
  for (const id of [...nodes.keys()]) {
    if (!(id in mobs)) {
      disposeTree(nodes.get(id).root);
      nodes.delete(id);
    }
  }
  // create / rebuild
  for (const [id, mob] of Object.entries(mobs)) {
    if (mob.kind === "value" || mob.kind === "zoom" || mob.kind === "view") continue;   // trackers and views are not meshes
    const k = [nodeKey(mob), !!mob.fixed];
    const n = nodes.get(id);
    if (n && !equal(n.key, k)) {
      disposeTree(n.root);
      nodes.delete(id);
    }
    if (!nodes.has(id)) {
      const nn = { ...makeNode(mob), key: k, seq: ++nodeSeq };
      (mob.fixed ? overlay : world).add(nn.root);
      nodes.set(id, nn);
    }
  }
  // update, in creation order (Manim draws later mobjects on top)
  const order = { n: 0 };
  [...nodes.entries()].sort((a, b) => a[1].seq - b[1].seq).forEach(([id, n]) =>
    updateNode(n, mobs[id], { opacity: 1, draw: 1, z: 0, px, order }));
  if (light.pos) key.position.set(light.pos[0], light.pos[1], light.pos[2]);
  key.intensity = light.intensity ?? 2.2;
  const [tx, ty, tz] = light.target ?? [0, 0, 0];
  key.target.position.set(tx, ty, tz);
  if (app.ambient) app.ambient.intensity = light.ambient ?? 0.9;
  if (app.spot) {
    const sp = app.spot;
    const { pos, target, intensity = 0, angle = 0.35 } = light.spot ?? {};
    sp.intensity = intensity;
    sp.angle = angle;
    if (pos) sp.position.set(pos[0], pos[1], pos[2]);
    if (target) sp.target.position.set(target[0], target[1], target[2]);
  }
  if (background) renderer.setClearColor(new THREE.Color().setRGB(background[0], background[1], background[2], THREE.SRGBColorSpace));
  const frame = state.frame ?? [frameHeight * (16 / 9), frameHeight];
  viewH = fitHeight(frame, aspect);
  const cam = updateCamera(app, camera, aspect, frame);
  renderer.clear();
  renderer.render(world, cam);
  for (const m of Object.values(mobs)) {
    if (m.kind === "zoom" && m.opacity * m.draw > 0) renderZoom(app, cam, m);
  }
  for (const [id, m] of Object.entries(mobs)) {
    if (m.kind === "view" && m.opacity * m.draw > 0) renderView(app, id, m, background);
  }
  renderer.clearDepth();
  renderer.render(overlay, hudCam);
  pauseUnusedVideos();
}
