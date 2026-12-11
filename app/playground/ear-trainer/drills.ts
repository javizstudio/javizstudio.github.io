// Ear Trainer: the ear drills. Each level has a set of items; a question is made from one item with a seeded random generator.
import { cadenceEvents, chordEvents, intervalEvents, melodyEvents, rhythmEvents, scaleEvents, type Ev, type IntervalMode } from "./events";
import { pickItem, type Rng, type Stats } from "./srs";
import { CHORD_QUALITIES, EAR_INTERVALS, SCALE_STEPS, SCALE_TITLE, buildScale, midiOf, parseNote, type ChordQuality, type ScaleType } from "./theory";

export type DrillKind = "pitch" | "interval" | "chord" | "scale" | "melody" | "rhythm" | "degree";
export type DrillLevel = { id: string; title: string; blurb: string; items: string[] };
export type Option = { id: string; label: string };

type Base = { kind: DrillKind; level: string; item: string; prompt: string; events: Ev[]; explain: string };
export type ChoiceQuestion = Base & { mode: "choice"; options: Option[]; answer: string };
export type MelodyQuestion = Base & { mode: "melody"; answer: number[]; lo: number; hi: number; key: string; tonic: number };
export type RhythmQuestion = Base & { mode: "rhythm"; answer: boolean[]; slots: number; sig: string; bpm: number };
export type Question = ChoiceQuestion | MelodyQuestion | RhythmQuestion;

const C4 = 60;
const rngKey = (kind: DrillKind, item: string) => `${kind}:${item}`;
export const statKey = rngKey;

// ---------- the level lists ----------
const IV = (ids: string[]) => ids;
const GAPS_FAR = ["gap:7", "gap:8", "gap:9", "gap:10", "gap:12"];
const GAPS_MID = ["gap:3", "gap:4", "gap:5", "gap:6"];
const GAPS_NEAR = ["gap:1", "gap:2"];

const MELODY_L1 = ["0,1,2", "0,1,0", "0,-1,-2", "0,-1,0", "0,0,1", "0,2,4"];
const MELODY_L2 = ["0,1,2,1", "0,2,1,0", "0,1,2,3", "0,-1,-2,-3", "0,0,1,0", "0,2,4,2", "0,-2,-1,0"];
const MELODY_L3 = ["0,1,2,3,4", "0,2,1,3,2", "0,1,0,-1,0", "0,2,4,2,0", "0,-1,-2,0,1", "0,1,2,1,0"];

const RHYTHMS: Record<string, { sig: string; items: string[] }> = {
    quarters: { sig: "4/4", items: ["10101010", "10101000", "10001010", "10100010", "10001000", "10000010"] },
    eighths: { sig: "4/4", items: ["11101010", "10111010", "10101011", "11111010", "10101110", "11011010", "11111111"] },
    threefour: { sig: "3/4", items: ["101010", "111010", "101011", "100010", "111111", "110110"] },
    sixeight: { sig: "6/8", items: ["100100", "111100", "100111", "111111", "101100", "110100"] },
    rests: { sig: "4/4", items: ["01010101", "00101010", "01101010", "10011010", "00110011"] },
};

export const DRILLS: Record<DrillKind, { title: string; icon: string; blurb: string; levels: DrillLevel[] }> = {
    pitch: {
        title: "Higher or lower?",
        icon: "↕️",
        blurb: "Hear two notes. Is the second one higher or lower?",
        levels: [
            { id: "far", title: "Far apart", blurb: "Big jumps. Easy to hear.", items: GAPS_FAR },
            { id: "mid", title: "Closer", blurb: "Smaller jumps.", items: [...GAPS_FAR, ...GAPS_MID] },
            { id: "near", title: "Next door", blurb: "Notes that are a step or two apart.", items: [...GAPS_MID, ...GAPS_NEAR] },
        ],
    },
    interval: {
        title: "Name the interval",
        icon: "📏",
        blurb: "Hear two notes. How far apart are they?",
        levels: [
            { id: "three", title: "Three intervals", blurb: "Major 3rd, perfect 5th and octave. Played one after the other, going up.", items: IV(["M3", "P5", "P8"]) },
            { id: "five", title: "Add minor 3rd and 4th", blurb: "Two more intervals. Some are played together.", items: IV(["m3", "M3", "P4", "P5", "P8"]) },
            { id: "seven", title: "Seconds too", blurb: "Steps join in. Notes can also go down.", items: IV(["m2", "M2", "m3", "M3", "P4", "P5", "P8"]) },
            { id: "all", title: "All twelve", blurb: "Every interval up to the octave.", items: EAR_INTERVALS.map((i) => i.id) },
        ],
    },
    chord: {
        title: "Chord quality",
        icon: "🎹",
        blurb: "Hear a chord. Is it major, minor, or something else?",
        levels: [
            { id: "maj-min", title: "Major or minor", blurb: "Happy or sad? The two basic triads.", items: ["maj", "min"] },
            { id: "triads", title: "All four triads", blurb: "Add diminished and augmented.", items: ["maj", "min", "dim", "aug"] },
            { id: "sevenths", title: "Seventh chords", blurb: "Major 7th, dominant 7th and minor 7th.", items: ["maj7", "dom7", "min7"] },
            { id: "sevenths-all", title: "All sevenths", blurb: "Add half-diminished and diminished 7th.", items: ["maj7", "dom7", "min7", "hdim7", "dim7"] },
        ],
    },
    scale: {
        title: "Scale type",
        icon: "🪜",
        blurb: "Hear a scale going up. Which kind is it?",
        levels: [
            { id: "maj-min", title: "Major or minor", blurb: "Major or natural minor.", items: ["major", "natural-minor"] },
            { id: "harmonic", title: "Add harmonic minor", blurb: "Listen for the big gap near the top.", items: ["major", "natural-minor", "harmonic-minor"] },
            { id: "melodic", title: "Add melodic minor", blurb: "Minor at the bottom, major at the top.", items: ["major", "natural-minor", "harmonic-minor", "melodic-minor"] },
        ],
    },
    melody: {
        title: "Melody dictation",
        icon: "✍️",
        blurb: "Hear a short tune. Play it back on the keyboard.",
        levels: [
            { id: "three", title: "Three notes in C", blurb: "White keys only. You hear the home note C first.", items: MELODY_L1 },
            { id: "four", title: "Four notes in C", blurb: "One more note.", items: MELODY_L2 },
            { id: "five", title: "Five notes in C", blurb: "A little longer.", items: MELODY_L3 },
            { id: "keys", title: "Other keys", blurb: "Five notes in G, F, D or B♭. Some black keys.", items: MELODY_L3 },
        ],
    },
    rhythm: {
        title: "Rhythm dictation",
        icon: "🥁",
        blurb: "Hear the clicks. Tap the squares where you heard a click.",
        levels: [
            { id: "quarters", title: "Quarter notes (4/4)", blurb: "Four beats. Clicks fall on the beat.", items: RHYTHMS.quarters.items },
            { id: "eighths", title: "With eighth notes (4/4)", blurb: "Some beats are split in two.", items: RHYTHMS.eighths.items },
            { id: "threefour", title: "Waltz time (3/4)", blurb: "Three beats in each bar.", items: RHYTHMS.threefour.items },
            { id: "sixeight", title: "6/8", blurb: "Six eighth notes in two groups of three.", items: RHYTHMS.sixeight.items },
            { id: "rests", title: "Rests and offbeats (4/4)", blurb: "Some beats are silent.", items: RHYTHMS.rests.items },
        ],
    },
    degree: {
        title: "Scale degrees",
        icon: "🧭",
        blurb: "Hear a cadence to set the key. Then name the scale degree of the note you hear.",
        levels: [
            { id: "maj-135", title: "Major: 1, 3, 5", blurb: "Home, middle and top of the home chord.", items: ["major:1", "major:3", "major:5"] },
            { id: "maj-all", title: "Major: all seven", blurb: "Every note of the major scale.", items: [1, 2, 3, 4, 5, 6, 7].map((d) => `major:${d}`) },
            { id: "min-all", title: "Minor: all seven", blurb: "The natural minor scale.", items: [1, 2, 3, 4, 5, 6, 7].map((d) => `minor:${d}`) },
            { id: "both", title: "Major and minor", blurb: "First hear if the cadence is major or minor.", items: [1, 2, 3, 4, 5, 6, 7].flatMap((d) => [`major:${d}`, `minor:${d}`]) },
        ],
    },
};
export const DRILL_KINDS = Object.keys(DRILLS) as DrillKind[];
export const levelOf = (kind: DrillKind, levelId: string) => DRILLS[kind].levels.find((l) => l.id === levelId) ?? DRILLS[kind].levels[0];

/** Which time signature a rhythm level uses. */
export const rhythmSigOf = (levelId: string) => RHYTHMS[levelId]?.sig ?? "4/4";

const SOLFEGE_MAJOR = ["do", "re", "mi", "fa", "sol", "la", "ti"];
const SOLFEGE_MINOR = ["do", "re", "me", "fa", "sol", "le", "te"];

// ---------- making a question ----------
export function makeQuestion(kind: DrillKind, levelId: string, item: string, rng: Rng): Question {
    const level = levelOf(kind, levelId);
    const base = { kind, level: level.id, item };
    switch (kind) {
        case "pitch": {
            const gap = Number(item.split(":")[1]);
            const up = rng.next() < 0.5;
            const first = rng.int(55, 74);
            const second = up ? first + gap : first - gap;
            return {
                ...base,
                mode: "choice",
                prompt: "Is the second note higher or lower than the first?",
                options: [
                    { id: "higher", label: "Higher ⬆️" },
                    { id: "lower", label: "Lower ⬇️" },
                ],
                answer: up ? "higher" : "lower",
                events: intervalEvents(Math.min(first, second), gap, up ? "up" : "down"),
                explain: `The second note was ${gap} half step${gap === 1 ? "" : "s"} ${up ? "higher" : "lower"}.`,
            };
        }
        case "interval": {
            const iv = EAR_INTERVALS.find((i) => i.id === item)!;
            const modes: IntervalMode[] = level.id === "three" ? ["up"] : level.id === "five" ? ["up", "up", "harmonic"] : ["up", "down", "harmonic"];
            const mode = rng.pick(modes);
            const low = rng.int(50, 68);
            return {
                ...base,
                mode: "choice",
                prompt: mode === "harmonic" ? "Two notes together. What interval is it?" : mode === "up" ? "Two notes going up. What interval is it?" : "Two notes going down. What interval is it?",
                options: level.items.map((id) => ({ id, label: EAR_INTERVALS.find((i) => i.id === id)!.name })),
                answer: iv.id,
                events: intervalEvents(low, iv.semitones, mode),
                explain: `${iv.name}: ${iv.semitones} half steps.`,
            };
        }
        case "chord": {
            const q = item as ChordQuality;
            const root = rng.int(48, 60);
            const midis = CHORD_QUALITIES[q].steps.map((s) => root + s);
            const style = level.id === "maj-min" ? "block" : rng.pick(["block", "arp"] as const);
            return {
                ...base,
                mode: "choice",
                prompt: "What kind of chord is this?",
                options: level.items.map((id) => ({ id, label: CHORD_QUALITIES[id as ChordQuality].name })),
                answer: q,
                events: chordEvents(midis, style),
                explain: `${CHORD_QUALITIES[q].name}: ${CHORD_QUALITIES[q].intervals.join(" + ")} above the root.`,
            };
        }
        case "scale": {
            const t = item as ScaleType;
            const tonic = rng.int(55, 66);
            const up = SCALE_STEPS[t].map((s) => tonic + s).concat(tonic + 12);
            const events = t === "melodic-minor" ? scaleEvents([...up, ...SCALE_STEPS["natural-minor"].map((s) => tonic + s).concat(tonic + 12).reverse().slice(1)]) : scaleEvents(up);
            return {
                ...base,
                mode: "choice",
                prompt: "Which scale is this?",
                options: level.items.map((id) => ({ id, label: SCALE_TITLE[id as ScaleType].replace(" (going up)", "") })),
                answer: t,
                events,
                explain: `${SCALE_TITLE[t]}.`,
            };
        }
        case "melody": {
            const keys = level.id === "keys" ? ["G", "F", "D", "B♭"] : ["C"];
            const key = rng.pick(keys);
            const tonicNote = parseNote(`${key}4`)!;
            const tonic = midiOf(tonicNote);
            const scale = buildScale(tonicNote, "major").map(midiOf);
            const offs = item.split(",").map(Number);
            const min = Math.min(...offs);
            const max = Math.max(...offs);
            const starts: number[] = [];
            for (let s = -min; s + max <= 7; s++) starts.push(s);
            const start = rng.pick(starts);
            const answer = offs.map((o) => scale[start + o]);
            return {
                ...base,
                mode: "melody",
                prompt: `Listen to the home note (${key}), then the tune. Play it back.`,
                answer,
                lo: C4,
                hi: C4 + 23,
                key,
                tonic,
                events: [...melodyEvents([tonic], 0.6, 0), ...melodyEvents(answer, 0.6, 1.5)],
                explain: `The notes were ${answer.length} steps of the ${key} major scale.`,
            };
        }
        case "rhythm": {
            const onsets = item.split("").map((c) => c === "1");
            const sig = rhythmSigOf(level.id);
            const bpm = rng.pick([76, 84, 92]);
            const beatSlots = sig === "6/8" ? 3 : 2;
            return {
                ...base,
                mode: "rhythm",
                prompt: `Count-in, then one bar of ${sig}. Tap where you hear a click.`,
                answer: onsets,
                slots: onsets.length,
                sig,
                bpm,
                events: rhythmEvents(onsets, sig === "6/8" ? bpm * 1.5 : bpm, { countIn: sig === "3/4" ? 3 : sig === "6/8" ? 2 : 4, beatSlots }),
                explain: "Rhythm shown below.",
            };
        }
        case "degree": {
            const [mode, d] = item.split(":");
            const degree = Number(d);
            const tonic = rng.int(55, 66);
            const steps = SCALE_STEPS[mode === "major" ? "major" : "natural-minor"];
            const note = tonic + steps[degree - 1];
            const cad = cadenceEvents(tonic, mode as "major" | "minor");
            const degrees = [...new Set(level.items.map((i) => Number(i.split(":")[1])))].sort();
            const sol = mode === "major" ? SOLFEGE_MAJOR : SOLFEGE_MINOR;
            return {
                ...base,
                mode: "choice",
                prompt: "Listen to the chords to find home. Then name the scale degree of the single note.",
                options: degrees.map((x) => ({ id: String(x), label: level.id === "both" ? String(x) : `${x} (${sol[x - 1]})` })),
                answer: d,
                events: [...cad, { t: 4 * 0.8 + 1.3, midis: [note], dur: 1.8 }],
                explain: `Degree ${degree} of the ${mode} scale (${sol[degree - 1]}).`,
            };
        }
    }
}

export function checkAnswer(q: Question, given: unknown): boolean {
    if (q.mode === "choice") return given === q.answer;
    if (q.mode === "melody") return Array.isArray(given) && given.length === q.answer.length && given.every((m, i) => m === q.answer[i]);
    return Array.isArray(given) && given.length === q.answer.length && given.every((v, i) => v === q.answer[i]);
}

/** The next question for a drill level, picking weak items more often. */
export function nextQuestion(kind: DrillKind, levelId: string, stats: Stats, tick: number, rng: Rng, last: string | null): Question {
    const level = levelOf(kind, levelId);
    const item = pickItem(level.items, (i) => statKey(kind, i), stats, tick, rng, last);
    return makeQuestion(kind, level.id, item, rng);
}

/** What an item looks like on the weak list. */
export function itemLabel(kind: DrillKind, item: string): string {
    switch (kind) {
        case "pitch":
            return `${item.split(":")[1]} half steps apart`;
        case "interval":
            return EAR_INTERVALS.find((i) => i.id === item)?.name ?? item;
        case "chord":
            return CHORD_QUALITIES[item as ChordQuality]?.name ?? item;
        case "scale":
            return SCALE_TITLE[item as ScaleType]?.replace(" (going up)", "") ?? item;
        case "melody":
            return `Tune shape ${item}`;
        case "rhythm":
            return `Rhythm ${item}`;
        case "degree": {
            const [m, d] = item.split(":");
            return `${m === "major" ? "Major" : "Minor"} degree ${d}`;
        }
    }
}
