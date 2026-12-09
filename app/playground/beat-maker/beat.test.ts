// Checks Beat Maker: the scheduler timing, note values, the share code, the pentatonic scale, the tap score,
// the mixer, and every level (solvable, not solved at the start, wrong patterns rejected).
// Run with: npm run test:beat
import { BEAT_STEPS, CLOSE_WINDOW, dueSteps, noteOnsets, noteSteps, retempo, scoreTaps, stepSeconds, stepTime, swingDelay, type NoteName, type Sched } from "./clock";
import { ROWS, decodeBeat, emptyGrid, encodeBeat, gridsEqual, pat, rowIndex, stepsOf, toggleCell } from "./grid";
import { LEVELS, WORLDS, starsFor, type State } from "./levels";
import { BASS_MIDI, MELODY_ROOT, midiFreq, scaleMidi } from "./music";
import { defaultMix, rowGains } from "./mix";

let failed = 0;
const problems = new Map<string, string>();
const fail = (where: string, msg: string) => {
    failed++;
    if (!problems.has(where)) problems.set(where, msg);
};
const eq = (name: string, got: unknown, want: unknown) => {
    if (JSON.stringify(got) !== JSON.stringify(want)) fail(name, `got ${JSON.stringify(got)}, want ${JSON.stringify(want)}`);
};
const near = (name: string, got: number, want: number, tol: number) => {
    if (!(Math.abs(got - want) <= tol)) fail(name, `got ${got}, want ${want} ± ${tol}`);
};

// A small seeded random generator, so failures can be repeated.
let seed = 12345;
const rnd = () => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 2 ** 32;
};

// ---------- the scheduler ----------
{
    near("a sixteenth note at 120 BPM is 125 ms", stepSeconds(120) * 1000, 125, 1e-9);
    near("a sixteenth note at 60 BPM is 250 ms", stepSeconds(60) * 1000, 250, 1e-9);
    near("a sixteenth note at 150 BPM is 100 ms", stepSeconds(150) * 1000, 100, 1e-9);
    near("a beat (4 steps) at 90 BPM is 666.67 ms", stepSeconds(90) * BEAT_STEPS * 1000, 60000 / 90, 1e-9);
    near("step 5 at 120 BPM, no swing, is 625 ms after the start", (stepTime(10, 5, 120, 0) - 10) * 1000, 625, 1e-6);
    // swing: only odd steps move, by a third of a step at full swing (a 2:1 triplet feel)
    near("even steps are not moved by swing", swingDelay(4, 120, 1), 0, 0);
    near("odd steps are moved by a third of a step at full swing", swingDelay(3, 120, 1) * 1000, 125 / 3, 1e-9);
    near("half swing moves them half as much", swingDelay(3, 120, 0.5) * 1000, 125 / 6, 1e-9);
    near("no swing means no offset", swingDelay(3, 120, 0), 0, 0);
    // at full swing the first 8th note of a pair gets 2/3 of the pair
    near("full swing: the first note of a pair of 8ths gets 2/3 of the pair", (stepTime(0, 3, 120, 1) - stepTime(0, 2, 120, 1)) / (stepSeconds(120) * 2), 2 / 3, 1e-9);

    // 1000+ steps with a loose, jittery timer on a simulated audio clock
    for (const [bpm, swing] of [[120, 0], [137, 0.4], [60, 1], [160, 0.1]] as const) {
        let s: Sched = { start: 0.1, n: 0 };
        const events: { n: number; time: number }[] = [];
        let now = 0;
        const ahead = 0.1;
        while (events.length < 1200) {
            now += 0.02 + rnd() * 0.03; // the timer fires every 20 to 50 ms
            const r = dueSteps(s, now, ahead, bpm, swing);
            for (const e of r.events) {
                if (e.time < now - 1e-12 && events.length > 0) fail(`late step bpm=${bpm}`, `step ${e.n} came ${(now - e.time) * 1000} ms late`);
                events.push(e);
            }
            s = r.next;
        }
        eq(`no step skipped or repeated at ${bpm} BPM`, events.every((e, i) => e.n === i), true);
        const worst = Math.max(...events.map((e) => Math.abs(e.time - (0.1 + e.n * (60 / bpm / 4) + (e.n % 2 ? (swing * 60) / bpm / 12 : 0)))));
        near(`no drift over 1200 steps at ${bpm} BPM`, worst, 0, 1e-9);
        near(`step 1000 at ${bpm} BPM is exactly 1000 sixteenths after step 0`, events[1000].time - events[0].time, (1000 * 60) / bpm / 4, 1e-9);
        // look-ahead: nothing is handed out further than `ahead` into the future
        eq(`events never go past the look-ahead at ${bpm} BPM`, events.every((e) => e.time < now + ahead), true);
    }
    // nothing is due when the next step is far away
    eq("nothing due yet", dueSteps({ start: 5, n: 0 }, 1, 0.1, 120, 0).events.length, 0);
    // changing tempo mid-song keeps the next step where it was and speeds up what follows
    {
        const s: Sched = { start: 0, n: 37 };
        const t = stepTime(0, 37, 100, 0.3);
        const r = retempo(s, { bpm: 100, swing: 0.3 }, { bpm: 140, swing: 0 });
        near("retempo keeps the next step in place", stepTime(r.start, r.n, 140, 0), t, 1e-9);
        eq("retempo keeps the place in the bar", r.n % 16, 37 % 16);
        near("after retempo the next step is at the new spacing", stepTime(r.start, r.n + 2, 140, 0) - t, 2 * stepSeconds(140), 1e-9);
    }
}

// ---------- note values ----------
{
    const steps: Record<NoteName, number> = { whole: 16, half: 8, quarter: 4, eighth: 2, sixteenth: 1 };
    for (const [n, s] of Object.entries(steps)) eq(`${n} note is ${s} steps`, noteSteps(n as NoteName), s);
    // independent truth: a note of 1/d of a whole note lasts 16/d steps
    for (const [n, d] of [["whole", 1], ["half", 2], ["quarter", 4], ["eighth", 8], ["sixteenth", 16]] as const) eq(`${n} = 1/${d} of a bar`, noteSteps(n), 16 / d);
    eq("half, quarter, quarter starts", noteOnsets(["half", "quarter", "quarter"]), [0, 8, 12]);
    eq("quarter, quarter, eighth, eighth, quarter starts", noteOnsets(["quarter", "quarter", "eighth", "eighth", "quarter"]), [0, 4, 8, 10, 12]);
    eq("sixteenths", noteOnsets(["sixteenth", "sixteenth", "sixteenth"]), [0, 1, 2]);
    // two eighths last as long as a quarter
    eq("2 eighths = 1 quarter", 2 * noteSteps("eighth"), noteSteps("quarter"));
    eq("4 quarters = 1 whole", 4 * noteSteps("quarter"), noteSteps("whole"));
    // each level with blocks: blocks fill exactly one bar and start where the solution has notes
    for (const l of LEVELS.filter((x) => x.blocks)) {
        const total = l.blocks!.reduce((a, b) => a + noteSteps(b), 0);
        eq(`${l.id}: the blocks fill one bar`, total, 16);
    }
}

// ---------- the pentatonic scale ----------
{
    near("A4 is 440 Hz", midiFreq(69), 440, 1e-9);
    near("A5 is 880 Hz", midiFreq(81), 880, 1e-9);
    near("middle C is 261.63 Hz", midiFreq(60), 261.6256, 1e-3);
    near("low C (bass) is 65.41 Hz", midiFreq(BASS_MIDI), 65.4064, 1e-3);
    near("semitone ratio", midiFreq(70) / midiFreq(69), Math.pow(2, 1 / 12), 1e-12);
    eq("C pentatonic is C D E G A (60 62 64 67 69)", [0, 1, 2, 3, 4].map((d) => scaleMidi(MELODY_ROOT, d)), [60, 62, 64, 67, 69]);
    eq("degree 5 is the home note an octave up", scaleMidi(MELODY_ROOT, 5), 72);
    near("the octave doubles the frequency", midiFreq(scaleMidi(MELODY_ROOT, 5)) / midiFreq(scaleMidi(MELODY_ROOT, 0)), 2, 1e-12);
    // there is no semitone in the pentatonic scale: it avoids the notes that clash
    const pcs = [0, 1, 2, 3, 4, 5].map((d) => scaleMidi(MELODY_ROOT, d));
    eq("no two scale notes are a semitone apart", pcs.slice(1).every((m, i) => m - pcs[i] >= 2), true);
    eq("melody rows follow the scale", ROWS.filter((r) => r.kind === "melody").map((r) => r.midi).reverse(), pcs);
    near("melody row mE is 329.63 Hz", midiFreq(ROWS[rowIndex("mE")].midi!), 329.6276, 1e-3);
    near("melody row mA is 440 Hz (A4)", midiFreq(ROWS[rowIndex("mA")].midi!), 440, 1e-9);
}

// ---------- the mixer ----------
{
    const m = defaultMix(4);
    eq("by default every row plays", rowGains(m).every((g) => g > 0), true);
    m[1].mute = true;
    eq("mute silences only that row", rowGains(m).map((g) => g > 0), [true, false, true, true]);
    m[2].solo = true;
    eq("solo plays only that row", rowGains(m).map((g) => g > 0), [false, false, true, false]);
    m[1].solo = true;
    eq("solo wins over mute", rowGains(m).map((g) => g > 0), [false, true, true, false]);
    m[2].vol = 0.3;
    near("volume is kept", rowGains(m)[2], 0.3, 0);
}

// ---------- the share code ----------
{
    let rounds = 0;
    for (let i = 0; i < 300; i++) {
        const grid = emptyGrid().map((r) => r.map(() => rnd() < 0.3));
        const bpm = 60 + Math.floor(rnd() * 101);
        const swing = Math.floor(rnd() * 11) / 10;
        const code = encodeBeat({ grid, bpm, swing });
        const back = decodeBeat(code);
        if (!back.ok) fail("round trip", `${code}: ${back.error}`);
        else {
            rounds++;
            if (!gridsEqual(back.beat.grid, grid) || back.beat.bpm !== bpm || Math.abs(back.beat.swing - swing) > 1e-9) fail("round trip", `${code} did not give the same beat`);
        }
        // forgiving about spaces, lower case and missing dashes
        const messy = decodeBeat("  " + code.toLowerCase().replace(/-/g, " ") + " ");
        if (!messy.ok || !gridsEqual(messy.beat.grid, grid)) fail("messy code", code);
    }
    const sample = encodeBeat({ grid: pat({ kick: [0, 8], snare: [4, 12] }), bpm: 120, swing: 0 });
    eq("code looks like BM1-xxxx-...", /^BM1(-[0-9A-F]{4}){13}$/.test(sample), true);
    eq("kick bits 0 and 8 make 0101", sample.split("-")[2], "0101");
    eq("tempo 120 is hex 78", sample.split("-")[1].slice(0, 2), "78");
    eq("code is short", sample.length <= 70, true);
    // bad codes
    let rejected = 0;
    const bads = ["", "hello", "BM1", "BM2-" + sample.slice(4), sample.slice(0, -2), sample + "0", sample.replace(/[0-9A-F]$/, "G"), "BM1-" + "0000-".repeat(12) + "0000"];
    for (const b of bads) if (!decodeBeat(b).ok) rejected++;
    eq("bad codes are rejected", rejected, bads.length);
    // every single-digit typo is caught
    let typos = 0;
    let caught = 0;
    const raw = sample.replace(/-/g, "");
    for (let i = 3; i < raw.length; i++)
        for (const d of "0123456789ABCDEF") {
            if (d === raw[i]) continue;
            typos++;
            if (!decodeBeat(raw.slice(0, i) + d + raw.slice(i + 1)).ok) caught++;
        }
    // the tempo digits can fail the range check instead, which also counts as caught
    eq("every single-digit typo is caught", caught, typos);
    // tempo range
    const slow = encodeBeat({ grid: emptyGrid(), bpm: 59, swing: 0 });
    eq("tempo 59 is rejected", decodeBeat(slow).ok, false);
    eq("tempo 161 is rejected", decodeBeat(encodeBeat({ grid: emptyGrid(), bpm: 161, swing: 0 })).ok, false);
    eq("toggling a cell twice does nothing", gridsEqual(toggleCell(toggleCell(emptyGrid(), 2, 5), 2, 5), emptyGrid()), true);
    eq("toggling a cell turns that one on", stepsOf(toggleCell(emptyGrid(), 0, 7), "kick"), [7]);
    eq("rounds counted", rounds, 300);
}

// ---------- tap along ----------
{
    const beats = [1, 1.5, 2, 2.5];
    const perfect = scoreTaps(beats, beats);
    eq("perfect taps: 4 hits, 3 stars", [perfect.hits, perfect.passed, perfect.stars], [4, true, 3]);
    const shifted = (d: number) => scoreTaps(beats.map((b) => b + d), beats);
    eq("40 ms late is perfect", shifted(0.04).results.every((r) => r.rating === "perfect"), true);
    eq("100 ms late is good", shifted(0.1).results.every((r) => r.rating === "good"), true);
    eq("100 ms early is good and negative", shifted(-0.1).results.every((r) => r.rating === "good" && r.error! < 0), true);
    eq("200 ms late is close, not a hit", shifted(0.2).results.every((r) => r.rating === "close") && shifted(0.2).hits === 0, true);
    eq("300 ms late (beats 1 s apart) is a miss", scoreTaps([1.3, 2.3, 3.3, 4.3], [1, 2, 3, 4]).results.every((r) => r.rating === "miss" && r.tap === null), true);
    eq("window edges", [shifted(0.07 - 1e-6).stars, shifted(0.07 + 1e-3).stars], [3, 2]);
    eq("no taps: no hits, no stars", [scoreTaps([], beats).hits, scoreTaps([], beats).stars, scoreTaps([], beats).avgError], [0, 0, null]);
    // 3 of 4 hit passes with one star; 2 of 4 does not
    eq("3 of 4 is a pass with 1 star", [scoreTaps([1, 1.5, 2], beats).passed, scoreTaps([1, 1.5, 2], beats).stars], [true, 1]);
    eq("2 of 4 is not a pass", scoreTaps([1, 1.5], beats).passed, false);
    // tapping at double speed: one tap cannot count for two beats
    eq("a tap is used once", scoreTaps([1.25, 1.75, 2.25], beats).hits, 0);
    eq("a single tap counts once", scoreTaps([1.2], [1.2, 1.25]).results.filter((r) => r.tap !== null).length, 1);
    // tap storm: hitting many times does not pass by luck on a slow beat
    const storm = Array.from({ length: 40 }, (_, i) => 0.5 + i * 0.08);
    near("a storm of taps still gets matched only once per beat", scoreTaps(storm, beats).results.filter((r) => r.tap !== null).length, 4, 0);
    eq("tap off by exactly the close window is a hit of 'close'", scoreTaps([1 + CLOSE_WINDOW], [1]).results[0].rating, "close");
    // matching is by distance, not by order
    eq("taps out of order still match", scoreTaps([2.5, 1, 2, 1.5], beats).stars, 3);
    near("average error", scoreTaps(beats.map((b, i) => b + (i % 2 ? 0.05 : -0.03)), beats).avgError!, 0.04, 1e-9);
    // random: taps within ±0.07 s always give a pass and 3 stars; taps all more than 0.26 s off never pass
    let randomOk = 0;
    for (let i = 0; i < 200; i++) {
        const good = scoreTaps(beats.map((b) => b + (rnd() - 0.5) * 0.14 * 0.99), beats);
        const bad = scoreTaps(beats.map((b) => b + (rnd() < 0.5 ? -1 : 1) * (0.26 + rnd() * 0.05)), beats);
        if (good.stars === 3 && !bad.passed && bad.hits === 0) randomOk++;
        else fail("random taps", `good ${good.stars}, bad hits ${bad.hits}`);
    }
    eq("200 random tap runs", randomOk, 200);
}

// ---------- the levels ----------
let wrongRejected = 0;
let flipsRejected = 0;
let examples = 0;
{
    const ids = new Set<string>();
    for (const l of LEVELS) {
        if (ids.has(l.id)) fail("ids", `duplicate id ${l.id}`);
        ids.add(l.id);
        if (new Set(l.quiz.options).size !== 3 || l.quiz.options.some((o) => !o.trim())) fail(`${l.id}: quiz`, "needs 3 different options");
        if (![0, 1, 2].includes(l.quiz.answer)) fail(`${l.id}: quiz`, "bad answer index");
        for (const f of ["title", "story", "goal", "hint", "learned"] as const) if (!l[f].trim()) fail(`${l.id}: ${f}`, "empty");
        if (l.world < 0 || l.world >= WORLDS.length) fail(`${l.id}: world`, "unknown world");
        if (l.kind === "tap") {
            const t = l.tap!;
            // a bar is played at the level's tempo. Perfect taps pass, no taps and off-beat taps do not.
            const gap = 60 / t.bpm;
            const beats = Array.from({ length: t.beats }, (_, i) => 4 * gap + i * gap);
            if (!scoreTaps(beats, beats).passed) fail(`${l.id}: tap`, "perfect taps do not pass");
            if (scoreTaps([], beats).passed) fail(`${l.id}: tap`, "no taps pass");
            if (scoreTaps(beats.map((b) => b + gap / 2), beats).passed) fail(`${l.id}: tap`, "taps half a beat late pass");
            if (CLOSE_WINDOW >= gap / 2) fail(`${l.id}: tap`, "the close window is wider than half a beat");
            examples++;
            wrongRejected += 2;
            continue;
        }
        if (l.solutions.length === 0) fail(`${l.id}: solutions`, "none");
        if (l.check(l.start)) fail(`${l.id}: start`, "already solved at the start");
        if (l.rows.some((r) => ROWS.every((x) => x.id !== r))) fail(`${l.id}: rows`, "unknown row");
        l.solutions.forEach((s, i) => {
            examples++;
            if (!l.check(s)) fail(`${l.id}: solution ${i}`, "not accepted");
            if (s.bpm < 60 || s.bpm > 160) fail(`${l.id}: solution ${i}`, "tempo out of range");
            // solutions only use the rows the player can see
            ROWS.forEach((r, ri) => {
                if (!l.rows.includes(r.id) && s.grid[ri].some(Boolean) && !(l.start.grid[ri].some(Boolean))) fail(`${l.id}: solution ${i}`, `uses hidden row ${r.id}`);
            });
        });
        if (l.kind === "listen") {
            if (!l.target) fail(`${l.id}: target`, "missing");
            else if (!l.solutions.every((s) => gridsEqual(s.grid, l.target!))) fail(`${l.id}: target`, "differs from the solution");
        }
        // blocks: the note onsets are exactly the notes of the solution row
        if (l.blocks && l.kind === "grid") {
            const onsets: number[] = [];
            let at = 0;
            for (const b of l.blocks) {
                onsets.push(at);
                at += noteSteps(b);
            }
            const sol = l.solutions[0].grid;
            const row = l.rows.find((r) => stepsOf(sol, r).length > 0)!;
            if (l.id !== "sixteenth-notes" && JSON.stringify(stepsOf(sol, row)) !== JSON.stringify(onsets)) fail(`${l.id}: blocks`, `blocks start at ${onsets}, solution at ${stepsOf(sol, row)}`);
        }
        // for levels with one right answer: flipping any single visible cell must be rejected
        if (l.exact) {
            for (const s of l.solutions)
                for (const id of l.rows) for (let step = 0; step < 16; step++) {
                    const flipped = toggleCell(s.grid, rowIndex(id), step);
                    if (l.check({ grid: flipped, bpm: s.bpm })) fail(`${l.id}: flip`, `${id} step ${step} flipped is still accepted`);
                    else flipsRejected++;
                }
        }
    }
    eq("number of levels", LEVELS.length, 25);
}

// Wrong patterns, written by hand: each is what a child might plausibly try. Every one must be rejected.
const BEATS_ = [0, 4, 8, 12];
const EVENS_ = [0, 2, 4, 6, 8, 10, 12, 14];
const wrong: Record<string, State[]> = {
    "steady-pulse": [
        { grid: pat({ kick: [0, 8] }), bpm: 90 },
        { grid: pat({ kick: [0, 4, 8, 13] }), bpm: 90 },
        { grid: pat({ kick: [1, 5, 9, 13] }), bpm: 90 },
        { grid: pat({ kick: Array.from({ length: 16 }, (_, i) => i) }), bpm: 90 },
    ],
    "slow-down": [
        { grid: pat({ kick: [0, 4, 8, 12] }), bpm: 100 },
        { grid: pat({ kick: [0, 4, 8, 12] }), bpm: 81 },
        { grid: pat({ kick: [0, 8] }), bpm: 60 },
    ],
    "speed-up": [
        { grid: pat({ kick: [0, 4, 8, 12] }), bpm: 120 },
        { grid: pat({ kick: [0, 4, 8, 12] }), bpm: 139 },
        { grid: pat({ kick: [0, 4, 8] }), bpm: 160 },
    ],
    "rest-two": [
        { grid: pat({ clap: [0, 4, 8, 12] }), bpm: 100 },
        { grid: pat({ clap: [0, 8] }), bpm: 100 },
        { grid: pat({ clap: [0, 4, 8] }), bpm: 100 },
    ],
    offbeat: [
        { grid: pat({ kick: [0, 4, 8, 12], hat: BEATS_ }), bpm: 100 },
        { grid: pat({ kick: [0, 4, 8, 12], hat: [2, 6, 10] }), bpm: 100 },
        { grid: pat({ kick: [0, 4, 8, 12] }), bpm: 100 },
    ],
    backbeat: [
        { grid: pat({ kick: [4, 12], snare: [0, 8] }), bpm: 100 },
        { grid: pat({ kick: [0, 8], snare: [4] }), bpm: 100 },
        { grid: pat({ kick: [0, 4, 8, 12], snare: [4, 12] }), bpm: 100 },
        { grid: pat({ kick: [0, 8], snare: [4, 12, 14] }), bpm: 100 },
    ],
    "eighth-hats": [
        { grid: pat({ kick: [0, 8], snare: [4, 12], hat: [0, 4, 8, 12] }), bpm: 100 },
        { grid: pat({ kick: [0, 8], snare: [4, 12], hat: [1, 3, 5, 7, 9, 11, 13, 15] }), bpm: 100 },
        { grid: pat({ kick: [0, 8], snare: [4, 12], hat: Array.from({ length: 16 }, (_, i) => i) }), bpm: 100 },
    ],
    "whole-note": [
        { grid: pat({ kick: [0, 8] }), bpm: 80 },
        { grid: pat({ kick: [1] }), bpm: 80 },
        { grid: pat({ kick: [0, 15] }), bpm: 80 },
    ],
    "half-notes": [
        { grid: pat({ kick: [0, 4, 8, 12] }), bpm: 80 },
        { grid: pat({ kick: [0] }), bpm: 80 },
        { grid: pat({ kick: [0, 7] }), bpm: 80 },
    ],
    "half-quarter-quarter": [
        { grid: pat({ clap: [0, 4, 8] }), bpm: 90 },
        { grid: pat({ clap: [0, 4, 12] }), bpm: 90 },
        { grid: pat({ clap: [0, 8, 10] }), bpm: 90 },
    ],
    "quarter-eighth-mix": [
        { grid: pat({ snare: [0, 4, 8, 12] }), bpm: 90 },
        { grid: pat({ snare: [0, 4, 8, 9, 12] }), bpm: 90 },
        { grid: pat({ snare: [0, 4, 8, 10] }), bpm: 90 },
        { grid: pat({ snare: [0, 2, 4, 6, 8, 10, 12, 14] }), bpm: 90 },
    ],
    "sixteenth-notes": [
        { grid: pat({ kick: [0], hat: [12, 14] }), bpm: 90 },
        { grid: pat({ kick: [0], hat: [11, 12, 13, 14] }), bpm: 90 },
        { grid: pat({ hat: [12, 13, 14, 15] }), bpm: 90 },
    ],
    "copy-1": [
        { grid: pat({ kick: [0, 8], snare: [4] }), bpm: 100 },
        { grid: pat({ kick: [0, 8], snare: [4, 12] }), bpm: 100 },
        { grid: pat({ kick: [0, 8, 12], snare: [12] }), bpm: 100 },
    ],
    "copy-2": [
        { grid: pat({ kick: [0, 8], snare: [4, 12], hat: [0, 2, 4, 6, 8, 10, 12, 14] }), bpm: 100 },
        { grid: pat({ kick: [0, 6, 8], snare: [4, 12], hat: [0, 4, 8, 12] }), bpm: 100 },
        { grid: pat({ kick: [0, 6, 8], snare: [4, 12] }), bpm: 100 },
    ],
    "copy-3": [
        { grid: pat({ kick: [0, 3, 6, 8, 11], snare: [4, 12] }), bpm: 100 },
        { grid: pat({ kick: [0, 4, 8, 12], snare: [4, 12] }), bpm: 100 },
        { grid: pat({ kick: [0, 3, 6, 8, 11, 14] }), bpm: 100 },
    ],
    "repeat-aaaa": [
        { grid: pat({ kick: [0, 8] }), bpm: 100 },
        { grid: pat({ kick: BEATS_ }), bpm: 100 },
        { grid: pat({ kick: [0, 4, 8, 12], hat: [2, 6, 10] }), bpm: 100 },
        { grid: pat({ kick: [0, 4, 8, 12], hat: [2, 6, 10, 15] }), bpm: 100 },
        { grid: pat({ kick: [0, 1, 2, 3] }), bpm: 100 },
    ],
    "repeat-abab": [
        { grid: pat({ kick: [0, 4, 8, 12], hat: [2, 6, 10, 14] }), bpm: 100 },
        { grid: pat({ kick: [0, 8], snare: [4] }), bpm: 100 },
        { grid: pat({ kick: [0, 4], snare: [8, 12] }), bpm: 100 },
        { grid: pat({ kick: [0, 8], snare: [4, 12, 13] }), bpm: 100 },
        { grid: pat({ kick: [0, 4, 8, 12] }), bpm: 100 },
    ],
    "home-note": [
        { grid: pat({ mE: [0, 4, 8, 12] }), bpm: 100 },
        { grid: pat({ mC: [0, 4, 8], mE: [12] }), bpm: 100 },
        { grid: pat({ mE: [0], mG: [4], mC: [8] }), bpm: 100 },
        { grid: pat({ mC: [0, 4, 8], mG: [12, 14], mA: [14] }), bpm: 100 },
        { grid: pat({ kick: [0, 4, 8, 12] }), bpm: 100 },
    ],
    "tune-bass": [
        { grid: pat({ mE: [0, 6], mG: [2, 8], mA: [4], mD: [10], mC: [14] }), bpm: 100 },
        { grid: pat({ bass: [0], mC: [0, 4, 8, 12, 14, 15] }), bpm: 100 },
        { grid: pat({ bass: [0], mE: [0, 2], mG: [4, 8], mD: [14] }), bpm: 100 },
        { grid: pat({ bass: [4], mE: [0, 6], mG: [2, 8], mA: [4], mD: [10], mC: [14] }), bpm: 100 },
        { grid: pat({ bass: [0], mE: [0], mG: [4], mC: [8] }), bpm: 100 },
    ],
    "rock-beat": [
        { grid: pat({ kick: [0, 8], snare: [4, 12, 14], hat: EVENS_ }), bpm: 110 },
        { grid: pat({ kick: [0, 8], snare: [4, 12] }), bpm: 110 },
        { grid: pat({ kick: [0, 4, 8, 12], snare: [4, 12], hat: [0, 2, 4, 6, 8, 10, 12, 14] }), bpm: 110 },
        { grid: pat({ kick: [0, 8], snare: [0, 8], hat: [0, 2, 4, 6, 8, 10, 12, 14] }), bpm: 110 },
        { grid: pat({ kick: [0], snare: [4, 12], hat: [0, 2, 4, 6, 8, 10, 12, 14] }), bpm: 110 },
        { grid: pat({ kick: [0, 8], snare: [4, 12], hat: [0, 4, 8, 12] }), bpm: 110 },
    ],
    "four-floor": [
        { grid: pat({ kick: [0, 8], open: [2, 6, 10, 14], clap: [4, 12] }), bpm: 124 },
        { grid: pat({ kick: [0, 4, 8, 12], open: [0, 4, 8, 12], clap: [4, 12] }), bpm: 124 },
        { grid: pat({ kick: [0, 4, 8, 12], open: [2, 6, 10, 14] }), bpm: 124 },
        { grid: pat({ kick: [0, 4, 8, 12], hat: [2, 6, 10, 14], clap: [4, 12] }), bpm: 124 },
        { grid: pat({ kick: [0, 4, 8, 12], open: [2, 6, 10, 14], clap: [4, 12, 14] }), bpm: 124 },
    ],
    "hip-hop": [
        { grid: pat({ kick: [0, 7, 10], snare: [4, 12], hat: EVENS_ }), bpm: 120 },
        { grid: pat({ kick: [0, 7, 10], snare: [4, 12], hat: EVENS_ }), bpm: 69 },
        { grid: pat({ kick: [0, 8], snare: [4, 12], hat: EVENS_ }), bpm: 90 },
        { grid: pat({ kick: [0, 4, 10], snare: [4, 12], hat: EVENS_ }), bpm: 90 },
        { grid: pat({ kick: [0, 7, 10], snare: [4, 12], hat: [0, 4, 8] }), bpm: 90 },
        { grid: pat({ kick: [0, 7, 10], snare: [4], hat: EVENS_ }), bpm: 90 },
        { grid: pat({ kick: [7, 10, 11], snare: [4, 12], hat: EVENS_ }), bpm: 90 },
    ],
    "one-drop": [
        { grid: pat({ kick: [0, 8], snare: [8], hat: EVENS_ }), bpm: 80 },
        { grid: pat({ kick: [8], snare: [8], hat: EVENS_ }), bpm: 101 },
        { grid: pat({ kick: [8], snare: [4, 12], hat: EVENS_ }), bpm: 80 },
        { grid: pat({ kick: [8], snare: [8], hat: [0, 4, 8, 12] }), bpm: 80 },
        { grid: pat({ kick: [8], hat: EVENS_ }), bpm: 80 },
        { grid: pat({ kick: [0, 4, 8, 12], snare: [4, 12], hat: EVENS_ }), bpm: 80 },
    ],
};

{
    const byId = new Map(LEVELS.map((l) => [l.id, l]));
    for (const [id, list] of Object.entries(wrong)) {
        const l = byId.get(id);
        if (!l) {
            fail("wrong list", `unknown level ${id}`);
            continue;
        }
        list.forEach((w, i) => {
            if (l.check(w)) fail(`${id}: wrong pattern ${i}`, "was accepted");
            else wrongRejected++;
        });
    }
    // every non-tap level has at least 2 hand-written wrong patterns (the exact ones also get every single flip)
    for (const l of LEVELS) if (l.kind !== "tap" && (wrong[l.id]?.length ?? 0) < 2 && !l.exact) fail(`${l.id}: wrong list`, "fewer than 2 wrong patterns");
    // an empty grid never solves a level, whatever the tempo
    for (const l of LEVELS.filter((x) => x.kind !== "tap")) for (const bpm of [60, 100, 160]) if (l.check({ grid: emptyGrid(), bpm })) fail(`${l.id}: empty`, `empty grid accepted at ${bpm}`);
    // a full grid never solves a level
    const full = emptyGrid().map((r) => r.map(() => true));
    for (const l of LEVELS.filter((x) => x.kind !== "tap")) if (l.check({ grid: full, bpm: 100 })) fail(`${l.id}: full`, "all-on grid accepted");
    // stars
    eq("3 stars: first try, no hint", starsFor(1, false), 3);
    eq("2 stars: a hint or a few tries", [starsFor(1, true), starsFor(3, false)], [2, 2]);
    eq("1 star: many tries", starsFor(4, false), 1);
}

if (wrongRejected < 30) fail("count", `only ${wrongRejected} wrong patterns were checked`);

if (failed > 0) {
    for (const [where, msg] of problems) console.log(`✗ ${where}: ${msg}`);
    console.log(`${failed} checks failed`);
    process.exit(1);
}
console.log(
    `all good: ${LEVELS.length} levels in ${WORLDS.length} worlds, ${examples} example solutions accepted and none solved at the start, ${wrongRejected} wrong patterns and ${flipsRejected} single-cell flips rejected, 4 tempos x 1200 steps without drift, 300 share codes round-trip`,
);
