// Tests for "How Things Work". Run with: npm run test:how
// 1. Every animated step runs in the real tsanim engine (the built copy in public/tsanim/, loaded like the Tsanim
//    Captain tests do) without an error, shows the objects its caption talks about, and really moves.
// 2. Every interactive check accepts the right answer and rejects wrong ones. The telescope and GPS maths are
//    compared with values worked out by hand.
// 3. Text rules, saving, stars and sound.
import { readdirSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { checkLabel, checkOrder, checkQuiz, emptyProgress, hashText, orderScore, parseSave, quizScore, rng, shuffledItems, starsFor, totalStars } from "./checks";
import { loadEngine } from "./engine-node";
import { AIRCON_GOAL_OUT_KW, AIRCON_HEAT_IN_KW, EYEPIECES, GPS_SATS, GPS_TRUTH, OBJECTIVES, WORK_CHOICES, airconSolved, clockErrorMetres, cop, dist, gpsMisses, gpsRanges, gpsSolved, lightGathering, magnification, outdoorHeatKw, rangeFromDelay, telescopeSolved, trilaterate } from "./labs";
import { chapters, sceneCode } from "./machines";
import { PRELUDE } from "./scene-kit";
import { playSound } from "./sound";

let failed = 0;
const fail = (msg: string) => {
    failed++;
    console.log(`✗ ${msg}`);
};
const expect = (cond: boolean, msg: string) => {
    if (!cond) fail(msg);
};
const near = (a: number, b: number, tol = 1e-9) => Math.abs(a - b) <= tol;

async function main() {
    const here = dirname(fileURLToPath(import.meta.url));
    let wrongRejected = 0;
    const wrongPerChapter: Record<string, number> = {};
    const addWrong = (id: string, n = 1) => {
        wrongRejected += n;
        wrongPerChapter[id] = (wrongPerChapter[id] ?? 0) + n;
    };

    // ---------- the chapters ----------
    const ids = chapters.map((c) => c.id);
    expect(chapters.length === 12, `expected 12 chapters, found ${chapters.length}`);
    for (const id of ids.filter((x, i) => ids.indexOf(x) !== i)) fail(`duplicate chapter id ${id}`);
    for (const need of ["aircon", "phone", "telescope", "fridge", "microwave", "motor", "speaker", "camera", "gps", "wifi", "solar", "led"]) expect(ids.includes(need), `missing chapter ${need}`);

    // ---------- every animated step runs in the engine ----------
    const engine = await loadEngine();
    let steps = 0;
    let moving = 0;
    let mobsSeen = 0;
    for (const c of chapters) {
        expect(c.steps.length >= 3 && c.steps.length <= 5, `${c.id}: ${c.steps.length} steps (need 3 to 5)`);
        expect(c.checks.length >= 1, `${c.id}: no interactive check`);
        for (const [i, s] of c.steps.entries()) {
            steps++;
            const label = `${c.id} step ${i + 1}`;
            const r = engine.run(sceneCode(c, i));
            if (r.error || !r.facts) {
                fail(`${label} does not run: ${r.error}`);
                continue;
            }
            const f = r.facts;
            expect(f.duration >= 2 && f.duration <= 12, `${label}: duration ${f.duration}s is not between 2 and 12`);
            const seen = new Set<string>();
            for (const fr of f.frames) for (const k of Object.keys(fr.mobs)) seen.add(k);
            mobsSeen += seen.size;
            for (const want of s.shows) expect(seen.has(want), `${label}: the caption talks about "${want}" but the scene never shows it`);
            expect(s.shows.length >= 1, `${label}: lists no objects`);
            // the scene must move: some object changes between two frames
            const first = f.frames[0];
            const changed = f.frames.some((fr) => {
                const keys = new Set([...Object.keys(fr.mobs), ...Object.keys(first.mobs)]);
                return [...keys].some((k) => {
                    const a = first.mobs[k];
                    const b = fr.mobs[k];
                    if (!a || !b) return a !== b;
                    return a.x !== b.x || a.y !== b.y || a.opacity !== b.opacity || a.draw !== b.draw || a.scale !== b.scale || a.rotZ !== b.rotZ || JSON.stringify([a.stroke, a.fill, a.fillOpacity]) !== JSON.stringify([b.stroke, b.fill, b.fillOpacity]) || a.bbox.some((v, n) => v !== b.bbox[n]);
                });
            });
            if (changed) moving++;
            else fail(`${label}: nothing moves`);
            // everything on screen stays inside the visible part of the picture (the bar at the bottom is hidden)
            const last = f.frames[f.frames.length - 1];
            for (const [k, m] of Object.entries(last.mobs)) {
                if (m.kind === "text" || m.text !== null) {
                    const [x0, y0, x1, y1] = m.bbox;
                    if (x0 < -7.3 || x1 > 7.3 || y1 > 4.2 || y0 < -4.1) fail(`${label}: text "${m.text}" (${k}) leaves the screen: ${m.bbox.map((v) => v.toFixed(1)).join(", ")}`);
                }
            }
        }
    }
    // the engine reports errors, so the harness is not silently passing
    expect(!!engine.run("S(play(create('c', nope())))").error, "an unknown function must be reported as an error");

    // ---------- text rules ----------
    const dash = /[\u2014\u2013]/;
    const sentences = (t: string) => t.split(/(?<=[.!?])\s+/).filter(Boolean).length;
    let texts = 0;
    const text = (where: string, t: string, max = 400) => {
        texts++;
        expect(!dash.test(t), `${where}: has a long dash: ${t}`);
        expect(t.length <= max, `${where}: ${t.length} characters is too long`);
        expect(t.trim() === t && t.length >= 3, `${where}: bad text`);
    };
    for (const c of chapters) {
        text(`${c.id} title`, c.title, 40);
        text(`${c.id} blurb`, c.blurb, 110);
        for (const [i, s] of c.steps.entries()) {
            text(`${c.id} step ${i + 1} caption`, s.caption, 280);
            expect(sentences(s.caption) <= 2, `${c.id} step ${i + 1}: caption has ${sentences(s.caption)} sentences`);
            expect(/[.!?]$/.test(s.caption), `${c.id} step ${i + 1}: caption does not end with a full stop`);
        }
        for (const ch of c.checks) {
            if (ch.kind === "order") {
                text(`${c.id} order prompt`, ch.prompt, 120);
                ch.items.forEach((it, i) => text(`${c.id} order item ${i + 1}`, it, 90));
            } else if (ch.kind === "label") {
                text(`${c.id} label prompt`, ch.prompt, 120);
                text(`${c.id} label why`, ch.why, 160);
                ch.diagram.parts.forEach((p) => text(`${c.id} part ${p.id}`, p.name, 24));
            }
        }
        for (const [i, q] of c.quiz.entries()) {
            text(`${c.id} quiz ${i + 1}`, q.question, 120);
            q.options.forEach((o, k) => text(`${c.id} quiz ${i + 1} option ${k + 1}`, o, 90));
            text(`${c.id} quiz ${i + 1} why`, q.why, 200);
        }
    }

    // ---------- quiz ----------
    let questions = 0;
    for (const c of chapters) {
        expect(c.quiz.length === 3, `${c.id}: needs exactly 3 quiz questions`);
        for (const [i, q] of c.quiz.entries()) {
            questions++;
            const label = `${c.id} quiz ${i + 1}`;
            expect(q.options.length === 3 && new Set(q.options).size === 3, `${label}: needs 3 different options`);
            expect(q.answer >= 0 && q.answer <= 2, `${label}: bad answer index`);
            expect(checkQuiz(q, q.answer), `${label}: the right answer is rejected`);
            for (let k = 0; k < 3; k++) {
                if (k === q.answer) continue;
                if (checkQuiz(q, k)) fail(`${label}: wrong option ${k} is accepted`);
                else addWrong(c.id);
            }
        }
        // the right answers are not always in the same place
        expect(new Set(c.quiz.map((q) => q.answer)).size >= 2, `${c.id}: the quiz answers are all in the same position`);
        expect(quizScore(c.quiz, c.quiz.map((q) => q.answer)) === 3, `${c.id}: a perfect quiz must score 3`);
        expect(quizScore(c.quiz, [null, null, null]) === 0, `${c.id}: an empty quiz must score 0`);
        expect(quizScore(c.quiz, c.quiz.map((q) => (q.answer + 1) % 3)) === 0, `${c.id}: all wrong must score 0`);
    }

    // ---------- order, label ----------
    let orders = 0;
    let labels = 0;
    for (const c of chapters) {
        c.checks.forEach((ch) => {
            if (ch.kind === "order") {
                orders++;
                const items = ch.items;
                expect(items.length >= 3 && items.length <= 6 && new Set(items).size === items.length, `${c.id}: bad order items`);
                expect(checkOrder(items, items.slice()), `${c.id}: the right order is rejected`);
                const wrongs = [items.slice().reverse(), [items[1], items[0], ...items.slice(2)], [...items.slice(1), items[0]], [...items.slice(0, -2), items[items.length - 1], items[items.length - 2]], items.slice(0, -1)];
                for (const w of wrongs) {
                    if (checkOrder(items, w)) fail(`${c.id}: a wrong order was accepted: ${w.join(" | ")}`);
                    else addWrong(c.id);
                }
                const sh = shuffledItems(items, c.id);
                expect(sh.length === items.length && [...sh].sort().join("|") === [...items].sort().join("|"), `${c.id}: the shuffle lost or changed items`);
                expect(!checkOrder(items, sh), `${c.id}: the shuffled cards start in the right order`);
                expect(shuffledItems(items, c.id).join("|") === sh.join("|"), `${c.id}: the shuffle changes between renders`);
                expect(orderScore(items, items) === items.length && orderScore(items, items.slice().reverse()) < items.length, `${c.id}: order score is wrong`);
            } else if (ch.kind === "label") {
                labels++;
                const ids2 = ch.diagram.parts.map((p) => p.id);
                expect(new Set(ids2).size === ids2.length && ids2.length >= 4, `${c.id}: the diagram needs 4 or more different parts`);
                expect(ids2.includes(ch.answer), `${c.id}: the answer "${ch.answer}" is not a part of the diagram`);
                expect(checkLabel(ch.answer, ch.answer), `${c.id}: the right part is rejected`);
                for (const id of ids2.filter((x) => x !== ch.answer)) {
                    if (checkLabel(ch.answer, id)) fail(`${c.id}: wrong part ${id} is accepted`);
                    else addWrong(c.id);
                }
                // parts must not overlap and must sit inside the 400 x 220 picture
                const ps = ch.diagram.parts;
                for (const p of ps) expect(p.x >= 0 && p.y >= 0 && p.x + p.w <= 400 && p.y + p.h <= 220, `${c.id}: part ${p.id} leaves the picture`);
                for (let a = 0; a < ps.length; a++)
                    for (let b = a + 1; b < ps.length; b++) {
                        const A = ps[a];
                        const B = ps[b];
                        expect(A.x + A.w <= B.x || B.x + B.w <= A.x || A.y + A.h <= B.y || B.y + B.h <= A.y, `${c.id}: parts ${A.id} and ${B.id} overlap`);
                    }
            }
        });
    }
    // by hand: the story of the aircon and of the phone
    const ac = chapters.find((c) => c.id === "aircon")!.checks.find((c) => c.kind === "order");
    if (ac && ac.kind === "order") {
        const at = (w: string) => ac.items.findIndex((x) => x.startsWith(w));
        expect(at("Evaporator") < at("Compressor") && at("Compressor") < at("Condenser") && at("Condenser") < at("Expansion"), "aircon: the cycle is evaporator, compressor, condenser, valve");
    }
    const ph = chapters.find((c) => c.id === "phone")!.checks.find((c) => c.kind === "order");
    if (ph && ph.kind === "order") {
        const at = (w: string) => ph.items.findIndex((x) => x.includes(w));
        expect(at("microphone") < at("numbers") && at("numbers") < at("antenna") && at("antenna") < at("back into sound"), "phone: microphone, numbers, antenna, sound again");
    }
    expect(rng(1)() !== rng(2)() && rng(7)() === rng(7)(), "the seeded random numbers must repeat for the same seed");
    expect(hashText("a") !== hashText("b"), "hash must differ");

    // ---------- telescope, by hand ----------
    expect(magnification(1000, 20) === 50, "1000 / 20 should be 50");
    expect(magnification(500, 10) === 50, "500 / 10 should be 50");
    expect(magnification(1200, 25) === 48, "1200 / 25 should be 48");
    expect(near(magnification(900, 12.5), 72), "900 / 12.5 should be 72");
    expect(near(magnification(700, 40), 17.5), "700 / 40 should be 17.5");
    expect(telescopeSolved(1000, 20) && telescopeSolved(500, 10), "1000/20 and 500/10 make 50 times");
    for (const [fo, fe] of [
        [1000, 25],
        [1200, 20],
        [900, 10],
        [700, 40],
        [1200, 25],
        [500, 12.5],
    ]) {
        if (telescopeSolved(fo, fe)) fail(`${fo}/${fe} = ${magnification(fo, fe)} must not count as 50 times`);
        else addWrong("telescope");
    }
    const solutions = OBJECTIVES.flatMap((o) => EYEPIECES.map((e) => [o, e] as const)).filter(([o, e]) => telescopeSolved(o, e));
    expect(solutions.length >= 2, "the telescope lab needs at least two ways to win");
    expect(near(lightGathering(100, 50), 4) && near(lightGathering(200, 50), 16) && near(lightGathering(50, 50), 1), "light gathering goes with the square of the width");
    expect(near(lightGathering(200), (200 / 7) ** 2) && Math.round(lightGathering(200)) === 816, "a 200 mm opening catches about 816 times the light of a 7 mm pupil");

    // ---------- GPS, by hand ----------
    // satellites A(0,0), B(3,10), C(-5,4) and the receiver at (3,4): distances 5, 6 and 8
    const r = gpsRanges();
    expect(near(r[0], 5) && near(r[1], 6) && near(r[2], 8), `GPS ranges should be 5, 6, 8 but are ${r.join(", ")}`);
    expect(near(dist({ x: 0, y: 0 }, { x: 3, y: 4 }), 5), "3-4-5 triangle");
    const t = trilaterate(GPS_SATS, r);
    expect(!!t && near(t.x, 3, 1e-9) && near(t.y, 4, 1e-9), `trilateration should give (3, 4) but gave ${JSON.stringify(t)}`);
    // a second case worked by hand: A(0,0) B(4,0) C(0,3) and distances 5, 3, 4 give (4, 3)
    const t2 = trilaterate([{ x: 0, y: 0 }, { x: 4, y: 0 }, { x: 0, y: 3 }], [5, 3, 4]);
    expect(!!t2 && near(t2.x, 4) && near(t2.y, 3), `second trilateration should give (4, 3) but gave ${JSON.stringify(t2)}`);
    expect(trilaterate([{ x: 0, y: 0 }, { x: 1, y: 1 }, { x: 2, y: 2 }], [1, 1, 1]) === null, "three satellites in a line cannot give a position");
    expect(gpsSolved(GPS_TRUTH) && gpsSolved(trilaterate(GPS_SATS, r)!), "the true position solves the lab");
    expect(gpsMisses(GPS_TRUTH).every((m) => near(m, 0)), "no misses at the true position");
    for (const p of [
        { x: -4, y: 7 }, // where the lab starts
        { x: 0, y: 0 },
        { x: 3, y: 10 },
        { x: 5, y: 4 },
        { x: -5, y: 4 },
        { x: 3, y: 5 },
        { x: 3, y: 2 },
    ]) {
        if (gpsSolved(p)) fail(`(${p.x}, ${p.y}) must not solve the GPS lab`);
        else addWrong("gps");
    }
    // a point that meets two circles but not the third (the two circles cross twice)
    expect(!gpsSolved({ x: 3, y: -4 }) || near(dist({ x: 3, y: -4 }, GPS_SATS[2]), 8, 0.35), "the mirror point must not meet all three");
    expect(near(rangeFromDelay(1), 299792.458) && Math.round(rangeFromDelay(0.07)) === 20985, "0.07 s of delay is about 20,985 km");
    expect(near(clockErrorMetres(1e-6), 299.792458, 1e-6), "one microsecond of clock error is about 300 m");

    // ---------- aircon, by hand ----------
    expect(outdoorHeatKw(3, 1) === 4 && outdoorHeatKw(3, 0.5) === 3.5, "3 kW + 1 kW = 4 kW");
    expect(airconSolved(1) && AIRCON_HEAT_IN_KW + 1 === AIRCON_GOAL_OUT_KW, "1 kW of work gives 4 kW outside");
    for (const w of WORK_CHOICES.filter((x) => x !== 1)) {
        if (airconSolved(w)) fail(`${w} kW of work must not give ${AIRCON_GOAL_OUT_KW} kW outside`);
        else addWrong("aircon");
    }
    expect(near(cop(3, 1), 3) && cop(3, 0) === Infinity, "3 kW moved with 1 kW of work is a ratio of 3");
    for (const w of WORK_CHOICES) expect(outdoorHeatKw(AIRCON_HEAT_IN_KW, w) >= AIRCON_HEAT_IN_KW, "the outside always gets at least the heat taken from the room");
    expect(chapters.find((c) => c.id === "aircon")!.checks.some((c) => c.kind === "lab" && c.lab === "aircon"), "the aircon chapter has its lab");
    expect(chapters.find((c) => c.id === "telescope")!.checks.some((c) => c.kind === "lab" && c.lab === "telescope"), "the telescope chapter has its lab");
    expect(chapters.find((c) => c.id === "gps")!.checks.some((c) => c.kind === "lab" && c.lab === "gps"), "the GPS chapter has its lab");

    // each chapter has at least three wrong answers that are rejected
    for (const c of chapters) expect((wrongPerChapter[c.id] ?? 0) >= 3, `${c.id}: only ${wrongPerChapter[c.id] ?? 0} wrong answers are tested`);
    const checkWrongs = Object.entries(wrongPerChapter).reduce((n, [, v]) => n + v, 0);
    expect(checkWrongs >= 40, `only ${checkWrongs} wrong answers tested`);

    // ---------- stars and saving ----------
    const c0 = chapters[0];
    const base = emptyProgress(c0);
    expect(c0.checks.length === base.checks.length && base.checks.every((v) => v === false) && base.quiz === null && !base.watched, "an empty progress has no stars");
    expect(starsFor(base, c0) === 0, "no stars to start with");
    expect(starsFor({ ...base, watched: true }, c0) === 1, "watching earns one star");
    expect(starsFor({ ...base, watched: true, checks: [true, false] }, c0) === 1, "one of two checks done is not enough for the check star");
    expect(starsFor({ ...base, watched: true, checks: [true, true] }, c0) === 2, "all checks done earn the second star");
    expect(starsFor({ watched: true, checks: [true, true], quiz: 2 }, c0) === 2, "a quiz score of 2 earns no star");
    expect(starsFor({ watched: true, checks: [true, true], quiz: 3 }, c0) === 3, "a perfect quiz earns the third star");
    expect(starsFor({ watched: false, checks: [false, false], quiz: 3 }, c0) === 1, "the quiz star counts on its own");
    const full = { sound: false, chapters: Object.fromEntries(chapters.map((c) => [c.id, { watched: true, checks: c.checks.map(() => true), quiz: 3 }])) };
    expect(totalStars(full, chapters) === chapters.length * 3, "all chapters done should be 36 stars");
    expect(totalStars({ sound: true, chapters: {} }, chapters) === 0, "nothing done is 0 stars");
    const round = parseSave(JSON.stringify(full), chapters);
    expect(round.sound === false && totalStars(round, chapters) === 36, "a save is read back as it was");
    for (const bad of [null, "", "{", "[]", "null", "42", '{"chapters":5}', '{"chapters":{"aircon":{"quiz":99,"checks":"no"}}}']) {
        const s = parseSave(bad, chapters);
        expect(totalStars(s, chapters) === 0 && typeof s.sound === "boolean", `a broken save (${bad}) must give an empty game`);
    }
    expect(parseSave('{"sound":false}', chapters).sound === false && parseSave(null, chapters).sound === true, "sound is on by default and the choice is kept");

    // ---------- sound ----------
    let threw = false;
    try {
        for (const n of ["hum", "click", "beep", "whoosh", "pop", "buzz", "tick", "sizzle", "chime", "wrong"] as const) playSound(n, true);
        playSound("chime", false);
    } catch {
        threw = true;
    }
    expect(!threw, "playSound must not throw without a browser");
    const soundNames = new Set(chapters.flatMap((c) => c.steps.map((s) => s.sound).filter(Boolean)));
    for (const need of ["hum", "click", "beep"]) expect(soundNames.has(need as never), `no step uses the ${need} sound`);
    const soundSource = readFileSync(join(here, "sound.ts"), "utf8");
    expect(!/\.(mp3|wav|ogg)/.test(soundSource), "sounds must be made in code, not loaded from files");

    // ---------- files ----------
    const reserved = /^(layout|template|loading|error|not-found|route|default|head|middleware|instrumentation)\.(ts|tsx|js|jsx)$/;
    for (const dir of [here, join(here, "..", "components", "how")]) for (const f of readdirSync(dir)) expect(!reserved.test(f), `${f} is a reserved Next.js file name`);
    expect(PRELUDE.includes("function S("), "the scene helper S is missing");
    for (const f of ["content-cool.ts", "content-wave.ts", "content-power.ts", "scene-kit.ts"]) expect(!readFileSync(join(here, f), "utf8").includes("\r"), `${f} has CR line endings`);

    console.log(
        failed
            ? `${failed} failure(s)`
            : `all good: ${chapters.length} chapters, ${steps} animated steps run in tsanim without errors (${moving} move, ${mobsSeen} objects shown), ${questions} quiz questions and ${orders} order and ${labels} label checks pass with the right answer, ${wrongRejected} wrong answers rejected, ${texts} texts have no long dashes`,
    );
    process.exit(failed ? 1 : 0);
}
main().catch((e) => {
    console.log(`✗ the test crashed: ${e instanceof Error ? e.stack : e}`);
    process.exit(1);
});
