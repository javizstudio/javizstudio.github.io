/**
 * Voice recorder for narration: read each `say` / `voiceover` line into the
 * microphone, so the video has your voice instead of silence.
 *
 * Clips are kept in the browser (IndexedDB) and can be saved to a folder: one
 * <key>.webm per line plus durations.json. Put that folder at public/voice/ and
 * every page (and the batch export) uses the recordings. A clip belongs to its
 * words and language, so a line that appears in many scenes is recorded once.
 */
import * as voice from "./voice.js";
import { atom, dissoc } from "./util.js";
                                        

// --- IndexedDB: key -> { blob, dur, text, lang } -----------------------------------------
const dbName = "clanim-voice";

function db()                       {
  return new Promise((ok, fail) => {
    const req = indexedDB.open(dbName, 1);
    req.onupgradeneeded = () => req.result.createObjectStore("clips");
    req.onsuccess = () => ok(req.result);
    req.onerror = () => fail(req.error);
  });
}

function store(mode                    , f                                   )               {
  return db().then(d => new Promise((ok, fail) => {
    const tx = d.transaction("clips", mode);
    const req = f(tx.objectStore("clips"));
    req.onsuccess = () => ok(req.result);
    req.onerror = () => fail(req.error);
  }));
}

const put = (k        , v     ) => store("readwrite", s => s.put(v, k));
const del = (k        ) => store("readwrite", s => s.delete(k));
const allKeys = ()                    => store("readonly", s => s.getAllKeys());
const getClip = (k        ) => store("readonly", s => s.get(k));

function useBlob(k        , blob      , dur        )       {
  voice.registerClip(k, URL.createObjectURL(blob), dur);
}

/** Register every clip kept in this browser. A promise. */
export function load()                   {
  if (typeof indexedDB === "undefined") return Promise.resolve(undefined);
  return allKeys()
    .then(ks => Promise.all(ks.map(k => getClip(k).then(v => useBlob(k, v.blob, v.dur)))))
    .catch(e => console.warn("clanim recorder: no stored clips", e));
}

function blobDuration(blob      )                  {
  const ctx = new AudioContext();
  return blob.arrayBuffer().then(b => ctx.decodeAudioData(b)).then(b => { ctx.close(); return b.duration; });
}

// --- recording ----------------------------------------------------------------------------
const recording = atom                                                 (undefined);

export const recordingKey = ()                     => recording.deref()?.key;

/** Record line { text, lang } from the microphone until stop(). onDone gets the key. */
export function start(line                                                   , onDone                       )       {
  if (recording.deref()) return;
  navigator.mediaDevices.getUserMedia({ audio: true })
    .then(stream => {
      const k = voice.clipKey(line);
      const mime = MediaRecorder.isTypeSupported("audio/webm;codecs=opus") ? "audio/webm;codecs=opus" : "";
      const rec = new MediaRecorder(stream, mime ? { mimeType: mime } : {});
      const chunks         = [];
      rec.ondataavailable = e => chunks.push(e.data);
      rec.onstop = () => {
        stream.getTracks().forEach(t => t.stop());
        const blob = new Blob(chunks, { type: "audio/webm" });
        blobDuration(blob)
          .then(d => {
            useBlob(k, blob, d);
            return put(k, { blob, dur: d, text: line.text, lang: line.lang ?? "en-US" });
          })
          .then(() => onDone(k));
      };
      rec.start();
      recording.reset({ key: k, rec });
    })
    .catch(e => alert(`No microphone: ${e.message}`));
}

export function stop()       {
  const r = recording.deref();
  if (r) {
    recording.reset(undefined);
    r.rec.stop();
  }
}

/** Forget the recording of a line (clojure: delete!). */
export function deleteClip(line     )       {
  const k = voice.clipKey(line);
  voice.clips.swap(m => dissoc(m, k));
  del(k);
}

export function play(line     )       {
  const c = voice.clipFor(line);
  if (c) new Audio(c.url).play();
}

// --- folders: share recordings with every page and the batch export -------------------------
/**
 * Write every clip of this browser to a folder the user picks (choose public/voice/).
 * Keeps clips already there; updates durations.json. A promise of how many were written.
 */
export function saveFolder()                  {
  return (window       ).showDirectoryPicker({ mode: "readwrite" }).then((dir     ) => {
    const write = (name        , data     ) =>
      dir.getFileHandle(name, { create: true })
        .then((h     ) => h.createWritable())
        .then((w     ) => w.write(data).then(() => w.close()));
    const old                                  = dir.getFileHandle("durations.json")
      .then((h     ) => h.getFile()).then((f     ) => f.text()).then((t        ) => JSON.parse(t))
      .catch(() => ({}));
    return Promise.all([old, allKeys()]).then(([o, ks]) =>
      Promise.all(ks.map(k => getClip(k).then(v => write(`${k}.webm`, v.blob).then(() => [k, v.dur]                    ))))
        .then(pairs => {
          const durs = { ...o, ...Object.fromEntries(pairs) };
          return write("durations.json", JSON.stringify(durs, null, 1)).then(() => pairs.length);
        }));
  });
}

/** Use the clips of a folder (one written by saveFolder). A promise of how many. */
export function loadFolder()                  {
  return (window       ).showDirectoryPicker()
    .then((dir     ) => dir.getFileHandle("durations.json").then((h     ) => h.getFile()).then((f     ) => f.text())
      .then((txt        ) => {
        const durs                         = JSON.parse(txt);
        return Promise.all(Object.entries(durs).map(([k, d]) =>
          dir.getFileHandle(`${k}.webm`).then((h     ) => h.getFile())
            .then((f      ) => { useBlob(k, f, d); put(k, { blob: f, dur: d }); return 1; })
            .catch(() => 0)));
      }))
    .then((ns          ) => ns.reduce((a, b) => a + b, 0));
}

                                                                                                  

/** The narration lines of a scene, once each: [{ text, lang, key, recorded, dur }]. */
export function lines(scene       )         {
  const out         = [];
  for (const l of (voice.narration(scene)         ).filter(x => x.text)) {
    const c = voice.clipFor(l);
    const line       = { text: l.text, lang: l.lang ?? "en-US", key: voice.clipKey(l), recorded: !!c, dur: c?.dur ?? l.dur };
    if (!out.some(x => x.key === line.key)) out.push(line);
  }
  return out;
}

export function summary(scene       )         {
  const ls = lines(scene);
  const n = ls.filter(l => l.recorded).length;
  return `${n} of ${ls.length} lines recorded`;
}

export const esc = (s         )         => String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;");
