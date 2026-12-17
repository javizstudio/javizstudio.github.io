// Checks Phonics Friends: every word can be read with the sounds taught so far, words are split into sounds correctly,
// sound-button marks match the split, every level can be solved and is not solved at the start, wrong answers are
// rejected, and the app never sends a bare sound to the speech voice.
// Run with: npm run test:phonics
import { GRAPHEMES, GRAPHEME_BY_ID, LEVELS, TRICKY_WORDS, WORDS, WORD_LIST, emojiOf, taughtAt, trickyAt } from "./data";
import {
    blendDone, cleanWord, emptyBoxes, firstEmpty, isBuiltRight, isDecodable, isFull, isRightChoice, isRightYesNo, layoutWords, levelIndex, makeQuestions,
    markFor, partsOfWord, placeTile, positionOf, removeTile, segment, starsFor, tapSound, wordsOfSentence, type Question,
} from "./engine";
import { sentenceSpeech, soundButtonSpeech, speechText, letterPrompt, PICTURE_PROMPT, BLEND_PROMPT, BUILD_PROMPT, TRICKY_PROMPT, SENTENCE_PROMPT, CHEERS, wordSpeech } from "./speech";

let failed = 0;
const problems = new Map<string, string>();
const fail = (where: string, msg: string) => {
    failed++;
    if (!problems.has(where)) problems.set(where, msg);
};
const eq = (name: string, got: unknown, want: unknown) => {
    if (JSON.stringify(got) !== JSON.stringify(want)) fail(name, `got ${JSON.stringify(got)}, want ${JSON.stringify(want)}`);
};
const ok = (name: string, cond: boolean, msg = "failed") => {
    if (!cond) fail(name, msg);
};

// ---------- independent truth, written by hand ----------
// Word -> its sounds, as a teacher would write them on the board.
const TRUTH: Record<string, string[]> = {
    ship: ["sh", "i", "p"], chip: ["ch", "i", "p"], rain: ["r", "ai", "n"], night: ["n", "igh", "t"], fish: ["f", "i", "sh"],
    sock: ["s", "o", "ck"], duck: ["d", "u", "ck"], bell: ["b", "e", "ll"], dress: ["d", "r", "e", "ss"], ring: ["r", "i", "ng"],
    king: ["k", "i", "ng"], boat: ["b", "oa", "t"], tree: ["t", "r", "ee"], moon: ["m", "oo", "n"], car: ["c", "ar"],
    fork: ["f", "or", "k"], surf: ["s", "ur", "f"], cow: ["c", "ow"], coin: ["c", "oi", "n"], ear: ["ear"], hair: ["h", "air"],
    cure: ["c", "ure"], sister: ["s", "i", "s", "t", "er"], thumb: ["th", "u", "m", "b"], cat: ["c", "a", "t"], frog: ["f", "r", "o", "g"],
    fizz: ["f", "i", "zz"], chair: ["ch", "air"], flower: ["f", "l", "ow", "er"], clown: ["c", "l", "ow", "n"], snail: ["s", "n", "ai", "l"],
    jeep: ["j", "ee", "p"], spoon: ["s", "p", "oo", "n"], chick: ["ch", "i", "ck"], bath: ["b", "a", "th"], shell: ["sh", "e", "ll"],
};

// Letters that sound the same, so a picture cannot tell them apart. Written here on purpose, not imported.
const SAME_GROUPS = [["c", "k", "ck"], ["s", "ss"], ["f", "ff"], ["l", "ll"], ["z", "zz"], ["ur", "er"], ["p", "pp"], ["g", "gg"], ["b", "bb"]];
const sameSound = (a: string, b: string) => a === b || SAME_GROUPS.some((grp) => grp.includes(a) && grp.includes(b));

// ---------- the data itself ----------
{
    const ids = LEVELS.map((l) => l.id);
    ok("level ids are unique", new Set(ids).size === ids.length);
    const gs = GRAPHEMES.map((g) => g.g);
    ok("sound ids are unique", new Set(gs).size === gs.length);
    // every sound is taught exactly once
    const taughtList = LEVELS.flatMap((l) => l.teach ?? []);
    ok("no sound is taught twice", new Set(taughtList).size === taughtList.length);
    for (const g of taughtList) ok(`sound ${g} has a card`, !!GRAPHEME_BY_ID[g]);
    for (const g of gs) ok(`sound ${g} is taught by some level`, taughtList.includes(g));
    // order of the official phases
    const order = taughtList.join(" ");
    ok("phase 2 order", order.startsWith("s a t p i n m d g o c k ck e u r h b f ff l ll ss"), order.slice(0, 60));
    ok("phase 3 comes after phase 2", order.indexOf("j v w x") > order.indexOf("ss"));
    ok("tricky words in the official order", TRICKY_WORDS.slice(0, 6).join(" ") === "the I to go no into" && TRICKY_WORDS.slice(6).join(" ") === "he she we me be was you they all are my her");
    const trickyList = LEVELS.flatMap((l) => l.tricky ?? []);
    eq("every tricky word is taught once", [...trickyList].sort(), [...TRICKY_WORDS].sort());
    // pictures are consistent: one emoji, one word
    const byEmoji = new Map<string, string>();
    for (const w of WORD_LIST) {
        const prev = byEmoji.get(w.emoji);
        if (prev && prev !== w.word) fail("emoji clash", `${w.emoji} is both ${prev} and ${w.word}`);
        byEmoji.set(w.emoji, w.word);
    }
    for (const g of GRAPHEMES) {
        const prev = byEmoji.get(g.emoji);
        if (prev && prev !== g.kw) fail("emoji clash", `${g.emoji} is both ${prev} and ${g.kw}`);
        byEmoji.set(g.emoji, g.kw);
        ok(`keyword of ${g.g} has parts that spell it`, g.kwParts.join("") === g.kw, `${g.kwParts.join("")} vs ${g.kw}`);
        ok(`keyword of ${g.g} really has the sound ${g.g}`, g.kwParts.includes(g.g));
    }
    ok("word list has no repeated word", new Set(WORD_LIST.map((w) => w.word)).size === WORD_LIST.length);
}

// ---------- splitting words into sounds ----------
let splitChecked = 0;
{
    for (const [word, want] of Object.entries(TRUTH)) {
        eq(`parts of ${word}`, partsOfWord(word), want);
        splitChecked++;
    }
    // the data and a longest-match splitter must agree for every word, and the pieces must spell the word
    const sounds = GRAPHEMES.map((g) => g.g);
    for (const w of WORD_LIST) {
        ok(`pieces of ${w.word} spell it`, w.parts.join("") === w.word);
        const auto = segment(w.word, sounds);
        eq(`longest-match split of ${w.word}`, auto, w.parts);
        for (const p of w.parts) ok(`${w.word}: ${p} is a known sound`, !!GRAPHEME_BY_ID[p]);
        splitChecked++;
    }
    // marks: dot for one letter, line for two or more
    for (const w of WORD_LIST) {
        const want = w.parts.map((p) => (p.length === 1 ? "dot" : "line"));
        eq(`marks of ${w.word}`, w.parts.map(markFor), want);
    }
    eq("sh gets a line", markFor("sh"), "line");
    eq("igh gets a line", markFor("igh"), "line");
    eq("ck gets a line", markFor("ck"), "line");
    eq("t gets a dot", markFor("t"), "dot");
    eq("position start", positionOf(["s", "u", "n"], "s"), "start");
    eq("position end", positionOf(["d", "u", "ck"], "ck"), "end");
    eq("position middle", positionOf(["n", "igh", "t"], "igh"), "middle");
}

// ---------- decodability: every word only uses sounds taught by that level ----------
let decodable = 0;
{
    LEVELS.forEach((level, i) => {
        const taught = taughtAt(i);
        const known = trickyAt(i).map((w) => w.toLowerCase());
        for (const word of level.words ?? []) {
            const info = WORDS[word];
            if (!info) {
                fail(`${level.id}: ${word}`, "word has no entry");
                continue;
            }
            ok(`${level.id}: ${word} can be read with the sounds taught so far`, isDecodable(info.parts, taught), `needs ${info.parts.filter((p) => !taught.includes(p)).join(",")}`);
            decodable++;
        }
        for (const s of level.sentences ?? []) {
            for (const raw of wordsOfSentence(s.text)) {
                const w = cleanWord(raw);
                const tricky = known.includes(w);
                ok(`${level.id}: "${w}" in "${s.text}" is readable`, tricky || segment(w, taught) !== null);
                if (tricky) ok(`${level.id}: ${w} is a tricky word`, TRICKY_WORDS.map((t) => t.toLowerCase()).includes(w));
            }
            // pictures for every noun
            for (const n of [...s.scene, ...s.claim]) ok(`${level.id}: picture for ${n}`, emojiOf(n) !== "❓");
        }
        if (level.kind === "blend" || level.kind === "build") ok(`${level.id} has at least 8 words`, (level.words ?? []).length >= 8);
        // a word in a level must not be a tricky word (those have their own levels)
        for (const word of level.words ?? []) ok(`${level.id}: ${word} is not tricky`, !TRICKY_WORDS.includes(word));
    });
    // a decodability check that would catch a wrong word: 'ship' is not readable at the very start
    ok("check catches a word that is too hard", !isDecodable(WORDS.ship.parts, taughtAt(0)));
    ok("check catches ck too early", !isDecodable(WORDS.duck.parts, taughtAt(levelIndex("b-1"))));
}

// ---------- sentences ----------
let sentencesChecked = 0;
{
    for (const level of LEVELS.filter((l) => l.kind === "sentence")) {
        for (const s of level.sentences ?? []) {
            const text = s.claim.length === 1 ? `Is it the ${s.claim[0]}?` : `Is the ${s.claim[0]} on the ${s.claim[1]}?`;
            eq(`sentence text ${s.text}`, s.text, text);
            const truth = s.scene.length === s.claim.length && s.scene.every((w, i) => w === s.claim[i]);
            eq(`sentence answer ${s.text}`, s.answer, truth);
            sentencesChecked++;
        }
        const yes = (level.sentences ?? []).filter((s) => s.answer).length;
        const no = (level.sentences ?? []).length - yes;
        ok(`${level.id} has both yes and no`, yes >= 2 && no >= 2, `yes ${yes}, no ${no}`);
    }
    // layout: words never overlap and stay inside the row width
    const words = wordsOfSentence("Is the snail on the tree?");
    const lay = layoutWords(words, 600);
    for (const c of lay.cells) ok(`word ${c.word} fits the row`, c.x + c.w <= 600 || c.x === 0);
    for (const a of lay.cells) for (const b of lay.cells) if (a !== b && a.row === b.row) ok("words do not overlap", a.x + a.w <= b.x || b.x + b.w <= a.x);
    ok("words wrap into more than one row when narrow", layoutWords(words, 300).rows > 1);
    ok("tap targets are big", lay.cells.every((c) => c.w >= 96));
}

// ---------- questions: solvable, not solved at the start, wrong answers rejected ----------
let questionsChecked = 0;
let wrongRejected = 0;
{
    for (let li = 0; li < LEVELS.length; li++) {
        const level = LEVELS[li];
        const taught = taughtAt(li);
        const known = trickyAt(li);
        for (let seed = 1; seed <= 4; seed++) {
            const qs = makeQuestions(level, seed * 7919 + li);
            const where = `${level.id} seed ${seed}`;
            ok(`${where}: has questions`, qs.length >= 4, `only ${qs.length}`);
            ok(`${where}: not too long for a small child`, qs.length <= 10);
            for (const q of qs) {
                questionsChecked++;
                checkQuestion(where, level.kind, q, taught, known);
            }
            if (level.kind === "letters") {
                const asked = new Set(qs.map((q) => (q.kind === "letter" || q.kind === "picture" ? q.grapheme : "")));
                for (const g of level.teach ?? []) ok(`${where}: sound ${g} is asked`, asked.has(g));
            }
        }
    }
}

function checkQuestion(where: string, kind: string, q: Question, taught: string[], known: string[]) {
    if (q.kind === "letter") {
        ok(`${where}: letter has 3 distinct options`, new Set(q.options).size === 3);
        ok(`${where}: letter answer is the sound`, q.options[q.answer] === q.grapheme);
        const parts = GRAPHEME_BY_ID[q.grapheme].kwParts;
        const matching = q.options.filter((o) => parts.some((p) => sameSound(p, o)));
        eq(`${where}: only one letter option is in the picture's name (${q.word})`, matching, [q.grapheme]);
        for (const o of q.options) ok(`${where}: option ${o} is taught`, taught.includes(o));
        eq(`${where}: position of ${q.grapheme} in ${q.word}`, q.pos, parts[0] === q.grapheme ? "start" : parts[parts.length - 1] === q.grapheme ? "end" : "middle");
        q.options.forEach((_, i) => {
            const right = isRightChoice(q, i);
            ok(`${where}: option ${i} verdict`, right === (i === q.answer));
            if (!right) wrongRejected++;
        });
    } else if (q.kind === "picture") {
        ok(`${where}: picture has 3 distinct options`, new Set(q.options).size === 3 && new Set(q.options.map(emojiOf)).size === 3);
        ok(`${where}: picture answer is the keyword`, q.options[q.answer] === GRAPHEME_BY_ID[q.grapheme].kw);
        // exactly one picture has the sound
        const hasSound = q.options.filter((w) => {
            const info = GRAPHEMES.find((g) => g.kw === w);
            return !!info && info.kwParts.some((p) => sameSound(p, q.grapheme));
        });
        eq(`${where}: only one picture has ${q.grapheme}`, hasSound, [GRAPHEME_BY_ID[q.grapheme].kw]);
        q.options.forEach((_, i) => {
            const right = isRightChoice(q, i);
            ok(`${where}: option ${i} verdict`, right === (i === q.answer));
            if (!right) wrongRejected++;
        });
    } else if (q.kind === "blend") {
        eq(`${where}: blend parts of ${q.word}`, q.parts, WORDS[q.word].parts);
        ok(`${where}: blend has 3 distinct pictures`, new Set(q.options).size === 3 && new Set(q.options.map(emojiOf)).size === 3);
        ok(`${where}: blend answer`, q.options[q.answer] === q.word);
        // the sound buttons: must tap them in order; the word is not "blended" at the start
        const total = q.parts.length;
        let st = { tapped: 0 };
        ok(`${where}: not blended at the start`, !blendDone(st, total));
        if (total > 1) {
            const wrongFirst = tapSound(st, total - 1, total);
            eq(`${where}: tapping the last button first does nothing`, wrongFirst.tapped, 0);
            wrongRejected++;
        }
        for (let i = 0; i < total; i++) {
            ok(`${where}: not blended before button ${i}`, !blendDone(st, total));
            st = tapSound(st, i, total);
        }
        ok(`${where}: blended after all buttons`, blendDone(st, total));
        q.options.forEach((_, i) => {
            const right = isRightChoice(q, i);
            ok(`${where}: option ${i} verdict`, right === (i === q.answer));
            if (!right) wrongRejected++;
        });
    } else if (q.kind === "tricky") {
        ok(`${where}: tricky word is known`, known.includes(q.word));
        ok(`${where}: tricky has 3 distinct words`, new Set(q.options).size === 3 && q.options.every((o) => known.includes(o)));
        ok(`${where}: tricky answer`, q.options[q.answer] === q.word);
        q.options.forEach((_, i) => {
            const right = isRightChoice(q, i);
            ok(`${where}: option ${i} verdict`, right === (i === q.answer));
            if (!right) wrongRejected++;
        });
    } else if (q.kind === "sentence") {
        ok(`${where}: yes/no verdict`, isRightYesNo(q, q.item.answer) && !isRightYesNo(q, !q.item.answer));
        wrongRejected++;
    } else if (q.kind === "build") {
        checkBuild(where, q, taught);
    }
    void kind;
}

function checkBuild(where: string, q: Extract<Question, { kind: "build" }>, taught: string[]) {
    eq(`${where}: build parts of ${q.word}`, q.parts, WORDS[q.word].parts);
    ok(`${where}: one box per sound in ${q.word}`, emptyBoxes(q).length === q.parts.length);
    ok(`${where}: tile ids are unique`, new Set(q.tiles.map((t) => t.id)).size === q.tiles.length);
    for (const t of q.tiles) ok(`${where}: tile ${t.g} is taught`, taught.includes(t.g));
    // the bank holds every needed sound
    const bank = q.tiles.map((t) => t.g);
    for (const p of q.parts) ok(`${where}: bank has ${p}`, bank.includes(p));
    ok(`${where}: bank has spare tiles`, q.tiles.length > q.parts.length);
    // not solved at the start
    ok(`${where}: empty boxes are not a solution`, !isBuiltRight(q, emptyBoxes(q)));
    // solvable: put the right tile in every box
    let boxes = emptyBoxes(q);
    const used = new Set<number>();
    q.parts.forEach((p, i) => {
        const tile = q.tiles.find((t) => t.g === p && !used.has(t.id));
        if (!tile) return fail(`${where}: tile for ${p}`, "missing");
        used.add(tile.id);
        boxes = placeTile(boxes, tile.id, i);
    });
    ok(`${where}: ${q.word} can be built`, isFull(boxes) && isBuiltRight(q, boxes));
    // no other way of filling the boxes spells the same word
    const n = q.parts.length;
    const walk = (chosen: number[]) => {
        if (chosen.length === n) {
            const got = chosen.map((id) => q.tiles[id].g);
            const same = got.every((g, i) => g === q.parts[i]);
            if (got.join("") === q.word && !same) fail(`${where}: second spelling of ${q.word}`, got.join("-"));
            return;
        }
        for (const t of q.tiles) if (!chosen.includes(t.id)) walk([...chosen, t.id]);
    };
    walk([]);
    // wrong ways
    const wrongs: string[][] = [];
    if (n >= 2) {
        wrongs.push([...q.parts].reverse());
        const swapped = [...q.parts];
        [swapped[0], swapped[1]] = [swapped[1], swapped[0]];
        wrongs.push(swapped);
    }
    const extra = q.tiles.map((t) => t.g).filter((g) => !q.parts.includes(g));
    if (extra.length) {
        const sub = [...q.parts];
        sub[sub.length - 1] = extra[0];
        wrongs.push(sub);
    }
    for (const w of wrongs) {
        if (w.join("-") === q.parts.join("-")) continue;
        let b2 = emptyBoxes(q);
        const taken = new Set<number>();
        let possible = true;
        w.forEach((g, i) => {
            const tile = q.tiles.find((t) => t.g === g && !taken.has(t.id));
            if (!tile) {
                possible = false;
                return;
            }
            taken.add(tile.id);
            b2 = placeTile(b2, tile.id, i);
        });
        if (!possible) continue;
        ok(`${where}: wrong build ${w.join("-")} for ${q.word} is rejected`, !isBuiltRight(q, b2));
        wrongRejected++;
    }
    // half-filled boxes are not a solution, and removing a tile undoes it
    if (n >= 1) {
        const partial = removeTile(boxes, boxes[0] as number);
        ok(`${where}: a missing tile is not a solution`, !isBuiltRight(q, partial) && !isFull(partial));
        eq(`${where}: first empty box`, firstEmpty(partial), 0);
        wrongRejected++;
    }
    // placing a tile on a full box bumps the old one out
    if (n >= 2) {
        const bumped = placeTile(boxes, boxes[1] as number, 0);
        ok(`${where}: bumping keeps one tile per box`, new Set(bumped.filter((b) => b !== null)).size === bumped.filter((b) => b !== null).length);
        ok(`${where}: bumping breaks the word`, !isBuiltRight(q, bumped));
        wrongRejected++;
    }
}

// the three examples from the brief, built the child's way
{
    for (const [word, want] of [["ship", ["sh", "i", "p"]], ["chip", ["ch", "i", "p"]], ["rain", ["r", "ai", "n"]], ["night", ["n", "igh", "t"]]] as const) {
        eq(`${word} has ${want.length} boxes`, partsOfWord(word), want);
    }
    // sh must not be split into s + h
    const shipBoxes = emptyBoxes({ kind: "build", word: "ship", parts: ["sh", "i", "p"], tiles: [] });
    eq("ship has 3 boxes", shipBoxes.length, 3);
    const fakeQ: Extract<Question, { kind: "build" }> = { kind: "build", word: "ship", parts: ["sh", "i", "p"], tiles: [{ id: 0, g: "s" }, { id: 1, g: "h" }, { id: 2, g: "i" }, { id: 3, g: "p" }, { id: 4, g: "sh" }] };
    let b = emptyBoxes(fakeQ);
    b = placeTile(b, 0, 0);
    b = placeTile(b, 1, 1);
    b = placeTile(b, 2, 2);
    ok("s + h + i is not ship", !isBuiltRight(fakeQ, b));
    wrongRejected++;
}

// ---------- speech: the app never speaks a bare sound ----------
let speechChecked = 0;
{
    const homographs = new Set(["ear", "i"]); // real words that are also sounds: "ear" and "I"
    for (const g of GRAPHEMES) {
        const said = speechText(g.g);
        if (homographs.has(g.g)) continue;
        ok(`bare sound "${g.g}" is not speakable`, said === null, `got ${said}`);
        speechChecked++;
        // tapping its sound button says the keyword, which is a whole word
        const kwSpeech = soundButtonSpeech(g.kw);
        ok(`sound button for ${g.g} says a whole word`, kwSpeech === g.kw && kwSpeech !== g.g && kwSpeech.length >= 3 && speechText(kwSpeech) === kwSpeech, kwSpeech);
        speechChecked++;
    }
    // case and spacing do not sneak a bare sound through
    for (const bare of ["S", " sh ", "ck.", "igh", "ng", "th", "qu", "ee", "oo", "ur", "oa"]) {
        ok(`"${bare}" is not speakable`, speechText(bare) === null);
        speechChecked++;
    }
    ok("empty text is not spoken", speechText("") === null && speechText("   ") === null && speechText("?!") === null);
    ok("a whole word is spoken", speechText("sun") === "sun" && speechText("Is the cat on the log?") === "Is the cat on the log?");
    ok("a mix of words and a bare sound is refused", speechText("sun s") === null && speechText("s as in sun") === null);
    // everything the screens say
    const prompts = [letterPrompt("start"), letterPrompt("middle"), letterPrompt("end"), PICTURE_PROMPT, BLEND_PROMPT, BUILD_PROMPT, TRICKY_PROMPT, SENTENCE_PROMPT, ...CHEERS];
    for (const p of prompts) {
        ok(`prompt is speakable: ${p}`, speechText(p) === p);
        speechChecked++;
    }
    for (const w of WORD_LIST) {
        ok(`word ${w.word} is speakable`, speechText(wordSpeech(w.word)) === w.word);
        speechChecked++;
    }
    for (const t of TRICKY_WORDS) {
        ok(`tricky ${t} is speakable`, speechText(t) === t);
        speechChecked++;
    }
    for (const l of LEVELS) for (const s of l.sentences ?? []) ok(`sentence is speakable: ${s.text}`, speechText(sentenceSpeech(s)) === s.text);
    // everything a question can say is a whole word
    for (let li = 0; li < LEVELS.length; li++) {
        for (const q of makeQuestions(LEVELS[li], 11 + li)) {
            const said: string[] = [];
            if (q.kind === "letter") said.push(q.word, letterPrompt(q.pos));
            if (q.kind === "picture") said.push(...q.options, PICTURE_PROMPT);
            if (q.kind === "blend") said.push(q.word, ...q.parts.map((p) => soundButtonSpeech(GRAPHEME_BY_ID[p].kw)), BLEND_PROMPT);
            if (q.kind === "build") said.push(q.word, BUILD_PROMPT);
            if (q.kind === "tricky") said.push(q.word, ...q.options, TRICKY_PROMPT);
            if (q.kind === "sentence") said.push(q.item.text, ...wordsOfSentence(q.item.text).map(cleanWord));
            for (const s of said) {
                const isSound = GRAPHEMES.some((g) => g.g === s.toLowerCase());
                const allowed = s === "ear" || (s === "I" && q.kind === "tricky");
                ok(`level ${LEVELS[li].id}: "${s}" is not a bare sound`, !isSound || allowed);
                ok(`level ${LEVELS[li].id}: "${s}" is speakable`, speechText(s) !== null);
                speechChecked++;
            }
        }
    }
}

// ---------- stars ----------
{
    eq("all right = 3 stars", starsFor(8, 8), 3);
    eq("most right = 2 stars", starsFor(6, 8), 2);
    eq("few right still earns 1 star", starsFor(1, 8), 1);
    eq("zero first tries still earns 1 star", starsFor(0, 6), 1);
}

// ---------- text rules (UI texts in the data) ----------
{
    const texts = [...LEVELS.map((l) => l.title), ...GRAPHEMES.map((g) => g.kw), ...LEVELS.flatMap((l) => (l.sentences ?? []).map((s) => s.text))];
    for (const t of texts) {
        ok(`no em dash in "${t}"`, !t.includes("\u2014"));
        ok(`no non-ASCII control in "${t}"`, !/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/.test(t));
    }
}

// ---------- report ----------
ok("at least 30 wrong answers", wrongRejected >= 30);
if (failed > 0) {
    for (const [where, msg] of problems) console.log(`✗ ${where}: ${msg}`);
    console.log(`${failed} checks failed`);
    process.exit(1);
}
console.log(
    `all good: ${LEVELS.length} levels in 8 worlds, ${questionsChecked} questions are solvable and not solved at the start, ${wrongRejected} wrong answers rejected, ` +
        `${splitChecked} words split into the right sounds, ${decodable} level words readable with the sounds taught so far, ${sentencesChecked} sentences checked, ` +
        `${speechChecked} speech texts are whole words (no bare sounds)`,
);
