// Worlds 1 to 3: Hello Phaser, Draw with SVG, Arcade physics (a bouncing ball).
import { arcade, gameConfig, program, scene } from "./code";
import { bodies, hasText, images, rects } from "./inspect";
import { basicProblem, describe, num, paint, parseSvg } from "./svgcheck";
import type { CodeMission, SvgMission } from "./types";

type Q = { question: string; options: [string, string, string]; answer: 0 };
const q = (question: string, right: string, w1: string, w2: string): Q => ({ question, options: [right, w1, w2], answer: 0 });

const LOAD_BALL = `this.load.image("ball", "assets/ball.png");`;

// ---------- World 1: Hello Phaser ----------
export const helloMissions: Array<CodeMission> = [
    {
        kind: "code",
        id: "hello-text",
        world: 0,
        icon: "👋",
        title: "Your first game",
        story: "A Phaser game is one config object and one Scene. The config says how big the game is. The Scene is where you build things. The create() method runs once, when the Scene starts.",
        goal: "In create(), show the text Hello Phaser at x = 20, y = 20.",
        hint: 'this.add.text(x, y, "words", { color: "#ffffff" }) puts text on the screen.',
        learned: "new Phaser.Game(config) starts a game. A Scene's create() runs once and is where this.add.* builds the screen.",
        quiz: q("When does create() run?", "Once, when the scene starts", "Every frame", "Only when you click"),
        starter: program(scene("MainScene", "Main", { create: "// TODO: show the text Hello Phaser at x = 20, y = 20" }), gameConfig("MainScene")),
        fixes: [["// TODO: show the text Hello Phaser at x = 20, y = 20", `this.add.text(20, 20, "Hello Phaser", { color: "#ffffff" });`]],
        wrong: [`this.add.text(20, 20, "hello", { color: "#ffffff" });`, `console.log("Hello Phaser");`, `this.add.image(20, 20, "Hello Phaser");`],
        run: { frames: 5 },
        check: (g) => (hasText(g, /Hello Phaser/) ? null : "I don't see the text Hello Phaser on the screen yet."),
    },
    {
        kind: "code",
        id: "load-image",
        world: 0,
        icon: "🖼",
        title: "Load a picture",
        story: "Pictures must be loaded before you use them. You do that in preload(), which runs before create(). Each picture gets a key, a short name you use later. Here the files are small SVG art drawn in code, but you load them the same way as real PNG files.",
        goal: "Load assets/ball.png with the key ball, so the ball shows in the middle of the screen. No green missing box.",
        hint: 'this.load.image("key", "path/to/file.png"). The key you use in add.image must be the same.',
        learned: "preload() loads files and gives them keys. create() can then use those keys. A wrong key shows Phaser's green missing-texture box.",
        quiz: q("What shows if you use a key you never loaded?", "A green missing-texture box", "A red ball", "Nothing happens and no error"),
        starter: program(scene("MainScene", "Main", { preload: "// TODO: load assets/ball.png with the key ball", create: `this.add.image(240, 160, "ball");` }), gameConfig("MainScene")),
        fixes: [["// TODO: load assets/ball.png with the key ball", LOAD_BALL]],
        wrong: [`this.load.image("ball", "assets/balls.png");`, `this.load.image("ball2", "assets/ball.png");`, `this.load.image("assets/ball.png");`],
        run: { frames: 5 },
        check: (g) => {
            const b = images(g, "ball");
            if (!b.length) return "The ball is not on the screen. Is the key the same in load.image and add.image?";
            return Math.abs(b[0].x - 240) < 1 && Math.abs(b[0].y - 160) < 1 ? null : "The ball should be at 240, 160.";
        },
    },
    {
        kind: "code",
        id: "rectangle",
        world: 0,
        icon: "🟩",
        title: "Shapes without files",
        story: "Not everything needs a picture. this.add.rectangle(x, y, width, height, color) draws a coloured box. Colours are numbers written in hex: 0x22c55e is a green. The x, y is the CENTRE of the box, because origin defaults to 0.5.",
        goal: "Add a green (0x22c55e) rectangle for the ground: centre x = 240, y = 300, 480 wide and 40 high.",
        hint: "this.add.rectangle(240, 300, 480, 40, 0x22c55e)",
        learned: "this.add.rectangle(x, y, w, h, color) draws a box. Game objects are positioned by their centre unless you change setOrigin.",
        quiz: q("Where is a game object's x, y by default?", "At its centre", "At its top-left corner", "At its bottom"),
        starter: program(scene("MainScene", "Main", { create: "// TODO: add the green ground rectangle" }), gameConfig("MainScene")),
        fixes: [["// TODO: add the green ground rectangle", "this.add.rectangle(240, 300, 480, 40, 0x22c55e);"]],
        wrong: ["this.add.rectangle(0, 0, 480, 40, 0x22c55e);", "this.add.rectangle(240, 300, 480, 40, 0xef4444);", "this.add.rectangle(240, 300, 40, 480, 0x22c55e);"],
        run: { frames: 5 },
        check: (g) => {
            const r = rects(g).find((x) => x.fillColor === 0x22c55e);
            if (!r) return "I can't find a green (0x22c55e) rectangle.";
            if (r.width !== 480 || r.height !== 40) return "The ground should be 480 wide and 40 high.";
            return Math.abs(r.x - 240) < 1 && Math.abs(r.y - 300) < 1 ? null : "The ground's centre should be at 240, 300.";
        },
    },
    {
        kind: "code",
        id: "update-delta",
        world: 0,
        icon: "⏱",
        title: "The update loop",
        story: "update(time, delta) runs on every frame, about 60 times a second. delta is how many milliseconds passed since the last frame. If you move things by speed * (delta / 1000), they move the same distance per second on every computer.",
        goal: "Move the ball to the right at 120 pixels per second, using delta.",
        hint: "this.ball.x += 120 * (delta / 1000)",
        learned: "update() runs every frame. Use delta to move at a speed in pixels per second, so slow and fast computers agree.",
        quiz: q("Why multiply by delta / 1000?", "To move the same distance per second on any computer", "To make the game faster", "To change the colour"),
        starter: program(
            scene("MainScene", "Main", {
                fields: "private ball!: Phaser.GameObjects.Image;",
                preload: LOAD_BALL,
                create: `this.ball = this.add.image(40, 160, "ball");`,
                update: "// TODO: move the ball right at 120 pixels per second",
            }),
            gameConfig("MainScene"),
        ),
        fixes: [["// TODO: move the ball right at 120 pixels per second", "this.ball.x += 120 * (delta / 1000);"]],
        wrong: ["this.ball.x += 120;", "this.ball.x += delta;", "this.ball.x += 120 * delta;", "this.ball.x -= 120 * (delta / 1000);"],
        run: { frames: 60 },
        check: (g) => {
            const b = images(g, "ball")[0];
            if (!b) return "The ball is missing.";
            if (Math.abs(b.x - 40) < 0.5) return "The ball has not moved yet.";
            return Math.abs(b.x - 160) < 1.5 ? null : `After one second the ball should be at about x = 160 (it moves 120 pixels). It is at ${Math.round(b.x)}.`;
        },
    },
    {
        kind: "code",
        id: "tween",
        world: 0,
        icon: "🎢",
        title: "Tweens",
        story: "A tween moves a value from here to there over time, with no update code. You say what to change (the targets), where to go, and how long it takes. yoyo makes it come back. repeat: -1 means forever.",
        goal: "Tween the ball to x = 440 in 2000 ms, then back again (yoyo), forever.",
        hint: "this.tweens.add({ targets: this.ball, x: 440, duration: 2000, yoyo: true, repeat: -1 })",
        learned: "this.tweens.add({ targets, x, duration, yoyo, repeat }) animates properties over time. repeat: -1 loops forever.",
        quiz: q("What does yoyo: true do?", "It plays the tween back to the start", "It makes the tween twice as fast", "It stops the tween"),
        starter: program(
            scene("MainScene", "Main", {
                fields: "private ball!: Phaser.GameObjects.Image;",
                preload: LOAD_BALL,
                create: `this.ball = this.add.image(40, 160, "ball");\n\n// TODO: tween the ball to x = 440 and back, forever`,
            }),
            gameConfig("MainScene"),
        ),
        fixes: [["// TODO: tween the ball to x = 440 and back, forever", "this.tweens.add({ targets: this.ball, x: 440, duration: 2000, yoyo: true, repeat: -1 });"]],
        wrong: ["this.tweens.add({ targets: this.ball, x: 440, duration: 2000 });", "this.tweens.add({ targets: this.ball, x: 440, duration: 2000, repeat: -1 });", "this.tweens.add({ targets: this.ball, x: 440, duration: 200, yoyo: true, repeat: -1 });"],
        run: { frames: 280 },
        trace: (g) => images(g, "ball")[0]?.x ?? 0,
        check: (_g, t) => {
            const xs = t as number[];
            const max = Math.max(...xs);
            if (max < 438) return "The ball should reach x = 440.";
            const peak = xs.indexOf(xs.find((x) => x >= max - 0.5) as number);
            if (peak < 100 || peak > 140) return "It should take about 2 seconds (2000 ms) to get to the right side.";
            const after = xs.slice(peak + 30);
            if (!after.length || Math.min(...after) > max - 100) return "The ball should come back to the left after reaching 440 (yoyo), and keep going.";
            return xs[xs.length - 1] > 60 && xs[xs.length - 1] < 440 ? null : "The ball should keep moving back and forth forever (repeat: -1).";
        },
    },
];

// ---------- World 2: Draw with SVG ----------
const SVG_OPEN = `<svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 16 16">`;

const circleOf = (svg: string) => {
    const p = parseSvg(svg);
    return p.ok ? describe(p).shapes.find((s) => s.tag === "circle") : undefined;
};

export const svgMissions: Array<SvgMission> = [
    {
        kind: "svg",
        id: "svg-circle",
        world: 1,
        icon: "🟡",
        title: "A coin from one shape",
        story: "Game art can be SVG: a picture written as text. The viewBox says how big the drawing is: 0 0 16 16 means 16 by 16 units, a good size for a coin. Shapes go inside the <svg> tag. A circle needs cx and cy (its centre) and r (its radius).",
        goal: "Draw a yellow (#facc15) circle in the middle: cx = 8, cy = 8, r = 7.",
        hint: '<circle cx="8" cy="8" r="7" fill="#facc15"/>',
        learned: "An SVG picture is shapes inside <svg viewBox>. A circle is cx, cy, r and a fill colour.",
        quiz: q("What does viewBox=\"0 0 16 16\" give you?", "A drawing area of 16 by 16 units", "A circle of radius 16", "A 16 second animation"),
        starter: `${SVG_OPEN}\n  <!-- TODO: draw a yellow circle in the middle -->\n</svg>\n`,
        fixes: [["<!-- TODO: draw a yellow circle in the middle -->", '<circle cx="8" cy="8" r="7" fill="#facc15"/>']],
        wrong: ['<circle cx="8" cy="8" r="7" fill="none"/>', '<circle cx="8" cy="8" r="2" fill="#facc15"/>', '<rect x="1" y="1" width="14" height="14" fill="#facc15"/>', '<circle cx="3" cy="3" r="3" fill="#facc15"/>'],
        check: (svg) => {
            const bad = basicProblem(svg, { w: 16, h: 16 });
            if (bad) return bad;
            const c = circleOf(svg);
            if (!c) return "I don't see a <circle> yet.";
            if (!paint(c.attrs.fill)) return "Give the circle a fill colour, like fill=\"#facc15\".";
            if (num(c.attrs.r, 0) < 6) return "Make the circle big: r = 7 nearly fills the 16 by 16 drawing.";
            return Math.abs(num(c.attrs.cx, 0) - 8) < 1 && Math.abs(num(c.attrs.cy, 0) - 8) < 1 ? null : "Put the centre in the middle: cx = 8, cy = 8.";
        },
    },
    {
        kind: "svg",
        id: "svg-outline",
        world: 1,
        icon: "🖍",
        title: "Outline and detail",
        story: "Outlines make small art easy to see. stroke is the line colour and stroke-width is how thick it is. A second shape adds detail. Shapes are drawn in order, so later shapes sit on top. Your finished coin is saved and used in the games after this world.",
        goal: 'Give the circle a brown outline (stroke="#a16207", stroke-width="1.5") and add one more shape on top, like the coin\'s mark.',
        hint: 'Add stroke="#a16207" stroke-width="1.5" to the circle. Then add <rect x="7" y="4" width="2" height="8" rx="1" fill="#a16207"/> after it.',
        learned: "stroke and stroke-width draw an outline. Later shapes are drawn on top of earlier ones.",
        savesAs: "coin",
        quiz: q("Which shape is drawn on top?", "The one written later", "The one written first", "The biggest one"),
        starter: `${SVG_OPEN}\n  <circle cx="8" cy="8" r="6.5" fill="#facc15"/>\n  <!-- TODO: add the mark on the coin -->\n</svg>\n`,
        fixes: [
            ['r="6.5" fill="#facc15"/>', 'r="6.5" fill="#facc15" stroke="#a16207" stroke-width="1.5"/>'],
            ["<!-- TODO: add the mark on the coin -->", '<rect x="7" y="4" width="2" height="8" rx="1" fill="#a16207"/>'],
        ],
        wrong: ['r="6.5" fill="#facc15" stroke-width="1.5"/>', 'r="6.5" fill="#facc15" stroke="none"/>', [1, ""]],
        check: (svg) => {
            const bad = basicProblem(svg, { w: 16, h: 16 });
            if (bad) return bad;
            const c = circleOf(svg);
            if (!c) return "The circle is missing.";
            if (!paint(c.attrs.fill)) return "Keep the yellow fill on the circle.";
            if (!paint(c.attrs.stroke)) return 'The circle needs an outline colour: stroke="#a16207".';
            const p = parseSvg(svg);
            if (p.ok && describe(p).shapes.length < 2) return "Add a second shape on top of the circle, for the coin's mark.";
            return null;
        },
    },
    {
        kind: "svg",
        id: "svg-path",
        world: 1,
        icon: "💎",
        title: "Paths: any shape",
        story: "A path draws any shape with commands. M x y moves the pen. L x y draws a line to a point. Z closes the shape back to the start. Capital letters use exact positions. A diamond is four points.",
        goal: "Draw a blue gem (#38bdf8) with a path: M8 1 L15 8 L8 15 L1 8 Z.",
        hint: '<path d="M8 1 L15 8 L8 15 L1 8 Z" fill="#38bdf8"/>',
        learned: "A path's d attribute holds commands: M moves, L draws a line, Z closes the shape.",
        quiz: q("What does Z do in a path?", "Closes the shape back to the start", "Zooms in", "Fills the shape with colour"),
        starter: `${SVG_OPEN}\n  <!-- TODO: draw the gem with a path -->\n</svg>\n`,
        fixes: [["<!-- TODO: draw the gem with a path -->", '<path d="M8 1 L15 8 L8 15 L1 8 Z" fill="#38bdf8" stroke="#0c4a6e" stroke-width="1"/>']],
        wrong: ['<path d="M8 1 L15 8 L8 15 L1 8" fill="#38bdf8"/>', '<path d="M8 1 L15 8 Z" fill="#38bdf8"/>', '<path d="M8 1 L15 8 L8 15 L1 8 Z" fill="none"/>', '<circle cx="8" cy="8" r="7" fill="#38bdf8"/>'],
        check: (svg) => {
            const bad = basicProblem(svg, { w: 16, h: 16 });
            if (bad) return bad;
            const p = parseSvg(svg);
            if (!p.ok) return p.error;
            const path = describe(p).shapes.find((s) => s.tag === "path");
            if (!path) return "I don't see a <path> yet.";
            const d = path.attrs.d ?? "";
            if (!/^\s*M/i.test(d)) return "A path starts with M (move the pen).";
            if ((d.match(/L/gi) ?? []).length < 2) return "Draw at least two lines with L to make a shape.";
            if (!/Z\s*$/i.test(d.trim())) return "Close the shape with Z at the end.";
            return paint(path.attrs.fill) ? null : "Give the gem a fill colour.";
        },
    },
    {
        kind: "svg",
        id: "svg-sheet",
        world: 1,
        icon: "🎞",
        title: "A sprite sheet",
        story: "An animation is several frames side by side in one picture, a sprite sheet. Two frames of 16 by 16 make a sheet that is 32 wide and 16 high. Phaser cuts it up with load.spritesheet(key, url, { frameWidth: 16, frameHeight: 16 }). Frame 0 is the left one, frame 1 the next.",
        goal: "Frame 0 (the full coin) is drawn. Draw frame 1 in the right half (x from 16 to 32): a thin ellipse centred at cx = 24, cy = 8, like a coin turning.",
        hint: '<ellipse cx="24" cy="8" rx="3" ry="7" fill="#facc15"/>',
        learned: "A sprite sheet puts frames side by side. Frame n starts at x = n * frameWidth.",
        quiz: q("Where does frame 1 start in a sheet of 16 pixel wide frames?", "At x = 16", "At x = 1", "At x = 32"),
        starter: `<svg xmlns="http://www.w3.org/2000/svg" width="32" height="16" viewBox="0 0 32 16">\n  <circle cx="8" cy="8" r="7" fill="#facc15"/>\n  <!-- TODO: frame 1, a thin ellipse in the right half -->\n</svg>\n`,
        fixes: [["<!-- TODO: frame 1, a thin ellipse in the right half -->", '<ellipse cx="24" cy="8" rx="3" ry="7" fill="#facc15"/>']],
        wrong: ['<ellipse cx="8" cy="8" rx="3" ry="7" fill="#facc15"/>', '<ellipse cx="40" cy="8" rx="3" ry="7" fill="#facc15"/>', '<ellipse cx="24" cy="8" rx="3" ry="7" fill="none"/>'],
        check: (svg) => {
            const bad = basicProblem(svg, { w: 32, h: 16 });
            if (bad) return bad;
            const p = parseSvg(svg);
            if (!p.ok) return p.error;
            const right = describe(p).shapes.filter((s) => {
                const cx = s.tag === "circle" || s.tag === "ellipse" ? num(s.attrs.cx, -1) : num(s.attrs.x, -1);
                return cx >= 16 && cx <= 32 && paint(s.attrs.fill);
            });
            return right.length ? null : "Frame 1 is empty. Draw a filled shape whose centre is between x = 16 and x = 32.";
        },
    },
];

// ---------- World 3: Arcade physics ----------
const PHYS_PRELOAD = LOAD_BALL;

export const physicsMissions: Array<CodeMission> = [
    {
        kind: "code",
        id: "gravity",
        world: 2,
        icon: "🍎",
        title: "Gravity",
        story: "Arcade Physics moves objects for you. Turn it on in the config with physics: { default: 'arcade' } and set a gravity. Then make objects with this.physics.add.sprite instead of this.add.sprite. Gravity pulls down in pixels per second, every second.",
        goal: "Add a gravity of 300 (y) to the config and make the ball a physics sprite, so it falls.",
        hint: "In the config: arcade: { gravity: { x: 0, y: 300 } }. In create(): this.physics.add.sprite(240, 40, \"ball\").",
        learned: "Arcade Physics needs the physics config. this.physics.add.sprite makes an object with a body. Gravity changes its speed every frame.",
        quiz: q("What makes an object fall?", "A physics body and a gravity setting", "Only add.image", "The update loop alone"),
        starter: program(
            scene("MainScene", "Main", {
                fields: "private ball!: Phaser.Physics.Arcade.Sprite;",
                preload: PHYS_PRELOAD,
                create: `// TODO: create the ball as a physics sprite at 240, 40`,
            }),
            gameConfig("MainScene", "// TODO: turn on arcade physics with gravity 300"),
        ),
        fixes: [
            ["// TODO: create the ball as a physics sprite at 240, 40", `this.ball = this.physics.add.sprite(240, 40, "ball");`],
            ["// TODO: turn on arcade physics with gravity 300", arcade(300)],
        ],
        wrong: [`this.ball = this.add.sprite(240, 40, "ball") as Phaser.Physics.Arcade.Sprite;`, [1, arcade(0)], [1, "physics: { default: 'arcade' },"]],
        run: { frames: 60 },
        check: (g) => {
            const b = bodies(g, "ball")[0];
            if (!b) return "I need a physics sprite with the key ball.";
            const want = 40 + (300 * 60 * 61) / 7200;
            if (Math.abs(b.y - 40) < 0.5) return "The ball is not falling. Is gravity set, and is the ball a physics sprite?";
            return Math.abs(b.y - want) < 1 ? null : `Gravity should be 300. After 1 second the ball should be at y = ${want.toFixed(1)}, but it is at ${b.y.toFixed(1)}.`;
        },
    },
    {
        kind: "code",
        id: "bounce",
        world: 2,
        icon: "🏀",
        title: "Bounce off the floor",
        story: "A body falls out of the world unless you keep it in. setCollideWorldBounds(true) makes the screen edges solid. setBounce(0.8) gives back 80 percent of the speed after a hit. Bounce 1 would never lose energy.",
        goal: "Make the ball stay on the screen and bounce, keeping 80 percent of its speed.",
        hint: "this.ball.setBounce(0.8) and this.ball.setCollideWorldBounds(true)",
        learned: "setCollideWorldBounds keeps a body inside the world. setBounce sets how much speed it keeps after a hit.",
        quiz: q("What does setBounce(1) mean?", "It keeps all its speed after a hit", "It stops after a hit", "It bounces once"),
        starter: program(
            scene("MainScene", "Main", {
                fields: "private ball!: Phaser.Physics.Arcade.Sprite;",
                preload: PHYS_PRELOAD,
                create: `this.ball = this.physics.add.sprite(240, 40, "ball");\n// TODO: bounce 0.8 and stay inside the world`,
            }),
            gameConfig("MainScene", arcade(300)),
        ),
        fixes: [["// TODO: bounce 0.8 and stay inside the world", "this.ball.setBounce(0.8);\nthis.ball.setCollideWorldBounds(true);"]],
        wrong: ["this.ball.setBounce(0.8);", "this.ball.setCollideWorldBounds(true);", "this.ball.setBounce(0.1);\nthis.ball.setCollideWorldBounds(true);"],
        run: { frames: 300 },
        trace: (g) => bodies(g, "ball")[0]?.y ?? 0,
        check: (_g, t) => {
            const ys = t as number[];
            const max = Math.max(...ys);
            if (max > 305) return "The ball fell out of the screen. Make the world edges solid.";
            if (max < 300) return "The ball should reach the floor.";
            const land = ys.findIndex((y) => y >= max - 0.5);
            const rise = Math.min(...ys.slice(land)) < max - 100;
            return rise ? null : "The ball should bounce back up high after it lands. Try bounce 0.8.";
        },
    },
    {
        kind: "code",
        id: "velocity",
        world: 2,
        icon: "🎯",
        title: "Throw it",
        story: "setVelocity(x, y) gives a body a speed in pixels per second. Here there is no gravity, and the walls bounce with setBounce(1), so the ball keeps going. The ball is 32 wide, so it touches the left wall when its centre is at x = 16.",
        goal: "Throw the ball with velocity 200 sideways and 120 down, so it visits all four walls.",
        hint: "this.ball.setVelocity(200, 120)",
        learned: "setVelocity(x, y) sets speed in pixels per second. With bounce 1 and no gravity, a body keeps moving forever.",
        quiz: q("What are the units of velocity?", "Pixels per second", "Pixels per frame", "Degrees"),
        starter: program(
            scene("MainScene", "Main", {
                fields: "private ball!: Phaser.Physics.Arcade.Sprite;",
                preload: PHYS_PRELOAD,
                create: `this.ball = this.physics.add.sprite(240, 160, "ball");\nthis.ball.setBounce(1);\nthis.ball.setCollideWorldBounds(true);\n// TODO: throw the ball`,
            }),
            gameConfig("MainScene", arcade(0)),
        ),
        fixes: [["// TODO: throw the ball", "this.ball.setVelocity(200, 120);"]],
        wrong: ["this.ball.setVelocityX(200);", "this.ball.setVelocity(0, 0);", "this.ball.setVelocity(20, 12);"],
        run: { frames: 600 },
        trace: (g) => {
            const b = bodies(g, "ball")[0];
            return b ? [b.x, b.y] : [240, 160];
        },
        check: (_g, t) => {
            const p = t as number[][];
            const seen = { l: false, r: false, t: false, b: false };
            for (const [x, y] of p) {
                if (x <= 17) seen.l = true;
                if (x >= 463) seen.r = true;
                if (y <= 17) seen.t = true;
                if (y >= 303) seen.b = true;
            }
            if (seen.l && seen.r && seen.t && seen.b) return null;
            const miss = [!seen.l && "left", !seen.r && "right", !seen.t && "top", !seen.b && "bottom"].filter(Boolean).join(", ");
            return `In 10 seconds the ball should touch every wall. It did not reach: ${miss}.`;
        },
    },
];
