// Checks Morse Code: the table against a separate copy of ITU-R M.1677-1, round trips, timing (1200 / wpm,
// PARIS = 50 units, Farnsworth), the adaptive tap-key decoder, the Koch method, spaced repetition and all levels.
// Run with: npm run test:morse
import { KOCH_ORDER, MAX_BOX, kochAdvance, kochChars, mulberry32, pickWeighted, scoreGroup, updateMemory, weakChars, weightOf, type Memory } from "./koch";
import { keyIdle, keyPress, keyWpm, startKey, type KeyState } from "./key";
import { LEVELS, PASS_RATIO, check, isUnlocked, levelResult, makeRound, missedChars, normMorse, poolIsKnown, starsFor, type Question } from "./levels";
import { CODE, PROSIGNS, charForCode, decodeMorse, encodeText, schedule, timing, totalMs, treeNodes, unitMs, unsupported } from "./morse";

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

// ---------- the table, against ITU-R M.1677-1 typed here a second time ----------
const ITU = `
A .-|B -...|C -.-.|D -..|E .|F ..-.|G --.|H ....|I ..|J .---|K -.-|L .-..|M --|
N -.|O ---|P .--.|Q --.-|R .-.|S ...|T -|U ..-|V ...-|W .--|X -..-|Y -.--|Z --..|
0 -----|1 .----|2 ..---|3 ...--|4 ....-|5 .....|6 -....|7 --...|8 ---..|9 ----.|
. .-.-.-|, --..--|: ---...|? ..--..|' .----.|- -....-|/ -..-.|( -.--.|) -.--.-|" .-..-.|= -...-|+ .-.-.|@ .--.-.
`;
const itu = new Map<string, string>();
for (const part of ITU.replace(/\n/g, "").split("|")) itu.set(part[0], part.slice(2));
eq("the independent table has 49 signs", itu.size, 49);
for (const [ch, code] of itu) eq(`code for ${ch}`, CODE[ch], code);
eq("no extra signs in the engine table", Object.keys(CODE).length, itu.size);
eq("every code is unique", new Set(Object.values(CODE)).size, Object.keys(CODE).length);
for (const ch of Object.keys(CODE)) eq(`code ${ch} uses only dots and dashes`, /^[.-]{1,6}$/.test(CODE[ch]), true);
// Textbook facts: digits follow a pattern, letters have 1 to 4 signs
for (let d = 0; d <= 9; d++) {
    const want = d === 0 ? "-----" : d <= 5 ? ".".repeat(d) + "-".repeat(5 - d) : "-".repeat(d - 5) + ".".repeat(10 - d);
    eq(`digit ${d} pattern`, CODE[String(d)], want);
}
eq("SOS prosign", PROSIGNS.SOS.code, "...---...");
eq("AR prosign", PROSIGNS.AR.code, ".-.-.");
eq("SK prosign", PROSIGNS.SK.code, "...-.-");
eq("BT prosign", PROSIGNS.BT.code, "-...-");
eq("SOS is S O S sent together", PROSIGNS.SOS.code, CODE.S + CODE.O + CODE.S);
eq("AR is A and R run together", PROSIGNS.AR.code, CODE.A + CODE.R);
eq("SK is S and K run together", PROSIGNS.SK.code, CODE.S + CODE.K);

// ---------- round trips ----------
let trips = 0;
for (const ch of Object.keys(CODE)) {
    eq(`decode(encode(${ch}))`, decodeMorse(encodeText(ch)), ch);
    eq(`charForCode(${ch})`, charForCode(CODE[ch]), ch);
    trips++;
}
const everything = Object.keys(CODE).join("");
eq("whole table in one word round trip", decodeMorse(encodeText(everything)), everything);
eq("two words", encodeText("SOS NOW"), "... --- ... / -. --- .--");
eq("decode two words", decodeMorse("... --- ... / -. --- .--"), "SOS NOW");
eq("decode accepts three spaces as a word gap", decodeMorse("... ---   ..."), "SO S");
eq("decode accepts nicer dots and dashes", decodeMorse("·−· −−−"), "RO");
eq("lower case is fine", encodeText("sos"), "... --- ...");
eq("prosign in text", encodeText("<AR>"), ".-.-.");
eq("prosign SOS is one run", encodeText("<SOS>"), "...---...");
eq("unknown groups give ?", decodeMorse("........ .-"), "?A");
eq("unsupported characters are listed", unsupported("A#B<XX>"), ["#", "<XX>"]);
eq("unsupported is empty for good text", unsupported("Hello, world <SK>"), []);
for (let seed = 1; seed <= 200; seed++) {
    const rng = mulberry32(seed);
    const keys = Object.keys(CODE);
    let s = "";
    const n = 1 + Math.floor(rng() * 12);
    for (let i = 0; i < n; i++) s += rng() < 0.15 && s && !s.endsWith(" ") ? " " : keys[Math.floor(rng() * keys.length)];
    s = s.trim();
    eq(`random round trip ${JSON.stringify(s)}`, decodeMorse(encodeText(s)), s);
    trips++;
}

// ---------- timing ----------
for (const wpm of [5, 8, 12, 13, 15, 20, 25, 30, 40]) near(`unit at ${wpm} wpm`, unitMs(wpm), 1200 / wpm, 1e-9);
eq("20 wpm is 60 ms", unitMs(20), 60);
eq("12 wpm is 100 ms", unitMs(12), 100);
{
    const t = timing(20);
    eq("dot 1, letter gap 3, word gap 7 units", [t.unit, t.letterGap, t.wordGap], [60, 180, 420]);
    const segs = schedule("E", t);
    eq("E is one dot", segs, [{ on: true, ms: 60 }]);
    eq("A is dot gap dash", schedule("A", t), [
        { on: true, ms: 60 },
        { on: false, ms: 60 },
        { on: true, ms: 180 },
    ]);
    eq("gap inside a letter is 1 unit, between letters 3, between words 7", schedule("EE E", t).map((s) => s.ms), [60, 180, 60, 420, 60]);
    for (const wpm of [5, 10, 13, 20, 35]) {
        const tt = timing(wpm);
        near(`PARIS plus a word gap is 50 units at ${wpm} wpm`, totalMs(schedule("PARIS", tt)) + tt.wordGap, 50 * unitMs(wpm), 1e-6);
        near(`one word per minute check at ${wpm} wpm`, (totalMs(schedule("PARIS", tt)) + tt.wordGap) * wpm, 60000, 1e-6);
    }
    // an independent count of PARIS units: P(11) A(5) R(7) I(3) S(5) + 4 letter gaps + word gap
    eq("PARIS has 43 units without the trailing gap", totalMs(schedule("PARIS", t)) / 60, 31 + 12);
    eq("a prosign has no letter gap inside", schedule("<AR>", t).filter((s) => !s.on).map((s) => s.ms), [60, 60, 60, 60]);
}
// Farnsworth: letters at 18 wpm, whole text at 10 wpm
{
    const f = timing(18, 10);
    near("Farnsworth keeps the dot at the character speed", f.unit, 1200 / 18, 1e-9);
    const word = totalMs(schedule("PARIS", f)) + f.wordGap;
    near("PARIS takes 6 s at 10 wpm overall", word, 6000, 1e-6);
    eq("Farnsworth gaps grow", f.letterGap > 3 * f.unit && f.wordGap > 7 * f.unit, true);
    near("word gap is 7/3 of the letter gap", f.wordGap / f.letterGap, 7 / 3, 1e-9);
    // independent: ta = (60c - 37.2s) / (c s) seconds, letter gap = 3 ta / 19
    const ta = (60 * 18 - 37.2 * 10) / (18 * 10);
    near("letter gap follows the Farnsworth formula", f.letterGap, (3 * ta * 1000) / 19, 1e-6);
    eq("same speed means no stretching", timing(15, 15), timing(15));
    eq("a faster overall speed is ignored", timing(15, 25), timing(15));
}

// ---------- alphabet tree ----------
{
    const nodes = treeNodes(4);
    eq("tree has 31 nodes down to depth 4", nodes.length, 31);
    eq("tree slots are 0..30 in order", nodes.map((n) => n.slot), Array.from({ length: 31 }, (_, i) => i));
    const letters = nodes.filter((n) => n.char);
    eq("all 26 letters are in the tree", letters.map((n) => n.char).sort().join(""), "ABCDEFGHIJKLMNOPQRSTUVWXYZ");
    for (const n of letters) eq(`tree path of ${n.char}`, n.code, itu.get(n.char!));
    // E is left of the root, T is right; K is dash, dot, dash
    const slot = (c: string) => nodes.find((n) => n.char === c)!.slot;
    const root = nodes.find((n) => n.code === "")!.slot;
    eq("dot goes left of the root, dash goes right", [slot("E") < root, slot("T") > root], [true, true]);
    eq("K is right, left, right", nodes.find((n) => n.char === "K")!.code, "-.-");
}

// ---------- adaptive key decoder ----------
function presses(text: string, wpm: number, rng: () => number, jitter: number): { on: boolean; ms: number }[] {
    return schedule(text, timing(wpm)).map((s) => ({ on: s.on, ms: s.ms * (1 + (rng() * 2 - 1) * jitter) }));
}
function runKey(segs: { on: boolean; ms: number }[], startWpm: number): KeyState {
    let s = startKey(startWpm);
    for (const g of segs) s = g.on ? keyPress(s, g.ms) : keyIdle(s, g.ms);
    return keyIdle(s, s.unit * 8);
}
let keyRuns = 0;
for (const wpm of [8, 12, 15, 18, 22]) {
    for (let seed = 1; seed <= 20; seed++) {
        const rng = mulberry32(seed * 7 + wpm);
        const msg = "SOS CQ DE K";
        const segs = presses(msg, wpm, rng, 0.2);
        const end = runKey(segs, wpm); // told the right speed
        eq(`key ${wpm} wpm seed ${seed}`, end.text.trim(), msg);
        keyRuns++;
    }
}
// start with a wrong speed guess (about 30% off in either direction); the decoder adapts
for (const [real, guess] of [[10, 14], [10, 7.5], [15, 20], [15, 11], [20, 26]] as const) {
    // The first letters may be wrong while it learns, so look at the tail with a warm-up first.
    let tail = 0;
    for (let seed = 1; seed <= 20; seed++) {
        const rng = mulberry32(seed * 17 + real);
        const warm = presses("EEEE TTTT EEEE TTTT", real, rng, 0.15);
        const body = presses("SOS CQ RADIO", real, rng, 0.15);
        const end = runKey([...warm, { on: false, ms: unitMs(real) * 7 }, ...body], guess);
        if (end.text.trim().endsWith("SOS CQ RADIO")) tail++;
        keyRuns++;
    }
    if (tail < 19) fail(`adapts from ${guess} to ${real} wpm`, `only ${tail}/20 runs decoded after a warm-up`);
}
{
    // the speed estimate follows the sender
    const rng = mulberry32(5);
    const end = runKey(presses("PARIS PARIS PARIS PARIS", 14, rng, 0.1), 9);
    near("estimated speed after PARIS x4 (sent at 14 wpm, started at 9)", keyWpm(end), 14, 2);
    const slow = runKey(presses("PARIS PARIS PARIS PARIS", 7, mulberry32(6), 0.1), 12);
    near("estimated speed for a slow sender (7 wpm)", keyWpm(slow), 7, 1.5);
}
{
    let s = startKey(20);
    s = keyPress(s, 60);
    eq("short press is a dot", s.symbols, ".");
    s = keyPress(s, 180);
    eq("long press is a dash", s.symbols, ".-");
    s = keyPress(s, 5);
    eq("a 5 ms bounce is ignored", s.symbols, ".-");
    s = keyIdle(s, 60);
    eq("a short pause does not end the letter", s.text, "");
    s = keyIdle(s, 180);
    eq("a 3 unit pause ends the letter", s.text, "A");
    s = keyIdle(s, 180);
    eq("calling again does not repeat the letter", s.text, "A");
    s = keyIdle(s, 420);
    eq("a 7 unit pause adds a space", s.text, "A ");
    s = keyIdle(s, 840);
    eq("only one space", s.text, "A ");
    eq("an unknown pattern gives ?", keyIdle(keyPress(keyPress(keyPress(keyPress(keyPress(keyPress(startKey(20), 60), 60), 60), 60), 60), 60), 200).text, "?");
    // wrong presses: a dash is not read as a dot, a dot is not read as a dash
    eq("a dash sent at the right speed is not a dot", keyPress(startKey(20), 180).symbols, "-");
    eq("a dot sent at the right speed is not a dash", keyPress(startKey(20), 60).symbols, ".");
}

// ---------- Koch ----------
{
    eq("Koch starts with K and M", KOCH_ORDER.slice(0, 2), ["K", "M"]);
    eq("the first lesson has K and M", kochChars(2), ["K", "M"]);
    eq("never fewer than two", kochChars(0), ["K", "M"]);
    eq("no repeats in the order", new Set(KOCH_ORDER).size, KOCH_ORDER.length);
    for (const ch of "ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789") if (!KOCH_ORDER.includes(ch)) fail(`Koch order has ${ch}`, "missing");
    for (const ch of KOCH_ORDER) if (!CODE[ch]) fail(`Koch ${ch} is a real sign`, "not in the table");
    eq("90% moves up one letter", kochAdvance(2, 18, 20), 3);
    eq("89% stays", kochAdvance(2, 89, 100), 2);
    eq("100% moves up", kochAdvance(7, 20, 20), 8);
    eq("a lucky 3 out of 3 is not enough data", kochAdvance(2, 3, 3), 2);
    eq("low accuracy stays", kochAdvance(5, 10, 20), 5);
    eq("the last letter stays last", kochAdvance(KOCH_ORDER.length, 20, 20), KOCH_ORDER.length);
    // one letter at a time from K M up to everything
    let n = 2;
    let steps = 0;
    while (n < KOCH_ORDER.length) {
        const m = kochAdvance(n, 19, 20);
        if (m !== n + 1) fail("Koch adds exactly one letter", `from ${n} to ${m}`);
        n = m;
        steps++;
    }
    eq("Koch steps from 2 to all characters", steps, KOCH_ORDER.length - 2);
    eq("scoreGroup counts matching places", scoreGroup("KMURE", "kmxre"), 4);
    eq("scoreGroup ignores spaces", scoreGroup("KM", "K M"), 2);
    eq("scoreGroup of nothing", scoreGroup("KM", ""), 0);
}

// ---------- spaced repetition ----------
{
    let mem: Memory = {};
    mem = updateMemory(mem, ["K", "M"], [true, false]);
    eq("a right answer moves up a box", mem.K, 1);
    eq("a wrong answer drops to box 0", mem.M, 0);
    for (let i = 0; i < 10; i++) mem = updateMemory(mem, ["K"], [true]);
    eq("boxes stop at the top", mem.K, MAX_BOX);
    mem = updateMemory(mem, ["K"], [false]);
    eq("one miss sends a learnt letter back", mem.K, 0);
    mem = { A: MAX_BOX, B: MAX_BOX, C: MAX_BOX, X: 0 };
    eq("a missed letter weighs more than a learnt one", weightOf(mem, "X") > 4 * weightOf(mem, "A"), true);
    const rng = mulberry32(99);
    const count: Record<string, number> = { A: 0, B: 0, C: 0, X: 0 };
    for (let i = 0; i < 4000; i++) count[pickWeighted(["A", "B", "C", "X"], mem, rng)]++;
    eq("the missed letter shows up about 8 times more often", count.X > 5 * count.A && count.X > 5 * count.B, true);
    eq("learnt letters still appear", Math.min(count.A, count.B, count.C) > 100, true);
    eq("weak letters come first", weakChars({ A: 3, B: 0, C: 1, D: 0 }), ["B", "D", "C"]);
}

// ---------- levels ----------
let wrongRejected = 0;
{
    eq("30 levels", LEVELS.length, 30);
    eq("level ids are 1..30", LEVELS.map((l) => l.id), Array.from({ length: 30 }, (_, i) => i + 1));
    eq("titles are unique", new Set(LEVELS.map((l) => l.title)).size, 30);
    const modes = new Set(LEVELS.map((l) => l.mode));
    eq("all five modes are used", [...modes].sort(), ["decode", "encode", "flash", "listen", "send"]);
    const worlds = new Set(LEVELS.map((l) => l.world));
    eq("six worlds", worlds.size, 6);
    for (const l of LEVELS) {
        const where = `level ${l.id} ${l.title}`;
        if (!poolIsKnown(l)) fail(where, "pool has an unknown sign");
        if (!l.words && l.pool.length === 0) fail(where, "nothing to practise");
        if (l.items < 4) fail(where, "too few items");
        if (l.eff !== undefined && l.eff >= l.wpm) fail(where, "Farnsworth speed must be lower than the character speed");
        if (l.wpm < 5 || l.wpm > 25) fail(where, `odd speed ${l.wpm}`);
        for (const w of l.words ?? []) if (unsupported(w).length) fail(where, `word ${w} has unsupported signs`);

        const seed = 1000 + l.id;
        const qs = makeRound(l, seed);
        eq(`${where}: round size`, qs.length, l.items);
        eq(`${where}: same seed, same round`, makeRound(l, seed), qs);
        // solved with the right answers
        const good = qs.map((q) => q.answer);
        const r = levelResult(qs, good);
        if (!r.passed || r.stars !== 3) fail(where, `solution gives ${r.stars} stars`);
        // not solved at the start
        const start = levelResult(qs, qs.map(() => ""));
        if (start.passed || start.correct !== 0) fail(where, "solved with empty answers");
        for (const q of qs) {
            if (q.chars.length === 0) fail(where, "a question tests nothing");
            // the typed form of the answer decodes to the text again
            if (!q.text.includes("<")) eq(`${where}: morse decodes`, q.mode === "encode" ? decodeMorse(q.answer).replace(/\s/g, "") : decodeMorse(q.morse).replace(/\s/g, ""), q.mode === "encode" ? q.label.replace(/\s/g, "") : q.label.replace(/\s/g, ""));
            // wrong answers
            const wrongs: string[] = [];
            if (q.mode === "encode") {
                wrongs.push("", ".", "-", q.answer + " .", q.answer.replace(/\./g, "x").replace(/-/g, "."), q.answer.slice(1), "sos", q.label);
            } else {
                wrongs.push("", "?", q.answer + "X", q.answer.slice(1), "Q".repeat(q.answer.length), q.morse);
                wrongs.push([...q.answer].reverse().join(""));
            }
            for (const w of wrongs) {
                if (w === q.answer || (q.mode !== "encode" && w.toUpperCase() === q.answer)) continue;
                if (check(q, w)) fail(where, `accepted wrong answer ${JSON.stringify(w)} for ${q.answer}`);
                else wrongRejected++;
            }
        }
        // one wrong answer in a round still passes with fewer stars, all wrong fails
        const allWrong = levelResult(qs, qs.map(() => "#"));
        if (allWrong.passed) fail(where, "all wrong still passes");
        else wrongRejected++;
        // the send mode: tap the answer with a jittery key and pass
        if (l.mode === "send") {
            const rng = mulberry32(seed);
            const typed = qs.map((q) => runKey(presses(q.text, l.wpm, rng, 0.15), l.wpm).text.trim());
            const res = levelResult(qs, typed);
            if (res.stars !== 3) fail(where, `tapping the answer gives ${res.stars} stars (${typed.join("|")})`);
            keyRuns++;
        }
    }
    // pass mark
    eq("stars: all right is 3", starsFor(8, 8), 3);
    eq("stars: 7 of 8 is 2", starsFor(7, 8), 2);
    eq("stars: 6 of 8 is 1", starsFor(6, 8), 1);
    eq("stars: 5 of 8 fails", starsFor(5, 8), 0);
    eq("stars: 4 of 6 fails", starsFor(4, 6), 0);
    eq("pass ratio", PASS_RATIO, 0.7);
    eq("stars: nothing asked", starsFor(0, 0), 0);
    // unlocking
    eq("level 1 is open", isUnlocked({}, 1), true);
    eq("level 2 is locked at the start", isUnlocked({}, 2), false);
    eq("level 2 opens after one star", isUnlocked({ "1": 1 }, 2), true);
    eq("level 3 stays locked", isUnlocked({ "1": 3 }, 3), false);

    // check() details
    const q = makeRound(LEVELS[3], 1)[0] as Question;
    eq("typing is not case sensitive", check(q, q.answer.toLowerCase()), true);
    eq("spaces around the answer are fine", check(q, `  ${q.answer} `), true);
    eq("encode accepts nicer dots", normMorse("·− −·"), ".- -.");
    eq("encode accepts slash for a word gap", normMorse("... / ---"), "... / ---");
    eq("encode ignores letters", normMorse("a . b -"), ". -");
    const enc = makeRound(LEVELS[4], 3)[0];
    eq("encode accepts extra spaces", check(enc, enc.answer.split("").join("  ")), enc.answer.length === 1);
    // missed characters
    const km = { mode: "listen", text: "KMR", label: "KMR", morse: "", answer: "KMR", chars: ["K", "M", "R"] } as Question;
    eq("only the wrong place is missed", missedChars(km, "KXR"), ["M"]);
    eq("nothing missed when right", missedChars(km, "kmr"), []);
    eq("a short answer misses the rest", missedChars(km, "K"), ["M", "R"]);
    const sendQ = { ...km, mode: "send" } as Question;
    eq("a wrong tapped word misses all its characters", missedChars(sendQ, "KM"), ["K", "M", "R"]);
    // spaced repetition inside a round: a missed letter shows up more often
    const lvl = LEVELS[6]; // K M R S U
    const mem: Memory = { K: MAX_BOX, M: MAX_BOX, R: MAX_BOX, S: MAX_BOX, U: 0 };
    let u = 0;
    let tot = 0;
    for (let s = 0; s < 50; s++) for (const qq of makeRound(lvl, s, mem)) for (const c of qq.chars) { tot++; if (c === "U") u++; }
    eq("a missed letter fills half of a Koch round or more", u / tot > 0.5, true);
    eq("the missed letter is still not the only one", u / tot < 0.9, true);
}

if (failed) {
    for (const [where, msg] of problems) console.log(`✗ ${where}: ${msg}`);
    console.log(`${failed} checks failed`);
    process.exit(1);
}
console.log(
    `all good: ${Object.keys(CODE).length} signs match ITU-R M.1677-1, ${trips} round trips, PARIS = 50 units and Farnsworth gaps follow the formula, ` +
        `${keyRuns} tap-key runs with jitter decode, Koch adds one letter per 90% lesson, ${LEVELS.length} levels solvable and unsolved at the start, ${wrongRejected} wrong answers rejected`,
);
