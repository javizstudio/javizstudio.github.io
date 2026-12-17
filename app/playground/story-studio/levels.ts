// Story Studio levels. Each level has a goal (a pure check on a recorded run) and a stored solution.
import { blk, program, script, type BlockType, type Program } from "./blocks";
import { programSize } from "./edit";
import { MAX_FRAMES, touching, type Input, type Run, type SpriteSetup } from "./runtime";
import { backdropSeq, broadcasts, costumeChanges, firstTouch, lastSnap, reached, saidAt, says, snapAt, sounds, turnedTotal, xs } from "./goals";

export type Mark = { x: number; y: number; icon: string };
export type Level = {
    id: number;
    world: number;
    name: string;
    /** What to do, in one or two short sentences. */
    story: string;
    hint: string;
    sprites: SpriteSetup[];
    marks?: Mark[];
    /** The blocks in the palette. */
    allow: BlockType[];
    start: Program;
    solution: Program;
    /** Taps and key presses the tests play. The game itself uses the player's real taps and keys. */
    inputs: Input[];
    /** How many frames the tests run. */
    frames: number;
    check: (run: Run) => boolean;
    /** Blocks in the solution. Using this many or fewer gives three stars. */
    par: number;
};

export const WORLDS = [
    { id: 1, name: "Say and walk", icon: "🗣", color: "#22c55e" },
    { id: 2, name: "Glide and dance", icon: "💃", color: "#3b82f6" },
    { id: 3, name: "Friends", icon: "🤝", color: "#ec4899" },
    { id: 4, name: "Stories", icon: "📖", color: "#a855f7" },
    { id: 5, name: "Games", icon: "🎮", color: "#f97316" },
];

export function starsFor(size: number, par: number): number {
    return size <= par ? 3 : size <= par + 2 ? 2 : 1;
}

const cat = (x = 0, y = -20, extra: Partial<SpriteSetup> = {}): SpriteSetup => ({ id: "cat", x, y, ...extra });
const robot = (x = 0, y = -20, extra: Partial<SpriteSetup> = {}): SpriteSetup => ({ id: "robot", x, y, ...extra });
const dragon = (x = 0, y = -20, extra: Partial<SpriteSetup> = {}): SpriteSetup => ({ id: "dragon", x, y, ...extra });
const ball = (x = 0, y = -20, extra: Partial<SpriteSetup> = {}): SpriteSetup => ({ id: "ball", x, y, ...extra });

const flag = () => blk("flag");
const startFlag = (sprite: string) => program({ [sprite]: [script(flag())] });
const none = () => program({});
const say = (s: string, a = 2) => blk("say", { s, a });
const key = (k: string, ...body: ReturnType<typeof blk>[]) => blk("ifkey", { s: k, body });
const near = (run: Run, a: string, b: string, f: number) => [f - 1, f, f + 1].some((i) => i >= 0 && touching(snapAt(run, i)?.sprites[a], snapAt(run, i)?.sprites[b]));

const ball20 = () => script(flag(), blk("glide", { a: 2, b: 200, c: 0 }));
const ball22 = () => script(flag(), blk("forever", { body: [blk("glide", { a: 1.5, b: 120, c: -60 }), blk("glide", { a: 1.5, b: 120, c: 60 })] }));
const ball23 = () => script(flag(), blk("forever", { body: [blk("goto", { a: -120, b: 60 }), blk("wait", { a: 1 }), blk("goto", { a: 120, b: -60 }), blk("wait", { a: 1 })] }));
const ball24 = () => script(flag(), blk("repeat", { a: 2, body: [blk("glide", { a: 1.5, b: 200, c: 0 }), blk("glide", { a: 1.5, b: -200, c: 0 })] }));
const touchSay = () => blk("forever", { body: [blk("iftouch", { s: "ball", body: [say("Got you!", 1)] })] });

const FLAG_SCENE: BlockType[] = ["flag", "say", "wait"];

type Draft = Omit<Level, "par">;
const drafts: Draft[] = [
    {
        id: 1,
        world: 1,
        name: "Say hello",
        story: "Make the cat say Hello!",
        hint: "Tap the 💬 say block to add it under the 🚩 block.",
        sprites: [cat()],
        allow: ["flag", "say"],
        start: startFlag("cat"),
        solution: program({ cat: [script(flag(), say("Hello!"))] }),
        inputs: [],
        frames: 30,
        check: (r) => saidAt(r, "cat", "Hello!") >= 0,
    },
    {
        id: 2,
        world: 1,
        name: "Two lines",
        story: "The cat says Hi! first. Then it says I am Cat.",
        hint: "Pick the words by tapping a block. Each say block waits until the words are done.",
        sprites: [cat()],
        allow: FLAG_SCENE,
        start: startFlag("cat"),
        solution: program({ cat: [script(flag(), say("Hi!"), say("I am Cat"))] }),
        inputs: [],
        frames: 200,
        check: (r) => {
            const a = saidAt(r, "cat", "Hi!");
            return a >= 0 && saidAt(r, "cat", "I am Cat", a + 1) > a;
        },
    },
    {
        id: 3,
        world: 1,
        name: "Walk across",
        story: "Walk the cat to the 🏁 on the right.",
        hint: "Repeat a move block. Every round the cat takes one move.",
        sprites: [cat(-200, -60)],
        marks: [{ x: 200, y: -60, icon: "🏁" }],
        allow: ["flag", "move", "repeat"],
        start: startFlag("cat"),
        solution: program({ cat: [script(flag(), blk("repeat", { a: 20, body: [blk("move", { a: 20 })] }))] }),
        inputs: [],
        frames: 60,
        check: (r) => reached(r, "cat", 200, -60, 30),
    },
    {
        id: 4,
        world: 1,
        name: "Spin around",
        story: "Make the cat spin all the way round.",
        hint: "A full circle is 360°. Four turns of 90° make one.",
        sprites: [cat()],
        allow: ["flag", "turn", "repeat", "wait"],
        start: startFlag("cat"),
        solution: program({ cat: [script(flag(), blk("repeat", { a: 4, body: [blk("turn", { a: 90 })] }))] }),
        inputs: [],
        frames: 60,
        check: (r) => turnedTotal(r, "cat") >= 340,
    },
    {
        id: 5,
        world: 1,
        name: "Go to the star",
        story: "Send the cat to the ⭐.",
        hint: "The go to block jumps to a spot. Right is more x. Up is more y.",
        sprites: [cat(-150, -100)],
        marks: [{ x: 140, y: 100, icon: "⭐" }],
        allow: ["flag", "goto"],
        start: startFlag("cat"),
        solution: program({ cat: [script(flag(), blk("goto", { a: 140, b: 100 }))] }),
        inputs: [],
        frames: 30,
        check: (r) => reached(r, "cat", 140, 100, 20),
    },
    {
        id: 6,
        world: 2,
        name: "Dance party",
        story: "Make the robot dance. Change its costume again and again.",
        hint: "Put next costume and wait inside a repeat.",
        sprites: [robot()],
        allow: ["flag", "nextcostume", "costume", "wait", "repeat"],
        start: startFlag("robot"),
        solution: program({ robot: [script(flag(), blk("repeat", { a: 8, body: [blk("nextcostume"), blk("wait", { a: 0.5 })] }))] }),
        inputs: [],
        frames: 150,
        check: (r) => costumeChanges(r, "robot") >= 6,
    },
    {
        id: 7,
        world: 2,
        name: "Glide in a square",
        story: "Glide the robot to each corner of the square.",
        hint: "The robot starts in one corner. Glide to the other three.",
        sprites: [robot(-120, 100)],
        marks: [
            { x: -120, y: 100, icon: "🔴" },
            { x: 120, y: 100, icon: "🔴" },
            { x: 120, y: -100, icon: "🔴" },
            { x: -120, y: -100, icon: "🔴" },
        ],
        allow: ["flag", "glide", "wait"],
        start: startFlag("robot"),
        solution: program({
            robot: [script(flag(), blk("glide", { a: 1, b: 120, c: 100 }), blk("glide", { a: 1, b: 120, c: -100 }), blk("glide", { a: 1, b: -120, c: -100 }), blk("glide", { a: 1, b: -120, c: 100 }))],
        }),
        inputs: [],
        frames: 150,
        check: (r) => [[-120, 100], [120, 100], [120, -100], [-120, -100]].every(([x, y]) => reached(r, "robot", x, y, 12)),
    },
    {
        id: 8,
        world: 2,
        name: "Bounce around",
        story: "The dragon runs to the wall and bounces back.",
        hint: "Put move and bounce on edge in a forever block.",
        sprites: [dragon(-100, 0)],
        allow: ["flag", "move", "bounce", "repeat", "forever"],
        start: startFlag("dragon"),
        solution: program({ dragon: [script(flag(), blk("forever", { body: [blk("move", { a: 10 }), blk("bounce")] }))] }),
        inputs: [],
        frames: 120,
        check: (r) => {
            const x = xs(r, "dragon");
            const hit = x.findIndex((v) => v >= 195);
            return hit >= 0 && x.slice(hit).some((v) => v <= 100);
        },
    },
    {
        id: 9,
        world: 2,
        name: "Point and go",
        story: "The robot must reach the ball. Aim first, then move.",
        hint: "Use point at before you move.",
        sprites: [robot(-180, -100), ball(150, 80)],
        allow: ["flag", "point", "move", "repeat", "wait"],
        start: startFlag("robot"),
        solution: program({ robot: [script(flag(), blk("point", { s: "ball" }), blk("repeat", { a: 40, body: [blk("move", { a: 10 })] }))] }),
        inputs: [],
        frames: 90,
        check: (r) => firstTouch(r, "robot", "ball") >= 0,
    },
    {
        id: 10,
        world: 2,
        name: "Peekaboo",
        story: "The dragon hides. Then it shows up and says Boo!",
        hint: "Hide, wait, show, then say.",
        sprites: [dragon()],
        allow: ["flag", "hide", "show", "wait", "say"],
        start: startFlag("dragon"),
        solution: program({ dragon: [script(flag(), blk("hide"), blk("wait", { a: 2 }), blk("show"), say("Boo!"))] }),
        inputs: [],
        frames: 200,
        check: (r) => {
            const h = r.snaps.findIndex((s) => !s.sprites.dragon.visible);
            if (h < 0) return false;
            const v = r.snaps.findIndex((s, i) => i > h && s.sprites.dragon.visible);
            return v >= 0 && saidAt(r, "dragon", "Boo!", v) >= 0;
        },
    },
    {
        id: 11,
        world: 3,
        name: "Make some noise",
        story: "Play a meow. Then play a drum.",
        hint: "The sound block has a picker. Pick meow, then add another for the drum.",
        sprites: [cat()],
        allow: ["flag", "sound", "wait"],
        start: startFlag("cat"),
        solution: program({ cat: [script(flag(), blk("sound", { s: "meow" }), blk("sound", { s: "drum" }))] }),
        inputs: [],
        frames: 30,
        check: (r) => {
            const s = sounds(r).map((e) => e.s);
            const m = s.indexOf("meow");
            return m >= 0 && s.indexOf("drum", m + 1) > m;
        },
    },
    {
        id: 12,
        world: 3,
        name: "Hello, friend",
        story: "The cat says Hello! Then the robot answers Hi!",
        hint: "The cat tells a message. The robot starts when it gets that message.",
        sprites: [cat(-120, -20), robot(120, -20)],
        allow: ["flag", "say", "broadcast", "recv"],
        start: startFlag("cat"),
        solution: program({
            cat: [script(flag(), say("Hello!"), blk("broadcast", { s: "your turn" }))],
            robot: [script(blk("recv", { s: "your turn" }), say("Hi!"))],
        }),
        inputs: [],
        frames: 200,
        check: (r) => {
            const a = saidAt(r, "cat", "Hello!");
            return a >= 0 && saidAt(r, "robot", "Hi!") > a && broadcasts(r).length > 0;
        },
    },
    {
        id: 13,
        world: 3,
        name: "Talk in turn",
        story: "Cat: Hello! Robot: Hi! Cat: Wow! Use messages to take turns.",
        hint: "Both friends need to tell a message when they finish talking.",
        sprites: [cat(-120, -20), robot(120, -20)],
        allow: ["flag", "say", "broadcast", "recv", "wait"],
        start: startFlag("cat"),
        solution: program({
            cat: [script(flag(), say("Hello!"), blk("broadcast", { s: "your turn" })), script(blk("recv", { s: "my turn" }), say("Wow!"))],
            robot: [script(blk("recv", { s: "your turn" }), say("Hi!"), blk("broadcast", { s: "my turn" }))],
        }),
        inputs: [],
        frames: 300,
        check: (r) => {
            const a = saidAt(r, "cat", "Hello!");
            const b = saidAt(r, "robot", "Hi!");
            const c = saidAt(r, "cat", "Wow!");
            return a >= 0 && b > a && c > b && broadcasts(r).length >= 2;
        },
    },
    {
        id: 14,
        world: 3,
        name: "Tap me",
        story: "When you tap the cat, it says Ouch!",
        hint: "Start with the 👆 block. Then press the cat on the stage.",
        sprites: [cat()],
        allow: ["tap", "say", "sound"],
        start: none(),
        solution: program({ cat: [script(blk("tap"), say("Ouch!", 1), blk("sound", { s: "pop" }))] }),
        inputs: [{ frame: 10, kind: "tap", sprite: "cat" }],
        frames: 60,
        check: (r) => {
            const t = r.events.find((e) => e.k === "tap");
            return !!t && saidAt(r, "cat", "Ouch!", t.f) >= 0;
        },
    },
    {
        id: 15,
        world: 3,
        name: "Wake the dragon",
        story: "Tap the dragon. It says Boo! The cat runs away to the left.",
        hint: "The dragon tells a message. The cat turns around and runs.",
        sprites: [cat(-20, -40), dragon(120, 0)],
        allow: ["flag", "tap", "recv", "say", "broadcast", "turn", "move", "repeat", "sound"],
        start: none(),
        solution: program({
            dragon: [script(blk("tap"), say("Boo!", 1), blk("broadcast", { s: "run" }))],
            cat: [script(blk("recv", { s: "run" }), blk("turn", { a: 180 }), blk("repeat", { a: 10, body: [blk("move", { a: 20 })] }))],
        }),
        inputs: [{ frame: 10, kind: "tap", sprite: "dragon" }],
        frames: 120,
        check: (r) => {
            const t = r.events.find((e) => e.k === "tap" && e.sprite === "dragon");
            return !!t && saidAt(r, "dragon", "Boo!", t.f) >= 0 && Math.min(...xs(r, "cat")) <= -120;
        },
    },
    {
        id: 16,
        world: 4,
        name: "Change the scene",
        story: "Wait one second. Then change the backdrop.",
        hint: "Next backdrop swaps the picture behind the sprites.",
        sprites: [cat()],
        allow: ["flag", "wait", "nextbackdrop", "say"],
        start: startFlag("cat"),
        solution: program({ cat: [script(flag(), blk("wait", { a: 1 }), blk("nextbackdrop"))] }),
        inputs: [],
        frames: 90,
        check: (r) => r.events.some((e) => e.k === "backdrop" && e.n === 1 && e.f >= 25),
    },
    {
        id: 17,
        world: 4,
        name: "Three scenes",
        story: "Tell a story in three scenes. Someone speaks in every scene, and the backdrop changes in between.",
        hint: "Say something, change the backdrop, then tell the next friend to go on.",
        sprites: [cat(-120, -30), dragon(120, -30)],
        allow: ["flag", "say", "wait", "nextbackdrop", "broadcast", "recv"],
        start: none(),
        solution: program({
            cat: [
                script(flag(), say("Once upon a time...", 2), blk("nextbackdrop"), blk("broadcast", { s: "scene 2" })),
                script(blk("recv", { s: "scene 3" }), say("Yay!", 2)),
            ],
            dragon: [script(blk("recv", { s: "scene 2" }), say("Boo!", 2), blk("nextbackdrop"), blk("broadcast", { s: "scene 3" }))],
        }),
        inputs: [],
        frames: 300,
        check: (r) => {
            const seq = backdropSeq(r);
            const ok = seq.indexOf(1) >= 0 && seq.indexOf(2, seq.indexOf(1) + 1) >= 0;
            return ok && [0, 1, 2].every((b) => says(r).some((e) => e.backdrop === b));
        },
    },
    {
        id: 18,
        world: 4,
        name: "Forever dancer",
        story: "The robot dances and spins and never stops.",
        hint: "A forever block repeats until you press stop.",
        sprites: [robot()],
        allow: ["flag", "forever", "nextcostume", "turn", "wait"],
        start: startFlag("robot"),
        solution: program({ robot: [script(flag(), blk("forever", { body: [blk("nextcostume"), blk("turn", { a: 30 }), blk("wait", { a: 0.5 })] }))] }),
        inputs: [],
        frames: 200,
        check: (r) => costumeChanges(r, "robot") >= 10 && turnedTotal(r, "robot") >= 360,
    },
    {
        id: 19,
        world: 4,
        name: "Both at once",
        story: "Make the cat walk and change costumes at the same time.",
        hint: "Use two 🚩 blocks. Both scripts start together.",
        sprites: [cat(-200, -20)],
        allow: ["flag", "move", "repeat", "nextcostume", "wait"],
        start: none(),
        solution: program({
            cat: [
                script(flag(), blk("repeat", { a: 20, body: [blk("move", { a: 10 })] })),
                script(flag(), blk("repeat", { a: 6, body: [blk("nextcostume"), blk("wait", { a: 0.5 })] })),
            ],
        }),
        inputs: [],
        frames: 120,
        check: (r) => {
            const c = r.events.filter((e) => e.k === "costume" && e.sprite === "cat").map((e) => e.f);
            if (c.length < 4) return false;
            const x = (f: number) => snapAt(r, f)?.sprites.cat.x ?? 0;
            return x(c[c.length - 1]) - x(c[0]) >= 50;
        },
    },
    {
        id: 20,
        world: 4,
        name: "Got you!",
        story: "The ball rolls past the cat. When they touch, the cat says Got you!",
        hint: "Forever check: if touching ball, then say.",
        sprites: [cat(0, 0), ball(-200, 0)],
        allow: ["flag", "forever", "iftouch", "say", "wait"],
        start: program({ cat: [script(flag())], ball: [ball20()] }),
        solution: program({ cat: [script(flag(), touchSay())], ball: [ball20()] }),
        inputs: [],
        frames: 150,
        check: (r) => {
            const f = saidAt(r, "cat", "Got you!");
            return f >= 0 && near(r, "cat", "ball", f);
        },
    },
    {
        id: 21,
        world: 5,
        name: "Arrow keys",
        story: "Steer the cat with the arrow keys. Right goes right, left goes left.",
        hint: "Inside a forever, check the right key and the left key. Use slide sideways.",
        sprites: [cat(-150, 0)],
        allow: ["flag", "forever", "ifkey", "changex", "changey"],
        start: startFlag("cat"),
        solution: program({
            cat: [script(flag(), blk("forever", { body: [key("right", blk("changex", { a: 10 })), key("left", blk("changex", { a: -10 }))] }))],
        }),
        inputs: [
            { frame: 3, kind: "key", key: "right", down: true },
            { frame: 28, kind: "key", key: "right", down: false },
            { frame: 40, kind: "key", key: "left", down: true },
            { frame: 60, kind: "key", key: "left", down: false },
        ],
        frames: 80,
        check: (r) => {
            const x = xs(r, "cat");
            return Math.max(...x) >= 80 && x[x.length - 1] <= Math.max(...x) - 100;
        },
    },
    {
        id: 22,
        world: 5,
        name: "Catch the ball",
        story: "The ball floats up and down. Steer the cat to it. Say Got you! when they touch.",
        hint: "Forever: if right key, slide. If up key, slide up. If touching ball, say.",
        sprites: [cat(-150, -130), ball(120, 60)],
        allow: ["flag", "forever", "ifkey", "changex", "changey", "iftouch", "say"],
        start: program({ cat: [script(flag())], ball: [ball22()] }),
        solution: program({
            cat: [script(flag(), blk("forever", { body: [key("right", blk("changex", { a: 10 })), key("up", blk("changey", { a: 10 })), blk("iftouch", { s: "ball", body: [say("Got you!", 1)] })] }))],
            ball: [ball22()],
        }),
        inputs: [
            { frame: 2, kind: "key", key: "right", down: true },
            { frame: 28, kind: "key", key: "right", down: false },
            { frame: 2, kind: "key", key: "up", down: true },
            { frame: 15, kind: "key", key: "up", down: false },
        ],
        frames: 90,
        check: (r) => {
            const f = saidAt(r, "cat", "Got you!");
            return f >= 0 && near(r, "cat", "ball", f);
        },
    },
    {
        id: 23,
        world: 5,
        name: "Tap game",
        story: "Tap the ball three times. Each tap is one point, and the ball says the score.",
        hint: "When tapped: add to score, then say score.",
        sprites: [ball(0, 0)],
        allow: ["flag", "tap", "setscore", "addscore", "sayscore", "say", "wait"],
        start: program({ ball: [ball23()] }),
        solution: program({ ball: [ball23(), script(blk("tap"), blk("addscore", { a: 1 }), blk("sayscore", { a: 1 }))] }),
        inputs: [
            { frame: 10, kind: "tap", sprite: "ball" },
            { frame: 20, kind: "tap", sprite: "ball" },
            { frame: 30, kind: "tap", sprite: "ball" },
        ],
        frames: 60,
        check: (r) => {
            const last = lastSnap(r);
            return !!last && last.score === 3 && says(r, "ball").some((e) => e.text === "3");
        },
    },
    {
        id: 24,
        world: 5,
        name: "Score a point",
        story: "The ball rolls past the cat four times. Give one point each time they touch.",
        hint: "Add 1 to the score, then wait a bit. Without the wait you get a point every frame.",
        sprites: [cat(0, 0), ball(-200, 0)],
        allow: ["flag", "forever", "iftouch", "setscore", "addscore", "sayscore", "wait", "say"],
        start: program({ cat: [script(flag())], ball: [ball24()] }),
        solution: program({
            cat: [script(flag(), blk("setscore", { a: 0 }), blk("forever", { body: [blk("iftouch", { s: "ball", body: [blk("addscore", { a: 1 }), blk("sayscore", { a: 1 })] })] }))],
            ball: [ball24()],
        }),
        inputs: [],
        frames: 220,
        check: (r) => {
            const s = lastSnap(r)?.score ?? 0;
            return s >= 3 && s <= 8;
        },
    },
    {
        id: 25,
        world: 5,
        name: "My own story",
        story: "Make your own story. Use two friends who talk, a sound, a message and a new backdrop.",
        hint: "Mix what you learned. There is no wrong story.",
        sprites: [cat(-120, -30), dragon(120, -30)],
        allow: ["flag", "tap", "recv", "move", "turn", "goto", "glide", "point", "bounce", "say", "think", "costume", "nextcostume", "size", "show", "hide", "nextbackdrop", "sound", "wait", "repeat", "forever", "iftouch", "ifkey", "broadcast", "setscore", "addscore", "sayscore", "changex", "changey"],
        start: none(),
        solution: program({
            cat: [script(flag(), say("Hello!"), blk("sound", { s: "meow" }), blk("broadcast", { s: "go" }))],
            dragon: [script(blk("recv", { s: "go" }), blk("nextbackdrop"), say("Boo!"))],
        }),
        inputs: [],
        frames: 200,
        check: (r) => new Set(says(r).map((e) => e.sprite)).size >= 2 && backdropSeq(r).length >= 1 && broadcasts(r).length >= 1 && sounds(r).length >= 1,
    },
];

export const LEVELS: Level[] = drafts.map((d) => ({ ...d, par: programSize(d.solution) }));
export const levelsOfWorld = (w: number) => LEVELS.filter((l) => l.world === w);
export const MAX_RUN_FRAMES = MAX_FRAMES;

/** The free studio: every block, four friends, no goal. */
export const FREE_SPRITES: SpriteSetup[] = [cat(-150, -50), robot(-50, -50), dragon(60, -50), ball(165, -50)];
export const FREE_ALLOW: BlockType[] = LEVELS[LEVELS.length - 1].allow;
