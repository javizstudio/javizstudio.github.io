// The levels. Each one is checked by a pure function that looks at the grid and the tempo.
import { MAX_BPM, MIN_BPM, noteOnsets, type NoteName } from "./clock";
import { HOME_ROWS, MELODY_IDS, pat, rowIndex, stepsOf, type Grid } from "./grid";

export type State = { grid: Grid; bpm: number };

export type Quiz = { q: string; options: [string, string, string]; answer: 0 | 1 | 2 };

export type Level = {
    id: string;
    world: number;
    title: string;
    story: string;
    goal: string;
    hint: string;
    learned: string;
    quiz: Quiz;
    /** "tap" levels are scored on timing, "listen" levels play a pattern you copy, "grid" levels follow a rule */
    kind: "grid" | "tap" | "listen";
    /** Rows shown to the player */
    rows: string[];
    /** Where the grid and tempo start */
    start: State;
    /** Example solutions (grid and listen levels) */
    solutions: State[];
    check: (s: State) => boolean;
    /** Tap levels: how many beats to clap and how fast */
    tap?: { bpm: number; beats: number };
    /** Listen levels: the pattern that is played */
    target?: Grid;
    /** Note-value levels: the blocks to show above the grid */
    blocks?: NoteName[];
    /** True when only one grid is right (the check compares the rows with the example) */
    exact?: boolean;
};

export const WORLDS = [
    { title: "Feel the beat", icon: "👣", blurb: "A steady pulse and how fast it goes." },
    { title: "Rests and backbeat", icon: "🤫", blurb: "Silence is part of rhythm." },
    { title: "Note values", icon: "🧱", blurb: "Long notes and short notes." },
    { title: "Copy and repeat", icon: "🔁", blurb: "Listen, copy, and make patterns." },
    { title: "Melody", icon: "🎶", blurb: "Five notes that always sound good." },
    { title: "Grooves", icon: "🔥", blurb: "Beats you know from music everywhere." },
];

const same = (a: readonly number[], b: readonly number[]) => a.length === b.length && [...a].sort((x, y) => x - y).every((v, i) => v === [...b].sort((x, y) => x - y)[i]);
const has = (a: readonly number[], need: readonly number[]) => need.every((n) => a.includes(n));
const none = (a: readonly number[], bad: readonly number[]) => bad.every((n) => !a.includes(n));
const range = (from: number, to: number, by = 1) => {
    const out: number[] = [];
    for (let i = from; i <= to; i += by) out.push(i);
    return out;
};

const EVENS = range(0, 14, 2);
const BEATS = [0, 4, 8, 12];
const OFFBEATS = [2, 6, 10, 14];
const NO_START = pat({});

/** Rows of the target must match exactly. */
const sameRows = (g: Grid, target: Grid, rows: readonly string[]) => rows.every((id) => same(stepsOf(g, id), stepsOf(target, id)));

/** One beat of the bar, as a list of "row:step" strings (step counted from the start of the beat). */
const beatGroup = (g: Grid, rows: readonly string[], b: number) => rows.flatMap((id) => range(0, 3).filter((s) => g[rowIndex(id)][b * 4 + s]).map((s) => `${id}:${s}`)).join(",");

const lastStep = (g: Grid, rows: readonly string[]) => {
    for (let s = 15; s >= 0; s--) if (rows.some((id) => g[rowIndex(id)][s])) return s;
    return -1;
};

const melodyNotes = (g: Grid) => MELODY_IDS.reduce((a, id) => a + stepsOf(g, id).length, 0);

const listen = (target: Grid, rows: string[]) => ({ kind: "listen" as const, rows, target, start: { grid: NO_START, bpm: 100 }, solutions: [{ grid: target, bpm: 100 }], check: (s: State) => sameRows(s.grid, target, rows), exact: true });

const T1 = pat({ kick: [0, 8], snare: [12] });
const T2 = pat({ kick: [0, 6, 8], snare: [4, 12], hat: EVENS });
const T3 = pat({ kick: [0, 3, 6, 8, 11, 14], snare: [4, 12] });

export const LEVELS: Level[] = [
    // ---------- 0: feel the beat ----------
    {
        id: "clap-along",
        world: 0,
        title: "Clap along",
        story: "Every song has a beat, like a heartbeat. It is the part you tap your foot to.",
        goal: "Press Start. You hear four clicks. Then tap the big button on every click, 1 2 3 4.",
        hint: "Do not look for the clicks. Listen, and tap right when you hear one. Tapping a tiny bit early is fine.",
        learned: "The beat is a steady pulse. Four beats in a row make one bar of 4/4.",
        quiz: { q: "What is the beat of a song?", options: ["The steady pulse you can tap your foot to", "The loudest note", "The last note"], answer: 0 },
        kind: "tap",
        tap: { bpm: 80, beats: 4 },
        rows: [],
        start: { grid: NO_START, bpm: 80 },
        solutions: [],
        check: () => false,
    },
    {
        id: "steady-pulse",
        world: 0,
        title: "Steady pulse",
        story: "Let the kick drum keep the beat for you. One boom for every beat.",
        goal: "Switch on the kick at step 1, 5, 9 and 13. That is one boom on each beat.",
        hint: "The big numbers 1 2 3 4 above the grid are the beats. Put a kick under each of them.",
        learned: "A steady pulse puts the same space between every note. The beat gets steps 1, 5, 9 and 13.",
        quiz: { q: "How many beats are in one bar of 4/4?", options: ["Two", "Four", "Sixteen"], answer: 1 },
        kind: "grid",
        rows: ["kick"],
        start: { grid: NO_START, bpm: 90 },
        solutions: [{ grid: pat({ kick: BEATS }), bpm: 90 }],
        check: ({ grid }) => same(stepsOf(grid, "kick"), BEATS),
    },
    {
        id: "clap-faster",
        world: 0,
        title: "Clap faster",
        story: "Now the beat is quicker. Keep your hand loose and stay with the clicks.",
        goal: "Press Start. After the four-click count-in, tap on eight clicks in a row.",
        hint: "Count out loud: 1 2 3 4, 1 2 3 4. It helps your hand stay in time.",
        learned: "Tempo is how fast the beat goes. It is measured in beats per minute (BPM).",
        quiz: { q: "What does BPM stand for?", options: ["Beats per minute", "Bass plus melody", "Bars per music"], answer: 0 },
        kind: "tap",
        tap: { bpm: 110, beats: 8 },
        rows: [],
        start: { grid: NO_START, bpm: 110 },
        solutions: [],
        check: () => false,
    },
    {
        id: "slow-down",
        world: 0,
        title: "Slow and calm",
        story: "A lullaby is slow. A race song is fast. Today we want slow.",
        goal: "Put the kick on every beat and set the tempo to 80 BPM or less.",
        hint: "Drag the tempo slider to the left. Slow is a small number.",
        learned: "A small BPM number means a slow song. 60 BPM is one beat every second.",
        quiz: { q: "Which tempo is the slowest?", options: ["70 BPM", "100 BPM", "150 BPM"], answer: 0 },
        kind: "grid",
        rows: ["kick"],
        start: { grid: NO_START, bpm: 110 },
        solutions: [{ grid: pat({ kick: BEATS }), bpm: 70 }],
        check: ({ grid, bpm }) => same(stepsOf(grid, "kick"), BEATS) && bpm <= 80,
    },
    {
        id: "speed-up",
        world: 0,
        title: "Fast and fun",
        story: "Time for a dance floor. Let us speed the pulse up.",
        goal: "Put the kick on every beat and set the tempo to 140 BPM or more.",
        hint: "Drag the tempo slider to the right.",
        learned: "A big BPM number means a fast song. Dance music is often 120 to 140 BPM.",
        quiz: { q: "Which tempo is the fastest?", options: ["90 BPM", "120 BPM", "150 BPM"], answer: 2 },
        kind: "grid",
        rows: ["kick"],
        start: { grid: NO_START, bpm: 100 },
        solutions: [{ grid: pat({ kick: BEATS }), bpm: 150 }],
        check: ({ grid, bpm }) => same(stepsOf(grid, "kick"), BEATS) && bpm >= 140 && bpm <= MAX_BPM,
    },
    // ---------- 1: rests and backbeat ----------
    {
        id: "rest-two",
        world: 1,
        title: "A rest on beat 2",
        story: "A rest is a moment of quiet. Without rests, music would be one long noise.",
        goal: "Clap on beats 1, 3 and 4. Leave beat 2 empty.",
        hint: "Beat 2 is step 5. The clap goes on steps 1, 9 and 13.",
        learned: "A rest is a silent beat. It counts just like a note does.",
        quiz: { q: "What is a rest?", options: ["A loud note", "A moment of silence in the rhythm", "A very fast beat"], answer: 1 },
        kind: "grid",
        rows: ["clap"],
        start: { grid: NO_START, bpm: 100 },
        solutions: [{ grid: pat({ clap: [0, 8, 12] }), bpm: 100 }],
        check: ({ grid }) => same(stepsOf(grid, "clap"), [0, 8, 12]),
    },
    {
        id: "offbeat",
        world: 1,
        title: "Between the beats",
        story: "The kick is on the beat. The hi-hat can play in the gaps between the beats. That is called the off-beat.",
        goal: "Put the hi-hat on steps 3, 7, 11 and 15. Keep the beats quiet for the hi-hat.",
        hint: "Count 1 and 2 and 3 and 4 and. The hi-hat plays on every \"and\".",
        learned: "Off-beats are the \"ands\" between the beats. Playing there makes music bounce.",
        quiz: { q: "Where is the off-beat?", options: ["On the beat", "Halfway between two beats", "At the end of the song"], answer: 1 },
        kind: "grid",
        rows: ["kick", "hat"],
        start: { grid: pat({ kick: BEATS }), bpm: 100 },
        solutions: [{ grid: pat({ kick: BEATS, hat: OFFBEATS }), bpm: 100 }],
        check: ({ grid }) => same(stepsOf(grid, "hat"), OFFBEATS),
    },
    {
        id: "backbeat",
        world: 1,
        title: "The backbeat",
        story: "Most pop and rock songs share one trick. Kick on 1 and 3, snare on 2 and 4.",
        goal: "Kick on steps 1 and 9. Snare on steps 5 and 13.",
        hint: "Kick is the low boom on beats 1 and 3. Snare is the crack on beats 2 and 4.",
        learned: "The backbeat is a snare on beats 2 and 4. It makes you want to clap along.",
        quiz: { q: "In a backbeat, where does the snare play?", options: ["Beats 1 and 3", "Beats 2 and 4", "Only beat 1"], answer: 1 },
        kind: "grid",
        rows: ["kick", "snare"],
        start: { grid: NO_START, bpm: 100 },
        solutions: [{ grid: pat({ kick: [0, 8], snare: [4, 12] }), bpm: 100 }],
        check: ({ grid }) => same(stepsOf(grid, "kick"), [0, 8]) && same(stepsOf(grid, "snare"), [4, 12]),
    },
    {
        id: "eighth-hats",
        world: 1,
        title: "Hi-hat on every eighth",
        story: "The hi-hat is the beat's busy helper. It ticks twice as fast as the beat.",
        goal: "Switch on the hi-hat on every second step: 1, 3, 5, 7, 9, 11, 13, 15.",
        hint: "Skip one cell, tap one cell. Eight hi-hats make one bar of eighth notes.",
        learned: "Eighth notes are two notes for every beat. You count them 1 and 2 and 3 and 4 and.",
        quiz: { q: "How many eighth notes fit in one bar of 4/4?", options: ["Four", "Eight", "Sixteen"], answer: 1 },
        kind: "grid",
        rows: ["kick", "snare", "hat"],
        start: { grid: pat({ kick: [0, 8], snare: [4, 12] }), bpm: 100 },
        solutions: [{ grid: pat({ kick: [0, 8], snare: [4, 12], hat: EVENS }), bpm: 100 }],
        check: ({ grid }) => same(stepsOf(grid, "hat"), EVENS),
    },
    // ---------- 2: note values ----------
    {
        id: "whole-note",
        world: 2,
        title: "Whole note",
        story: "A whole note is the longest note here. It lasts for all four beats.",
        goal: "Play one kick at step 1, then let it ring through the whole bar.",
        hint: "One note, at the very start. The other 15 steps stay empty.",
        learned: "A whole note lasts 4 beats, which is 16 steps. Only one fits in a bar.",
        quiz: { q: "How many beats does a whole note last?", options: ["One", "Two", "Four"], answer: 2 },
        kind: "grid",
        rows: ["kick"],
        blocks: ["whole"],
        start: { grid: NO_START, bpm: 80 },
        solutions: [{ grid: pat({ kick: noteOnsets(["whole"]) }), bpm: 80 }],
        check: ({ grid }) => same(stepsOf(grid, "kick"), noteOnsets(["whole"])),
    },
    {
        id: "half-notes",
        world: 2,
        title: "Half notes",
        story: "Cut the whole note in half and you get two half notes.",
        goal: "Play the kick at the start of each block: step 1 and step 9.",
        hint: "Each block is 8 steps long. Put a note where each block begins.",
        learned: "A half note lasts 2 beats, which is 8 steps. Two half notes fill a bar.",
        quiz: { q: "How many half notes fill one bar of 4/4?", options: ["Two", "Four", "Eight"], answer: 0 },
        kind: "grid",
        rows: ["kick"],
        blocks: ["half", "half"],
        start: { grid: NO_START, bpm: 80 },
        solutions: [{ grid: pat({ kick: noteOnsets(["half", "half"]) }), bpm: 80 }],
        check: ({ grid }) => same(stepsOf(grid, "kick"), noteOnsets(["half", "half"])),
    },
    {
        id: "half-quarter-quarter",
        world: 2,
        title: "Half, quarter, quarter",
        story: "Long and short notes can sit next to each other. Read the blocks from left to right.",
        goal: "Play the clap at the start of each block: one half note, then two quarter notes.",
        hint: "A half note is 8 steps. The first clap is on step 1, the next on step 9, and the last on step 13.",
        learned: "A quarter note lasts 1 beat, which is 4 steps. 2 + 1 + 1 = 4 beats, a full bar.",
        quiz: { q: "What is half + quarter + quarter?", options: ["3 beats", "4 beats", "5 beats"], answer: 1 },
        kind: "grid",
        rows: ["clap"],
        blocks: ["half", "quarter", "quarter"],
        start: { grid: NO_START, bpm: 90 },
        solutions: [{ grid: pat({ clap: noteOnsets(["half", "quarter", "quarter"]) }), bpm: 90 }],
        check: ({ grid }) => same(stepsOf(grid, "clap"), noteOnsets(["half", "quarter", "quarter"])),
    },
    {
        id: "quarter-eighth-mix",
        world: 2,
        title: "Quarters and eighths",
        story: "Short notes squeeze in two at a time. This rhythm is quarter, quarter, eighth, eighth, quarter.",
        goal: "Play the snare at the start of each block.",
        hint: "Two eighth notes share one beat, so they are only 2 steps apart. The notes go on steps 1, 5, 9, 11 and 13.",
        learned: "An eighth note is half a beat, which is 2 steps. Two eighths take the same time as one quarter.",
        quiz: { q: "Two eighth notes last as long as...", options: ["One quarter note", "One half note", "One whole note"], answer: 0 },
        kind: "grid",
        rows: ["snare"],
        blocks: ["quarter", "quarter", "eighth", "eighth", "quarter"],
        start: { grid: NO_START, bpm: 90 },
        solutions: [{ grid: pat({ snare: noteOnsets(["quarter", "quarter", "eighth", "eighth", "quarter"]) }), bpm: 90 }],
        check: ({ grid }) => same(stepsOf(grid, "snare"), noteOnsets(["quarter", "quarter", "eighth", "eighth", "quarter"])),
    },
    {
        id: "sixteenth-notes",
        world: 2,
        title: "Sixteenth notes",
        story: "The shortest note in this game is the sixteenth note. It is one step of the grid.",
        goal: "Put the kick on step 1, then a roll of sixteenth hi-hats on steps 13, 14, 15 and 16.",
        hint: "Four sixteenth notes in a row make one beat. The roll is the last beat of the bar.",
        learned: "A sixteenth note is a quarter of a beat: 1 step. Four of them make one beat.",
        quiz: { q: "How many sixteenth notes make one beat?", options: ["Two", "Four", "Eight"], answer: 1 },
        kind: "grid",
        rows: ["kick", "hat"],
        blocks: ["quarter", "quarter", "quarter", "sixteenth", "sixteenth", "sixteenth", "sixteenth"],
        start: { grid: NO_START, bpm: 90 },
        solutions: [{ grid: pat({ kick: [0], hat: [12, 13, 14, 15] }), bpm: 90 }],
        check: ({ grid }) => same(stepsOf(grid, "kick"), [0]) && same(stepsOf(grid, "hat"), [12, 13, 14, 15]),
    },
    // ---------- 3: copy and repeat ----------
    {
        id: "copy-1",
        world: 3,
        title: "Copy me: easy",
        story: "Your ears are a great tool. Listen to the pattern, then build it.",
        goal: "Press Hear it. Then switch on the same kicks and snares.",
        hint: "Listen for the low boom (kick) and the sharp crack (snare). Count which beats you hear them on.",
        learned: "Musicians copy rhythms by ear all the time. Listening closely is a skill.",
        quiz: { q: "Which drum makes the low boom?", options: ["Hi-hat", "Kick", "Clap"], answer: 1 },
        ...listen(T1, ["kick", "snare"]),
    },
    {
        id: "copy-2",
        world: 3,
        title: "Copy me: with hi-hats",
        story: "This one has three instruments. Listen to one of them at a time.",
        goal: "Press Hear it, then copy the kick, snare and hi-hat.",
        hint: "The hi-hat ticks steadily. The snare is on 2 and 4. The kick has one surprise extra note.",
        learned: "Split what you hear into layers. Each instrument has its own simple pattern.",
        quiz: { q: "A good way to copy a rhythm is to...", options: ["Listen to one instrument at a time", "Turn the volume to the top", "Play as fast as you can"], answer: 0 },
        ...listen(T2, ["kick", "snare", "hat"]),
    },
    {
        id: "copy-3",
        world: 3,
        title: "Copy me: 3 + 3 + 2",
        story: "This kick pattern is used in music from all over the world. It groups the steps as 3 + 3 + 2.",
        goal: "Press Hear it, then copy the kick and snare.",
        hint: "Count the kicks in groups: 1 . . 4 . . 7 . then again 9 . . 12 . . 15 . The snare is steady on 2 and 4.",
        learned: "Groups of 3 and 2 steps make a pattern that feels like it pushes forward.",
        quiz: { q: "3 + 3 + 2 equals...", options: ["6", "8", "9"], answer: 1 },
        ...listen(T3, ["kick", "snare"]),
    },
    {
        id: "repeat-aaaa",
        world: 3,
        title: "Repeat it: A A A A",
        story: "Music loves to repeat. Make a small pattern and play it again and again.",
        goal: "Make a pattern of at least 2 notes in beat 1 (steps 1 to 4). Leave at least one step quiet. Copy the very same pattern into beats 2, 3 and 4.",
        hint: "For example: kick on the first step and hi-hat on the third step of every beat.",
        learned: "A repeated pattern is easy to remember and to dance to. We call each repeat A.",
        quiz: { q: "What does a repeated pattern do?", options: ["Makes the song hard to follow", "Makes the song easy to remember", "Makes the song slower"], answer: 1 },
        kind: "grid",
        rows: ["kick", "snare", "hat"],
        start: { grid: NO_START, bpm: 100 },
        solutions: [{ grid: pat({ kick: BEATS, hat: [2, 6, 10, 14] }), bpm: 100 }],
        check: ({ grid }) => {
            const r = ["kick", "snare", "hat"];
            const a = beatGroup(grid, r, 0);
            const notes = a.split(",").filter(Boolean);
            const busy = new Set(notes.map((n) => n.split(":")[1]));
            return notes.length >= 2 && busy.size < 4 && [1, 2, 3].every((b) => beatGroup(grid, r, b) === a);
        },
    },
    {
        id: "repeat-abab",
        world: 3,
        title: "Repeat it: A B A B",
        story: "Two ideas can take turns. Play idea A, then idea B, then A again, then B again.",
        goal: "Make beat 1 and beat 3 the same (A). Make beat 2 and beat 4 the same (B). A and B must be different, and neither can be empty.",
        hint: "Try A = a kick on its first step. Try B = a snare on its first step and a hi-hat on the third.",
        learned: "ABAB is a pattern of two parts that take turns. Many songs are built this way.",
        quiz: { q: "In ABAB, which parts sound the same?", options: ["A and B", "The two As", "Nothing repeats"], answer: 1 },
        kind: "grid",
        rows: ["kick", "snare", "hat"],
        start: { grid: NO_START, bpm: 100 },
        solutions: [{ grid: pat({ kick: [0, 8], snare: [4, 12], hat: [6, 14] }), bpm: 100 }],
        check: ({ grid }) => {
            const r = ["kick", "snare", "hat"];
            const [a, b, c, d] = [0, 1, 2, 3].map((i) => beatGroup(grid, r, i));
            return a !== "" && b !== "" && a === c && b === d && a !== b;
        },
    },
    // ---------- 4: melody ----------
    {
        id: "home-note",
        world: 4,
        title: "Find home",
        story: "These five notes (C D E G A) always sound good together. The note C is home. Songs feel finished when they end on home.",
        goal: "Play at least 4 melody notes. The last note in the bar must be a home note (C).",
        hint: "Tap a few notes, then end with a cell in a row marked with the house 🏠.",
        learned: "The home note is where a tune feels settled. Ending on it sounds like a full stop.",
        quiz: { q: "Why end a melody on the home note?", options: ["It sounds finished", "It is the loudest", "It is the fastest"], answer: 0 },
        kind: "grid",
        rows: ["mC2", "mA", "mG", "mE", "mD", "mC"],
        start: { grid: NO_START, bpm: 100 },
        solutions: [{ grid: pat({ mE: [0], mG: [4], mA: [8], mC: [12] }), bpm: 100 }],
        check: ({ grid }) => {
            const last = lastStep(grid, MELODY_IDS);
            return melodyNotes(grid) >= 4 && last >= 0 && MELODY_IDS.filter((id) => grid[rowIndex(id)][last]).every((id) => HOME_ROWS.includes(id));
        },
    },
    {
        id: "tune-bass",
        world: 4,
        title: "Tune with a bass",
        story: "A bass note underneath makes a tune sound big. Add one and write a longer melody.",
        goal: "Play the bass on step 1. Then play at least 6 melody notes with at least 3 different pitches, ending on a home note.",
        hint: "Go up and down. Try E, G, A, G, E, D, C. The last one is home.",
        learned: "A melody moves between different notes. A bass supports it from below.",
        quiz: { q: "What does the bass do in a song?", options: ["Plays the lowest notes", "Plays the highest notes", "Keeps silent"], answer: 0 },
        kind: "grid",
        rows: ["bass", "mC2", "mA", "mG", "mE", "mD", "mC"],
        start: { grid: NO_START, bpm: 100 },
        solutions: [{ grid: pat({ bass: [0], mE: [0, 6], mG: [2, 8], mA: [4], mD: [10], mC: [14] }), bpm: 100 }],
        check: ({ grid }) => {
            const last = lastStep(grid, MELODY_IDS);
            const pitches = MELODY_IDS.filter((id) => stepsOf(grid, id).length > 0).length;
            return stepsOf(grid, "bass").includes(0) && melodyNotes(grid) >= 6 && pitches >= 3 && last >= 0 && MELODY_IDS.filter((id) => grid[rowIndex(id)][last]).every((id) => HOME_ROWS.includes(id));
        },
    },
    // ---------- 5: grooves ----------
    {
        id: "rock-beat",
        world: 5,
        title: "Rock beat",
        story: "A basic rock beat is the first beat most drummers learn. It is the backbeat plus busy hi-hats.",
        goal: "Kick on steps 1 and 9. Snare on steps 5 and 13. Hi-hat on every second step.",
        hint: "Do the backbeat first, then fill the hi-hat on steps 1, 3, 5 ... 15.",
        learned: "The rock beat is: kick on 1 and 3, snare on 2 and 4, hi-hat on every eighth note.",
        quiz: { q: "In a rock beat, the hi-hat plays...", options: ["On every eighth note", "Only on beat 1", "Never"], answer: 0 },
        kind: "grid",
        rows: ["kick", "snare", "hat"],
        start: { grid: NO_START, bpm: 110 },
        solutions: [{ grid: pat({ kick: [0, 8], snare: [4, 12], hat: EVENS }), bpm: 110 }],
        check: ({ grid }) => has(stepsOf(grid, "kick"), [0, 8]) && none(stepsOf(grid, "kick"), [4, 12]) && same(stepsOf(grid, "snare"), [4, 12]) && has(stepsOf(grid, "hat"), EVENS),
    },
    {
        id: "four-floor",
        world: 5,
        title: "Four on the floor",
        story: "Dance music keeps the kick on every beat, so you can always feel where you are. The open hi-hat hisses in between.",
        goal: "Kick on every beat. Open hi-hat on the off-beats (3, 7, 11, 15). Clap on beats 2 and 4.",
        hint: "Kick: 1, 5, 9, 13. Open hat: 3, 7, 11, 15. Clap: 5 and 13.",
        learned: "Four on the floor means a kick on all four beats. It is the heart of dance music.",
        quiz: { q: "\"Four on the floor\" means a kick on...", options: ["Every beat", "Only beats 1 and 3", "Every off-beat"], answer: 0 },
        kind: "grid",
        rows: ["kick", "clap", "hat", "open"],
        start: { grid: NO_START, bpm: 120 },
        solutions: [{ grid: pat({ kick: BEATS, open: OFFBEATS, clap: [4, 12] }), bpm: 124 }],
        check: ({ grid }) => same(stepsOf(grid, "kick"), BEATS) && same(stepsOf(grid, "open"), OFFBEATS) && same(stepsOf(grid, "clap"), [4, 12]),
    },
    {
        id: "hip-hop",
        world: 5,
        title: "Basic hip-hop beat",
        story: "A hip-hop beat is slower and leaves room to move. The kick is a bit surprising, and the snare is steady.",
        goal: "Tempo 70 to 100 BPM. Kick on step 1 plus 2 or 3 more kicks, none on beats 2 or 4. Snare on steps 5 and 13. At least 8 hi-hats.",
        hint: "Try kicks on steps 1, 8 and 11. The snare is the same as in the backbeat.",
        learned: "Hip-hop is often 70 to 100 BPM. Off-beat kicks give it a lazy, rolling feel.",
        quiz: { q: "Compared with dance music, hip-hop is usually...", options: ["Slower", "Exactly the same speed", "Much faster"], answer: 0 },
        kind: "grid",
        rows: ["kick", "snare", "hat"],
        start: { grid: NO_START, bpm: 120 },
        solutions: [{ grid: pat({ kick: [0, 7, 10], snare: [4, 12], hat: EVENS }), bpm: 90 }],
        check: ({ grid, bpm }) => {
            const k = stepsOf(grid, "kick");
            return bpm >= 70 && bpm <= 100 && k.includes(0) && k.length >= 3 && k.length <= 4 && none(k, [4, 12]) && same(stepsOf(grid, "snare"), [4, 12]) && stepsOf(grid, "hat").length >= 8;
        },
    },
    {
        id: "one-drop",
        world: 5,
        title: "Reggae one-drop",
        story: "In reggae the first beat is left empty. The big hit \"drops\" on beat 3, with kick and snare together.",
        goal: "Tempo 60 to 100 BPM. Kick and snare together on step 9 only. Nothing from them on step 1. Hi-hat on every second step.",
        hint: "Step 9 is the start of beat 3. Put both the kick and the snare there.",
        learned: "The one-drop puts the heavy hit on beat 3 and rests on beat 1. The empty beat makes the groove sway.",
        quiz: { q: "In a one-drop, which beat is left empty?", options: ["Beat 1", "Beat 3", "Beat 4"], answer: 0 },
        kind: "grid",
        rows: ["kick", "snare", "hat"],
        start: { grid: NO_START, bpm: 120 },
        solutions: [{ grid: pat({ kick: [8], snare: [8], hat: EVENS }), bpm: 80 }],
        check: ({ grid, bpm }) => bpm >= MIN_BPM && bpm <= 100 && same(stepsOf(grid, "kick"), [8]) && same(stepsOf(grid, "snare"), [8]) && has(stepsOf(grid, "hat"), EVENS),
    },
];

/** Stars for a level with a grid: fewer tries and no hint is better. */
export const starsFor = (checks: number, hintUsed: boolean) => (checks <= 1 && !hintUsed ? 3 : checks <= 3 ? 2 : 1);
