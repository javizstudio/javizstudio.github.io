// Checks the song lessons and the play-along timing rules. Run with: npm run test:piano
import { fullName, pc } from "./notes";
import { COUNT_IN, HIT_WINDOW, LESSONS, judgePress, lessonNotes, lessonRange, lessonUnlocked, newlyMissed, noteCount, songStars, timeline, type Status } from "./songs";

let failed = 0;
const eq = (name: string, got: unknown, want: unknown) => {
    if (JSON.stringify(got) !== JSON.stringify(want)) {
        failed++;
        console.log(`✗ ${name}: got ${JSON.stringify(got)}, want ${JSON.stringify(want)}`);
    } else console.log(`✓ ${name}`);
};
const byId = (id: string) => LESSONS.find((l) => l.id === id)!;
const names = (id: string) => byId(id).events.map((e) => (e.note === null ? "r" : fullName(e.note).replace("4", "").replace("3", "")));

// the melodies are what they should be
eq("Hot Cross Buns", names("long-short").join(" "), "E D C E D C C C C C D D D D E D C");
eq("Mary Had a Little Lamb", names("mary").join(" "), "E D C D E E E D D D E G G E D C D E E E E D D E D C");
eq("Twinkle starts C C G G A A G", names("twinkle").slice(0, 7).join(" "), "C C G G A A G");
eq("Ode to Joy first line", names("ode").slice(0, 8).join(" "), "E E F G G F E D");
eq("left hand plays the low octave", lessonNotes(byId("left-hand")).map(fullName), ["C3", "D3", "E3", "F3", "G3", "F3", "E3", "D3", "C3"]);
eq("middle C is 60", lessonNotes(byId("beat"))[0], 60);

// every lesson is well formed
eq("lesson ids are unique", new Set(LESSONS.map((l) => l.id)).size, LESSONS.length);
for (const l of LESSONS) {
    const { items, total } = timeline(l);
    const notes = lessonNotes(l);
    const [lo, hi] = lessonRange(l);
    const whites = Array.from({ length: hi - lo + 1 }, (_, i) => lo + i).filter((m) => ![1, 3, 6, 8, 10].includes(pc(m))).length;
    const problems: string[] = [];
    if (notes.length < 6) problems.push("too short");
    if (items.some((i) => !(i.beats > 0))) problems.push("a note with no length");
    if (items.some((i) => i.note !== null && !(i.finger! >= 1 && i.finger! <= 5))) problems.push("a missing finger number");
    if (notes.some((m) => [1, 3, 6, 8, 10].includes(pc(m)))) problems.push("a black key (these lessons use white keys)");
    if (whites > 10) problems.push("too many keys for the computer keyboard (10)");
    if (total % 4 !== 0) problems.push(`not a whole number of bars (${total} beats)`);
    const lyrics = l.events.filter((e) => e.note !== null && e.lyric !== undefined).length;
    if (lyrics !== 0 && lyrics !== notes.length) problems.push(`lyrics for ${lyrics} of ${notes.length} notes`);
    if (l.intro.length < 40 || l.hands.length < 20 || !l.technique) problems.push("missing teaching text");
    eq(`lesson ${l.id} is well formed ${problems.join(", ")}`, problems, []);
    // a perfect player gets every note perfect
    const status: Status[] = items.map(() => "pending");
    let perfect = 0;
    for (const it of items) {
        if (it.note === null) continue;
        const r = judgePress(items, status, it.note, it.start);
        if (r && r.grade === "perfect") {
            status[r.index] = "perfect";
            perfect++;
        }
    }
    eq(`lesson ${l.id}: a perfect player scores every note`, [perfect, songStars(perfect, noteCount(items))], [noteCount(items), 3]);
}
eq("the left-hand lesson uses the left hand and pinky on the lowest key", [byId("left-hand").hand, byId("left-hand").events[0].finger, byId("left-hand").events[4].finger], ["left", 5, 1]);
eq("only the left-hand lesson is for the left hand", LESSONS.filter((l) => l.hand === "left").length, 1);
eq("rests exist in the rests lesson", byId("rests").events.filter((e) => e.note === null).length, 4);
eq("lyrics line up for Twinkle", byId("twinkle").events.filter((e) => e.note !== null).length, 42);
eq("lessons start easy: first lesson has one note", new Set(lessonNotes(LESSONS[0])).size, 1);

// timeline
const t = timeline(byId("rests"));
eq("rests take time but are not notes", [t.total, noteCount(t.items), t.items[2].start, t.items[3].start], [16, 7, 2, 4]);

// judging presses
const hot = timeline(byId("long-short")).items; // E D C(2) …
let st: Status[] = hot.map(() => "pending");
eq("an exact press is perfect", judgePress(hot, st, hot[0].note!, 0), { index: 0, grade: "perfect" });
eq("a press a bit late is good", judgePress(hot, st, hot[0].note!, 0.4)?.grade, "good");
eq("a press too late finds nothing", judgePress(hot, st, hot[0].note!, HIT_WINDOW + 0.05), null);
eq("the wrong key finds nothing", judgePress(hot, st, 61, 0), null);
eq("a press too early finds nothing", judgePress(hot, st, hot[0].note!, -1.2), null);
st[0] = "perfect";
eq("a note that was already played is not scored twice", judgePress(hot, st, hot[0].note!, 0.05), null);
// the same key twice in a row picks the right one (C C C C in the beat lesson)
const beat = timeline(byId("beat")).items;
const bs: Status[] = beat.map(() => "pending");
eq("repeated notes: a press at beat 1 is note 2", judgePress(beat, bs, 60, 1.1)?.index, 1);
bs[0] = "good";
eq("repeated notes: a very late press still goes to the next note", judgePress(beat, bs, 60, 0.7)?.index, 1);

// misses
st = hot.map(() => "pending");
eq("nothing is missed at the start", newlyMissed(hot, st, 0.2), []);
eq("the first note is missed after its window", newlyMissed(hot, st, HIT_WINDOW + 0.01), [0]);
st[0] = "missed";
eq("a note already missed is not reported again", newlyMissed(hot, st, 1.6), [1]);
const rests = timeline(byId("rests")).items;
eq("rests are never missed", newlyMissed(rests, rests.map(() => "pending" as Status), 3).every((i) => rests[i].note !== null), true);

// stars and unlocking
eq("song stars", [10, 9, 7, 5, 4].map((h) => songStars(h, 10)), [3, 3, 2, 1, 0]);
eq("a lesson needs a star on the one before", [lessonUnlocked(0, {}), lessonUnlocked(1, {}), lessonUnlocked(1, { beat: 1 })], [true, false, true]);
eq("the count-in is 4 beats", COUNT_IN, 4);

console.log(failed ? `${failed} failure(s)` : "all song lesson checks pass");
process.exit(failed ? 1 : 0);
