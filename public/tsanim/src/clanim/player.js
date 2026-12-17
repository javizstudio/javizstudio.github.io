/**
 * Playback, on-screen controls, mouse orbit and video export.
 *
 * Controls: space play/pause, left/right step, r restart, v reset view, e export.
 * Mouse: drag to orbit, wheel to zoom, double-click to reset. The mouse view is
 * for preview only; exported video uses the scene's own camera.
 */
import * as mux from "mp4-muxer";
import { stateAt } from "./anim.js";
import * as r from "./render.js";
import * as layout from "./layout.js";
import * as voice from "./voice.js";
import * as video from "./video.js";
import { atom } from "./util.js";
                                                

                                                                                         

export const state = atom             ({ t: 0, playing: true });
/** [[name, scene], ...] in definition order. */
export const registry = atom                   ([]);
/** Name of the scene being shown. */
export const current = atom                    (undefined);
export const app = atom                   (undefined);
export const ui = atom                                                                                                            (undefined);
export const view = atom({ dphi: 0, dtheta: 0, zoom: 1 });
/** undefined, or { frame, frames } while a video is being made. */
export const exporting = atom                                               (undefined);
export const lastMs = atom                    (undefined);
/** Element the canvas goes in (body by default). */
export const parent = atom                         (undefined);

/** index.html?embed#name: no control bar, autoplay, loop. Used by the docs page. */
export const isEmbed = typeof location !== "undefined" && /embed/.test(location.search);

export function currentScene()                    {
  return registry.deref().find(([n]) => n === current.deref())?.[1];
}

export const duration = ()         => currentScene()?.duration ?? 0;

/**
 * Add or replace a named scene. `defscene` calls this, so saving a file
 * updates the scene in place. The first registered scene is shown first.
 */
export function register(name        , sc       )        {
  registry.swap(rg => rg.some(e => e[0] === name)
    ? rg.map(e => e[0] === name ? [name, sc]                    : e)
    : [...rg, [name, sc]]);
  if (current.deref() === undefined) current.reset(name);
  state.swap(s => ({ ...s, t: Math.min(s.t, duration()) }));
  refreshPicker();
  return sc;
}

/** Show a scene: a registered name ("intro"), or a scene value from the console. */
export function show(x                )       {
  const name = typeof x === "string" ? x : (register("repl", x), "repl");
  if (registry.deref().some(e => e[0] === name)) {
    current.reset(name);
    location.hash = name;
    state.swap(s => ({ ...s, t: 0, playing: true }));
    refreshPicker();
  }
}

// ---------------------------------------------------------------
// Playback
// ---------------------------------------------------------------
/** Jump to time t (seconds) and pause. */
export function seek(t        )       {
  stopSound();
  state.swap(s => ({ ...s, t: Math.max(0, Math.min(t, duration())), playing: false }));
}

export function restart()       {
  state.swap(s => ({ ...s, t: 0, playing: true }));
}

export function toggle()       {
  state.swap(s => s.t >= duration()
    ? { ...s, t: 0, playing: true }          // at the end: replay
    : { ...s, playing: !s.playing });
}

export function resetView()       {
  view.reset({ dphi: 0, dtheta: 0, zoom: 1 });
}

function previewCamera(cam        )         {
  const { dphi, dtheta, zoom } = view.deref();
  return { ...cam, phi: cam.phi + dphi, theta: cam.theta + dtheta, zoom: cam.zoom * zoom };
}

const fmt = (x        ) => x.toFixed(2);

function updateUi(t        )       {
  const u = ui.deref();
  if (!u) return;
  const { play, slider, label } = u;
  play.textContent = state.deref().playing ? "\u23F8" : "\u25B6";
  slider.max = String(duration());
  slider.value = String(t);
  const ex = exporting.deref();
  label.textContent = ex
    ? `exporting ${ex.frame} / ${ex.frames}`
    : `${fmt(t)} / ${fmt(duration())} s   ${Math.round(state.deref().fps ?? 0)} fps`;
}

function updateSoundButton()       {
  const b = document.getElementById("sound-on");
  if (b) {
    const needs = isEmbed && voice.narration(currentScene()         ).length > 0
      && !/[?&]t=/.test(location.search)                                 // not for still pictures
      && !(navigator       ).userActivation?.hasBeenActive;
    b.style.display = needs ? "block" : "none";
  }
}

/** Draw the scene at time t. */
export function renderFrame(t        )       {
  updateSoundButton();
  const a = app.deref();
  const sc = currentScene();
  if (a && sc) {
    r.setVideoMode(state.deref().playing && !exporting.deref() ? "play" : "seek");
    const st = { ...stateAt(sc, t), frame: layout.formats[sc.format ?? "landscape"] };
    r.render(a, exporting.deref() ? st : { ...st, camera: previewCamera(st.camera) });
    updateUi(t);
  }
}

// ---------------------------------------------------------------
// Sound: speech (Web Speech API) and audio files, started and stopped with playback
// ---------------------------------------------------------------
export const sound = atom                                                                ({ active: new Set(), els: {} });

const synth = ()                              => (typeof speechSynthesis !== "undefined" ? speechSynthesis : undefined);

function audioEl(i        , { src, volume, loop }     )                   {
  const found = sound.deref().els[i];
  if (found) return found;
  const el = new Audio(src);
  el.volume = volume ?? 1;
  el.loop = !!loop;
  sound.swap(s => ({ ...s, els: { ...s.els, [i]: el } }));
  return el;
}

function speak({ text, rate, lang, voice: voiceName }     )       {
  const sy = synth();
  if (sy) {
    const u = new SpeechSynthesisUtterance(text);
    const v = sy.getVoices().find(x => voiceName === x.name || (!voiceName && lang && lang === x.lang));
    u.rate = rate ?? 1;
    if (lang) u.lang = lang;
    if (v) u.voice = v;
    sy.speak(u);
  }
}

export function stopSound()       {
  synth()?.cancel();
  for (const el of Object.values(sound.deref().els)) el.pause();
  sound.swap(s => ({ ...s, active: new Set() }));
}

/** Start the sounds whose time has come, stop the ones that are over. */
function syncSound(t        )       {
  const items = voice.narration(currentScene()         )         ;
  items.forEach((it, i) => {
    const { start, dur, src, text } = it;
    const el = src ? audioEl(i, it) : undefined;
    const len = dur ?? (el && el.duration > 0 ? el.duration : undefined) ?? 1e9;
    const on = t >= start && (it.loop || t < start + len);
    const active = sound.deref().active.has(i);
    if (on && !active) {
      sound.swap(s => ({ ...s, active: new Set([...s.active, i]) }));
      if (el) {
        el.currentTime = (it.offset ?? 0) + (t - start);
        el.play();
      } else if (text) {
        if (t - start < 0.5) speak(it);      // speech can't start mid-line
      }
    } else if (!on && active) {
      sound.swap(s => ({ ...s, active: new Set([...s.active].filter(x => x !== i)) }));
      el?.pause();
    }
  });
}

export function tick(ms        )       {
  const prev = lastMs.deref() ?? ms;
  const dt = (ms - prev) / 1000;
  lastMs.reset(ms);
  if (dt > 0) {                              // smoothed frame rate for the control bar
    state.swap(s => ({ ...s, fps: (s.fps ?? 60) + 0.05 * (1 / dt - (s.fps ?? 60)) }));
  }
  if (!exporting.deref()) {
    if (state.deref().playing) {
      state.swap(s => {
        const t2 = s.t + dt;
        return t2 >= duration()
          ? { ...s, t: duration(), playing: false, hold: 0 }    // play once, stop at the end
          : { ...s, t: t2 };
      });
    }
    // embedded: hold the last frame for a moment, then loop
    if (isEmbed && !state.deref().playing && state.deref().t >= duration()) {
      state.swap(s => ({ ...s, hold: (s.hold ?? 0) + dt }));
      if ((state.deref().hold ?? 0) > 1.5) restart();
    }
    if (state.deref().playing) syncSound(state.deref().t);
    else if (sound.deref().active.size > 0) stopSound();
    renderFrame(state.deref().t);
  }
  requestAnimationFrame(ms2 => tick(ms2));
}

// ---------------------------------------------------------------
// App lifecycle
// ---------------------------------------------------------------
export function start()       {
  app.reset(r.setup(parent.deref() ?? document.body));
}

export function stop()       {
  const a = app.deref();
  if (a) {
    r.teardown(a);
    app.reset(undefined);
  }
}

// ---------------------------------------------------------------
// Benchmark: index.html?bench (this scene) or ?bench=all
// ---------------------------------------------------------------
const now = () => performance.now();

/**
 * Render `frames` evenly spaced frames of scene `sc` as fast as possible.
 * The GPU is waited for after every frame (gl.finish), so times are real.
 */
function benchScene(sc       , frames        )                                        {
  const a = app.deref() ;
  const gl = a.renderer.getContext();
  const d = sc.duration;
  let st = 0, rd = 0;
  for (let i = 0; i < frames; i++) {
    const t = d * (i / Math.max(1, frames - 1));
    const t0 = now();
    const s = stateAt(sc, t);
    const t1 = now();
    r.render(a, s);
    gl.finish();
    const t2 = now();
    st += t1 - t0;
    rd += t2 - t1;
  }
  return { stateMs: st / frames, renderMs: rd / frames };
}

/**
 * Benchmark scenes (all registered ones, or just the current one); show and
 * return the results. Each frame: state = computing the scene, render = drawing.
 */
export function bench(all = false) {
  const names = all ? registry.deref().map(e => e[0]) : [current.deref()          ];
  const rows = names.map(n => ({ ...benchScene(registry.deref().find(e => e[0] === n) [1], 120), scene: n }));
  const fmt2 = (x        ) => x.toFixed(2);
  let renderer = "";
  const gl      = document.createElement("canvas").getContext("webgl2");
  const ext = gl?.getExtension("WEBGL_debug_renderer_info");
  if (ext) renderer = gl.getParameter(ext.UNMASKED_RENDERER_WEBGL);
  const text = "scene                              state ms   render ms   max fps\n"
    + rows.map(({ scene, stateMs, renderMs }) =>
      `${String(scene).padEnd(34)}${fmt2(stateMs).padStart(9)}${fmt2(renderMs).padStart(12)}${String(Math.round(1000 / (stateMs + renderMs))).padStart(10)}\n`).join("")
    + `\n${navigator.userAgent}\n${renderer}`;
  const pre = document.createElement("pre");
  pre.id = "bench";
  pre.style.cssText = "position:fixed;inset:20px;overflow:auto;margin:0;padding:16px;background:rgba(10,12,16,.94);color:#d7dbe0;font:13px/1.5 Menlo,Consolas,monospace;z-index:20";
  pre.textContent = text;
  document.body.appendChild(pre);
  console.log(text);
  (window       ).clanimBench = rows;
  return rows;
}

// ---------------------------------------------------------------
// Video export
// ---------------------------------------------------------------
function download(blob      , filename        )       {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

                                                                                                                       

/** Fallback for browsers without WebCodecs: record the canvas in real time. */
function exportRealtime({ fps = 60, width = 1920, height = 1080 }               )       {
  const a = app.deref();
  if (!a || exporting.deref()) return;
  const canvas = a.renderer.domElement                     ;
  const mime = ["video/mp4;codecs=avc1.640028", "video/mp4", "video/webm;codecs=vp9", "video/webm"]
    .find(m => MediaRecorder.isTypeSupported(m))          ;
  const ext = mime.startsWith("video/mp4") ? "mp4" : "webm";
  const frames = Math.ceil(fps * duration());
  const items = voice.narration(currentScene()         )         ;
  const actx = items.some(i => i.src) ? new AudioContext() : undefined;
  const dest = actx?.createMediaStreamDestination();
  const tracks = [...canvas.captureStream(fps).getVideoTracks(), ...(dest ? dest.stream.getAudioTracks() : [])];
  const rec = new MediaRecorder(new MediaStream(tracks), { mimeType: mime, videoBitsPerSecond: 16000000 });
  const audios = items.map(({ src, volume, loop }) => {
    if (src && actx) {
      const el = new Audio(src);
      el.volume = volume ?? 1;
      el.loop = !!loop;
      actx.createMediaElementSource(el).connect(dest );
      return el;
    }
    return undefined;
  });
  const chunks         = [];
  stopSound();
  if (items.some(i => i.text)) {
    console.info("clanim export: browser speech cannot be recorded; give voiceover/say an audio file for sound. Captions are exported (and a .srt file).");
  }
  state.swap(s => ({ ...s, playing: false }));
  exporting.reset({ frame: 0, frames });
  r.setSize(a, width, height, 1);
  rec.ondataavailable = e => { if (e.data.size > 0) chunks.push(e.data); };
  rec.onstop = () => {
    const name = current.deref() ?? "scene";
    download(new Blob(chunks, { type: mime }), `${name}.${ext}`);
    const captions = voice.srt(currentScene()         );
    if (captions) download(new Blob([captions], { type: "text/plain" }), `${name}.srt`);
    audios.forEach(el => el?.pause());
    actx?.close();
    exporting.reset(undefined);
    stop(); start();                         // restore the on-screen size
  };
  rec.start();
  const step = (i        )       => {
    if (i > frames) {
      setTimeout(() => rec.stop(), 300);
    } else {
      exporting.swap(e => ({ ...e , frame: i }));
      items.forEach(({ start }, j) => {      // start sounds on their frame
        const el = audios[j];
        if (el && start <= i / fps && i / fps < start + 1 / fps) el.play();
      });
      renderFrame(i / fps);
      setTimeout(() => step(i + 1), 1000 / fps);
    }
  };
  step(0);
}

// --- frame-exact export: WebCodecs encodes each frame, mp4-muxer writes the file ----------
let channel                            ;
let waiting                 = [];

/**
 * A promise that resolves after ms; 0 = as soon as the browser has looked at its other work,
 * without setTimeout's 4 ms minimum (that alone was a third of export time).
 */
function sleep(ms        )                {
  return new Promise(ok => {
    if (ms > 0) {
      setTimeout(ok, ms);
    } else {
      if (!channel) {
        channel = new MessageChannel();
        channel.port1.onmessage = () => { const fs = waiting; waiting = []; fs.forEach(f => f()); };
      }
      waiting.push(ok);
      channel.port2.postMessage(null);
    }
  });
}

/** The first config the encoder accepts (a promise of it, or undefined). */
function firstSupported(Encoder     , configs       )               {
  return configs.reduce((p              , cfg) => p.then(found => found
    ?? Encoder.isConfigSupported(cfg).then((x     ) => (x.supported ? cfg : undefined)).catch(() => undefined)),
  Promise.resolve(undefined));
}

/** All sound files of the scene, mixed at their start times into one buffer (a promise). */
function mixAudio(items       , total        , rate        )                       {
  const ctx = new OfflineAudioContext(2, Math.max(1, Math.ceil(total * rate)), rate);
  return Promise.all(items.filter(i => i.src).map(({ src, start, volume, loop, offset, len, speed }) =>
    fetch(src).then(x => x.arrayBuffer()).then(b => ctx.decodeAudioData(b)).then(buf => {
      const node = ctx.createBufferSource(), gain = ctx.createGain();
      node.buffer = buf;
      node.loop = !!loop;
      gain.gain.value = volume ?? 1;
      node.connect(gain);
      gain.connect(ctx.destination);
      if (speed) node.playbackRate.value = speed;
      if (len || offset) {                   // a cut of the file: from `offset`, `len` long
        if (len) node.start(start, offset ?? 0, len); else node.start(start, offset ?? 0);
      } else {
        node.start(start);
      }
      if (loop) node.stop(total);
    }).catch(e => console.warn("clanim export: could not use sound", src, e))))
    .then(() => ctx.startRendering());
}

function encodeAudio(enc     , buf             )       {
  const n = buf.length, rate = buf.sampleRate, chunk = 4096;
  const l = buf.getChannelData(0), rr = buf.getChannelData(Math.min(1, buf.numberOfChannels - 1));
  const AudioDataC = (globalThis       ).AudioData;
  for (let i = 0; i < n; i += chunk) {
    const m = Math.min(chunk, n - i);
    const data = new Float32Array(2 * m);
    data.set(l.subarray(i, i + m), 0);
    data.set(rr.subarray(i, i + m), m);
    enc.encode(new AudioDataC({ format: "f32-planar", sampleRate: rate, numberOfFrames: m, numberOfChannels: 2,
                                timestamp: Math.round((i * 1e6) / rate), data }));
  }
}

function exportFrames({ fps = 60, width = 1920, height = 1080, lowMemory }               )                {
  const a = app.deref() ;
  const G = globalThis       ;
  const maxQueue = lowMemory ? 1 : 6;                 // frames waiting in the encoder
  const pause = lowMemory ? 15 : 0;                   // ms between frames: time for the garbage collector
  const bitrate = Math.round((lowMemory ? 0.7 : 1) * 12000000 * ((width * height) / (1920 * 1080)));
  const canvas = a.renderer.domElement                     ;
  const frames = Math.ceil(fps * duration());
  const items = voice.narration(currentScene()         )         ;
  const sounds = [...items.filter(i => i.src), ...(video.clipAudio(currentScene()         )         )];
  const name = current.deref() ?? "scene";
  const rate = 48000;
  const fail = (e     )        => {
    console.error("clanim export failed", e);
    exporting.reset(undefined); stop(); start();
    throw e;
  };
  stopSound();
  state.swap(s => ({ ...s, playing: false }));
  exporting.reset({ frame: 0, frames });
  r.setSize(a, width, height, 1);
  if (items.some(i => i.text && !i.src)) {
    console.info("clanim export: lines without a recording are silent in the video (record them with the voice recorder). Captions are exported (and a .srt file).");
  }
  const videoConfigs        = [];
  for (const hw of ["prefer-hardware", "no-preference"]) {         // the graphics chip's own encoder first
    for (const c of ["avc1.640034", "avc1.64002a", "avc1.640028", "avc1.4d0028", "avc1.42001f"]) {
      videoConfigs.push({ codec: c, width, height, bitrate, framerate: fps, hardwareAcceleration: hw, latencyMode: "realtime" });
    }
  }
  return Promise.all([
    firstSupported(G.VideoEncoder, videoConfigs),
    sounds.length > 0 && G.AudioEncoder
      ? firstSupported(G.AudioEncoder, ["mp4a.40.2", "opus"].map(c => ({ codec: c, sampleRate: rate, numberOfChannels: 2, bitrate: 160000 })))
      : Promise.resolve(undefined),
    sounds.length > 0 ? mixAudio(sounds, duration(), rate) : Promise.resolve(undefined),
  ]).then(([vcfg, acfg, mixed]) => {
    if (!vcfg) throw new Error("this browser can't encode H.264 video");
    const muxer      = new (mux       ).Muxer({
      target: new (mux       ).ArrayBufferTarget(),
      video: { codec: "avc", width, height },
      fastStart: "in-memory",
      ...(acfg ? { audio: { codec: acfg.codec === "opus" ? "opus" : "aac", numberOfChannels: 2, sampleRate: rate } } : {}),
    });
    const venc = new G.VideoEncoder({ output: (c     , m     ) => muxer.addVideoChunk(c, m), error: fail });
    const aenc = acfg ? new G.AudioEncoder({ output: (c     , m     ) => muxer.addAudioChunk(c, m), error: fail }) : undefined;
    venc.configure(vcfg);
    if (aenc) { aenc.configure(acfg); encodeAudio(aenc, mixed               ); }
    const encode = (i        ) => {
      const f = new G.VideoFrame(canvas, { timestamp: Math.round((i * 1e6) / fps), duration: Math.round(1e6 / fps) });
      venc.encode(f, { keyFrame: i % (2 * fps) === 0 });
      f.close();
    };
    const step = (i        )                => {
      if (i > frames) return Promise.resolve();
      exporting.swap(e => ({ ...e , frame: i }));
      renderFrame(i / fps);
      if (r.loading.deref() > 0) return sleep(40).then(() => step(i));     // an image is still loading: draw this frame again soon
      encode(i);
      return sleep(venc.encodeQueueSize > maxQueue ? Math.max(15, pause) : pause).then(() => step(i + 1));   // let the encoder keep up
    };
    return step(0)
      .then(() => venc.flush())
      .then(() => aenc && aenc.flush())
      .then(() => {
        muxer.finalize();
        download(new Blob([muxer.target.buffer], { type: "video/mp4" }), `${name}.mp4`);
        const captions = voice.srt(currentScene()         );
        if (captions) download(new Blob([captions], { type: "text/plain" }), `${name}.srt`);
        exporting.reset(undefined);
        stop(); start();
      });
  }).catch(fail);
}

/**
 * Render the whole scene to a video file and download it (plus .srt captions).
 * Each frame is drawn at its exact time t = i/fps and encoded (WebCodecs), so the
 * video is smooth however slow the computer; sound files and recorded narration
 * are mixed into it. Options: `{ fps: 60, width: 1920, height: 1080 }`, and `lowMemory: true`
 * for small computers: 1280x720 unless a size is given, one frame at a time in the encoder,
 * a short pause between frames and a lower bitrate (slower, much less memory).
 * Browsers without WebCodecs record the canvas in real time instead.
 * Returns a promise settled when the file is saved (undefined when nothing was started).
 */
export function exportVideo(opts                = {})                            {
  if (!app.deref() || exporting.deref()) return undefined;
  const fmtName = currentScene()?.format;
  let [w, h] = fmtName === "vertical" ? [1080, 1920] : fmtName === "square" ? [1080, 1080] : [1920, 1080];
  const lowMemory = opts.lowMemory ?? opts["low-memory"];
  if (lowMemory) { w = 2 * Math.round(w / 3); h = 2 * Math.round(h / 3); }   // 1080p -> 720p
  const o = { width: w, height: h, ...opts, lowMemory };
  const G = globalThis       ;
  if (G.VideoEncoder && G.VideoFrame) return exportFrames(o);     // a promise, settled when the file is saved
  exportRealtime(o);
  return undefined;
}

// ---------------------------------------------------------------
// Controls: keyboard, mouse, on-screen bar
// ---------------------------------------------------------------
export function onKey(e               )       {
  if (!["INPUT", "TEXTAREA", "SELECT"].includes((e.target               ).tagName)) {
    switch (e.key) {
      case " ": e.preventDefault(); toggle(); break;
      case "ArrowLeft": seek(state.deref().t - 0.25); break;
      case "ArrowRight": seek(state.deref().t + 0.25); break;
      case "r": restart(); break;
      case "v": resetView(); break;
      case "e": exportVideo(); break;
    }
  }
}

export const drag = atom                              (undefined);

const onUi = (e       ) => (e.target               ).tagName !== "CANVAS";   // only the canvas orbits

export function onPointerDown(e              )       {
  if (!onUi(e)) drag.reset([e.clientX, e.clientY]);
}

export function onPointerMove(e              )       {
  const d = drag.deref();
  if (d) {
    const dx = e.clientX - d[0], dy = e.clientY - d[1];
    view.swap(v => ({ ...v, dtheta: v.dtheta - dx * 0.008, dphi: v.dphi + dy * 0.008 }));
    drag.reset([e.clientX, e.clientY]);
  }
}

export function onPointerUp()       {
  drag.reset(undefined);
}

export function onWheel(e            )       {
  if (!onUi(e)) view.swap(v => ({ ...v, zoom: v.zoom * Math.exp(-0.001 * e.deltaY) }));
}

function el(tag        , css        , text         )              {
  const e = document.createElement(tag);
  e.style.cssText = css;
  if (text) e.textContent = text;
  return e;
}

/** Rebuild the scene drop-down from the registry. */
export function refreshPicker()       {
  const u = ui.deref();
  if (u) {
    const { picker } = u;
    picker.innerHTML = "";
    for (const [n] of registry.deref()) {
      const o = document.createElement("option");
      o.value = n;
      o.textContent = n;
      picker.appendChild(o);
    }
    picker.value = current.deref() ?? "";
  }
}

function makeUi() {
  const btn = "background:#333;color:#ddd;border:0;border-radius:4px;padding:4px 10px;font:14px sans-serif;cursor:pointer";
  const bar = el("div", "position:absolute;left:0;right:0;bottom:0;display:flex;gap:8px;align-items:center;padding:6px 10px;background:rgba(20,20,20,.85);z-index:10");
  const picker = el("select", `${btn};padding:4px 6px`)                     ;
  const play = el("button", btn, "\u25B6");
  const slider = el("input", "flex:1")                    ;
  const label = el("span", "color:#aaa;font:13px monospace;min-width:150px");
  const viewb = el("button", btn, "reset view");
  const expb = el("button", btn, "export video");
  bar.id = "controls";
  if (isEmbed) bar.style.display = "none";
  slider.type = "range";
  slider.min = "0";
  slider.step = "0.01";
  if (parent.deref()) picker.style.display = "none";    // playground: it has its own menu
  picker.addEventListener("change", () => show(picker.value));
  play.addEventListener("click", () => toggle());
  slider.addEventListener("input", () => seek(parseFloat(slider.value)));
  viewb.addEventListener("click", () => resetView());
  expb.addEventListener("click", () => exportVideo());
  const snd = el("button", "position:absolute;right:10px;top:10px;z-index:11;display:none;background:rgba(88,196,221,.9);color:#001;border:0;border-radius:5px;padding:5px 10px;font:13px sans-serif;cursor:pointer", "\uD83D\uDD0A sound on");
  snd.id = "sound-on";
  snd.addEventListener("click", () => { snd.style.display = "none"; restart(); });
  (parent.deref() ?? document.body).appendChild(snd);
  for (const c of [picker, play, slider, label, viewb, expb]) bar.appendChild(c);
  (parent.deref() ?? document.body).appendChild(bar);
  return { picker, play, slider, label };
}

/**
 * Start the player. Options: `{ parent: element }` to draw inside an element
 * (the playground) instead of the whole page.
 */
export function init(opts                           = {})       {
  if (app.deref()) return;
  parent.reset(opts.parent);
  ui.reset(makeUi());
  const h = location.hash.substring(1);          // #name in the URL picks a scene
  if (registry.deref().some(e => e[0] === h)) current.reset(h);
  refreshPicker();
  const m = /[?&]t=([\d.]+)(%25|%)?/.exec(location.search);   // ?t=2.5 or ?t=60%
  if (m) seek(m[2] ? duration() * (parseFloat(m[1]) / 100) : parseFloat(m[1]));
  start();
  window.addEventListener("keydown", onKey);
  window.addEventListener("pointerdown", onPointerDown);
  window.addEventListener("pointermove", onPointerMove);
  window.addEventListener("pointerup", onPointerUp);
  window.addEventListener("wheel", onWheel);
  window.addEventListener("dblclick", e => { if (!onUi(e)) resetView(); });
  window.addEventListener("resize", () => { if (!exporting.deref()) { stop(); start(); } });
  window.addEventListener("hashchange", () => {            // #name in the address bar switches scene
    const hh = decodeURIComponent(location.hash.substring(1));
    if (hh !== current.deref() && registry.deref().some(e => e[0] === hh)) show(hh);
  });
  requestAnimationFrame(ms => tick(ms));
  const b = /[?&]bench(?:=(\w+))?/.exec(location.search);    // ?bench or ?bench=all
  if (b) {
    state.swap(s => ({ ...s, playing: false }));
    setTimeout(() => bench(b[1] === "all"), 100);
  }
}

/** Called after every hot reload: rebuild three.js objects so setup changes apply. */
export function reload()       {
  if (!exporting.deref()) {
    stop();
    start();
  }
}
