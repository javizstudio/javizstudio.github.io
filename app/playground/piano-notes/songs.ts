// Piano Notes: the song lessons and the timing rules for "play along" (no React here, so the tests can run it).
// A course of short lessons, each teaching one basic technique. Melodies are traditional (public domain) or tiny exercises.

import { keyboardRange } from "./notes";

export type SongEvent = {
    /** MIDI number, or null for a rest (silence) */
    note: number | null;
    beats: number;
    /** Which finger plays it: 1 thumb, 2 pointer, 3 middle, 4 ring, 5 pinky */
    finger?: number;
    lyric?: string;
};

export type Lesson = {
    id: string;
    icon: string;
    title: string;
    /** The technique this lesson teaches, in a few words */
    technique: string;
    /** Kid-friendly explanation shown before playing */
    intro: string;
    /** Where the hand goes */
    hands: string;
    hand: "right" | "left";
    bpm: number;
    events: SongEvent[];
};

const SEMITONE: Record<string, number> = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };

/**
 * Write a melody as text: letters are white keys, ":2" is how many beats (default 1), "r" is a rest, "|" is a bar line.
 * "E D C:2 | r:2" is E, D, a two-beat C, then a two-beat rest.
 */
function melody(text: string, octave: number, fingers: Record<string, number>, lyrics: string[] = []): SongEvent[] {
    let li = 0;
    return text
        .split(/\s+/)
        .filter((t) => t && t !== "|")
        .map((token) => {
            const [name, len] = token.split(":");
            const beats = len ? Number(len) : 1;
            if (name === "r") return { note: null, beats };
            return { note: (octave + 1) * 12 + SEMITONE[name], beats, finger: fingers[name], lyric: lyrics[li++] };
        });
}

const RIGHT = { C: 1, D: 2, E: 3, F: 4, G: 5, A: 5 }; // right hand, thumb on C (the pinky stretches one key to A)
const LEFT = { C: 5, D: 4, E: 3, F: 2, G: 1 }; // left hand, pinky on C

const words = (s: string) => s.split(/\s+/).filter(Boolean);

export const LESSONS: Lesson[] = [
    {
        id: "beat",
        icon: "🥁",
        title: "Steady beat",
        technique: "One finger, one steady beat",
        intro: "Music has a heartbeat. Count 1, 2, 3, 4 out loud and press a key on every number. Press gently, like tapping a tiny drum, and let your finger bounce back up.",
        hands: "Right hand: put your thumb (finger 1) on middle C. Keep your wrist loose and your fingers curved, like holding a small ball.",
        hand: "right",
        bpm: 60,
        events: melody("C C C C | C C C C | C:2 C:2", 4, RIGHT),
    },
    {
        id: "steps",
        icon: "🪜",
        title: "Walk the steps",
        technique: "Steps: neighbour keys, one finger each",
        intro: "Going from one key to the very next white key is a step. Each finger gets its own key, so your hand never has to jump. Walk up the stairs, then back down.",
        hands: "Right hand: thumb on C, then 2 on D, 3 on E, 4 on F and 5 (pinky) on G. This is the five-finger position.",
        hand: "right",
        bpm: 60,
        events: melody("C D E F | G F E D | C:4", 4, RIGHT),
    },
    {
        id: "long-short",
        icon: "🥖",
        title: "Hot Cross Buns",
        technique: "Long and short notes",
        intro: "Some notes are short (1 beat) and some are long (2 beats). For a long note, press the key and keep it down while you count 1-2. Then lift.",
        hands: "Right hand: fingers 3, 2, 1 walk down: E, D, C. Three notes, three fingers.",
        hand: "right",
        bpm: 66,
        events: melody("E D C:2 | E D C:2 | C C C C | D D D D | E D C:2", 4, RIGHT, words("Hot cross buns Hot cross buns One a pen ny two a pen ny Hot cross buns")),
    },
    {
        id: "rests",
        icon: "🤫",
        title: "Knock, knock",
        technique: "Rests: silence is part of the music",
        intro: "A rest means do not play. Stay quiet and keep counting in your head, so you come back in at exactly the right moment. Watch the 🤫 chips: those are the rests.",
        hands: "Right hand: C with your thumb, E with finger 3, G with your pinky. Lift your hand a little during the rests.",
        hand: "right",
        bpm: 66,
        events: melody("C C r:2 | E E r:2 | G G r:2 | C:2 r:2", 4, RIGHT, words("knock knock knock knock knock knock Who's there")),
    },
    {
        id: "skips",
        icon: "🦘",
        title: "Skip a key",
        technique: "Skips: jump over a key",
        intro: "A skip goes to the key two steps away, jumping over the one in between. C, E and G are all skips apart. They sound happy together!",
        hands: "Right hand: use fingers 1, 3 and 5 (thumb, middle, pinky). Fingers 2 and 4 rest while you skip.",
        hand: "right",
        bpm: 66,
        events: melody("C E G E | C E G E | G E C:2 | C:4", 4, RIGHT),
    },
    {
        id: "mary",
        icon: "🐑",
        title: "Mary Had a Little Lamb",
        technique: "Steps, repeats and one skip together",
        intro: "Now put it all together. This song has steps (E D C), long notes, repeated notes (E E E) and one skip (E to G). Sing the words in your head as you play.",
        hands: "Right hand: fingers 3, 2, 1 (E, D, C). For the skip, use finger 3 on E, then jump to finger 5 on G.",
        hand: "right",
        bpm: 70,
        events: melody("E D C D | E E E:2 | D D D:2 | E G G:2 | E D C D | E E E E | D D E D | C:4", 4, RIGHT, words("Ma ry had a lit tle lamb lit tle lamb lit tle lamb Ma ry had a lit tle lamb its fleece was white as snow")),
    },
    {
        id: "twinkle",
        icon: "⭐",
        title: "Twinkle, Twinkle, Little Star",
        technique: "Big jumps and the stretching pinky",
        intro: "The first two notes are the same (C C), then the tune jumps up to G. That is a big jump: let your whole hand move with it. The pinky stretches one key further to reach A.",
        hands: "Right hand: C with the thumb, G with your pinky, and stretch the same pinky up to A. Come down with 4, 3, 2, 1: F, E, D, C.",
        hand: "right",
        bpm: 72,
        events: melody(
            "C C G G | A A G:2 | F F E E | D D C:2 | G G F F | E E D:2 | G G F F | E E D:2 | C C G G | A A G:2 | F F E E | D D C:2",
            4,
            RIGHT,
            words("Twin kle twin kle lit tle star how I won der what you are up a bove the world so high like a dia mond in the sky Twin kle twin kle lit tle star how I won der what you are"),
        ),
    },
    {
        id: "ode",
        icon: "🎻",
        title: "Ode to Joy",
        technique: "Smooth playing (legato)",
        intro: "Make the notes flow like one long line: press the next key just as you lift the last one, with no gap. A smooth sound is called legato. (This is Beethoven's tune, made a little simpler.)",
        hands: "Right hand: start on E with finger 3. Fingers 3, 4, 5 go up, then 5, 4, 3, 2, 1 walk back down.",
        hand: "right",
        bpm: 72,
        events: melody("E E F G | G F E D | C C D E | E D D:2 | E E F G | G F E D | C C D E | D C C:2", 4, RIGHT),
    },
    {
        id: "left-hand",
        icon: "🤚",
        title: "Left hand: the bass keys",
        technique: "The left hand and the bass clef",
        intro: "Your left hand plays the low keys, written on the bass clef. The fingers are numbered the same way, but now your PINKY (5) is on the lowest key and your thumb (1) on the highest.",
        hands: "Left hand: pinky (5) on C below middle C, then 4, 3, 2 and the thumb (1) on G. Walk up and come back down.",
        hand: "left",
        bpm: 60,
        events: melody("C D E F | G F E D | C:4", 3, LEFT),
    },
];

export const lessonNotes = (l: Lesson) => l.events.filter((e): e is SongEvent & { note: number } => e.note !== null).map((e) => e.note);
/** The keys to draw for a lesson */
export const lessonRange = (l: Lesson) => keyboardRange(lessonNotes(l));

export type Item = SongEvent & { start: number; index: number };

/** Every event with the beat it starts on (counting from 0), and the total length in beats. */
export function timeline(l: Lesson): { items: Item[]; total: number } {
    let t = 0;
    const items = l.events.map((e, index) => {
        const item = { ...e, start: t, index };
        t += e.beats;
        return item;
    });
    return { items, total: t };
}

// ---------- playing along ----------
/** A press counts for a note if it is within this many beats of when the note starts. */
export const HIT_WINDOW = 0.5;
/** Within this many beats is "perfect" */
export const PERFECT_WINDOW = 0.2;
export const COUNT_IN = 4;

export type Status = "pending" | "perfect" | "good" | "missed";

/** Which note a key press is for, and how well on time it was. Null if no note is waiting for that key right now. */
export function judgePress(items: Item[], status: Status[], note: number, now: number): { index: number; grade: "perfect" | "good" } | null {
    let best = -1;
    let bestDist = Infinity;
    for (const it of items) {
        if (it.note !== note || status[it.index] !== "pending") continue;
        const dist = Math.abs(now - it.start);
        if (dist <= HIT_WINDOW && dist < bestDist) {
            best = it.index;
            bestDist = dist;
        }
    }
    return best < 0 ? null : { index: best, grade: bestDist <= PERFECT_WINDOW ? "perfect" : "good" };
}

/** Notes nobody played in time. */
export const newlyMissed = (items: Item[], status: Status[], now: number) => items.filter((it) => it.note !== null && status[it.index] === "pending" && now > it.start + HIT_WINDOW).map((it) => it.index);

export const noteCount = (items: Item[]) => items.filter((it) => it.note !== null).length;

/** Be kind to beginners: 3 stars for 90% of the notes, 2 for 70%, 1 for 50%. */
export const songStars = (hit: number, total: number) => {
    const r = total ? hit / total : 0;
    return r >= 0.9 ? 3 : r >= 0.7 ? 2 : r >= 0.5 ? 1 : 0;
};

export const lessonUnlocked = (index: number, stars: Record<string, number>) => index === 0 || (stars[LESSONS[index - 1].id] ?? 0) >= 1;
