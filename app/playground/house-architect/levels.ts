// House Architect: the worlds, the levels, and the rules that decide if a level is solved.
// Engineering numbers are SIMPLIFIED for learning. They are not for real construction.
import { OPPOSITE, overhangNotes, shadowDrop, ventOk, uValue, insulationNeededMm, noonAltitude, overhangAltitudes, type Layer, type OverhangSpec, type Side } from "./climate";
import { doorSweep, pickStock, rafterLengthM, ridgeRiseM, roomAreaM2, stairProblems, stairStats, sweepHitsRect, triangleLegs, triangleProblems, type Rect, type Swing, type Triangle } from "./geometry";
import { checkPlan, type Placement, type PlanSpec } from "./plan";
import { PLAN_BRIEFS } from "./plans";
import { LINTEL_BEARING, correctWalls, lintelMinMm, maxSpanMm, padSideM, sagMm, smallestPassing, widestSpacing, SAG_LIMIT, type Section, type WallPlan } from "./structure";

export type Opt = { id: string; label: string; icon: string; why: string };
export type Control = { key: string; label: string; min: number; max: number; step: number; unit: string; start: number };

export type TuneRule =
    | { t: "lintel"; open: number }
    | { t: "pitch"; halfSpan: number; maxRise: number; minPitch: number }
    | { t: "stairs"; floor: number; runAvail: number }
    | { t: "access" }
    | { t: "beamSpan"; b: number; h: number; w: number }
    | { t: "overhang"; spec: OverhangSpec }
    | { t: "insulation"; targetU: number; fixed: Layer[]; lambda: number }
    | { t: "stilt"; flood: number; freeboard: number; maxH: number };

export type Scene = "section" | "foundation" | "roof" | "pitch" | "beam" | "joist" | "door" | "compass" | "none";

export type DoorScene = { x0: number; wallY: number; width: number; room: { w: number; h: number }; furniture: (Rect & { name: string })[]; hallStuff: Rect & { name: string } };

type Base = { id: string; world: number; title: string; story: string; goal: string; hint: string; tip: string; simple?: boolean };

export type Spec =
    | { kind: "select"; scene: "section"; options: Opt[]; correct: string[] }
    | { kind: "choose"; scene: Scene; options: Opt[]; correct: string; diagrams?: boolean }
    | { kind: "order"; items: Opt[]; solution: string[]; start: string[]; ends: [string, string] }
    | { kind: "walls"; plan: WallPlan; want: "bearing" | "free" }
    | { kind: "tune"; rule: TuneRule; controls: Control[]; solution: Record<string, number> }
    | { kind: "calc"; scene: "scale" | "footing" | "sun"; prompt: string; unit: string; answer: number; lo: number; hi: number; facts: Record<string, number> }
    | { kind: "kitchen"; room: { w: number; h: number }; start: Triangle; solution: Triangle }
    | { kind: "plan"; briefId: string; spec: PlanSpec; solution: Placement }
    | { kind: "vent"; windFrom: Side; maxOpen: number }
    | { kind: "match"; rows: Opt[]; styles: Opt[]; answer: Record<string, string> };

export type Level = Base & Spec;

export const WORLDS = [
    { icon: "🦴", title: "Bones of a house", blurb: "Foundation, walls and the path the weight takes." },
    { icon: "🏠", title: "Roofs", blurb: "Shapes, slopes and the rafters that hold them." },
    { icon: "🏗", title: "Structure", blurb: "Beams, joists and what you can safely take out." },
    { icon: "📐", title: "Reading plans", blurb: "Scale, doors, stairs and the kitchen triangle." },
    { icon: "🧩", title: "Design a home", blurb: "Place the rooms to meet a family's brief." },
    { icon: "☀", title: "Sun and air", blurb: "Shade, breeze and warm walls." },
    { icon: "🧱", title: "Materials and styles", blurb: "What houses are made of and why they look the way they do." },
] as const;

const opt = (id: string, label: string, icon: string, why: string): Opt => ({ id, label, icon, why });

// ---------- shared data ----------
const PLAN_A: WallPlan = {
    w: 10,
    h: 7,
    joist: "x",
    walls: [
        { id: "N", x1: 0, y1: 0, x2: 10, y2: 0, exterior: true },
        { id: "E", x1: 10, y1: 0, x2: 10, y2: 7, exterior: true },
        { id: "S", x1: 10, y1: 7, x2: 0, y2: 7, exterior: true },
        { id: "W", x1: 0, y1: 7, x2: 0, y2: 0, exterior: true },
        { id: "A", x1: 4, y1: 0, x2: 4, y2: 7, exterior: false },
        { id: "B", x1: 4, y1: 3.5, x2: 10, y2: 3.5, exterior: false },
        { id: "C", x1: 0, y1: 4, x2: 4, y2: 4, exterior: false },
        { id: "D", x1: 7, y1: 3.5, x2: 7, y2: 7, exterior: false },
    ],
};
const PLAN_B: WallPlan = {
    w: 10,
    h: 7,
    joist: "y",
    walls: [
        { id: "N", x1: 0, y1: 0, x2: 10, y2: 0, exterior: true },
        { id: "E", x1: 10, y1: 0, x2: 10, y2: 7, exterior: true },
        { id: "S", x1: 10, y1: 7, x2: 0, y2: 7, exterior: true },
        { id: "W", x1: 0, y1: 7, x2: 0, y2: 0, exterior: true },
        { id: "P", x1: 3.5, y1: 0, x2: 3.5, y2: 7, exterior: false },
        { id: "Q", x1: 3.5, y1: 3, x2: 10, y2: 3, exterior: false },
        { id: "R", x1: 7, y1: 3, x2: 7, y2: 7, exterior: false },
        { id: "T", x1: 0, y1: 5, x2: 3.5, y2: 5, exterior: false },
    ],
};

export const BEAM_SECTIONS: Section[] = [190, 240, 290, 340].map((h) => ({ id: `90x${h}`, b: 90, h }));
export const BEAM_JOB = { spanMm: 3600, w: 8 }; // N/mm, an even load
export const JOIST_JOB = { spanMm: 4200, floorKnM2: 2.5, b: 45, h: 220, spacings: [300, 400, 600, 800] };
export const FOOTING_JOB = { load: 160, soil: 80 };
export const RAFTER_JOB = { halfSpan: 4, overhang: 0.6, pitch: 30, stock: [4.8, 5.4, 6.0, 6.6] };

export const DOOR_JOB: DoorScene = {
    x0: 100,
    wallY: 360,
    width: 80,
    room: { w: 300, h: 360 },
    furniture: [{ name: "wardrobe", x: 102, y: 275, w: 20, h: 20 }],
    hallStuff: { name: "coat cupboard", x: 100, y: 365, w: 80, h: 30 },
};
export const DOOR_SWINGS: Swing[] = ["LI", "RI", "LO", "RO"];
/** The swings that do not hit anything */
export const clearSwings = (d: DoorScene) => DOOR_SWINGS.filter((s) => ![...d.furniture, d.hallStuff].some((r) => sweepHitsRect(doorSweep(d.x0, d.wallY, d.width, s), r)));

const WALL_LAYERS: Layer[] = [
    { name: "Brick", mm: 102, lambda: 0.77 },
    { name: "Block", mm: 100, lambda: 0.51 },
    { name: "Plaster", mm: 13, lambda: 0.57 },
];
const INSUL_LAMBDA = 0.035;

const OVERHANG_N: OverhangSpec = { lat: 40, topGap: 0.3, winH: 1.5, winterShade: 0.3 };
const OVERHANG_S: OverhangSpec = { lat: -34, topGap: 0.3, winH: 1.2, winterShade: 0.3 };

// ---------- the levels ----------
export const LEVELS: Level[] = [
    // World 0: bones of a house
    {
        id: "parts",
        world: 0,
        title: "Find the parts",
        story: "This is a slice through a small house. Every house is built from a few simple parts. Let's learn their names by finding them.",
        goal: "Tap the rafter, the lintel and the foundation.",
        hint: "The rafter is a sloping beam in the roof. The lintel is a short beam over the window. The foundation is under the wall, in the ground.",
        tip: "Rafters carry the roof. A lintel (also called a header) carries the wall above a window or door. The foundation spreads the whole house's weight over the ground.",
        kind: "select",
        scene: "section",
        options: [
            opt("rafter", "Rafter", "📏", "A sloping beam that holds up the roof."),
            opt("lintel", "Lintel", "🧱", "A beam over a window or door opening."),
            opt("foundation", "Foundation", "🧱", "The base that spreads the weight over the ground."),
        ],
        correct: ["rafter", "lintel", "foundation"],
    },
    {
        id: "foundation",
        world: 0,
        title: "Choose a foundation",
        story: "A family builds in a cold region. The ground freezes 1.2 m deep each winter. They also want a cool store room and a workshop under the house.",
        goal: "Pick the foundation that fits.",
        hint: "In freezing ground the foundation must go below the frost line anyway. Which type turns that depth into a useful room?",
        tip: "A slab sits on the ground. A crawlspace is a low hollow under the floor. A basement is a full room below. Pads and posts are the cheapest and suit light buildings and slopes.",
        kind: "choose",
        scene: "foundation",
        diagrams: true,
        correct: "basement",
        options: [
            opt("slab", "Slab on ground", "▭", "A slab sits on the ground. Frost can lift it unless its edges go deep. It gives no extra room."),
            opt("crawl", "Crawlspace", "▁", "It is a low hollow under the floor, about 0.5 to 1 m. Good for pipes and air, but you cannot use it as a room."),
            opt("basement", "Basement", "▼", "Yes. The walls must go below the frost line anyway, so a full basement turns that depth into a room."),
            opt("pad", "Pads and posts", "┬", "Separate pads under posts are cheap and good for decks and slopes. They give no enclosed room."),
        ],
    },
    {
        id: "loadpath",
        world: 0,
        title: "The load path",
        story: "Rain, snow and the roof itself press down. That weight must travel in one unbroken path to the ground. If one link is missing, something cracks.",
        goal: "Put the links in order, from the top (where the load starts) to the bottom.",
        hint: "Start with whatever is on top of the house. End with the ground. Use the arrows to move each card up or down.",
        tip: "Load path: roof covering, rafters, walls, foundation, soil. Every opening interrupts the path, which is why it needs a lintel.",
        kind: "order",
        items: [opt("roof", "Roof covering and snow", "🌨", ""), opt("rafters", "Rafters", "📏", ""), opt("walls", "Walls", "🧱", ""), opt("found", "Foundation", "🏛", ""), opt("soil", "Soil", "🌍", "")],
        solution: ["roof", "rafters", "walls", "found", "soil"],
        start: ["found", "roof", "soil", "walls", "rafters"],
        ends: ["Top", "Bottom"],
    },
    {
        id: "bearing",
        world: 0,
        title: "Which walls carry load?",
        story: "Floor joists rest on walls. The grey lines show which way the joists run. The outside walls are always load-bearing. Now look at the inside walls.",
        goal: "Tap the inside walls that carry load. Simplified rule: a wall carries load when it crosses the joists.",
        hint: "Joists run left to right here. A wall that runs up and down crosses them, so the joists rest on it.",
        tip: "A load-bearing wall holds up joists or walls above. A partition only divides space. Joists rest on walls that run across them, not along them.",
        kind: "walls",
        plan: PLAN_A,
        want: "bearing",
    },
    {
        id: "lintel",
        world: 0,
        title: "Size a lintel",
        story: "You are cutting a 1200 mm opening for a window. The wall above it must be held up by a lintel (a beam over the opening).",
        goal: "Set the lintel length. It needs to rest on solid wall at each end: about 150 mm. Do not make it far too long.",
        hint: "Opening plus 150 mm on the left plus 150 mm on the right.",
        tip: "A lintel must rest on solid wall at both ends. About 150 mm each side is a common minimum for small openings. Simplified: real sizes depend on the load.",
        simple: true,
        kind: "tune",
        rule: { t: "lintel", open: 1200 },
        controls: [{ key: "len", label: "Lintel length", min: 1000, max: 2400, step: 50, unit: "mm", start: 1200 }],
        solution: { len: 1500 },
    },
    // World 1: roofs
    {
        id: "tie",
        world: 1,
        title: "Stop the roof pushing out",
        story: "Two rafters lean on each other at the top. At the bottom they push the walls outwards, like a tent pushing its pegs out.",
        goal: "Which part, just below the roof, ties the walls together and stops that outward push?",
        hint: "It runs across the house between the two top corners, at the level of the ceiling.",
        tip: "A ceiling joist (a tie) joins the feet of the rafters. In a truss, the bottom chord does the same job. Without a tie the walls would lean out.",
        kind: "choose",
        scene: "section",
        correct: "ceiling",
        options: [
            opt("ridge", "Ridge board", "▬", "The ridge board is at the very top. It lines up the rafters but does not tie the feet together."),
            opt("ceiling", "Ceiling joist (tie)", "═", "Yes. It runs across the house and holds the feet of the rafters from spreading."),
            opt("lintel", "Lintel", "▭", "A lintel carries the wall over an opening. It is not part of the roof."),
            opt("tile", "Roof tile", "🟧", "Tiles keep the rain out. They do not hold anything together."),
        ],
    },
    {
        id: "shape",
        world: 1,
        title: "Pick a roof shape",
        story: "A house on a hurricane coast. Strong winds hit it from every side, and the rain is heavy.",
        goal: "Choose the roof shape that handles wind from any direction best.",
        hint: "Which shape slopes on all four sides, so no big flat wall faces the wind?",
        tip: "Gable: simple, cheap, sheds rain, weak in hurricanes. Hip: four slopes, best in wind. Flat: modern, dry climates, needs good waterproofing. Shed: one slope, easy for solar panels. Mansard and gambrel: extra attic room.",
        kind: "choose",
        scene: "roof",
        diagrams: true,
        correct: "hip",
        options: [
            opt("gable", "Gable", "▲", "Cheap and drains well, but its tall flat end walls catch the wind and can be pushed in."),
            opt("hip", "Hip", "◭", "Yes. Four sloping sides brace each other and give the wind little to grab."),
            opt("flat", "Flat", "▬", "Flat roofs are fine in dry places, but water pools on them and wind can lift the edge."),
            opt("shed", "Shed", "◢", "One slope. The tall side faces the wind like a sail."),
            opt("mansard", "Mansard", "⌂", "Gives extra rooms, but the steep lower slopes act as big wind sails and cost more to build."),
            opt("gambrel", "Gambrel", "⌂", "A barn roof with a roomy attic. Its steep sides and flat ends are not good in strong wind."),
        ],
    },
    {
        id: "pitch",
        world: 1,
        title: "Set the roof pitch",
        story: "A snowy valley. Snow slides off roofs that are steep enough. The house is 10 m wide, so each rafter covers a 5 m run. The planning office says the ridge may rise no more than 3.4 m above the walls.",
        goal: "Set a pitch of at least 30° (so snow slides) but with a ridge rise of no more than 3.4 m.",
        hint: "Rise = run × tan(pitch). With a 5 m run and a 3.4 m limit, tan(pitch) can be at most 0.68.",
        tip: "The ridge rise equals half the span times tan(pitch). Steep roofs shed snow and rain but cost more and catch more wind. The 30° snow figure is simplified.",
        simple: true,
        kind: "tune",
        rule: { t: "pitch", halfSpan: 5, maxRise: 3.4, minPitch: 30 },
        controls: [{ key: "pitch", label: "Roof pitch", min: 10, max: 60, step: 1, unit: "°", start: 15 }],
        solution: { pitch: 32 },
    },
    {
        id: "rafter",
        world: 1,
        title: "Order the rafters",
        story: "The roof is a 30° gable. Each rafter runs along the slope from the ridge down past the wall, with a 0.6 m overhang. The house is 8 m wide, so each side has a 4 m run to the wall.",
        goal: "Pick the shortest timber that is long enough for one rafter.",
        hint: "Horizontal run = 4 m + 0.6 m. The rafter lies on a slope, so it is longer: divide by cos(30°).",
        tip: "Rafter length = horizontal run ÷ cos(pitch). Here 4.6 ÷ cos 30° = 5.31 m, so 5.4 m timber is the shortest that works.",
        simple: true,
        kind: "choose",
        scene: "pitch",
        correct: String(pickStock(RAFTER_JOB.stock, rafterLengthM(RAFTER_JOB.halfSpan, RAFTER_JOB.overhang, RAFTER_JOB.pitch))),
        options: RAFTER_JOB.stock.map((s) => opt(String(s), `${s.toFixed(1)} m`, "📏", s < 5.31 ? `${s.toFixed(1)} m is shorter than the 5.31 m you need.` : s === 5.4 ? "Yes. It is the shortest that is long enough." : `${s.toFixed(1)} m works but wastes timber. Pick the shortest that fits.`)),
    },
    // World 2: structure
    {
        id: "remove",
        world: 2,
        title: "Open up the room",
        story: "A family wants to knock out a wall to make a bigger living space. You must tell them which walls can go without any beam. Joists now run up and down, as the grey lines show.",
        goal: "Tap the inside walls that carry no load. They are safe to remove.",
        hint: "A wall that runs the same way as the joists, not across them, holds nothing up.",
        tip: "Removing a load-bearing wall needs a beam (and often posts) to carry what the wall carried. Never cut one without an engineer.",
        kind: "walls",
        plan: PLAN_B,
        want: "free",
    },
    {
        id: "beam",
        world: 2,
        title: "Pick a beam",
        story: "Now a load-bearing wall must go. The new beam spans 3.6 m. In this game the beam carries 8 kN per metre, and it must not sag more than span ÷ 360 (10 mm).",
        goal: "Choose the smallest timber beam that stays inside the sag limit.",
        hint: "Taller beams are far stiffer: doubling the depth makes the beam 8 times stiffer. Try the middle sizes.",
        tip: "Sag = 5wL⁴ ÷ (384 E I). Stiffness I = b×h³÷12, so depth matters most. Simplified: real beams are also checked for strength, shear and bearing.",
        simple: true,
        kind: "choose",
        scene: "beam",
        correct: smallestPassing(BEAM_SECTIONS, BEAM_JOB.w, BEAM_JOB.spanMm)?.id ?? "",
        options: BEAM_SECTIONS.map((s) => {
            const sag = sagMm(BEAM_JOB.w, BEAM_JOB.spanMm, s);
            const lim = BEAM_JOB.spanMm / SAG_LIMIT;
            const pass = sag <= lim;
            const small = smallestPassing(BEAM_SECTIONS, BEAM_JOB.w, BEAM_JOB.spanMm)?.id === s.id;
            return opt(s.id, `${s.b} × ${s.h} mm`, "🪵", pass ? (small ? `Yes. It sags ${sag.toFixed(1)} mm, inside the ${lim.toFixed(0)} mm limit, and it is the smallest that does.` : `It sags only ${sag.toFixed(1)} mm, but a smaller beam would also do.`) : `It would sag ${sag.toFixed(1)} mm. The limit is ${lim.toFixed(0)} mm. Too bendy.`);
        }),
    },
    {
        id: "span",
        world: 2,
        title: "How far can it reach?",
        story: "You have one 90 × 240 mm timber beam. It carries 5 kN per metre. You want it to span as far as it safely can, to save a post.",
        goal: "Set the span as long as possible while the sag stays within span ÷ 360. Be within 0.2 m of the limit.",
        hint: "Try values until the sag meter turns red, then step back.",
        tip: "Sag grows with the 4th power of span, while the allowed sag grows only with span. Longer spans quickly need much deeper beams.",
        simple: true,
        kind: "tune",
        rule: { t: "beamSpan", b: 90, h: 240, w: 5 },
        controls: [{ key: "span", label: "Beam span", min: 2, max: 6, step: 0.1, unit: "m", start: 2 }],
        solution: { span: 3.6 },
    },
    {
        id: "joists",
        world: 2,
        title: "Space the floor joists",
        story: "A 4.2 m wide room has 45 × 220 mm joists. The floor carries 2.5 kN per square metre. Each joist carries a strip of floor as wide as the gap between joists.",
        goal: "Pick the widest spacing where the joists still stay inside the sag limit (span ÷ 360).",
        hint: "Load on one joist = 2.5 kN/m² × spacing in metres. Wider spacing means more load per joist.",
        tip: "Joists are usually 300, 400 or 600 mm apart, which matches board sizes. Wider spacing saves timber but each joist works harder.",
        simple: true,
        kind: "choose",
        scene: "joist",
        correct: String(widestSpacing(JOIST_JOB.spacings, JOIST_JOB.floorKnM2, JOIST_JOB.spanMm, JOIST_JOB) ?? 0),
        options: JOIST_JOB.spacings.map((sp) => {
            const w = JOIST_JOB.floorKnM2 * (sp / 1000);
            const sag = sagMm(w, JOIST_JOB.spanMm, JOIST_JOB);
            const lim = JOIST_JOB.spanMm / SAG_LIMIT;
            const pass = sag <= lim;
            const best = widestSpacing(JOIST_JOB.spacings, JOIST_JOB.floorKnM2, JOIST_JOB.spanMm, JOIST_JOB) === sp;
            return opt(String(sp), `${sp} mm apart`, "📏", pass ? (best ? `Yes. Sag ${sag.toFixed(1)} mm, limit ${lim.toFixed(1)} mm. The widest that passes.` : `Sag ${sag.toFixed(1)} mm passes, but a wider spacing would also pass.`) : `Sag would be ${sag.toFixed(1)} mm, over the ${lim.toFixed(1)} mm limit.`);
        }),
    },
    {
        id: "footing",
        world: 2,
        title: "Size a pad footing",
        story: "A post carries 160 kN down to the ground. The soil can safely take 80 kN on each square metre (80 kPa). A square concrete pad spreads the load.",
        goal: "How long should each side of the square pad be, in metres?",
        hint: "Area = load ÷ soil strength. Then take the square root to get one side.",
        tip: "Footing area = load ÷ soil bearing strength. Soft soil needs a bigger pad. Real design uses soil tests and safety factors.",
        simple: true,
        kind: "calc",
        scene: "footing",
        prompt: "Side of the square pad",
        unit: "m",
        answer: padSideM(FOOTING_JOB.load, FOOTING_JOB.soil),
        lo: padSideM(FOOTING_JOB.load, FOOTING_JOB.soil) - 0.01,
        hi: padSideM(FOOTING_JOB.load, FOOTING_JOB.soil) + 0.2,
        facts: { load: FOOTING_JOB.load, soil: FOOTING_JOB.soil },
    },
    // World 3: reading plans
    {
        id: "scale",
        world: 3,
        title: "Read the scale",
        story: "A drawing at 1:50 means 1 mm on paper is 50 mm in real life. The living room on this plan is drawn 84 mm wide and 66 mm deep.",
        goal: "What is the floor area of the real room, in square metres?",
        hint: "Real width = 84 × 50 mm = 4.2 m. Do the same for the depth. Then multiply.",
        tip: "Scale 1:50 is common for house plans, 1:100 for whole floors, 1:200 for sites. Always check the scale before measuring.",
        kind: "calc",
        scene: "scale",
        prompt: "Floor area",
        unit: "m²",
        answer: roomAreaM2(84, 66, 50),
        lo: roomAreaM2(84, 66, 50) - 0.3,
        hi: roomAreaM2(84, 66, 50) + 0.3,
        facts: { w: 84, h: 66, denom: 50 },
    },
    {
        id: "door",
        world: 3,
        title: "Which way does the door swing?",
        story: "The plan shows a bedroom door. A wardrobe stands near the hinge side. Outside, a coat cupboard sits in the narrow hall. The grey arc shows the sweep of each option.",
        goal: "Tap the door swing that does not hit anything. Hinge side and swing direction both matter.",
        hint: "Try each of the four. The red ones hit something.",
        tip: "On plans, a thin arc shows the door swing. Doors should open against a wall, not into furniture, stairs or a narrow hall.",
        kind: "choose",
        scene: "door",
        correct: clearSwings(DOOR_JOB)[0] ?? "",
        options: [
            opt("LI", "Hinge left, opens in", "↖", "The door swings into the wardrobe."),
            opt("RI", "Hinge right, opens in", "↗", "Yes. It swings in and clears the wardrobe, against the free wall."),
            opt("LO", "Hinge left, opens out", "↙", "It swings into the coat cupboard in the hall."),
            opt("RO", "Hinge right, opens out", "↘", "It swings into the coat cupboard in the hall."),
        ],
    },
    {
        id: "stairs",
        world: 3,
        title: "Design a staircase",
        story: "The floor above is 2700 mm higher. You have 4000 mm of floor length for the stairs. Comfortable stairs follow the rule 2R + G between 600 and 650 mm. R is the riser (height of a step), G is the going (depth of a tread).",
        goal: "Choose the number of risers and the going so the stair is comfortable and fits.",
        hint: "Each riser = 2700 ÷ number of risers. Try about 15 risers, then solve G = 625 − 2R.",
        tip: "The stair rule 2R + G ≈ 600 to 650 mm matches a human stride. Risers of 150 to 200 mm and goings of 220 to 300 mm feel right. Simplified: real codes differ by country.",
        simple: true,
        kind: "tune",
        rule: { t: "stairs", floor: 2700, runAvail: 4000 },
        controls: [
            { key: "risers", label: "Number of risers", min: 10, max: 20, step: 1, unit: "", start: 10 },
            { key: "going", label: "Going (tread depth)", min: 180, max: 360, step: 5, unit: "mm", start: 250 },
        ],
        solution: { risers: 15, going: 260 },
    },
    {
        id: "access",
        world: 3,
        title: "Doors and corridors",
        story: "A wheelchair is about 700 mm wide. Your guest must roll through the front door and down the hall. Wide halls also waste space, so do not go too big.",
        goal: "Set a door at least 800 mm wide and a corridor 1000 to 1200 mm wide.",
        hint: "The door needs a little room each side of the 700 mm chair. The corridor needs enough width to pass, but not more than 1200 mm.",
        tip: "Doors of 800 to 900 mm and corridors of 1000 to 1200 mm are common. Turning a wheelchair around needs about 1500 mm of clear space. Simplified: check your local rules.",
        simple: true,
        kind: "tune",
        rule: { t: "access" },
        controls: [
            { key: "door", label: "Door width", min: 600, max: 1200, step: 50, unit: "mm", start: 700 },
            { key: "hall", label: "Corridor width", min: 600, max: 1500, step: 50, unit: "mm", start: 800 },
        ],
        solution: { door: 900, hall: 1100 },
    },
    {
        id: "triangle",
        world: 3,
        title: "The kitchen triangle",
        story: "A cook walks between the fridge, the sink and the cooker all day. Drag them to build a short, comfortable triangle.",
        goal: "Each leg between 1.2 m and 2.7 m, and the three legs together under 7.9 m.",
        hint: "Try a triangle with sides about 2 m each.",
        tip: "The work triangle is a classic guide. Too small and two cooks collide. Too big and the cook walks miles. Modern kitchens also use work zones.",
        kind: "kitchen",
        room: { w: 4.2, h: 3 },
        start: { fridge: { x: 0.3, y: 0.3 }, sink: { x: 3.9, y: 0.3 }, cooker: { x: 2.1, y: 2.8 } },
        solution: { fridge: { x: 0.5, y: 0.5 }, sink: { x: 2.5, y: 0.5 }, cooker: { x: 1.5, y: 2.5 } },
    },
    // World 4: design a home
    ...(["little", "family", "zones", "narrow"] as const).map((id, i): Level => {
        const b = PLAN_BRIEFS[id];
        const info = [
            { title: "A little home", story: "A single person wants a small home: living room, kitchen, bedroom and a bathroom. The street is on the top edge. The sun is on the bottom edge.", tip: "A good plan keeps the entrance hall central, so you reach every room without walking through another one. Rooms that need daylight go on the sunny side." },
            { title: "Family of five", story: "A family with three children needs a house with a main bedroom and two more bedrooms. Noise from the street should not wake the sleepers.", tip: "Put bedrooms away from the street, near the bathroom. Keep private rooms as dead ends, so nobody has to cross them to go elsewhere." },
            { title: "Quiet zones", story: "A couple works from home and cooks late. Group the rooms into zones: public (living, dining), service (kitchen, bath) and private (bedrooms). The noisy zone should not touch the sleeping zone.", tip: "Zoning means grouping rooms by use. Public rooms near the entrance, private rooms far away, and service rooms where the pipes can be shared." },
            { title: "Narrow city plot", story: "The plot is only 7 m wide and 10 m long. You still need two bedrooms. Bedroom 1 should catch the morning sun from the east (right).", tip: "On narrow plots, stack rooms front to back and use the side walls for light. Group wet rooms so they can share pipes." },
        ][i];
        return {
            id: `plan-${id}`,
            world: 4,
            title: info.title,
            story: info.story,
            goal: "Drag every room onto the plot to meet all the rules. The rules turn green when they pass.",
            hint: "Place the big rooms first (the living room), then the hall, then fit the small rooms around them.",
            tip: info.tip,
            kind: "plan",
            briefId: id,
            spec: b.spec,
            solution: b.solution,
        };
    }),
    // World 5: sun and air
    {
        id: "sun",
        world: 5,
        title: "How high is the sun?",
        story: "At noon the sun's height is 90° − |latitude − declination|. The declination is +23.44° at the June solstice and −23.44° at the December solstice. You are designing in London, at latitude 51.5° north.",
        goal: "How high is the noon sun above the horizon on 21 December, in degrees?",
        hint: "On 21 December the declination is −23.44°. Latitude − declination = 51.5 + 23.44.",
        tip: "London's winter sun peaks near 15°, but its summer sun reaches about 62°. The big difference is why overhangs and window placement matter.",
        kind: "calc",
        scene: "sun",
        prompt: "Sun height at noon",
        unit: "°",
        answer: noonAltitude(51.5, -23.44),
        lo: noonAltitude(51.5, -23.44) - 1.5,
        hi: noonAltitude(51.5, -23.44) + 1.5,
        facts: { lat: 51.5, decl: -23.44 },
    },
    {
        id: "overhang-n",
        world: 5,
        title: "Shade for summer",
        story: "A south-facing window at latitude 40° N. It is 1.5 m tall, and the top of it sits 0.3 m below the overhang. You want the whole window shaded at summer noon, but sunlit in winter (the top 0.3 m of glass may be shaded).",
        goal: "Set the overhang depth: deep enough for summer, short enough for winter.",
        hint: "The shadow of the tip falls depth × tan(sun height) below the overhang. Summer sun is high (73°), winter sun is low (27°).",
        tip: "Depth ≥ (gap + window height) ÷ tan(summer sun) and ≤ (gap + allowed winter shade) ÷ tan(winter sun). A fixed overhang works because the sun's path moves with the seasons.",
        simple: true,
        kind: "tune",
        rule: { t: "overhang", spec: OVERHANG_N },
        controls: [{ key: "depth", label: "Overhang depth", min: 0, max: 2, step: 0.05, unit: "m", start: 0.2 }],
        solution: { depth: 0.8 },
    },
    {
        id: "overhang-s",
        world: 5,
        title: "Shade down under",
        story: "Now in Sydney, at latitude 34° S. The sun is in the north at noon, and summer is in December. The north-facing window is 1.2 m tall and 0.3 m below the overhang. The top 0.3 m of glass may be shaded in winter.",
        goal: "Set the overhang depth so the window is shaded in summer and sunny in winter.",
        hint: "Check the summer sun height: 90 − |−34 − (−23.44)| = 79.4°. Winter sun: 32.6°.",
        tip: "In the southern hemisphere, the sun is in the north, and the seasons are reversed. The same maths works with the sign of latitude.",
        simple: true,
        kind: "tune",
        rule: { t: "overhang", spec: OVERHANG_S },
        controls: [{ key: "depth", label: "Overhang depth", min: 0, max: 2, step: 0.05, unit: "m", start: 1.5 }],
        solution: { depth: 0.5 },
    },
    {
        id: "orient",
        world: 5,
        title: "Face the sun",
        story: "You are building in Sydney, in the southern hemisphere. The living room should get warm winter sun, so the big windows should face the sun's side of the sky.",
        goal: "Which side of the house should get the big windows?",
        hint: "In the southern hemisphere the sun crosses the sky in the north.",
        tip: "Big glass faces the equator: south in the north hemisphere, north in the south. East gives morning sun and west gives hot afternoon sun that is hard to shade.",
        kind: "choose",
        scene: "compass",
        correct: "N",
        options: [
            opt("N", "North", "⬆", "Yes. In the south the sun is to the north all day, so winter sun floods in and summer sun can be shaded."),
            opt("E", "East", "➡", "East windows get low morning sun only. Good for bedrooms, not for steady warmth."),
            opt("S", "South", "⬇", "In Sydney, south-facing windows get almost no direct sun."),
            opt("W", "West", "⬅", "West windows get low, hot afternoon sun that is hard to shade."),
        ],
    },
    {
        id: "vent",
        world: 5,
        title: "Make a breeze",
        story: "The wind blows from the west. You can afford only two windows. Open the right windows so air flows straight through the house and cools it down.",
        goal: "Tap walls to open or close a window. Open one on the windward side and one on the opposite side. No more than two open.",
        hint: "Air needs a way in and a way out. Pick the wall facing the wind, and the wall directly across.",
        tip: "Cross ventilation: air enters on the windward side and leaves on the opposite side. Two openings on the same wall do very little.",
        kind: "vent",
        windFrom: "W",
        maxOpen: 2,
    },
    {
        id: "insulation",
        world: 5,
        title: "Warm walls",
        story: "A cavity wall: brick, an insulation layer, block and plaster. The target is a U-value of 0.25 W/m²K or lower. Smaller U means less heat escapes.",
        goal: "Set the insulation thickness to hit the target. Do not overspend by more than 40 mm.",
        hint: "Total resistance must be at least 1 ÷ 0.25 = 4 m²K/W. Insulation resistance = thickness ÷ 0.035.",
        tip: "U = 1 ÷ (sum of thickness ÷ conductivity + surface films). Thick insulation helps, but with diminishing returns. Simplified: real walls have thermal bridges.",
        simple: true,
        kind: "tune",
        rule: { t: "insulation", targetU: 0.25, fixed: WALL_LAYERS, lambda: INSUL_LAMBDA },
        controls: [{ key: "mm", label: "Insulation thickness", min: 0, max: 250, step: 5, unit: "mm", start: 0 }],
        solution: { mm: 130 },
    },
    // World 6: materials and styles
    {
        id: "quake",
        world: 6,
        title: "Walls for an earthquake zone",
        story: "A town sits on a fault line. Earthquake force grows with the weight of the building, and stiff, brittle walls crack. The builder also wants a quick build.",
        goal: "Choose the wall material that fits best.",
        hint: "Which material is light and bends a little without breaking?",
        tip: "Timber frames are light and flexible, so they suffer less in earthquakes. Unreinforced brick and rammed earth are heavy and brittle. Steel and reinforced concrete can also work when well designed.",
        kind: "choose",
        scene: "none",
        correct: "timber",
        options: [
            opt("timber", "Timber frame", "🪵", "Yes. It is light, so the quake force is smaller, and it bends without snapping. It also goes up fast."),
            opt("brick", "Plain brick", "🧱", "Plain brick is heavy and brittle. Walls tend to crack and fall in quakes."),
            opt("earth", "Rammed earth", "🟫", "Thick and heavy, and it cracks. Superb for heat, risky for quakes unless reinforced."),
            opt("concrete", "Unreinforced concrete", "⬜", "Heavy and brittle without steel bars. Reinforced concrete is a different thing."),
        ],
    },
    {
        id: "mass",
        world: 6,
        title: "Walls for a desert",
        story: "A village in the desert. Days reach 40°C and nights drop to 10°C. Clay soil is free on the spot. Walls that store heat can smooth that swing.",
        goal: "Choose the wall material that suits the climate and the budget.",
        hint: "Thermal mass means heavy walls that soak up heat by day and release it at night. What is heavy, free and local?",
        tip: "Thermal mass evens out day and night swings. It works best where nights are cool and days are hot. In cold, damp climates, insulation matters more.",
        kind: "choose",
        scene: "none",
        correct: "earth",
        options: [
            opt("earth", "Rammed earth", "🟫", "Yes. Thick earth walls soak up the day heat and release it at night. The soil is free."),
            opt("timber", "Thin timber frame", "🪵", "Light walls heat up and cool down fast. The inside would swing with the weather."),
            opt("steel", "Steel sheet", "🔩", "Steel sheet gets very hot in the sun and cold at night. Poor for comfort."),
            opt("glass", "Glass walls", "🪟", "Glass lets the sun in all day. The house would roast."),
        ],
    },
    {
        id: "styles",
        world: 6,
        title: "Houses around the world",
        story: "Climate shapes the house. Match each place with the style that grew up there.",
        goal: "Tap a style for each climate. Every style is used once.",
        hint: "Think about what each climate throws at a house: flood, snow, dry heat or typhoon rain.",
        tip: "Stilt houses lift living floors above floods and let air flow. Nordic houses are steep, tight and well insulated. Courtyard houses give shade and cool air in dry heat. A Japanese minka has deep eaves for rain and a flexible timber frame for quakes.",
        kind: "match",
        rows: [
            opt("delta", "Hot river delta that floods every year", "🌊", "Stilts lift the floor above the flood and let the breeze cool the house."),
            opt("snow", "Long, snowy winters", "❄", "A steep roof sheds snow, and thick insulation keeps the warmth in."),
            opt("dry", "Hot, dry summers with a strong sun", "☀", "Thick walls and a shaded courtyard keep the house cool."),
            opt("typhoon", "Wet, humid summers with typhoons and earthquakes", "🌀", "Deep eaves shed the rain, and the flexible timber frame survives quakes."),
        ],
        styles: [opt("stilt", "Tropical stilt house", "🛖", ""), opt("nordic", "Nordic timber house", "🏔", ""), opt("courtyard", "Mediterranean courtyard house", "🏛", ""), opt("minka", "Japanese minka", "🏯", "")],
        answer: { delta: "stilt", snow: "nordic", dry: "courtyard", typhoon: "minka" },
    },
    {
        id: "stilts",
        world: 6,
        title: "How high on stilts?",
        story: "The river floods up to 1.8 m above the ground. Add 0.5 m of freeboard (a safety margin) so the floor stays dry. Stairs and posts cost money, so you do not want it above 2.8 m.",
        goal: "Set the floor height so the flood stays under the floor with the safety margin, but no higher than 2.8 m.",
        hint: "Minimum = flood level + freeboard.",
        tip: "Stilt houses sit above floods, damp ground and insects, and let the breeze pass beneath. Freeboard is the safety margin above the highest expected flood.",
        simple: true,
        kind: "tune",
        rule: { t: "stilt", flood: 1.8, freeboard: 0.5, maxH: 2.8 },
        controls: [{ key: "h", label: "Floor height above ground", min: 0, max: 4, step: 0.1, unit: "m", start: 1 }],
        solution: { h: 2.4 },
    },
    {
        id: "build-order",
        world: 6,
        title: "Build it in order",
        story: "Now you know the parts. Building a house follows a strict order, and each step rests on the one before.",
        goal: "Put the building steps in the right order, from first to last.",
        hint: "You cannot fit windows before the walls exist. The roof needs the frame under it.",
        tip: "Site, foundation, frame, roof, services, finishes. Getting the roof on early keeps the rain off while the inside is finished.",
        kind: "order",
        items: [opt("site", "Survey and clear the site", "📏", ""), opt("found", "Pour the foundation", "🏛", ""), opt("frame", "Raise floor and walls", "🧱", ""), opt("roof", "Build the roof", "🏠", ""), opt("services", "Run wires and pipes", "🔌", ""), opt("finish", "Plaster, paint and floors", "🎨", "")],
        solution: ["site", "found", "frame", "roof", "services", "finish"],
        start: ["roof", "finish", "site", "frame", "services", "found"],
        ends: ["First", "Last"],
    },
];

// ---------- answers ----------
export type Ans = {
    sel: string[];
    one: string | null;
    order: string[];
    num: Record<string, number>;
    text: string;
    tri: Triangle;
    pos: Placement;
    map: Record<string, string>;
};

export function startAns(l: Level): Ans {
    const a: Ans = { sel: [], one: null, order: [], num: {}, text: "", tri: { fridge: { x: 0, y: 0 }, sink: { x: 0, y: 0 }, cooker: { x: 0, y: 0 } }, pos: {}, map: {} };
    if (l.kind === "order") a.order = [...l.start];
    if (l.kind === "tune") for (const c of l.controls) a.num[c.key] = c.start;
    if (l.kind === "kitchen") a.tri = { fridge: { ...l.start.fridge }, sink: { ...l.start.sink }, cooker: { ...l.start.cooker } };
    return a;
}

export function solutionAns(l: Level): Ans {
    const a = startAns(l);
    if (l.kind === "select") a.sel = [...l.correct];
    else if (l.kind === "choose") a.one = l.correct;
    else if (l.kind === "order") a.order = [...l.solution];
    else if (l.kind === "walls") a.sel = correctWalls(l.plan, l.want);
    else if (l.kind === "tune") a.num = { ...l.solution };
    else if (l.kind === "calc") a.text = String(l.answer);
    else if (l.kind === "kitchen") a.tri = l.solution;
    else if (l.kind === "plan") a.pos = l.solution;
    else if (l.kind === "vent") a.sel = [l.windFrom, OPPOSITE[l.windFrom]];
    else if (l.kind === "match") a.map = { ...l.answer };
    return a;
}

// ---------- checking ----------
export type Result = { ok: boolean; notes: string[]; readouts: { label: string; value: string; good?: boolean }[] };

const sameSet = (a: string[], b: string[]) => a.length === b.length && a.every((x) => b.includes(x));

export function tuneResult(rule: TuneRule, v: Record<string, number>): Result {
    const notes: string[] = [];
    const readouts: Result["readouts"] = [];
    if (rule.t === "lintel") {
        const len = v.len;
        const each = (len - rule.open) / 2;
        readouts.push({ label: "Rests on the wall each side", value: `${Math.round(each)} mm`, good: each >= LINTEL_BEARING });
        if (len < lintelMinMm(rule.open)) notes.push(`It only rests ${Math.round(each)} mm on each side. It needs at least ${LINTEL_BEARING} mm, so the wall above could crush the ends.`);
        if (len > lintelMinMm(rule.open) + 200) notes.push("This lintel is far longer than needed. Do not waste material.");
    } else if (rule.t === "pitch") {
        const rise = ridgeRiseM(rule.halfSpan, v.pitch);
        readouts.push({ label: "Ridge rise", value: `${rise.toFixed(2)} m`, good: rise <= rule.maxRise }, { label: "Snow", value: v.pitch >= rule.minPitch ? "slides off" : "piles up", good: v.pitch >= rule.minPitch });
        if (v.pitch < rule.minPitch) notes.push(`At ${v.pitch}° snow tends to stay on the roof. Go steeper (at least ${rule.minPitch}°).`);
        if (rise > rule.maxRise) notes.push(`The ridge would rise ${rise.toFixed(2)} m. The limit is ${rule.maxRise} m. Go less steep.`);
    } else if (rule.t === "stairs") {
        const s = stairStats(rule.floor, v.risers, v.going);
        const problems = stairProblems(rule.floor, v.risers, v.going, rule.runAvail);
        readouts.push({ label: "Riser R", value: `${s.riser.toFixed(0)} mm` }, { label: "2R + G", value: `${s.rule.toFixed(0)} mm`, good: s.rule >= 600 && s.rule <= 650 }, { label: "Floor length needed", value: `${(s.run / 1000).toFixed(2)} m`, good: s.run <= rule.runAvail });
        notes.push(...problems);
    } else if (rule.t === "access") {
        readouts.push({ label: "Door", value: `${v.door} mm`, good: v.door >= 800 }, { label: "Corridor", value: `${v.hall} mm`, good: v.hall >= 1000 && v.hall <= 1200 });
        if (v.door < 800) notes.push(`A ${v.door} mm door is too tight for a 700 mm wheelchair. Make it at least 800 mm.`);
        if (v.hall < 1000) notes.push(`A ${v.hall} mm corridor is too narrow. Make it at least 1000 mm.`);
        if (v.hall > 1200) notes.push(`A ${v.hall} mm corridor wastes floor space. Keep it to 1200 mm or less.`);
    } else if (rule.t === "beamSpan") {
        const L = v.span * 1000;
        const sag = sagMm(rule.w, L, rule);
        const max = maxSpanMm(rule.w, rule);
        readouts.push({ label: "Sag", value: `${sag.toFixed(1)} mm`, good: sag <= L / SAG_LIMIT }, { label: "Allowed", value: `${(L / SAG_LIMIT).toFixed(1)} mm` });
        if (sag > L / SAG_LIMIT) notes.push(`The beam would sag ${sag.toFixed(1)} mm. Only ${(L / SAG_LIMIT).toFixed(1)} mm is allowed. Shorten the span.`);
        else if (L < max - 200) notes.push("It is safe, but you can reach further. Make the span longer.");
    } else if (rule.t === "overhang") {
        const a = overhangAltitudes(rule.spec);
        readouts.push({ label: "Summer noon sun", value: `${a.summer.toFixed(0)}°` }, { label: "Winter noon sun", value: `${a.winter.toFixed(0)}°` }, { label: "Shadow, summer", value: `${shadowDrop(v.depth, a.summer).toFixed(2)} m`, good: shadowDrop(v.depth, a.summer) >= rule.spec.topGap + rule.spec.winH }, { label: "Shadow, winter", value: `${shadowDrop(v.depth, a.winter).toFixed(2)} m`, good: shadowDrop(v.depth, a.winter) <= rule.spec.topGap + rule.spec.winterShade });
        notes.push(...overhangNotes(rule.spec, v.depth));
    } else if (rule.t === "insulation") {
        const layers = [...rule.fixed, { name: "Insulation", mm: v.mm, lambda: rule.lambda }];
        const u = uValue(layers);
        const need = insulationNeededMm(rule.targetU, rule.fixed, rule.lambda);
        readouts.push({ label: "U-value", value: `${u.toFixed(2)} W/m²K`, good: u <= rule.targetU }, { label: "Target", value: `${rule.targetU.toFixed(2)} W/m²K or less` });
        if (u > rule.targetU) notes.push(`U = ${u.toFixed(2)}. Too much heat escapes. Add more insulation.`);
        else if (v.mm > need + 40) notes.push("It passes, but it is much thicker than needed. Trim it.");
    } else if (rule.t === "stilt") {
        const min = rule.flood + rule.freeboard;
        readouts.push({ label: "Needed at least", value: `${min.toFixed(1)} m` });
        if (v.h < min - 1e-9) notes.push(`A floor at ${v.h.toFixed(1)} m would flood. It needs to be at least ${min.toFixed(1)} m.`);
        if (v.h > rule.maxH + 1e-9) notes.push(`${v.h.toFixed(1)} m is more than the ${rule.maxH} m budget.`);
    }
    return { ok: notes.length === 0, notes, readouts };
}

export const parseNumber = (s: string) => {
    const t = s.trim().replace(",", ".");
    return t !== "" && /^-?\d*\.?\d+$/.test(t) ? Number(t) : NaN;
};

export function evaluate(l: Level, a: Ans): Result {
    const none: Result["readouts"] = [];
    switch (l.kind) {
        case "select": {
            const missing = l.correct.filter((c) => !a.sel.includes(c)).length;
            const extra = a.sel.filter((c) => !l.correct.includes(c)).length;
            const ok = missing === 0 && extra === 0;
            return { ok, notes: ok ? [] : [a.sel.length === 0 ? "Tap the parts on the drawing first." : `${missing} still to find, ${extra} wrong.`], readouts: none };
        }
        case "choose": {
            if (a.one === null) return { ok: false, notes: ["Pick an answer first."], readouts: none };
            const o = l.options.find((x) => x.id === a.one);
            return { ok: a.one === l.correct, notes: a.one === l.correct ? [] : [o?.why ?? "Not quite."], readouts: none };
        }
        case "order": {
            const right = a.order.filter((id, i) => id === l.solution[i]).length;
            const ok = right === l.solution.length;
            return { ok, notes: ok ? [] : [`${right} of ${l.solution.length} are in the right place.`], readouts: none };
        }
        case "walls": {
            const want = correctWalls(l.plan, l.want);
            const ok = sameSet(a.sel, want);
            const miss = want.filter((w) => !a.sel.includes(w)).length;
            const extra = a.sel.filter((w) => !want.includes(w)).length;
            return { ok, notes: ok ? [] : [a.sel.length === 0 ? "Tap some walls first." : `${miss} wall${miss === 1 ? "" : "s"} missing and ${extra} wrong.`], readouts: none };
        }
        case "tune":
            return tuneResult(l.rule, a.num);
        case "calc": {
            const n = parseNumber(a.text);
            if (Number.isNaN(n)) return { ok: false, notes: ["Type a number first."], readouts: none };
            const ok = n >= l.lo && n <= l.hi;
            return { ok, notes: ok ? [] : [n > l.hi ? "That is too big. Check your units and steps." : "That is too small. Check your units and steps."], readouts: none };
        }
        case "kitchen": {
            const notes = triangleProblems(a.tri, l.room);
            const legs = triangleLegs(a.tri);
            return { ok: notes.length === 0, notes, readouts: [{ label: "Sum of legs", value: `${legs.sum.toFixed(1)} m`, good: legs.sum <= 7.9 && legs.sum >= 4 }] };
        }
        case "plan": {
            const r = checkPlan(l.spec, a.pos);
            return { ok: r.ok, notes: [...r.problems, ...r.rules.filter((x) => !x.ok).map((x) => x.text)], readouts: [{ label: "Rules passed", value: `${r.passed} of ${l.spec.rules.length}`, good: r.ok }] };
        }
        case "vent": {
            const open = a.sel as Side[];
            const ok = ventOk(open, l.windFrom, l.maxOpen);
            const notes: string[] = [];
            if (!ok) {
                if (open.length === 0) notes.push("No window is open yet.");
                else if (!open.includes(l.windFrom)) notes.push("Nothing is open on the side the wind comes from, so no air gets in.");
                else if (!open.includes(OPPOSITE[l.windFrom])) notes.push("Air gets in but has no way out on the far side.");
                if (open.length > l.maxOpen) notes.push(`You can only afford ${l.maxOpen} windows.`);
            }
            return { ok, notes, readouts: none };
        }
        case "match": {
            const right = l.rows.filter((r) => a.map[r.id] === l.answer[r.id]).length;
            const ok = right === l.rows.length;
            return { ok, notes: ok ? [] : [`${right} of ${l.rows.length} match.`], readouts: none };
        }
    }
}

export const solved = (l: Level, a: Ans) => evaluate(l, a).ok;

/** Stars from the number of wrong checks */
export const starsFor = (wrongTries: number) => (wrongTries <= 1 ? 3 : wrongTries <= 3 ? 2 : 1);
