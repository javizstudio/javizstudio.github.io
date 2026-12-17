// Missions for Tsanim Captain: learn the tsanim animation engine by writing real scenes.
// The code runs in the engine (see public/tsanim-game/host.js). A mission is done when every rule on its checklist
// is true for the facts about the finished scene. `solution` is used by the tests and by "write it for me".

import type { SimMission } from "../components/sim";
import { cx, cy, endMob, endMobs, height, isColor, near, mobAt, some, width, type Facts, type Rule } from "./facts";

export const WORLDS = [
    { icon: "🎬", title: "First scenes", summary: "scene, play and create. Shapes with options, positions, and what runs together." },
    { icon: "🎞", title: "Animations", summary: "transform, shift, rotate and scale in one play, run time and rate, fade and indicate." },
    { icon: "📍", title: "Placing things", summary: "nextTo, toCorner, arrange and group, and your own shapes from points." },
    { icon: "🔤", title: "Text & maths", summary: "write, text options, tex formulas, colours and the background." },
    { icon: "🚀", title: "Motion & 3D", summary: "Trackers and always, labels that follow, graphs and a 3D camera." },
] as const;

export const RANKS = [
    { from: 0, icon: "🌱", title: "Newcomer" },
    { from: 4, icon: "🎞", title: "Animator" },
    { from: 8, icon: "🎬", title: "Director" },
    { from: 12, icon: "🎨", title: "Designer" },
    { from: 16, icon: "🚀", title: "Engineer" },
] as const;

export function rankFor(completed: number, total: number) {
    if (completed >= total) return { icon: "🏅", title: "Tsanim Hero" };
    return [...RANKS].reverse().find((r) => completed >= r.from)!;
}

export type Mission = SimMission & {
    hint: string;
    starter: string;
    rules: Rule[];
    solution: string;
};

const rule = (label: string, test: (f: Facts) => boolean): Rule => ({ label, test });
/** The mobject exists when the scene ends and the check passes */
const onEnd = (id: string, ok: (m: NonNullable<ReturnType<typeof endMob>>, f: Facts) => boolean) => (f: Facts) => {
    const m = endMob(f, id);
    return !!m && ok(m, f);
};

const basics: Mission[] = [
    // ---------- World 1: First scenes ----------
    {
        id: "first-circle",
        world: 0,
        icon: "⭕",
        title: "Your first circle",
        story: "A tsanim animation is a scene: a list of steps that run one after another. play(...) runs an animation, and create(id, shape) draws a shape and gives it a name (an id).",
        goal: 'Finish the scene: draw a circle with the id "c" using create inside play.',
        hint: 'play(create("c", circle())),',
        learned: "scene(...steps) is the whole animation. play(create(id, shape)) draws a shape and names it so later steps can find it.",
        quiz: { question: 'What is "c" in create("c", circle())?', options: ["The id (name) of the shape", "The colour of the circle", "The size of the circle"], answer: 0 },
        starter: `scene(\n  // play(create("c", ...)),\n  wait(1)\n)`,
        rules: [
            rule('A circle with the id "c" is on screen', onEnd("c", (m) => m.kind === "curve")),
            rule("It is drawn gradually (that is what create does)", (f) => some(f, (mobs) => !!mobs.c && mobs.c.draw > 0.05 && mobs.c.draw < 0.95)),
        ],
        solution: `scene(\n  play(create("c", circle())),\n  wait(1)\n)`,
    },
    {
        id: "options",
        world: 0,
        icon: "🎨",
        title: "Shape options",
        story: "Every shape takes an options object in curly braces: circle({ radius: 2, color: \"blue\" }). Colours are names like \"red\" or \"teal\", or hex like \"#58C4DD\".",
        goal: "Make the circle's radius 2, its outline blue, its fill yellow, and the fill half see-through (fillOpacity 0.5).",
        hint: 'circle({ radius: 2, color: "blue", fill: "yellow", fillOpacity: 0.5 })',
        learned: "Options go in an object: radius, color (outline), fill and fillOpacity (0 is see-through, 1 is solid).",
        quiz: { question: "What does fillOpacity: 0 mean?", options: ["Only the outline shows, no fill", "The fill is solid", "The circle has no size"], answer: 0 },
        starter: `scene(\n  play(create("c", circle())),\n  wait(1)\n)`,
        rules: [
            rule("The circle is 4 wide (radius 2)", onEnd("c", (m) => near(width(m), 4, 0.1))),
            rule("The outline is blue", onEnd("c", (m, f) => isColor(f, m.stroke, "blue"))),
            rule("The fill is yellow", onEnd("c", (m, f) => isColor(f, m.fill, "yellow"))),
            rule("The fill is half see-through", onEnd("c", (m) => near(m.fillOpacity, 0.5, 0.05))),
        ],
        solution: `scene(\n  play(create("c", circle({ radius: 2, color: "blue", fill: "yellow", fillOpacity: 0.5 }))),\n  wait(1)\n)`,
    },
    {
        id: "at",
        world: 0,
        icon: "📌",
        title: "Where things go",
        story: "The middle of the screen is [0, 0]. x grows to the right and y grows up. Give a shape an at option to put its middle at a point. The screen is about 14 wide and 8 high.",
        goal: "Place the circle at [-3, 0], the square at [0, 0] and the star at [3, 0] with the at option.",
        hint: 'circle({ at: [-3, 0] }), square({ at: [0, 0] }), star({ at: [3, 0] })',
        learned: "at: [x, y] puts the middle of a shape at that point. add(id, shape) shows a shape at once, without animating.",
        quiz: { question: "Where is [2, 1] on the screen?", options: ["Right and up from the middle", "Left and down from the middle", "At the very top"], answer: 0 },
        starter: `scene(\n  add("c", circle()),\n  add("s", square()),\n  add("t", star()),\n  wait(1)\n)`,
        rules: [
            rule("The circle is at x = -3", onEnd("c", (m) => near(cx(m), -3, 0.1) && near(cy(m), 0, 0.2))),
            rule("The square is in the middle", onEnd("s", (m) => near(cx(m), 0, 0.1) && near(cy(m), 0, 0.2))),
            rule("The star is at x = 3", onEnd("t", (m) => near(cx(m), 3, 0.1) && near(cy(m), 0, 0.4))),
        ],
        solution: `scene(\n  add("c", circle({ at: [-3, 0] })),\n  add("s", square({ at: [0, 0] })),\n  add("t", star({ at: [3, 0] })),\n  wait(1)\n)`,
    },
    {
        id: "together",
        world: 0,
        icon: "🤝",
        title: "Together or one by one",
        story: "Separate play() calls run one after another. Animations inside ONE play() run at the same time. This scene takes 4 seconds because every animation waits its turn.",
        goal: "Make it take 2 seconds: create both shapes together in one play, then fade both out together in a second play.",
        hint: 'play(create("c", ...), create("s", ...)), then play(fadeOut("c"), fadeOut("s"))',
        learned: "play(a, b) runs a and b at the same time. Each play() takes about one second by default.",
        quiz: { question: "How long does scene(play(a), play(b)) take, if a and b are 1 second each?", options: ["2 seconds", "1 second", "0.5 seconds"], answer: 0 },
        starter: `scene(\n  play(create("c", circle({ at: [-2, 0] }))),\n  play(create("s", square({ at: [2, 0] }))),\n  play(fadeOut("c")),\n  play(fadeOut("s"))\n)`,
        rules: [
            rule("The whole scene takes 2 seconds", (f) => near(f.duration, 2, 0.1)),
            rule("The circle and the square are drawn at the same time", (f) => some(f, (m) => !!m.c && !!m.s && m.c.draw > 0.05 && m.c.draw < 0.95 && m.s.draw > 0.05 && m.s.draw < 0.95)),
            rule("Both are gone at the end", (f) => !endMobs(f).c && !endMobs(f).s),
        ],
        solution: `scene(\n  play(create("c", circle({ at: [-2, 0] })), create("s", square({ at: [2, 0] }))),\n  play(fadeOut("c"), fadeOut("s"))\n)`,
    },

    // ---------- World 2: Animations ----------
    {
        id: "transform",
        world: 1,
        icon: "🦋",
        title: "Transform",
        story: "transform(id, newShape) morphs a shape on screen into another one. The id stays the same: it is still \"c\", it just looks different now.",
        goal: 'Morph the blue circle "c" into a green square with side 3.',
        hint: 'play(transform("c", square({ side: 3, color: "green" })))',
        learned: "transform(id, shape) turns the shape into the new one (shape, colour, size, place) and keeps the id.",
        quiz: { question: "After transform(\"c\", square()), what is the id of the square?", options: ['"c" (it keeps the id)', '"square"', "It has no id"], answer: 0 },
        starter: `scene(\n  add("c", circle({ color: "blue" })),\n  wait(1)\n)`,
        rules: [
            rule('There is still a shape with the id "c"', onEnd("c", () => true)),
            rule("It is 3 wide and 3 high (a square with side 3)", onEnd("c", (m) => near(width(m), 3, 0.1) && near(height(m), 3, 0.1))),
            rule("It is green", onEnd("c", (m, f) => isColor(f, m.stroke, "green"))),
        ],
        solution: `scene(\n  add("c", circle({ color: "blue" })),\n  play(transform("c", square({ side: 3, color: "green" }))),\n  wait(1)\n)`,
    },
    {
        id: "one-play",
        world: 1,
        icon: "🌀",
        title: "Move, turn, grow",
        story: "shift(id, [dx, dy]) slides by an amount, rotate(id, angle) turns (angles are in radians: pi is a half turn, pi / 2 a quarter turn) and scale(id, k) resizes. Put several in ONE play and they happen together.",
        goal: 'In a single play: shift "s" right by 3, rotate it a quarter turn (pi / 2) and scale it to 2.',
        hint: 'play(shift("s", [3, 0]), rotate("s", pi / 2), scale("s", 2))',
        learned: "shift, rotate and scale are animations. Angles are in radians, and pi / 2 is a quarter turn.",
        quiz: { question: "How many radians is a half turn?", options: ["pi", "180", "2"], answer: 0 },
        starter: `scene(\n  add("s", square()),\n  wait(1)\n)`,
        rules: [
            rule("It moved right by 3", onEnd("s", (m) => near(m.x, 3))),
            rule("It turned a quarter turn", onEnd("s", (m) => near(m.rotZ, Math.PI / 2))),
            rule("It is twice as big", onEnd("s", (m) => near(m.scale, 2))),
            rule("It all happened in one play (about 1 second)", (f) => f.duration > 0.9 && f.duration < 1.2),
        ],
        solution: `scene(\n  add("s", square()),\n  play(shift("s", [3, 0]), rotate("s", pi / 2), scale("s", 2))\n)`,
    },
    {
        id: "run-time",
        world: 1,
        icon: "⏱",
        title: "Time and speed",
        story: "Give play() an options object as its first argument: runTime is how many seconds, and rate is the easing. The default \"smooth\" starts and ends slowly. \"linear\" moves at a constant speed.",
        goal: 'Slide "s" right by 3 over exactly 3 seconds at a constant speed (rate "linear").',
        hint: 'play({ runTime: 3, rate: "linear" }, shift("s", [3, 0]))',
        learned: 'play({ runTime: 3, rate: "linear" }, ...) sets the duration and the easing of a step.',
        quiz: { question: 'What does rate: "linear" give?', options: ["A constant speed", "A slow start", "A bounce"], answer: 0 },
        starter: `scene(\n  add("s", square()),\n  play(shift("s", [3, 0]))\n)`,
        rules: [
            rule("It takes 3 seconds", (f) => near(f.duration, 3, 0.1)),
            rule("It moves at a constant speed", (f) => {
                const m = mobAt(f, "s", 0.75);
                return !!m && near(m.x, 0.75, 0.1);
            }),
            rule("It ends 3 to the right", onEnd("s", (m) => near(m.x, 3))),
        ],
        solution: `scene(\n  add("s", square()),\n  play({ runTime: 3, rate: "linear" }, shift("s", [3, 0]))\n)`,
    },
    {
        id: "fade-indicate",
        world: 1,
        icon: "✨",
        title: "Fade and indicate",
        story: "fadeIn(id, shape) shows a shape by fading it in, fadeOut(id) fades it away and removes it. indicate(id) makes a shape pop for a moment to draw the eye.",
        goal: 'Three plays in order: fadeIn a gold star with the id "s", indicate it, then fadeOut it.',
        hint: 'play(fadeIn("s", star({ color: "gold" }))), play(indicate("s")), play(fadeOut("s"))',
        learned: "fadeIn and fadeOut show and hide with a fade (fadeOut removes the shape). indicate pops a shape.",
        quiz: { question: "What does fadeOut do to the shape at the end?", options: ["Removes it", "Hides it but keeps it", "Makes it bigger"], answer: 0 },
        starter: `scene(\n  // fadeIn, then indicate, then fadeOut\n  wait(1)\n)`,
        rules: [
            rule("The star fades in (it is part-way see-through for a moment)", (f) => some(f, (m) => !!m.s && m.s.opacity > 0.05 && m.s.opacity < 0.95)),
            rule("indicate makes it pop bigger", (f) => some(f, (m) => !!m.s && m.s.scale > 1.1)),
            rule("fadeOut removes it at the end", (f) => !endMobs(f).s && some(f, (m) => !!m.s)),
        ],
        solution: `scene(\n  play(fadeIn("s", star({ color: "gold" }))),\n  play(indicate("s")),\n  play(fadeOut("s"))\n)`,
    },

    // ---------- World 3: Placing things ----------
    {
        id: "next-to",
        world: 2,
        icon: "↔",
        title: "nextTo",
        story: "Instead of working out coordinates, place a shape relative to another: nextTo(shape, other, \"right\", { buff: 0.5 }) puts it to the right with a gap (buff) of 0.5.",
        goal: "Place the green square to the right of the blue circle with a gap of 0.5, both middles on the same line.",
        hint: 'const s = nextTo(square({ color: "green" }), c, "right", { buff: 0.5 });',
        learned: 'nextTo(m, target, "right", { buff }) returns a moved copy of m, placed beside target. Directions: up, down, left, right.',
        quiz: { question: "What does buff mean in nextTo?", options: ["The gap between the shapes", "The size of the shape", "The speed"], answer: 0 },
        starter: `const c = circle({ color: "blue" });\nconst s = square({ color: "green" });\nscene(\n  add("c", c),\n  add("s", s),\n  wait(1)\n)`,
        rules: [
            rule("The square is to the right of the circle with a gap of 0.5", (f) => {
                const c = endMob(f, "c"), s = endMob(f, "s");
                return !!c && !!s && near(s.bbox[0] - c.bbox[2], 0.5, 0.05);
            }),
            rule("Their middles are on the same line", (f) => {
                const c = endMob(f, "c"), s = endMob(f, "s");
                return !!c && !!s && near(cy(c), cy(s), 0.05);
            }),
        ],
        solution: `const c = circle({ color: "blue" });\nconst s = nextTo(square({ color: "green" }), c, "right", { buff: 0.5 });\nscene(\n  add("c", c),\n  add("s", s),\n  wait(1)\n)`,
    },
    {
        id: "corners",
        world: 2,
        icon: "◰",
        title: "Corners",
        story: "toCorner(shape, \"ul\") pushes a shape into a corner of the screen: ul is upper left, ur upper right, dl lower left, dr lower right.",
        goal: 'Put the text "Top left" in the upper-left corner and "Bottom right" in the lower-right corner.',
        hint: 'add("a", toCorner(text("Top left"), "ul"))',
        learned: "toCorner(m, \"ul\" | \"ur\" | \"dl\" | \"dr\") moves a shape into that corner of the frame.",
        quiz: { question: 'Which corner is "dr"?', options: ["Lower right (down, right)", "Upper right", "Lower left"], answer: 0 },
        starter: `scene(\n  add("a", text("Top left")),\n  add("b", text("Bottom right")),\n  wait(1)\n)`,
        rules: [
            rule("\"Top left\" is in the upper-left corner", onEnd("a", (m) => cx(m) < -3 && cy(m) > 2)),
            rule("\"Bottom right\" is in the lower-right corner", onEnd("b", (m) => cx(m) > 3 && cy(m) < -2)),
        ],
        solution: `scene(\n  add("a", toCorner(text("Top left"), "ul")),\n  add("b", toCorner(text("Bottom right"), "dr")),\n  wait(1)\n)`,
    },
    {
        id: "arrange-group",
        world: 2,
        icon: "🧩",
        title: "Arrange and group",
        story: "arrange([shapes], \"right\", { buff }) lines shapes up in a row. group([...]) turns several shapes into ONE mobject, so one id moves, fades and turns them all together.",
        goal: 'Line the circle, square and triangle up in a row 0.5 apart, make them one group with the id "g", then slide the group up by 2.',
        hint: 'group(arrange([circle(), square(), triangle()], "right", { buff: 0.5 }))',
        learned: "arrange lines shapes up. group makes many shapes one mobject, so an animation on its id affects all of them.",
        quiz: { question: "Why put shapes in a group?", options: ["To animate them all with one id", "To make them smaller", "To make them red"], answer: 0 },
        starter: `scene(\n  add("g", group([circle(), square(), triangle()])),\n  play(shift("g", [0, 2]))\n)`,
        rules: [
            rule('"g" is a group', onEnd("g", (m) => m.kind === "group")),
            rule("The shapes are in a row (the group is wide)", onEnd("g", (m) => width(m) > 5)),
            rule("The group moved up by 2", onEnd("g", (m) => near(cy(m), 2, 0.1))),
        ],
        solution: `scene(\n  add("g", group(arrange([circle(), square(), triangle()], "right", { buff: 0.5 }))),\n  play(shift("g", [0, 2]))\n)`,
    },
    {
        id: "path-wave",
        world: 2,
        icon: "〰",
        title: "Your own shape",
        story: "Any shape is just a list of points. path(points) joins [x, y] points into a curve. A normal JavaScript loop can compute the points from a formula.",
        goal: "Make the curve a sine wave: use Math.sin(x) as the y value of each point. It should be 8 wide and 2 high.",
        hint: "return [x, Math.sin(x)];",
        learned: "path(points) draws a curve through [x, y] points. You can compute the points with a formula, so any maths becomes a picture.",
        quiz: { question: "What is the y value of a point in a sine wave at x?", options: ["Math.sin(x)", "x * 2", "Math.pi"], answer: 0 },
        starter: `const points = Array.from({ length: 200 }, (_, i) => {\n  const x = -4 + (8 * i) / 199;   // x goes from -4 to 4\n  return [x, 0];                   // make y a wave\n});\nscene(\n  play(create("w", path(points, { color: "green" }))),\n  wait(1)\n)`,
        rules: [
            rule('A curve "w" is on screen', onEnd("w", (m) => m.kind === "curve")),
            rule("It is 8 wide", onEnd("w", (m) => near(width(m), 8, 0.1))),
            rule("It is 2 high (it goes up to 1 and down to -1)", onEnd("w", (m) => near(height(m), 2, 0.1))),
        ],
        solution: `const points = Array.from({ length: 200 }, (_, i) => {\n  const x = -4 + (8 * i) / 199;   // x goes from -4 to 4\n  return [x, Math.sin(x)];\n});\nscene(\n  play(create("w", path(points, { color: "green" }))),\n  wait(1)\n)`,
    },

    // ---------- World 4: Text & maths ----------
    {
        id: "write-title",
        world: 3,
        icon: "✍",
        title: "Write a title",
        story: "title(\"...\") makes a heading that stays at the top of the screen. write(id, shape) types text on, letter by letter.",
        goal: 'Write the title "Hello, tsanim" with the id "t".',
        hint: 'play(write("t", title("Hello, tsanim")))',
        learned: "title(text) is a heading pinned to the top. write(id, text) types it on (create works too, but write reads better for text).",
        quiz: { question: "What is write good for?", options: ["Typing text on the screen", "Saving a file", "Changing a colour"], answer: 0 },
        starter: `scene(\n  wait(1)\n)`,
        rules: [
            rule('The text "Hello, tsanim" has the id "t"', onEnd("t", (m) => m.text === "Hello, tsanim")),
            rule("It is typed on gradually", (f) => some(f, (m) => !!m.t && m.t.draw > 0.05 && m.t.draw < 0.95)),
        ],
        solution: `scene(\n  play(write("t", title("Hello, tsanim"))),\n  wait(1)\n)`,
    },
    {
        id: "text-style",
        world: 3,
        icon: "🔠",
        title: "Text options",
        story: "text(\"...\", options) takes the same kind of options as shapes: color, at and fontSize. A bigger fontSize makes bigger letters.",
        goal: 'Show the text "Score: 10" with the id "s": yellow, fontSize 72, at [0, 2].',
        hint: 'text("Score: 10", { color: "yellow", fontSize: 72, at: [0, 2] })',
        learned: "text(s, { color, fontSize, at }) styles and places text.",
        quiz: { question: "What does fontSize: 72 change?", options: ["How big the letters are", "How long the text shows", "The text itself"], answer: 0 },
        starter: `scene(\n  add("s", text("Score: 10")),\n  wait(1)\n)`,
        rules: [
            rule('The text is "Score: 10"', onEnd("s", (m) => m.text === "Score: 10")),
            rule("It is yellow", onEnd("s", (m, f) => isColor(f, m.fill, "yellow") || isColor(f, m.stroke, "yellow"))),
            rule("It is big (fontSize 72)", onEnd("s", (m) => height(m) > 1)),
            rule("It is near the top (y = 2)", onEnd("s", (m) => near(cy(m), 2, 0.4))),
        ],
        solution: `scene(\n  add("s", text("Score: 10", { color: "yellow", fontSize: 72, at: [0, 2] })),\n  wait(1)\n)`,
    },
    {
        id: "tex",
        world: 3,
        icon: "∑",
        title: "Maths with tex",
        story: "tex(\"...\") typesets a LaTeX formula as shapes you can animate. In a JavaScript string a backslash must be written twice: \\\\pi means the LaTeX command \\pi.",
        goal: 'Create the formula e^{i\\pi} + 1 = 0 with tex, with the id "f". Remember to write \\\\pi with two backslashes in the code.',
        hint: 'play(create("f", tex("e^{i\\\\pi} + 1 = 0")))',
        learned: "tex(latex) draws a formula. Write backslashes twice inside the string: \"\\\\pi\".",
        quiz: { question: "How do you write the LaTeX command \\pi inside a JavaScript string?", options: ['"\\\\pi" (two backslashes)', '"\\pi" (one backslash)', '"/pi"'], answer: 0 },
        starter: `scene(\n  // play(create("f", tex("...")))\n  wait(1)\n)`,
        rules: [
            rule('A formula with the id "f" is on screen', onEnd("f", (m) => m.kind === "group" && width(m) > 1)),
            rule("It is Euler's formula e^{i\\pi} + 1 = 0", (f) => /tex\(\s*["'`]e\^\{i\\\\pi\}\s*\+\s*1\s*=\s*0["'`]/.test(f.source)),
        ],
        solution: `scene(\n  play(create("f", tex("e^{i\\\\pi} + 1 = 0"))),\n  wait(1)\n)`,
    },
    {
        id: "colors",
        world: 3,
        icon: "🌈",
        title: "Colours and background",
        story: "setBackground(color) changes the background at once. setColor(id, color) animates the outline colour and setFill(id, color, { opacity }) animates the fill.",
        goal: 'Set the background to "#101820", then animate the circle "c" to a red outline, then a yellow fill with opacity 0.8.',
        hint: 'setBackground("#101820"), play(setColor("c", "red")), play(setFill("c", "yellow", { opacity: 0.8 }))',
        learned: "setBackground, setColor and setFill change colours. Hex colours like \"#101820\" work anywhere a colour name does.",
        quiz: { question: "What does setBackground(\"#101820\") do?", options: ["Turns the background very dark blue", "Makes the shapes dark", "Hides the background"], answer: 0 },
        starter: `scene(\n  add("c", circle({ color: "blue" })),\n  wait(1)\n)`,
        rules: [
            rule("The background is #101820", (f) => [0, 2, 4].every((i, k) => near(f.background[k], parseInt("101820".slice(i, i + 2), 16) / 255, 0.02))),
            rule("The outline is red", onEnd("c", (m, f) => isColor(f, m.stroke, "red"))),
            rule("The fill is yellow", onEnd("c", (m, f) => isColor(f, m.fill, "yellow"))),
            rule("The fill opacity is 0.8", onEnd("c", (m) => near(m.fillOpacity, 0.8, 0.05))),
        ],
        solution: `scene(\n  setBackground("#101820"),\n  add("c", circle({ color: "blue" })),\n  play(setColor("c", "red")),\n  play(setFill("c", "yellow", { opacity: 0.8 }))\n)`,
    },

    // ---------- World 5: Motion & 3D ----------
    {
        id: "tracker",
        world: 4,
        icon: "🎚",
        title: "Trackers and always",
        story: "A tracker is a number you can animate but that is not drawn. always(id, fn) rebuilds a shape every frame from the current state, so it can depend on the tracker. Together they animate anything.",
        goal: 'Make the dot "d" follow the tracker: always("d", (s) => dot({ at: [value(s, "t"), 0] })). The tracker already runs from 0 to 3.',
        hint: 'always("d", (s) => dot({ at: [value(s, "t"), 0] })),',
        learned: "tracker(v) holds a number, setValue animates it, value(state, id) reads it. always(id, fn) redraws a shape from the state every frame.",
        quiz: { question: "What does always(id, fn) do?", options: ["Recomputes the shape every frame", "Runs fn once", "Saves the shape"], answer: 0 },
        starter: `scene(\n  add("t", tracker(0)),\n  add("d", dot()),\n  // always("d", ...)\n  play({ runTime: 2, rate: "linear" }, setValue("t", 3))\n)`,
        rules: [
            rule("The tracker counts up to 3", onEnd("t", (m) => m.value !== null && near(m.value, 3, 0.05))),
            rule("The dot is halfway at the halfway point", (f) => {
                const d = mobAt(f, "d", 1);
                return !!d && near(cx(d), 1.5, 0.15);
            }),
            rule("The dot ends at x = 3", onEnd("d", (m) => near(cx(m), 3, 0.15))),
        ],
        solution: `scene(\n  add("t", tracker(0)),\n  add("d", dot()),\n  always("d", (s) => dot({ at: [value(s, "t"), 0] })),\n  play({ runTime: 2, rate: "linear" }, setValue("t", 3))\n)`,
    },
    {
        id: "follow-label",
        world: 4,
        icon: "🏷",
        title: "A label that follows",
        story: "always can read any shape in the state: s.mobs.d is the dot's current shape. nextTo(text(\"P\"), s.mobs.d, \"up\") puts a label above it, every frame, wherever the dot is.",
        goal: 'Add always("label", ...) so the text "P" stays just above the moving dot.',
        hint: 'always("label", (s) => nextTo(text("P"), s.mobs.d, "up")),',
        learned: "Inside always, s.mobs.<id> is another shape's current state. Build one shape from another and it follows along.",
        quiz: { question: "What is s.mobs.d inside always?", options: ["The current state of the shape with id d", "A number", "A colour"], answer: 0 },
        starter: `scene(\n  add("t", tracker(0)),\n  add("d", dot()),\n  always("d", (s) => dot({ at: [value(s, "t"), 0] })),\n  // always("label", ...)\n  play({ runTime: 2, rate: "linear" }, setValue("t", 3))\n)`,
        rules: [
            rule('A text "P" with the id "label" is on screen', onEnd("label", (m) => m.text === "P")),
            rule("The label is above the dot", (f) => [1, 2].every((t) => { const l = mobAt(f, "label", t), d = mobAt(f, "d", t); return !!l && !!d && cy(l) > cy(d) + 0.1; })),
            rule("The label moves along with the dot", (f) => [1, 2].every((t) => { const l = mobAt(f, "label", t), d = mobAt(f, "d", t); return !!l && !!d && near(cx(l), cx(d), 0.15); })),
        ],
        solution: `scene(\n  add("t", tracker(0)),\n  add("d", dot()),\n  always("d", (s) => dot({ at: [value(s, "t"), 0] })),\n  always("label", (s) => nextTo(text("P"), s.mobs.d, "up")),\n  play({ runTime: 2, rate: "linear" }, setValue("t", 3))\n)`,
    },
    {
        id: "graph",
        world: 4,
        icon: "📈",
        title: "Graph a function",
        story: "graph(f, x0, x1) plots y = f(x) for x from x0 to x1. The function is an ordinary arrow function: (x) => x * x.",
        goal: "Plot y = x * x / 2 for x from -2 to 2. The curve should be 4 wide, 2 high and sit on y = 0.",
        hint: "graph((x) => (x * x) / 2, -2, 2, { color: \"yellow\" })",
        learned: "graph(f, x0, x1) draws a function. Change the formula inside f and the curve changes.",
        quiz: { question: "What is the lowest point of y = x * x / 2?", options: ["0", "-2", "2"], answer: 0 },
        starter: `scene(\n  play(create("g", graph((x) => x, -2, 2, { color: "yellow" }))),\n  wait(1)\n)`,
        rules: [
            rule('A curve "g" is on screen', onEnd("g", (m) => m.kind === "curve")),
            rule("It is 4 wide", onEnd("g", (m) => near(width(m), 4, 0.1))),
            rule("It is 2 high and starts at y = 0 (a bowl: y = x * x / 2)", onEnd("g", (m) => near(height(m), 2, 0.1) && near(m.bbox[1], 0, 0.1))),
        ],
        solution: `scene(\n  play(create("g", graph((x) => (x * x) / 2, -2, 2, { color: "yellow" }))),\n  wait(1)\n)`,
    },
    {
        id: "camera-3d",
        world: 4,
        icon: "🧊",
        title: "A 3D cube",
        story: "tsanim is 3D too. setCamera({ phi, theta, projection }) tips the camera and projection: \"persp\" gives perspective. deg(70) turns degrees into radians. rotate takes an axis for 3D turns.",
        goal: 'Set the camera to { phi: deg(70), theta: deg(-45), projection: "persp" }, add a teal cube "k", and turn it half a turn (pi) around the y axis over 2 seconds.',
        hint: 'setCamera({ phi: deg(70), theta: deg(-45), projection: "persp" }), then play({ runTime: 2 }, rotate("k", pi, { axis: "y" }))',
        learned: "setCamera tips the view, cube() and sphere() are 3D shapes, and rotate(id, angle, { axis: \"y\" }) turns around an axis.",
        quiz: { question: 'What does projection: "persp" do?', options: ["Things far away look smaller", "Makes the scene flat", "Adds sound"], answer: 0 },
        starter: `scene(\n  add("k", cube({ color: "teal" })),\n  wait(1)\n)`,
        rules: [
            rule("The camera uses perspective", (f) => f.camera.projection === "persp"),
            rule("The camera is tipped (phi 70 degrees)", (f) => near(f.camera.phi, (70 * Math.PI) / 180, 0.1)),
            rule("The cube turned half a turn around y", onEnd("k", (m) => near(m.rotY, Math.PI, 0.1))),
            rule("It took 2 seconds", (f) => near(f.duration, 2, 0.1)),
        ],
        solution: `scene(\n  setCamera({ phi: deg(70), theta: deg(-45), projection: "persp" }),\n  add("k", cube({ color: "teal" })),\n  play({ runTime: 2 }, rotate("k", pi, { axis: "y" }))\n)`,
    },
];

// In the source the right answer is always the first option. Rotate the options so it moves around.
export const missions: Mission[] = basics.map((m, i) => {
    const n = m.quiz.options.length;
    const k = i % n;
    const options = m.quiz.options.map((_, j) => m.quiz.options[(j - k + n) % n]);
    return { ...m, quiz: { ...m.quiz, options, answer: (m.quiz.answer + k) % n } };
});

export const worldStart = (world: number) => missions.findIndex((m) => m.world === world);
