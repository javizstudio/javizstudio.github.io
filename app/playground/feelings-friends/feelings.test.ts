// Checks Feelings and Friends: the face maker, every story and quiz, the breathing timing, the diary storage,
// that every activity can be finished, and the text rules (short sentences, no harsh words).
// Run with: npm run test:feelings
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import {
    ACTIVITIES, BREATH_CYCLES, BREATH_IN_SECONDS, BREATH_OUT_SECONDS, CHEER, CORNER_ITEMS, CORNER_NEED, COUNT_FIVE_STEPS, DIARY_STICKERS,
    FEELINGS, GROWN_UP_NOTE, SQUEEZE_STEPS, STICKERS, THERMO_LEVELS, UI, WORLDS, kidTexts, stickerFor, type Activity, type QuizItem,
} from "./data";
import { NEUTRAL_FACE, classify, clampFace, faceDistance } from "./face";
import { CYCLE_SECONDS, TOTAL_SECONDS, breathAt } from "./breathing";
import { SAVE_KEY, addDiaryEntry, completeActivity, deleteDiary, dayKey, loadSaved, parseSaved, persist, EMPTY, type Saved, type Store } from "./diary";
import { goodOptions, makeRounds, nameFeedback, orderOptions } from "./engine";

let failed = 0;
const fail = (msg: string) => {
    failed++;
    console.log(`✗ ${msg}`);
};
const check = (cond: boolean, msg: string) => {
    if (!cond) fail(msg);
};
const near = (name: string, got: number, want: number, tol: number) => check(Math.abs(got - want) <= tol, `${name}: got ${got}, want ${want} ± ${tol}`);

// ---------- feelings list ----------
const WANTED = ["happy", "sad", "angry", "scared", "surprised", "worried", "excited", "calm", "proud", "embarrassed", "lonely", "frustrated"];
check(FEELINGS.length === 12 && WANTED.every((w) => FEELINGS.some((f) => f.id === w)), "the twelve feelings from the brief are all there");
check(new Set(FEELINGS.map((f) => f.word)).size === 12, "feeling words are distinct");

// ---------- face maker ----------
let presetsOk = 0;
for (const f of FEELINGS) {
    const m = classify(f.face);
    if (m.id !== f.id) fail(`preset face for ${f.id} is named ${m.id}`);
    else presetsOk++;
    near(`${f.id} preset is at distance 0 from itself`, m.distance, 0, 1e-9);
}
let minPair = Infinity;
for (const a of FEELINGS) for (const b of FEELINGS) if (a.id < b.id) minPair = Math.min(minPair, faceDistance(a.face, b.face));
check(minPair >= 0.45, `two preset faces are too close to tell apart (closest pair ${minPair.toFixed(2)})`);

// stable for small slider changes: move each slider by up to 0.06 either way, and all sliders together
let nudges = 0;
const keys = ["tilt", "brow", "eye", "smile", "open"] as const;
for (const f of FEELINGS) {
    for (const k of keys) {
        for (const d of [-0.06, -0.03, 0.03, 0.06]) {
            const face = clampFace({ ...f.face, [k]: f.face[k] + d });
            nudges++;
            if (classify(face).id !== f.id) fail(`${f.id} turns into ${classify(face).id} when ${k} moves by ${d}`);
        }
    }
    for (let mask = 0; mask < 32; mask++) {
        const face = { ...f.face };
        keys.forEach((k, i) => (face[k] += mask & (1 << i) ? 0.04 : -0.04));
        nudges++;
        if (classify(clampFace(face)).id !== f.id) fail(`${f.id} turns into something else when all sliders move 0.04 (pattern ${mask})`);
    }
}
// plausible wrong readings must NOT be accepted
const looksLike = (face: (typeof FEELINGS)[number]["face"], not: string) => classify(face).id !== not;
check(looksLike(FEELINGS[0].face, "sad") && looksLike(FEELINGS[1].face, "happy") && looksLike(FEELINGS[2].face, "calm"), "happy/sad/angry faces are not mixed up");
check(classify({ tilt: 0, brow: 0.2, eye: 0.8, smile: -0.9, open: 0 }).id !== "happy", "a frown is never named happy");
check(classify({ tilt: -1, brow: -0.7, eye: 0.6, smile: -0.8, open: 0 }).id === "angry", "tilted-down brows plus a frown is angry");
check(classify({ tilt: 0, brow: 1, eye: 1, smile: 0, open: 1 }).id === "surprised", "high brows, round mouth: surprised");
check(classify({ tilt: 0, brow: 0, eye: 0, smile: 0.5, open: 0 }).id === "calm", "closed eyes and a soft smile: calm");
// the starting face is none of the maker targets, so the maker is not solved at the start
const startName = classify(NEUTRAL_FACE).id;
for (const a of ACTIVITIES) if (a.kind === "maker") check(!a.targets.includes(startName), `${a.id}: the starting face already looks ${startName}`);
// the maker can reach every target
const reach = (id: string) => classify(FEELINGS.find((f) => f.id === id)!.face).id === id;
for (const a of ACTIVITIES) if (a.kind === "maker") for (const t of a.targets) check(reach(t), `${a.id}: target ${t} cannot be made`);
// clamping
check(classify({ tilt: 9, brow: 9, eye: 9, smile: 9, open: 9 }).id === classify({ tilt: 1, brow: 1, eye: 1, smile: 1, open: 1 }).id, "out-of-range sliders are clamped");

// ---------- name / pick rounds ----------
let roundCount = 0;
for (const a of ACTIVITIES) {
    if (a.kind !== "name" && a.kind !== "pick") continue;
    const rounds = makeRounds(a.feelings, a.rounds, a.id);
    check(rounds.length === a.rounds, `${a.id}: wrong number of rounds`);
    for (const r of rounds) {
        roundCount++;
        check(r.options.length === 4 && new Set(r.options).size === 4, `${a.id}: options are not 4 distinct feelings`);
        check(r.options.includes(r.answer), `${a.id}: answer missing from options`);
        check(a.feelings.includes(r.answer), `${a.id}: answer is outside the activity's feelings`);
        for (const o of r.options) if (o !== r.answer) check(!nameFeedback(o, r.answer).ok, `${a.id}: ${o} accepted as ${r.answer}`);
        check(nameFeedback(r.answer, r.answer).ok, `${a.id}: right answer not accepted`);
    }
    check(JSON.stringify(rounds) === JSON.stringify(makeRounds(a.feelings, a.rounds, a.id)), `${a.id}: rounds are not repeatable`);
    for (let i = 1; i < rounds.length; i++) check(rounds[i].answer !== rounds[i - 1].answer, `${a.id}: same answer twice in a row`);
    if (a.rounds >= a.feelings.length) check(new Set(rounds.map((r) => r.answer)).size === a.feelings.length, `${a.id}: not every feeling is asked`);
}
// more rounds than feelings: still no repeat in a row, and every feeling comes up
for (const seed of ["a", "b", "c", "d", "e", "f", "g", "h"]) {
    const long = makeRounds(["happy", "sad", "calm"], 15, seed);
    for (let i = 1; i < long.length; i++) check(long[i].answer !== long[i - 1].answer, `long game "${seed}": same answer twice in a row at ${i}`);
    check(["happy", "sad", "calm"].every((id) => long.filter((r) => r.answer === id).length === 5), `long game "${seed}": feelings not shared evenly`);
}
check(
    ACTIVITIES.filter((a) => a.kind === "name").flatMap((a) => (a as Extract<Activity, { kind: "name" }>).feelings).filter((v, i, all) => all.indexOf(v) === i).length === 12,
    "the name activities together cover all twelve feelings",
);

// ---------- quizzes, stories ----------
const MEAN = ["stupid", "dumb", "idiot", "hate", "ugly", "loser", "shut up", "crybaby", "cry baby", "brat", "naughty", "ashamed", "shame", "your fault", "wrong", "bad", "fat", "weird", "worthless", "useless", "pathetic", "freak"];
const quizActs = ACTIVITIES.filter((a): a is Extract<Activity, { kind: "quiz" }> => a.kind === "quiz");
let quizItems = 0;
let options = 0;
let notGood = 0;
const seenIds = new Set<string>();
for (const a of quizActs) {
    check(a.items.length >= 2 || a.items.length === 3, `${a.id}: needs at least 2 questions`);
    for (const item of a.items as QuizItem[]) {
        quizItems++;
        check(!seenIds.has(item.id), `duplicate quiz id ${item.id}`);
        seenIds.add(item.id);
        check(item.options.length === 3, `${item.id}: needs 3 choices`);
        check(new Set(item.options.map((o) => o.text)).size === item.options.length, `${item.id}: choices repeat`);
        check(goodOptions(item).length >= 1, `${item.id}: no kind or helpful choice`);
        check(goodOptions(item).length < item.options.length, `${item.id}: every choice is good, so nothing is learned`);
        for (const o of item.options) {
            options++;
            if (!o.good) notGood++;
            check(o.why.trim().length >= 15, `${item.id}: a choice has no real explanation ("${o.text}")`);
            check(o.text.trim().length >= 3, `${item.id}: empty choice`);
            const low = ` ${o.text.toLowerCase()} `;
            for (const w of MEAN) check(!new RegExp(`\\b${w}\\b`).test(low), `${item.id}: choice "${o.text}" has the word "${w}"`);
        }
    }
    if (a.world === "story") {
        check(a.items.length === 2, `${a.id}: a story has a feelings question and an action question`);
        check(goodOptions(a.items[1]).length >= 1, `${a.id}: the action question has no kind choice`);
    }
}
// body quizzes show a body spot for every choice
for (const a of quizActs) if (a.showBody) for (const item of a.items) for (const o of item.options) check(!!o.spot, `${item.id}: body choice has no spot`);
// the order shown is mixed up, keeps every choice, and the kind choice is not always first
{
    const items = quizActs.flatMap((a) => a.items);
    const firstGood = items.filter((i) => orderOptions(i)[0].good).length;
    check(firstGood <= Math.ceil(items.length * 0.6), `the kind choice is first in ${firstGood} of ${items.length} questions`);
    check(items.every((i) => orderOptions(i).length === 3 && orderOptions(i).every((o) => i.options.includes(o))), "mixing the order keeps every choice");
    check(items.every((i) => JSON.stringify(orderOptions(i)) === JSON.stringify(orderOptions(i))), "the order is the same every time");
}

// ---------- all text everywhere ----------
const texts = kidTexts();
const harsh = [...MEAN];
let sentences = 0;
let maxWords = 0;
let totalWords = 0;
for (const t of texts) {
    check(!t.includes("—") && !t.includes("–"), `dash in text: "${t}"`);
    check(t === t.trim() && !/\s{2}/.test(t), `stray spaces in "${t}"`);
    check(!/[<>{}]/.test(t), `markup characters in "${t}"`);
    const low = t.toLowerCase();
    for (const w of harsh) check(!new RegExp(`\\b${w}\\b`).test(low), `harsh word "${w}" in "${t}"`);
    for (const s of t.split(/[.!?]+\s*/).map((x) => x.trim()).filter(Boolean)) {
        const words = s.split(/\s+/).filter((w) => /[A-Za-z0-9]/.test(w)).length;
        sentences++;
        totalWords += words;
        maxWords = Math.max(maxWords, words);
        if (words > 12) fail(`sentence of ${words} words: "${s}"`);
    }
}
const avg = totalWords / sentences;
check(avg <= 8, `average sentence is ${avg.toFixed(1)} words, want 8 or fewer`);
// reading level: Flesch-Kincaid grade of all child text together
const syll = (w: string) => {
    const m = w.toLowerCase().replace(/[^a-z]/g, "").replace(/e$/, "").match(/[aeiouy]+/g);
    return Math.max(1, m ? m.length : 1);
};
const allWords = texts.join(" ").split(/\s+/).filter((w) => /[A-Za-z]/.test(w));
const grade = 0.39 * (totalWords / sentences) + 11.8 * (allWords.reduce((n, w) => n + syll(w), 0) / allWords.length) - 15.59;
check(grade <= 5, `reading level is about grade ${grade.toFixed(1)}, want 5 or lower`);
// grown-up note: allowed to be longer, but plain, and it must say the key things
const note = GROWN_UP_NOTE.join(" ");
check(!note.includes("—"), "dash in grown-up note");
check(/trusted adult/.test(note) && /teacher/.test(note) && /doctor/.test(note) && /very sad, scared or unsafe/.test(note), "grown-up note lacks the 'talk to a trusted adult, teacher or doctor' advice");
check(!/\d{3,}/.test(note), "grown-up note has a phone number");
check(/not a medical tool/.test(note) && !/diagnos/i.test(note.replace("cannot tell you what a child needs", "")), "grown-up note should say it is not a medical tool and make no diagnosis claims");
check(/device/.test(note) && /Nothing is sent/.test(note), "grown-up note should say data stays on the device");
// no medical claims in the kid text
for (const t of texts) check(!/\b(diagnos|disorder|therapy|treatment|cure|medicine|depress|anxiety)/i.test(t), `medical word in "${t}"`);

// ---------- breathing guide ----------
check(BREATH_IN_SECONDS === 4 && BREATH_OUT_SECONDS === 4, "breathing is 4 seconds in and 4 seconds out");
check(CYCLE_SECONDS === 8 && TOTAL_SECONDS === 8 * BREATH_CYCLES, "cycle and total seconds add up");
{
    const at = (s: number) => breathAt(s * 1000);
    check(at(0).phase === "in" && at(0).size === 0, "starts breathing in, small");
    check(at(1.999).phase === "in" && at(3.999).phase === "in", "still breathing in before 4 s");
    check(at(4).phase === "out" && at(7.999).phase === "out", "breathing out from 4 s to 8 s");
    check(at(8).phase === "in" && at(8).cycle === 1, "second breath starts at 8 s");
    check(at(16).cycle === 2 && at(23.9).cycle === 2 && at(23.9).phase === "out", "third breath runs 16 s to 24 s");
    check(at(24).phase === "done", "done after the last cycle");
    near("size at the end of breathing in is 1", breathAt(3999.99).size, 1, 1e-3);
    near("size at the start of breathing out is 1", at(4).size, 1, 1e-9);
    near("size at the end of breathing out is 0", breathAt(7999.99).size, 0, 1e-3);
    near("size is half in the middle of breathing in", at(2).size, 0.5, 1e-9);
    near("size is half in the middle of breathing out", at(6).size, 0.5, 1e-9);
    let monotone = true;
    let prev = -1;
    for (let ms = 0; ms < 4000; ms += 50) {
        const s = breathAt(ms).size;
        if (s < prev) monotone = false;
        prev = s;
    }
    check(monotone, "the shape only grows while breathing in");
    prev = 2;
    for (let ms = 4000; ms < 8000; ms += 50) {
        const s = breathAt(ms).size;
        if (s > prev) monotone = false;
        prev = s;
    }
    check(monotone, "the shape only shrinks while breathing out");
    check([0, 1, 2, 3].every((s) => at(s + 0.01).count === s + 1) && [4, 5, 6, 7].every((s) => at(s + 0.01).count === s - 3), "the counter shows 1 to 4 in and 1 to 4 out");
    check(breathAt(-500).phase === "in", "negative time is treated as the start");
    check(breathAt(8000, 1).phase === "done" && breathAt(7999, 1).phase === "out", "one-cycle guide ends at 8 s");
}
check(COUNT_FIVE_STEPS.length === 5, "count to five has five steps");
check(SQUEEZE_STEPS.length >= 2 && SQUEEZE_STEPS.every((s, i) => s.squeeze === (i % 2 === 0) && s.seconds === 5), "squeeze and relax alternate, 5 s each");
check(CORNER_ITEMS.filter((c) => c.calm).length >= CORNER_NEED + 2 && CORNER_ITEMS.some((c) => !c.calm), "calm corner has enough calm things and one loud one");
check(CORNER_ITEMS.every((c) => c.why.length > 15), "calm corner items are explained");
check(THERMO_LEVELS.length === 5 && new Set(THERMO_LEVELS.map((l) => l.tip)).size === 5, "thermometer has 5 distinct levels");

// ---------- diary: only on this device, delete clears it ----------
class FakeStore implements Store {
    data = new Map<string, string>();
    writes = 0;
    getItem(k: string) {
        return this.data.get(k) ?? null;
    }
    setItem(k: string, v: string) {
        this.writes++;
        this.data.set(k, v);
    }
    removeItem(k: string) {
        this.data.delete(k);
    }
}
{
    const store = new FakeStore();
    let s = loadSaved(store);
    check(s.diary.length === 0 && Object.keys(s.done).length === 0, "empty at the start");
    s = addDiaryEntry(s, { date: "2025-03-01", feeling: "happy", sticker: "⭐" });
    s = addDiaryEntry(s, { date: "2025-03-02", feeling: "worried", sticker: "🌙" });
    s = addDiaryEntry(s, { date: "2025-03-01", feeling: "calm", sticker: "🌈" });
    check(s.diary.length === 2 && s.diary[0].feeling === "calm", "one page per day, saving again replaces it");
    persist(store, s);
    check(store.data.size === 1 && store.data.has(SAVE_KEY), "everything is in one localStorage key");
    check(SAVE_KEY === "feelings-friends-v1", "save key name");
    const again = loadSaved(store);
    check(JSON.stringify(again.diary) === JSON.stringify(s.diary), "diary survives a reload");
    const raw = store.data.get(SAVE_KEY) as string;
    const entryKeys = new Set(JSON.parse(raw).diary.flatMap((e: object) => Object.keys(e)));
    check(entryKeys.size === 3 && entryKeys.has("date") && entryKeys.has("feeling") && entryKeys.has("sticker"), "a diary page holds only date, feeling and sticker");
    const done = completeActivity(s, "name-1");
    check(done.sticker === stickerFor(0) && done.saved.done["name-1"] === true && done.saved.stickers.length === 1, "finishing an activity gives its sticker");
    check(completeActivity(done.saved, "name-1").sticker === null, "no second sticker for the same activity");
    check(completeActivity(s, "nope").sticker === null, "unknown activity gives nothing");
    const cleared = deleteDiary(done.saved);
    persist(store, cleared);
    check(cleared.diary.length === 0 && loadSaved(store).diary.length === 0, "delete clears the diary");
    check(!(store.data.get(SAVE_KEY) as string).includes("2025-03"), "deleted pages are gone from storage text");
    check(loadSaved(store).done["name-1"] === true, "delete keeps sticker progress");
    // bad data
    check(parseSaved("not json").diary.length === 0 && parseSaved("null").diary.length === 0 && parseSaved(null).diary.length === 0, "broken saved data is ignored");
    const nasty = parseSaved(JSON.stringify({ done: { x: true, "name-1": true }, stickers: ["💣", "⭐"], diary: [{ date: "hello", feeling: "happy", sticker: "⭐" }, { date: "2025-01-01", feeling: "nope", sticker: "⭐" }, { date: "2025-01-02", feeling: "sad", sticker: "⭐", note: "secret text" }] }));
    check(Object.keys(nasty.done).join() === "name-1" && nasty.stickers.join() === "⭐" && nasty.diary.length === 1 && !("note" in nasty.diary[0]), "unknown ids, bad pages and extra text are dropped");
    check(JSON.stringify(EMPTY.diary) === "[]", "EMPTY is not shared");
    const sav: Saved = { ...EMPTY, diary: [] };
    let big = sav;
    for (let i = 0; i < 80; i++) big = addDiaryEntry(big, { date: `2025-01-${String((i % 28) + 1).padStart(2, "0")}`, feeling: "happy", sticker: "⭐" });
    check(big.diary.length <= 60, "diary size is limited");
    check(dayKey(new Date(2025, 0, 5)) === "2025-01-05" && dayKey(new Date(2025, 11, 31)) === "2025-12-31", "dayKey formats local dates");
    check(DIARY_STICKERS.every((d) => STICKERS.includes(d)), "diary stickers are real stickers");
}
// the game's own source never sends anything over the network or stores outside localStorage
{
    const files: string[] = [];
    const add = (dir: string, pick: (f: string) => boolean) => {
        for (const f of readdirSync(dir)) if (pick(f)) files.push(join(dir, f));
    };
    add(__dirname, (f) => /\.tsx?$/.test(f) && !f.endsWith(".test.ts"));
    add(join(__dirname, "..", "components", "feelings"), (f) => /\.tsx?$/.test(f));
    add(join(__dirname, "..", "components"), (f) => f === "FeelingsFriends.tsx");
    add(join(__dirname, "..", "components"), () => false);
    check(files.length >= 8, `could not find the game's source files (${files.length})`);
    for (const f of files) {
        const src = readFileSync(f, "utf8");
        for (const bad of ["fetch(", "XMLHttpRequest", "sendBeacon", "WebSocket", "indexedDB", "document.cookie", "sessionStorage", "<input type=\"text\"", "<textarea"]) {
            check(!src.includes(bad), `${f.split("/").pop()} uses ${bad}`);
        }
        if (!f.endsWith("page.tsx")) check(!src.includes("—"), `${f.split("/").pop()}: em-dash in source`); // page.tsx keeps the site title format
        check(!src.includes("\r"), `${f.split("/").pop()}: CRLF line endings`);
        check(!/\/(mnt|home|Users)\//.test(src), `${f.split("/").pop()}: absolute path`);
    }
}

// ---------- every activity can be finished ----------
const ids = new Set<string>();
let finishable = 0;
const perWorld = new Map<string, number>();
for (const a of ACTIVITIES) {
    check(!ids.has(a.id), `duplicate activity id ${a.id}`);
    ids.add(a.id);
    check(WORLDS.some((w) => w.id === a.world), `${a.id}: unknown world`);
    check(a.title.length > 0 && a.icon.length > 0, `${a.id}: needs a title and icon`);
    perWorld.set(a.world, (perWorld.get(a.world) ?? 0) + 1);
    let ok = false;
    switch (a.kind) {
        case "name":
        case "pick":
            ok = makeRounds(a.feelings, a.rounds, a.id).every((r) => r.options.includes(r.answer));
            break;
        case "maker":
            ok = a.targets.length === 0 ? FEELINGS.filter((f) => classify(f.face).id === f.id).length >= 3 : a.targets.every((t) => classify(FEELINGS.find((f) => f.id === t)!.face).id === t);
            break;
        case "quiz":
            ok = a.items.every((i) => goodOptions(i).length > 0);
            break;
        case "thermo":
            ok = a.items.length >= 2;
            break;
        case "breath":
            ok = breathAt(TOTAL_SECONDS * 1000).phase === "done";
            break;
        case "count5":
            ok = COUNT_FIVE_STEPS.length === 5;
            break;
        case "squeeze":
            ok = SQUEEZE_STEPS.length >= 2;
            break;
        case "corner":
            ok = CORNER_ITEMS.filter((c) => c.calm).length >= CORNER_NEED;
            break;
        case "diary":
            ok = addDiaryEntry(EMPTY, { date: "2025-01-01", feeling: "happy", sticker: "⭐" }).diary.length === 1;
            break;
    }
    if (ok) finishable++;
    else fail(`${a.id} cannot be finished`);
    // finishing it earns a sticker
    check(completeActivity({ ...EMPTY, done: {}, stickers: [] }, a.id).sticker !== null, `${a.id}: no sticker`);
}
check(ACTIVITIES.length >= 25 && ACTIVITIES.length <= 30, `about 25 activities, got ${ACTIVITIES.length}`);
for (const w of WORLDS) check((perWorld.get(w.id) ?? 0) >= 1, `world ${w.id} is empty`);
check(new Set(ACTIVITIES.map((_, i) => stickerFor(i))).size === ACTIVITIES.length, "every activity has its own sticker");
check(CHEER.length >= 3 && CHEER.every((c) => !/wrong|bad/.test(c)), "cheers are warm");
check(UI.tryAgain === "Let's think again.", "the soft retry line");
check(kidTexts().every((t) => !/\bwrong\b/i.test(t)), "the word 'wrong' is never shown");

if (failed > 0) {
    console.log(`\n${failed} problem(s)`);
    process.exit(1);
}
console.log(
    `all good: ${finishable} of ${ACTIVITIES.length} activities in ${WORLDS.length} worlds are finishable with their own stickers, ${presetsOk} preset faces are named correctly and stay stable over ${nudges} nudges, ` +
        `${quizItems} quiz questions (${options} choices, ${notGood} gently explained "think again" ones) all have a kind choice and a reason, ${roundCount} face rounds are fair, ` +
        `${texts.length} texts have no harsh words and no dashes (longest sentence ${maxWords} words, grade ${grade.toFixed(1)}), breathing is 4 s in and 4 s out for ${BREATH_CYCLES} cycles, and the diary stays on the device and deletes cleanly`,
);
