/**
 * Voiceover, like the Manim Voiceover plugin: narration drives the timing.
 *
 *     voiceover("This circle is drawn as I speak.",
 *       play(create("c", circle())))
 *
 *     // use the narration length, like tracker.duration
 *     voiceover("A slow square.",
 *       ({ duration }) => [play({ runTime: duration }, create("s", square()))])
 *
 *     // bookmarks: start an animation at a word
 *     voiceover("First a circle, <bookmark mark='sq'/> then a square.",
 *       play(create("c", circle())),
 *       waitUntilBookmark("sq"),
 *       play(create("s", square())))
 *
 * The block lasts at least as long as the narration (it waits for it to end).
 * Options instead of a plain string: `{ text, caption, audio, dur, rate, lang, voice }`.
 *   audio    a recorded file (mp3/wav); needed for sound in exported video
 *   dur      its length in seconds (otherwise estimated from the words)
 *   rate     speech speed for the browser voice (1 = normal); lang "en-US"; voice name
 *   caption  text shown at the bottom (defaults to text); false for none
 * Without `audio` the browser speaks the text (Web Speech API: free, offline, uses the voices
 * installed on the computer). The timing is pure, so seeking and tests work; the player
 * starts and stops the sound.
 */
import * as anim from "./anim.js";
import * as rate from "./rate.js";
import * as shapes from "./shapes.js";
                                                             
import { atom, fail, flattenMaps, selectKeys } from "./util.js";

const bookmarkRe = /<bookmark\s+mark\s*=\s*['"]([^'"]+)['"]\s*\/>/;
const bookmarkReAll = new RegExp(bookmarkRe.source, "g");

/** The narration text without bookmarks, whitespace squeezed. */
export function plainText(s        )         {
  return s.replace(bookmarkReAll, " ").replace(/\s+/g, " ").trim();
}

const words = (s        ) => (s.match(/\S+/g) ?? []).length;

/** Typical browser speech at rate 1 (about 155 words a minute). */
export const wordsPerSecond = 2.6;

/** Java-style split(re): a match-less input is returned whole, trailing empty strings go. */
function splitJava(s        , re        )           {
  const parts = s.split(re);
  if (parts.length === 1) return parts;
  while (parts.length && parts[parts.length - 1] === "") parts.pop();
  return parts;
}

                       
                                                                                            
                                               
 

// --- recorded clips: a narration line can have a recording of it ---------------------
/**
 * The name of a line's recording: language and text, hashed. Same line, same clip, whichever
 * scene says it.
 */
export function clipKey({ text, lang }      )         {
  const s = `${lang ?? "en-US"}|${plainText(String(text ?? ""))}`;
  let h = 7;
  for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) | 0;
  return "v" + Math.abs(h).toString(36) + s.length.toString(36);
}

                                                  

/** clipKey -> { url, dur }: recordings the player and export use instead of browser speech. */
export const clips = atom                      ({});

/** Use a recording for a line: `registerClip(clipKey({ text: "Hello." }), url, seconds)`. */
export function registerClip(k        , url        , dur        )       {
  clips.swap(c => ({ ...c, [k]: { url, dur } }));
}

export const clipFor = (line      )                   => clips.deref()[clipKey(line)];

/**
 * Clips listed in <base>/durations.json ({key: seconds}), read when the page loads so scenes
 * built afterwards get the recorded lengths. The voice recorder writes that folder
 * (public/voice/ is served as voice/). Does nothing outside a browser.
 */
export function loadClipFolder(base = "voice/")       {
  if (typeof XMLHttpRequest === "undefined") return;
  try {
    const x = new XMLHttpRequest();
    x.open("GET", `${base}durations.json`, false);          // sync: before scenes are built
    x.send(null);
    if (x.status === 200) {
      for (const [k, d] of Object.entries(JSON.parse(x.responseText))) registerClip(k, `${base}${k}.webm`, d          );
    }
  } catch (_e) { /* no recordings */ }
}

loadClipFolder();

/**
 * Narration length: `dur` if given, the recording's length if there is one, else estimated
 * from the word count.
 */
export function duration(line      )         {
  const { text, dur, rate: speed } = line;
  return dur ?? clipFor(line)?.dur ?? (0.4 + words(plainText(text ?? "")) / (wordsPerSecond * (speed ?? 1)));
}

/** { mark: seconds-from-start }: each bookmark's time, by its word position. */
export function bookmarks(opts      )                         {
  const text = opts.text ?? "";
  const d = duration(opts);
  const total = Math.max(1, words(plainText(text)));
  let s = text;
  const out                         = {};
  for (let m = bookmarkRe.exec(s); m; m = bookmarkRe.exec(s)) {
    const before = s.slice(0, s.indexOf(m[0]));
    const n = words(plainText(before));
    s = s.slice(before.length + m[0].length);
    out[m[1]] = 0.2 + (d - 0.4) * (n / total);
  }
  return out;
}

function wrap(s        , n        )         {
  const lines           = [];
  for (const w of splitJava(s, /\s+/)) {
    const l = lines[lines.length - 1];
    if (l !== undefined && l.length + 1 + w.length <= n) lines[lines.length - 1] = `${l} ${w}`;
    else lines.push(w);
  }
  return lines.join("\n");
}

export const captionId = "clanim.voice/caption";

/** The subtitle mobject (pinned to the bottom of the screen). */
export function caption(s        )          {
  return shapes.text(wrap(s, 60), { fontSize: 28, at: [0, -3.35], fixed: true, z: 100 });
}

/** Inside a voiceover: wait until the narration reaches <bookmark mark='...'/>. */
export const waitUntilBookmark = (mark        )       => ({ dur: 0, anims: [], bookmark: mark });

                                                                                           

/** Narrate while the given steps play. See the module doc. */
export function voiceover(optsIn               , ...bodyIn        )         {
  const opts       = typeof optsIn === "string" ? { text: optsIn } : optsIn;
  const text = plainText(opts.text ?? "");
  const d = duration(opts);
  const marks = bookmarks(opts);
  const body = typeof bodyIn[0] === "function" ? bodyIn[0]({ duration: d, bookmarks: marks }) : bodyIn;
  // turn waitUntilBookmark markers into waits, from the time elapsed so far
  const steps         = [];
  let elapsed = 0;
  for (const st of flattenMaps      (body)) {
    if (st.bookmark) {
      const w = Math.max(0, (marks[st.bookmark] ?? elapsed) - elapsed);
      steps.push(anim.wait(w));
      elapsed += w;
    } else {
      steps.push(st);
      elapsed += st.dur;
    }
  }
  const cap = opts.caption !== undefined ? opts.caption : text;
  return [
    { ...anim.wait(0), voice: { ...selectKeys(opts, ["audio", "rate", "lang", "voice"]), text, dur: d } },
    ...(cap ? [anim.add(captionId, caption(cap))] : []),
    ...steps,
    ...(elapsed < d ? [anim.wait(d - elapsed)] : []),          // wait for the narration to finish
    ...(cap ? [anim.removeMob(captionId)] : []),
  ];
}

// --- say: ManimGX style ----------------------------------------------------------
const bracketRe = /\[([^[\]]*)\]/;
const bracketReAll = new RegExp(bracketRe.source, "g");

/**
 * For a line with [bracketed] spans: `{ text: spokenText, dur, spans: [[start, len], ...] }`.
 * Each span starts at its first word and lasts for its words (at least 0.5 s).
 */
export function sayTiming(line        , opts       = {})                                                           {
  const spoken = plainText(line.replace(bracketReAll, "$1"));
  const d = duration({ ...opts, text: spoken });
  const total = Math.max(1, words(spoken));
  const per = (d - 0.4) / total;
  const spans                     = [];
  let s = line;
  for (let m = bracketRe.exec(s); m; m = bracketRe.exec(s)) {
    const i = s.indexOf(m[0]);
    const before = words(plainText((line.slice(0, line.length - s.length) + s.slice(0, i)).replace(bracketReAll, "$1")));
    const n = Math.max(1, words(m[1]));
    spans.push([0.2 + before * per, Math.max(0.5, n * per)]);
    s = s.slice(i + m[0].length);
  }
  if (/[[\]]/.test(line.replace(bracketReAll, ""))) fail("say: brackets come in pairs and don't nest", { line });
  return { text: spoken, dur: Math.max(d, spans.reduce((m, [a, b]) => Math.max(m, a + b), 0)), spans };
}

/**
 * Speak a line and play animations on its [bracketed] words, in order (ManimGX's self.say):
 *
 *     say("The derivative of [x squared] is [two x].", indicate("sq"), write("d", tex("2x")))
 *
 * Each animation starts with the first of its words and lasts for them; the line waits until
 * it ends. Options as a first object: `audio dur rate lang voice caption`.
 */
export function say(...args       )         {
  const [opts, line, anims]                         = typeof args[0] === "string"
    ? [{}, args[0], args.slice(1)]
    : [args[0], args[1], args.slice(2)];
  const { text, dur, spans } = sayTiming(line, opts);
  const bad = anims.find(a => !a?.f);
  if (bad !== undefined) fail("say takes animations (like indicate(\"x\")), not steps like play(...) or wait(); use voiceover for steps", { got: bad });
  if (spans.length !== anims.length) fail(`say: ${spans.length} bracketed spans but ${anims.length} animations`, { line });
  const timed = anims.map((an, i) => {
    const [t0, len] = spans[i];
    return { ...an, rate: "linear", f: (s     , a        ) => an.f(s, rate.toFn(an.rate)(rate.clamp01((a * dur - t0) / len))) };
  });
  const cap = opts.caption !== undefined ? opts.caption : text;
  return [
    { ...anim.wait(0), voice: { ...selectKeys(opts, ["audio", "rate", "lang", "voice"]), text, dur } },
    ...(cap ? [anim.add(captionId, caption(cap))] : []),
    { dur, rate: "linear", anims: timed },
    ...(cap ? [anim.removeMob(captionId)] : []),
  ];
}

// --- sounds -----------------------------------------------------------------------
/**
 * A sound file to play with an animation: `play(fadeIn("d", dot()), sound("click.wav"))`.
 * Options: `{ volume: 0..1, loop: true }`.
 */
export function sound(src        , opts                                      = {})       {
  return { ...anim.anim((s) => s), sound: { ...opts, src } };
}

/** Start a sound now and keep going (music): `addSound("theme.mp3", { volume: 0.3, loop: true })`. */
export function addSound(src        , opts                                      = {})       {
  return { ...anim.wait(0), sounds: [{ ...opts, src }] };
}

/**
 * Everything audible in a compiled scene, for the player:
 * `[{ start, text, dur, ... }` or `{ start, src, volume, loop }]`.
 */
export function narration({ steps, starts }                                 )                        {
  const out                        = [];
  steps.forEach((st, i) => {
    const v = st.voice;
    if (v) {
      const src = v.audio ?? clipFor(v)?.url;
      out.push(src != null ? { ...v, start: starts[i], src } : { ...v, start: starts[i] });
    }
    const snds = [...(st.sounds ?? []), ...(st.anims ?? []).map((a     ) => a.sound).filter((x     ) => x != null)];
    for (const snd of snds) out.push({ ...snd, start: starts[i] });
    for (const m of st.media ?? [])                       // timeline sounds (see video.ts)
      if (m.kind === "audio") out.push({ ...selectKeys(m, ["src", "volume", "offset", "len", "dur"]), start: starts[i] + m.at });
  });
  return out;
}

/** Captions of a scene as SubRip (.srt) text. */
export function srt(sc                                 )         {
  const p = (n        , w        ) => String(n).padStart(w, "0");
  const ts = (t        ) => {
    const ms = Math.round(1000 * t);
    return `${p(Math.trunc(ms / 3600000), 2)}:${p(Math.trunc(ms / 60000) % 60, 2)}:${p(Math.trunc(ms / 1000) % 60, 2)},${p(ms % 1000, 3)}`;
  };
  return narration(sc).filter(n => n.text)
    .map((n, i) => `${i + 1}\n${ts(n.start)} --> ${ts(n.start + n.dur)}\n${n.text}\n`).join("\n");
}
