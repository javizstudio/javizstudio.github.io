import type { KnotDiagram, P3, StrandDef } from "./geometry";
import { bow, cleat, cleatParts, fisherman, sheetBend, slipKnot, timber } from "./diagrams-more";
import { clovePts, hookPts, postPts, tautLinePts, truckersPts, turnHitchPts } from "./diagrams-hitches";
import { bowlinePts, cowboyPts, fig8Pts, overhandPts, fig8LoopPts, butterfly, halfKnots } from "./diagrams-loops";

export type KnotInfo = {
    id: string;
    name: string;
    icon: string;
    group: "Stoppers" | "Loops" | "Bends" | "Hitches" | "Everyday";
    /** a wrong version of a real knot, used for "spot the mistake" */
    mistakeOf?: string;
    /** what is wrong with it (mistakes only) */
    mistake?: string;
    forWhat: string;
    strengths: string[];
    weaknesses: string[];
    whenToUse: string;
    diagram: KnotDiagram;
};

const ROPE = "#3b82f6";
const ROPE2 = "#ef4444";
const TIP = "#fbbf24";
const WOOD = "#b7791f";
const W = 13;

const rope = (id: string, pts: P3[], color = ROPE, tip: string | undefined = TIP, label = "the rope"): StrandDef => ({ id, label, kind: "rope", color, width: W, pts, tip });
const post = (id: string, pts: P3[], width = 48, label = "the post"): StrandDef => ({ id, label, kind: "post", color: WOOD, width, pts });

type StepIn = [string, number | number[]];

/** A one-rope knot. `u` values say how far along the rope each step reaches. */
function solo(pts: P3[], start: number, steps: StepIn[], extra: StrandDef[] = []): KnotDiagram {
    const pre = extra.map((s) => s.pts.length - 1);
    return {
        strands: [...extra, rope("a", pts)],
        start: [...pre, start],
        steps: steps.map(([text, u]) => ({ text, to: [...pre, typeof u === "number" ? u : u[0]] })),
    };
}
/** A two-rope knot (blue and red). */
function duo(a: P3[], b: P3[], start: number[], steps: StepIn[], wide = W): KnotDiagram {
    return {
        strands: [rope("a", a, ROPE, TIP, "the blue rope"), { ...rope("b", b, ROPE2, TIP, "the red rope"), width: wide }],
        start,
        steps: steps.map(([text, u]) => ({ text, to: u as number[] })),
    };
}
const end = (pts: P3[]) => pts.length - 1;

const pole = (ox = 200) => post("p", postPts(ox));
const bf = butterfly();
const sb = sheetBend();
const fm = fisherman();
const reef = halfKnots(false);
const granny = halfKnots(true);
const bowReef = bow(false);
const bowGranny = bow(true);
const slip = slipKnot();
const tim = timber();
const cl = cleat();
const tl = tautLinePts();
const tr = truckersPts();
const cv = clovePts(false);
const cvBad = clovePts(true);
const thh = turnHitchPts(1);
const thhBad = turnHitchPts(1, true);
const rt = turnHitchPts(2);
const bl = bowlinePts();
const cb = cowboyPts();
const f8l = fig8LoopPts();
const f8lBad = fig8LoopPts(true);

export const KNOTS: KnotInfo[] = [
    {
        id: "overhand",
        name: "Overhand knot",
        icon: "➰",
        group: "Stoppers",
        forWhat: "The simplest knot of all. It stops a rope or thread sliding out of a hole.",
        strengths: ["Quick: two seconds", "It is the first move of many other knots"],
        weaknesses: ["Jams very hard after a big pull", "Small, so it can pull through a big hole"],
        whenToUse: "Knot the end of sewing thread, or stop the end of a cord from fraying.",
        diagram: solo(overhandPts, 2, [
            ["Make a loop: take the yellow working end round in a circle.", 9.5],
            ["Lead it under the standing part (the long part of the rope).", 11],
            ["Cross over the side of the loop...", 14.5],
            ["...then tuck it under and out through the loop.", end(overhandPts)],
            ["Pull both ends to tighten.", end(overhandPts)],
        ]),
    },
    {
        id: "figure-eight",
        name: "Figure-eight stopper",
        icon: "8️⃣",
        group: "Stoppers",
        forWhat: "A fatter stopper than the overhand. It looks like the number 8.",
        strengths: ["Easy to untie, even after a heavy pull", "Easy to check by eye: you can see the 8"],
        weaknesses: ["Uses a little more rope", "Can shake loose if it is left loose"],
        whenToUse: "Stop a sail rope (a sheet) from running out through a pulley on a boat.",
        diagram: solo(fig8Pts, 2, [
            ["Make a loop: the end goes under the standing part.", 9.2],
            ["Carry on round, behind the standing part.", 14.2],
            ["Come over the front and push the end down through the first loop.", 19.2],
            ["Pull it out the other side. You can see an 8.", end(fig8Pts)],
            ["Pull both ends to tighten.", end(fig8Pts)],
        ]),
    },
    {
        id: "bowline",
        name: "Bowline",
        icon: "🐇",
        group: "Loops",
        forWhat: "A fixed loop at the end of a rope. The loop does not slip smaller and does not squeeze what it holds.",
        strengths: ["Strong and fast to tie", "Easy to untie, even after a heavy load"],
        weaknesses: ["Can shake loose when it is not loaded (for example, a flapping sail)", "Hard to untie while it is loaded"],
        whenToUse: "Put a loop round a post or a ring that you will lift off later, or tie a rope round your waist in a rescue.",
        diagram: solo(bl, 3, [
            ["Make a small loop (the rabbit hole), with the working side on top.", 11],
            ["Leave a big loop below (the eye) that is the size you need.", 17],
            ["Bring the end up through the small loop: the rabbit comes out of the hole.", 23],
            ["Go round behind the standing part: round the tree.", 28],
            ["And back down through the small loop: back down the hole.", end(bl)],
            ["Hold the eye and the end together, pull the standing part to set it.", end(bl)],
        ]),
    },
    {
        id: "bowline-wrong",
        name: "Bowline with the end outside",
        icon: "🐇",
        group: "Loops",
        mistakeOf: "bowline",
        mistake: "The rabbit went round the tree the wrong way, so the end sits outside the eye. It is weaker and can catch on things. Go round behind the tree so the end finishes inside the eye.",
        forWhat: "A bowline tied the wrong way round.",
        strengths: [],
        weaknesses: ["The end is outside the eye", "Easier to snag and to work loose"],
        whenToUse: "Never on purpose. Untie it and go round the tree the other way.",
        diagram: solo(cb, 3, [
            ["Small loop and eye, as normal.", 17],
            ["Up through the hole...", 23],
            ["...but round the front of the standing part: the wrong way.", 28],
            ["Back down the hole. The end ends up outside the eye.", end(cb)],
        ]),
    },
    {
        id: "figure-eight-loop",
        name: "Figure-eight loop",
        icon: "🧗",
        group: "Loops",
        forWhat: "A very secure fixed loop. Climbers tie into their harness with the follow-through version.",
        strengths: ["Very secure and strong", "Easy to check: two parallel figure-eights"],
        weaknesses: ["Jams after a heavy load", "Uses a lot of rope", "Must be dressed neatly, with no crossed strands"],
        whenToUse: "Climbing tie-in, or any loop where a person's safety depends on it (learn this from an instructor).",
        diagram: solo(f8l, 2, [
            ["Tie a loose figure-eight, with a long tail.", 19.2],
            ["Pass the end through your harness or round the post.", 23.5],
            ["Follow the first strand back, right beside it.", 33],
            ["Keep following it all the way out.", end(f8l)],
            ["Dress it: strands side by side, none crossing. Pull every strand tight.", end(f8l)],
        ]),
    },
    {
        id: "figure-eight-loop-wrong",
        name: "Figure-eight loop with crossed strands",
        icon: "🧗",
        group: "Loops",
        mistakeOf: "figure-eight-loop",
        mistake: "The second strand swaps sides and crosses the first. A badly dressed knot is weaker and hard to check. Keep the two strands side by side all the way.",
        forWhat: "A figure-eight loop that is not dressed neatly.",
        strengths: [],
        weaknesses: ["Strands cross each other", "Weaker and hard to check"],
        whenToUse: "Never. Redress it so the strands lie side by side.",
        diagram: solo(f8lBad, 2, [
            ["Figure-eight, then follow it back...", 33],
            ["...but the strands cross over halfway.", end(f8lBad)],
        ]),
    },
    {
        id: "butterfly",
        name: "Alpine butterfly",
        icon: "🦋",
        group: "Loops",
        forWhat: "A fixed loop in the middle of a rope, without using either end.",
        strengths: ["Takes a pull in any direction", "Easy to untie after a load", "Can cut out a damaged part of rope"],
        weaknesses: ["A little harder to remember", "Easy to tie a weak look-alike if you twist the wrong way"],
        whenToUse: "Make a hand loop in the middle of a long line, or clip a middle person onto a rope team.",
        diagram: {
            strands: [{ ...rope("a", bf.pts), fixedFrom: bf.fixedFrom }],
            start: [1],
            steps: [
                { text: "Take a bight in the middle of the rope and twist it twice to make two eyes.", to: [8.5] },
                { text: "Fold the top eye down, behind the legs.", to: [13.5] },
                { text: "Bring it up through the lower eye.", to: [19.2] },
                { text: "That bight is your loop. Its other side comes back the same way.", to: [bf.fixedFrom] },
                { text: "Pull the loop and the two legs to set it.", to: [bf.fixedFrom] },
            ],
        },
    },
    {
        id: "reef",
        name: "Reef knot (square knot)",
        icon: "🎀",
        group: "Bends",
        forWhat: "Ties two ends of the same rope round something, like a bundle or a bandage. It lies flat.",
        strengths: ["Flat and neat", "Easy to untie by pulling one end out sideways"],
        weaknesses: ["Not for joining two ropes: it can spill and come apart, more so if the ropes are different", "Easy to tie a granny by mistake"],
        whenToUse: "Tie a bandage, a parcel, or a belt. Not to join two ropes that will take a load.",
        diagram: duo(reef.a, reef.b, [0, 0], [
            ["Make a U-shaped bight in the blue rope.", [end(reef.a), 0]],
            ["Push the red end up through the blue bight from underneath.", [end(reef.a), 3]],
            ["Take it over the blue strands, round the bend of the bight.", [end(reef.a), 10]],
            ["Come back over and down through the bight, beside the red standing part.", [end(reef.a), end(reef.b)]],
            ["Each rope's two parts lie side by side, on the same side of the other bight. That is a reef.", [end(reef.a), end(reef.b)]],
        ]),
    },
    {
        id: "granny",
        name: "Granny knot",
        icon: "👵",
        group: "Bends",
        mistakeOf: "reef",
        mistake: "Both halves were tied the same way round (right over left, then right over left again). The parts of each rope come out on opposite sides. It slips and jams. Use right over left, then left over right.",
        forWhat: "The common mistake when you try to tie a reef knot.",
        strengths: [],
        weaknesses: ["Slips under load", "Jams and twists out of line"],
        whenToUse: "Never on purpose.",
        diagram: duo(granny.a, granny.b, [0, 0], [
            ["A bight in the blue rope.", [end(granny.a), 0]],
            ["Red goes up through the bight and round it...", [end(granny.a), 10]],
            ["...but comes back under: the red parts cross the bight on opposite sides.", [end(granny.a), end(granny.b)]],
        ]),
    },
    {
        id: "sheet-bend",
        name: "Sheet bend",
        icon: "🔗",
        group: "Bends",
        forWhat: "Joins two ropes, even when one is thicker than the other.",
        strengths: ["Works with ropes of different thickness", "Quick, and easy to untie"],
        weaknesses: ["Can shake loose if it flaps with no load", "Use a double sheet bend for slippery rope"],
        whenToUse: "Join a thin rope to a thick one, or a rope to a corner of a tarp.",
        diagram: duo(sb.blue, sb.red, [0, 0], [
            ["Make a bight in the thicker red rope.", [0, end(sb.red)]],
            ["Bring the thin blue rope through the bight.", [5, end(sb.red)]],
            ["Wrap it round both parts of the bight.", [9, end(sb.red)]],
            ["Tuck the end under itself, across the bight.", [end(sb.blue), end(sb.red)]],
            ["Pull the standing parts. Both short ends should be on the same side.", [end(sb.blue), end(sb.red)]],
        ], 18),
    },
    {
        id: "double-fisherman",
        name: "Double fisherman's",
        icon: "🎣",
        group: "Bends",
        forWhat: "Joins two ropes very securely. Each end ties a double overhand knot round the other rope.",
        strengths: ["Very secure", "Works with slippery rope like fishing line"],
        weaknesses: ["Very hard to untie after a load", "Bulky"],
        whenToUse: "Join two ropes for good, or make a sling from a loop of cord.",
        diagram: duo(fm.blue, fm.red, [3, 3], [
            ["Lay the two ends side by side, pointing opposite ways.", [6, 6]],
            ["Wrap the blue end twice round both ropes, back towards its own standing part.", [21.5, 6]],
            ["Tuck the blue end back through the inside of the two wraps.", [end(fm.blue), 6]],
            ["Do the same with the red end round both ropes.", [end(fm.blue), 21.5]],
            ["Tuck the red end through its wraps. Pull the ropes: the two knots slide together.", [end(fm.blue), end(fm.red)]],
        ]),
    },
    {
        id: "clove",
        name: "Clove hitch",
        icon: "🪵",
        group: "Hitches",
        forWhat: "Ties a rope to a post or a rail. Fast to tie and easy to adjust.",
        strengths: ["Very quick, even with one hand", "Easy to adjust the length"],
        weaknesses: ["Slips on its own and can roll off the end of a post", "Not safe on its own for a load that tugs and moves"],
        whenToUse: "Start a lashing on a pole, or tie a fender to a rail for a short time.",
        diagram: solo(cv, 1, [
            ["Pass the end round the post: in front, then behind.", 10.5],
            ["Cross over the first turn: this is the diagonal.", 15.5],
            ["Go round the post again, behind it.", 20.5],
            ["Tuck the end under the diagonal.", end(cv)],
            ["Pull both ends. They come out under the crossing, going opposite ways.", end(cv)],
        ], [pole()]),
    },
    {
        id: "clove-wrong",
        name: "Clove hitch with the end on top",
        icon: "🪵",
        group: "Hitches",
        mistakeOf: "clove",
        mistake: "The end went over the diagonal instead of under it, so nothing holds it. It falls off. Tuck the end under the diagonal.",
        forWhat: "A clove hitch with the last tuck wrong.",
        strengths: [],
        weaknesses: ["Nothing traps the end", "Falls apart with a tug"],
        whenToUse: "Never.",
        diagram: solo(cvBad, 1, [
            ["Two turns round the post...", 20.5],
            ["...but the end goes over the diagonal.", end(cvBad)],
        ], [pole()]),
    },
    {
        id: "two-half-hitches",
        name: "Two half hitches",
        icon: "🧷",
        group: "Hitches",
        forWhat: "Ties a rope to a post or a ring so it holds a steady pull.",
        strengths: ["Quick and easy to remember", "Easy to untie"],
        weaknesses: ["Can slip on a smooth post with a big load", "A single half hitch is not enough"],
        whenToUse: "Tie a line to a ring or a tree branch for a steady pull.",
        diagram: solo(thh, 3, [
            ["Take the rope round the post.", 10.5],
            ["Bring the end over the standing part and round behind it.", 16],
            ["Tuck it through the gap: one half hitch.", 19.5],
            ["Make a second one the same way round, further along.", end(thh)],
            ["Slide them snug up to the post.", end(thh)],
        ], [pole(70)]),
    },
    {
        id: "two-half-hitches-wrong",
        name: "Two half hitches, second one the wrong way",
        icon: "🧷",
        group: "Hitches",
        mistakeOf: "two-half-hitches",
        mistake: "The second half hitch goes round the other way, so the pair make a cow hitch round the rope, which slides. Make both hitches the same way round: together they form a clove hitch on the standing part.",
        forWhat: "Two half hitches where the second goes the other way.",
        strengths: [],
        weaknesses: ["Slides along the standing part"],
        whenToUse: "Never.",
        diagram: solo(thhBad, 3, [
            ["Round the post, one half hitch...", 19.5],
            ["...then the second goes round the other way.", end(thhBad)],
        ], [pole(70)]),
    },
    {
        id: "round-turn",
        name: "Round turn and two half hitches",
        icon: "⚓",
        group: "Hitches",
        forWhat: "Ties a rope to a post, ring or tree for a heavy load. The round turn takes the strain off the hitches.",
        strengths: ["Strong and secure", "You can tie it and untie it while the rope is pulling"],
        weaknesses: ["Uses more rope", "Slower than a clove hitch"],
        whenToUse: "Hang a hammock from a tree, or moor a boat to a ring.",
        diagram: solo(rt, 3, [
            ["Take the rope round the post once...", 10],
            ["...and round again: that is the round turn.", 15.5],
            ["Make a half hitch round the standing part.", 24.5],
            ["And another one, the same way round.", end(rt)],
            ["Push them snug up to the turns.", end(rt)],
        ], [pole(70)]),
    },
    {
        id: "taut-line",
        name: "Taut-line hitch",
        icon: "⛺",
        group: "Hitches",
        forWhat: "A loop you can slide to make a line tighter or looser. It grips when the line pulls.",
        strengths: ["Adjustable: slide it to tension the line", "Holds when loaded"],
        weaknesses: ["Can slip on stiff or slippery rope", "Needs a few wraps to grip"],
        whenToUse: "Tension a tent guy line round a peg.",
        diagram: solo(tl, 3, [
            ["Pass the rope round the post or peg.", 11],
            ["Wrap the end round the standing part, inside the loop.", 21],
            ["Wrap it a second time, closer to the post.", 27],
            ["Cross over the wraps and make one more half hitch outside them.", end(tl)],
            ["Slide the knot to tighten the line. It grips when loaded.", end(tl)],
        ], [pole(70)]),
    },
    {
        id: "truckers",
        name: "Trucker's hitch",
        icon: "🚚",
        group: "Hitches",
        forWhat: "Pulls a rope very tight, like a simple pulley, then locks it.",
        strengths: ["Gives you about twice the pulling power", "Easy to release"],
        weaknesses: ["Rubbing at the loop wears the rope", "Takes a few steps to learn"],
        whenToUse: "Tie down a load on a trailer or a roof rack.",
        diagram: solo(tr, 2, [
            ["Make a loop in the standing part (drawn here as a simple twist; use a slipped loop or an alpine butterfly).", 9],
            ["Take the end down and round the hook.", 15],
            ["Bring it up and through the loop. Pulling down now works like a pulley.", 20],
            ["Pull tight, then lock it with two half hitches (not shown).", end(tr)],
        ], [post("p", hookPts(), 26, "the hook")]),
    },
    {
        id: "cleat",
        name: "Cleat hitch",
        icon: "⛵",
        group: "Hitches",
        forWhat: "Ties a boat rope to a cleat on a dock or a deck.",
        strengths: ["Quick to tie and to release", "Holds well and does not jam"],
        weaknesses: ["Only works on a cleat", "Too many extra turns make it slow to release"],
        whenToUse: "Tie your boat to the cleat on the dock.",
        diagram: solo(cl, 1, [
            ["Lead the rope to the far horn and take a full turn round the base.", 11.5],
            ["Cross over the top and round under the other horn.", 18.5],
            ["Cross back over the top: a figure-eight.", 22.5],
            ["Finish with a locking hitch: flip a loop so the end lies under the last pass.", end(cl)],
        ], [post("p", cleatParts()[0], 30, "the cleat")]),
    },
    {
        id: "timber",
        name: "Timber hitch",
        icon: "🌲",
        group: "Hitches",
        forWhat: "Grips a log, a pole or a bundle so you can drag or lift it.",
        strengths: ["Easy to tie and falls apart when the pull stops", "Grips well on round things"],
        weaknesses: ["Only holds while there is a pull", "Add a half hitch further along to stop the log twisting"],
        whenToUse: "Drag a log, or start a lashing round a pole.",
        diagram: solo(tim, 3, [
            ["Pass the rope round the log.", 12.5],
            ["Take the end round the standing part.", 18.5],
            ["Twist the end round its own turn, three times.", end(tim)],
            ["Pull the standing part: the turn bites down on the twists.", end(tim)],
        ], [post("p", [[110, 20, 0], [110, 290, 0]], 56, "the log")]),
    },
    {
        id: "bow",
        name: "Shoelace bow",
        icon: "👟",
        group: "Everyday",
        forWhat: "A reef knot with both ends doubled into loops, so one pull undoes it.",
        strengths: ["Undoes with one tug on an end", "Sits straight across the shoe when tied the reef way"],
        weaknesses: ["Comes undone on its own if tied as a granny bow", "For more grip, wrap twice in the first half knot"],
        whenToUse: "Tie your shoes. If the bow twists to point along the shoe, it is a granny: tie the second half the other way.",
        diagram: duo(bowReef.a, bowReef.b, [0, 0], [
            ["Make a loop (a bunny ear) in the blue lace.", [end(bowReef.a), 0]],
            ["Wrap the red lace round the loop.", [end(bowReef.a), 10]],
            ["Push a bight of red through the gap to make the second ear.", [end(bowReef.a), end(bowReef.b)]],
            ["Pull both ears. A good bow sits straight across.", [end(bowReef.a), end(bowReef.b)]],
        ]),
    },
    {
        id: "bow-granny",
        name: "Granny bow",
        icon: "👟",
        group: "Everyday",
        mistakeOf: "bow",
        mistake: "The bow is built on a granny knot, so it twists along the shoe and comes undone. Wrap the second lace the other way round.",
        forWhat: "A shoelace bow built on a granny knot.",
        strengths: [],
        weaknesses: ["Twists and works loose"],
        whenToUse: "Never.",
        diagram: duo(bowGranny.a, bowGranny.b, [0, 0], [
            ["A loop in blue...", [end(bowGranny.a), 0]],
            ["...red wrapped the same way as the first half knot.", [end(bowGranny.a), end(bowGranny.b)]],
        ]),
    },
    {
        id: "slip",
        name: "Slip knot",
        icon: "🎈",
        group: "Everyday",
        forWhat: "An overhand knot with its last tuck made as a bight. Pull the end and it falls apart.",
        strengths: ["Undoes with one pull", "Quick"],
        weaknesses: ["Comes undone if the end is tugged by accident", "Not for a load"],
        whenToUse: "Tie off a bag or a balloon string that you will want to open quickly.",
        diagram: solo(slip, 2, [
            ["Make a loop in the rope.", 11],
            ["Fold the end into a bight and push the bight through the loop.", end(slip)],
            ["Tighten it. Pull the end to undo it.", end(slip)],
        ]),
    },
];

export const knotById = (id: string) => {
    const k = KNOTS.find((x) => x.id === id);
    if (!k) throw new Error(`unknown knot ${id}`);
    return k;
};
export const REAL_KNOTS = KNOTS.filter((k) => !k.mistakeOf);
export const GROUPS = ["Stoppers", "Loops", "Bends", "Hitches", "Everyday"] as const;
