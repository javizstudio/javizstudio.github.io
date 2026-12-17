// Checks the Inventors Storybook: every story has all its pages, the timeline is in order, every quiz is sound,
// every fact has a source comment, every animation plays from the first step to the last without a missing picture,
// and the "who invented it?" game is solvable, not solved at the start, and rejects wrong matches.
// Run with: npm run test:inventors
import { readFileSync } from "node:fs";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { STEP_SECONDS, goTo, startPlayer, tick, toggle } from "./anim";
import { isSolved, makeRound, starsFor, tryMatch, type Pair } from "./match";
import { EMPTY, earn, parseProgress } from "./progress";
import { PAGES, STORIES, formatYear, narration, stickerCount, storyById, timeline } from "./stories";
import { STORY_IDS, type Story } from "./types";
import { SCENES } from "../components/inventors/scenes";

let failed = 0;
const fail = (msg: string) => {
    failed++;
    console.log(`✗ ${msg}`);
};
const check = (ok: boolean, msg: string) => {
    if (!ok) fail(msg);
};

// ---------- the stories ----------
check(STORIES.length === STORY_IDS.length, `expected ${STORY_IDS.length} stories, found ${STORIES.length}`);
check(new Set(STORIES.map((s) => s.id)).size === STORIES.length, "story ids must be unique");
check(STORY_IDS.every((id) => storyById(id)), "every id in STORY_IDS has a story");
const wordsOf = (s: string) => s.trim().split(/\s+/).length;
let pageCount = 0;
for (const s of STORIES) {
    const where = `story ${s.id}`;
    for (const key of ["title", "icon", "whenLabel", "place", "problem", "whoWhen", "happened", "didYouKnow"] as const) check(s[key].trim().length > 0, `${where}: ${key} is empty`);
    check(s.who.length > 0 && s.who.every((w) => w.trim().length > 0), `${where}: who is empty`);
    check(s.hue >= 0 && s.hue <= 360, `${where}: hue out of range`);
    check(s.problem.length >= 40 && s.happened.length >= 60 && s.whoWhen.length >= 40, `${where}: a page is too short`);
    check(s.steps.length >= 3 && s.steps.length <= 4 + 1 && s.steps.every((x) => x.trim().length > 8), `${where}: needs 3 to 5 animation steps`);
    check(s.steps.every((x) => wordsOf(x) <= 28), `${where}: an animation caption is too long for a young reader`);
    for (const p of PAGES) {
        pageCount++;
        check(narration(s, p).trim().length > 20, `${where}: page ${p} has no text`);
    }
    // Plain words for kids: no sentence over 45 words on the story pages.
    for (const text of [s.problem, s.whoWhen, s.happened, s.didYouKnow]) {
        for (const sentence of text.split(/(?<=[.!?])\s+/)) check(wordsOf(sentence) <= 45, `${where}: a sentence is too long: "${sentence.slice(0, 40)}..."`);
    }
    check(!/\u2014/.test(JSON.stringify(s)), `${where}: uses an em-dash`);
    check(/(\d)/.test(s.whenLabel) || /ancient|very, very old/i.test(s.whenLabel), `${where}: the date text has no year`);
}

// ---------- honest dates ----------
for (const s of STORIES) {
    check(s.from <= s.year && s.year <= s.to, `${s.id}: year ${s.year} is outside ${s.from} to ${s.to}`);
    check(Number.isInteger(s.year) && Number.isInteger(s.from) && Number.isInteger(s.to), `${s.id}: years must be whole numbers`);
}
// Several inventions had many people or are unknown, and must say so.
const manyPeople = ["wheel", "lever", "paper", "printing", "light-bulb", "telephone", "radio", "computer", "internet", "touchscreen", "zero", "camera", "bicycle"];
for (const id of manyPeople) {
    const s = storyById(id);
    check(!!s && /many|nobody|not sure|traditional|dispute|older|earlier|also|shared|later|first|before|about/i.test(s.whoWhen + s.whenLabel), `${id}: should be honest that it had many people or is uncertain`);
}
check(/traditionally/i.test(storyById("paper")?.whoWhen ?? "") && /105/.test(storyById("paper")?.whenLabel ?? ""), "paper: Cai Lun traditionally, about 105 CE");
check(/Bi Sheng/.test(storyById("printing")?.whoWhen ?? "") && /Gutenberg/.test(storyById("printing")?.whoWhen ?? ""), "printing: Bi Sheng and Gutenberg");
check(/Edison/.test(storyById("light-bulb")?.whoWhen ?? "") && /Swan/.test(storyById("light-bulb")?.whoWhen ?? ""), "light bulb: many inventors, Edison and Swan");
check(/Bell/.test(storyById("telephone")?.whoWhen ?? "") && /dispute/i.test(storyById("telephone")?.whoWhen ?? "") && /Gray/.test(storyById("telephone")?.whoWhen ?? ""), "telephone: Bell and the dispute");
check(/Florey/.test(storyById("penicillin")?.whoWhen ?? "") && /Fleming/.test(storyById("penicillin")?.whoWhen ?? ""), "penicillin: Fleming, then Florey and Chain");
check(/1989/.test(storyById("web")?.whenLabel ?? "") && /1991/.test(storyById("web")?.whenLabel ?? ""), "web: 1989 to 1991");

// Known years from encyclopaedias, written here by hand (independent of the data files).
const KNOWN: Record<string, number> = { wheel: -3500, paper: 105, printing: 1040, "al-jazari": 1206, "pendulum-clock": 1656, "steam-engine": 1712, vaccine: 1796, braille: 1824, telephone: 1876, "light-bulb": 1879, aeroplane: 1903, wiper: 1903, "x-ray": 1895, penicillin: 1928, kevlar: 1965, "frequency-hopping": 1942, "analytical-engine": 1843, compiler: 1952, internet: 1969, web: 1989, "solar-panel": 1954, zero: 628 };
for (const [id, y] of Object.entries(KNOWN)) check(storyById(id)?.year === y, `${id}: expected year ${y}, got ${storyById(id)?.year}`);

// ---------- the timeline ----------
const line = timeline();
check(line.length === STORIES.length, "timeline keeps every story");
for (let i = 1; i < line.length; i++) check(line[i - 1].year <= line[i].year, `timeline out of order at ${line[i - 1].id} (${line[i - 1].year}) then ${line[i].id} (${line[i].year})`);
check(line[0].year < 0 && line[line.length - 1].year >= 1989, "timeline runs from ancient times to modern times");
check(timeline([...STORIES].reverse()).map((s) => s.id).join() === line.map((s) => s.id).join(), "timeline order does not depend on input order");
const idx = (id: string) => line.findIndex((s) => s.id === id);
check(idx("wheel") < idx("paper") && idx("paper") < idx("compass") && idx("telephone") < idx("aeroplane") && idx("aeroplane") < idx("web"), "known pairs are in the right order");
check(formatYear(-3500) === "3500 BCE" && formatYear(105) === "105 CE" && formatYear(1876) === "1876 CE", "year labels");

// ---------- people and places ----------
const regions = new Set(STORIES.map((s) => s.region));
for (const r of ["Asia", "Middle East", "Europe", "North America"]) check(regions.has(r as Story["region"]), `a story from ${r}`);
check(/Brahmagupta/.test(storyById("zero")?.whoWhen ?? "") && storyById("zero")?.region === "Asia", "zero comes from India (Asia)");
check(storyById("al-jazari")?.region === "Middle East", "al-Jazari is from the Middle East");
check(storyById("compass")?.region === "Asia" && storyById("paper")?.region === "Asia" && storyById("printing")?.region === "Asia", "China stories are in Asia");
const allText = STORIES.map((s) => `${s.who.join(" ")} ${s.whoWhen} ${s.happened}`).join(" ");
for (const name of ["Lamarr", "Hopper", "Lovelace", "Mary Anderson", "Kwolek"]) check(allText.includes(name), `women inventor ${name} is in the stories`);
check(STORIES.filter((s) => s.region === "Many places").length >= 3, "some inventions are honestly marked as many places");

// ---------- quizzes ----------
let quizzes = 0;
const answerSlots = [0, 0, 0];
for (const s of STORIES) {
    const q = s.quiz;
    quizzes++;
    check(q.options.length === 3, `${s.id}: quiz needs 3 options`);
    check(new Set(q.options.map((o) => o.trim().toLowerCase())).size === 3, `${s.id}: quiz options must be different`);
    check(q.options.every((o) => o.trim().length > 0), `${s.id}: a quiz option is empty`);
    check([0, 1, 2].includes(q.answer) && !!q.options[q.answer], `${s.id}: quiz answer is not a valid option`);
    check(q.q.trim().endsWith("?"), `${s.id}: quiz question should end with ?`);
    answerSlots[q.answer]++;
}
check(answerSlots.every((n) => n >= 5), `correct answers should sit in all three places, got ${answerSlots.join("/")}`);

// ---------- sources ----------
const dir = new URL(".", import.meta.url).pathname;
let sourceLines = 0;
let blocks = 0;
for (const file of ["stories-a.ts", "stories-b.ts", "stories-c.ts"]) {
    const text = readFileSync(`${dir}${file}`, "utf8");
    check(!text.includes("\r"), `${file}: must use LF line endings`);
    const parts = text.split("story({").slice(1);
    for (const part of parts) {
        const block = part.slice(0, part.indexOf("\n    }),"));
        const id = /id: "([^"]+)"/.exec(block)?.[1] ?? "?";
        blocks++;
        for (const label of ["who and when", "what happened", "how it works", "did you know"]) {
            const m = new RegExp(`// Source \\(${label}\\): [^\\n]*https?://\\S+`).exec(block);
            if (!m) fail(`${id}: missing "// Source (${label}): ... https://..." comment`);
            else sourceLines++;
        }
        // The source must come before the field it supports.
        check(block.indexOf("Source (what happened)") < block.indexOf("happened:") && block.indexOf("Source (how it works)") < block.indexOf("steps:") && block.indexOf("Source (did you know)") < block.indexOf("didYouKnow:"), `${id}: each source comment must sit above its field`);
    }
}
check(blocks === STORIES.length, `found ${blocks} story blocks in the files, expected ${STORIES.length}`);

// ---------- animations ----------
let framesChecked = 0;
for (const s of STORIES) {
    const Scene = SCENES[s.id];
    check(typeof Scene === "function", `${s.id}: no scene`);
    if (typeof Scene !== "function") continue;
    const n = s.steps.length;
    // Play from the start with small frames, like a real screen (30 per second).
    let p = startPlayer(true);
    const seen: number[] = [p.step];
    let guard = 0;
    while (p.playing && guard++ < 100000) {
        p = tick(p, 1 / 30, n);
        if (seen[seen.length - 1] !== p.step) seen.push(p.step);
    }
    check(p.done && !p.playing, `${s.id}: animation did not finish`);
    check(seen.join() === Array.from({ length: n }, (_, i) => i).join(), `${s.id}: steps played as ${seen.join(",")}, expected 0 to ${n - 1}`);
    check(guard < n * STEP_SECONDS * 30 + 60, `${s.id}: animation takes too long (${guard} frames)`);
    // Very long frames (a slow phone) must not skip a step either.
    let q = startPlayer(true);
    const seenSlow: number[] = [0];
    for (let i = 0; i < n + 3 && q.playing; i++) {
        q = tick(q, 60, n);
        if (seenSlow[seenSlow.length - 1] !== q.step) seenSlow.push(q.step);
    }
    check(seenSlow.join() === Array.from({ length: n }, (_, i) => i).join(), `${s.id}: a long frame skipped a step (${seenSlow.join(",")})`);
    // Every step has a picture, the pictures differ from step to step, and nothing is NaN.
    const markups: string[] = [];
    for (let step = 0; step < n; step++) {
        for (const t of [0, 0.37, 1.9, 3.3]) {
            const html = renderToStaticMarkup(createElement(Scene, { step, t }));
            framesChecked++;
            check(html.startsWith("<svg") && html.includes("viewBox"), `${s.id} step ${step}: no svg`);
            check(!/NaN|undefined|Infinity/.test(html), `${s.id} step ${step} t=${t}: bad number in the drawing`);
            check(html.length > 400, `${s.id} step ${step}: the picture is nearly empty`);
            if (t === 0) markups.push(html);
        }
    }
    for (let step = 1; step < n; step++) check(markups[step] !== markups[step - 1], `${s.id}: step ${step} looks the same as step ${step - 1}`);
    // The picture must move with time (not frozen) in at least one step.
    const moves = Array.from({ length: n }, (_, step) => renderToStaticMarkup(createElement(Scene, { step, t: 0.4 })) !== renderToStaticMarkup(createElement(Scene, { step, t: 1.3 }))).some(Boolean);
    check(moves, `${s.id}: the animation never moves`);
}
{
    // Player controls.
    let p = startPlayer(true);
    p = toggle(p);
    check(!p.playing, "pause stops the player");
    const same = tick(p, 10, 4);
    check(same.step === 0 && same.t === 0, "a paused player does not move");
    p = goTo(p, 99, 4);
    check(p.step === 3, "go to clamps to the last step");
    p = goTo(p, -5, 4);
    check(p.step === 0, "go to clamps to the first step");
    let e = startPlayer(true);
    for (let i = 0; i < 40; i++) e = tick(e, STEP_SECONDS + 0.01, 3);
    check(e.done && e.step === 2, "player stops on the last step");
    e = toggle(e);
    check(e.playing && e.step === 0 && !e.done, "play after the end starts again");
}

// ---------- the matching game ----------
const pool: Pair[] = STORIES.filter((s) => s.matchWho).map((s) => ({ id: s.id, who: s.matchWho as string }));
check(pool.length >= 14, `matching game needs at least 14 pairs, found ${pool.length}`);
check(new Set(pool.map((p) => p.who)).size === pool.length, "each name card is different");
check(pool.every((p) => !/^(unknown|nobody)/i.test(p.who)), "name cards are real names");
let rounds = 0;
let wrongTried = 0;
let solvedRounds = 0;
for (let seed = 1; seed <= 300; seed++) {
    const r0 = makeRound(pool, seed, 5);
    rounds++;
    check(r0.inventions.length === 5 && r0.cards.length === 5, `seed ${seed}: 5 inventions and 5 cards`);
    check(new Set(r0.inventions).size === 5, `seed ${seed}: duplicate inventions`);
    check([...r0.cards].sort().join() === [...r0.inventions].sort().join(), `seed ${seed}: cards must match the inventions one to one`);
    check(!isSolved(r0), `seed ${seed}: solved at the start`);
    check(r0.matched.length === 0, `seed ${seed}: something is matched at the start`);
    check(!r0.cards.every((c, i) => c === r0.inventions[i]), `seed ${seed}: the cards start lined up`);
    // Wrong matches are rejected and change nothing but the counter.
    let r = r0;
    for (const inv of r0.inventions) {
        for (const card of r0.cards) {
            if (card === inv) continue;
            const out = tryMatch(r0, inv, card);
            wrongTried++;
            check(!out.ok && out.round.matched.length === 0 && out.round.wrong === 1, `seed ${seed}: wrong match ${inv} + ${card} was accepted`);
        }
    }
    check(!tryMatch(r0, "not-a-story", r0.cards[0]).ok, "an unknown invention is rejected");
    check(!tryMatch(r0, r0.inventions[0], "not-a-card").ok, "an unknown card is rejected");
    // Solve it with the right answers (taken from the stories, not from the engine).
    for (const inv of r0.inventions) {
        const out = tryMatch(r, inv, inv);
        check(out.ok, `seed ${seed}: the right match for ${inv} was rejected`);
        r = out.round;
    }
    check(isSolved(r) && r.wrong === 0, `seed ${seed}: not solved after the right matches`);
    if (isSolved(r)) solvedRounds++;
    check(!tryMatch(r, r.inventions[0], r.inventions[0]).ok, "matching twice is not allowed");
}
check(JSON.stringify(makeRound(pool, 7)) === JSON.stringify(makeRound(pool, 7)), "same seed gives the same round");
check(JSON.stringify(makeRound(pool, 7)) !== JSON.stringify(makeRound(pool, 8)), "different seeds give different rounds");
check(starsFor(0) === 3 && starsFor(2) === 2 && starsFor(9) === 1, "stars for the matching game");
check(!isSolved({ inventions: [], cards: [], matched: [], wrong: 0 }), "an empty round is not solved");
// The matchWho names must agree with the story's own people.
for (const s of STORIES) if (s.matchWho) {
    const first = s.matchWho.split(/[ (,]/).filter((w) => w.length >= 3 && /^[A-Z]/.test(w))[0];
    check(!!first && (s.who.join(" ") + s.whoWhen).includes(first), `${s.id}: the match name "${s.matchWho}" does not appear in the story`);
}

// ---------- saved progress ----------
check(JSON.stringify(parseProgress(null)) === JSON.stringify(EMPTY), "no save gives an empty start");
check(JSON.stringify(parseProgress("junk")) === JSON.stringify(EMPTY), "a broken save gives an empty start");
const mixed = parseProgress({ stickers: ["wheel", "wheel", "not-real", 5, "paper"], voice: "yes", matchWins: -3 });
check(mixed.stickers.join() === "wheel,paper" && mixed.voice === false && mixed.matchWins === 0, "bad values in a save are dropped");
const e1 = earn(EMPTY, "wheel");
check(e1.stickers.length === 1 && earn(e1, "wheel").stickers.length === 1 && earn(e1, "paper").stickers.length === 2, "stickers are earned once");
check(stickerCount(["wheel", "wheel", "paper"]) === 2, "sticker count ignores repeats");
check(parseProgress(JSON.parse(JSON.stringify({ ...e1, voice: true, matchWins: 4 }))).matchWins === 4, "a save round-trips");

if (failed) {
    console.log(`\n${failed} problem(s)`);
    process.exit(1);
}
console.log(`all good: ${STORIES.length} stories with ${pageCount} pages, ${quizzes} quizzes with 3 different options, ${sourceLines} source comments in ${blocks} story blocks, ${framesChecked} animation frames drawn and every step played start to end, ${rounds} matching rounds solvable and none solved at the start, ${wrongTried} wrong matches rejected, timeline in order from ${formatYear(line[0].year)} to ${formatYear(line[line.length - 1].year)}`);
void solvedRounds;
