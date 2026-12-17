// World 6: a shooter. Groups, object pooling, timers.
import { arcade, gameConfig, program, scene } from "./code";
import { bodies, hasText, textValues } from "./inspect";
import { down, up } from "./m-platformer";
import type { InputEvent } from "./runner";
import type { CodeMission } from "./types";

type Q = { question: string; options: [string, string, string]; answer: 0 };
const q = (question: string, right: string, w1: string, w2: string): Q => ({ question, options: [right, w1, w2], answer: 0 });

const PRELOAD = `this.load.image("ship", "assets/ship.png");
this.load.image("bullet", "assets/bullet.png");
this.load.image("alien", "assets/alien.png");`;
const SHIP = `this.ship = this.physics.add.sprite(240, 290, "ship");
this.cursors = this.input.keyboard!.createCursorKeys();`;
const BOUNDS = `this.ship.setCollideWorldBounds(true);`;
const MOVE = `if (this.cursors.left.isDown) {
    this.ship.setVelocityX(-220);
} else if (this.cursors.right.isDown) {
    this.ship.setVelocityX(220);
} else {
    this.ship.setVelocityX(0);
}`;
const FIELDS = `private ship!: Phaser.Physics.Arcade.Sprite;
private cursors!: Phaser.Types.Input.Keyboard.CursorKeys;`;
const BULLET_FIELDS = `${FIELDS}
private spaceKey!: Phaser.Input.Keyboard.Key;
private bullets!: Phaser.Physics.Arcade.Group;`;
const BULLET_SETUP = `this.spaceKey = this.input.keyboard!.addKey(Phaser.Input.Keyboard.KeyCodes.SPACE);
this.bullets = this.physics.add.group({ defaultKey: "bullet", maxSize: 10 });`;
const FIRE_BODY = `const bullet = this.bullets.get(this.ship.x, this.ship.y - 16) as Phaser.Physics.Arcade.Sprite | null;
if (bullet) {
    bullet.enableBody(true, this.ship.x, this.ship.y - 16, true, true);
    bullet.setVelocityY(-300);
}`;
const RECYCLE = `this.bullets.children.iterate((b) => {
    const bullet = b as Phaser.Physics.Arcade.Sprite;
    if (bullet.active && bullet.y < 0) {
        bullet.disableBody(true, true);
    }
    return true;
});`;
const FIRE_KEY = `if (Phaser.Input.Keyboard.JustDown(this.spaceKey)) {
    this.fire();
}`;
const fire = (body: string) => `private fire(): void {\n${body
    .split("\n")
    .map((l) => (l ? "    " + l : l))
    .join("\n")}\n}`;

const config = gameConfig("GameScene", arcade(0), "#0f172a");
const mk = (p: { fields: string; create: string; update: string; methods?: string }) => program(scene("GameScene", "Game", { fields: p.fields, preload: PRELOAD, create: p.create, update: p.update, methods: p.methods }), config);

const taps = (from: number, every: number, count: number): InputEvent[] => {
    const out: InputEvent[] = [];
    for (let i = 0; i < count; i++) out.push(down(from + i * every, "SPACE"), up(from + i * every + 2, "SPACE"));
    return out;
};

const ALIEN_ROW = `for (let i = 0; i < 5; i++) {
    this.aliens.create(60 + i * 90, 40, "alien");
}`;
const SCORE_FIELDS = `private aliens!: Phaser.Physics.Arcade.Group;
private score = 0;
private scoreText!: Phaser.GameObjects.Text;`;

export const shooterMissions: Array<CodeMission> = [
    {
        kind: "code",
        id: "ship-move",
        world: 5,
        icon: "🚀",
        title: "Fly the ship",
        story: "Time for a shooter. The ship slides left and right along the bottom. You already know how to read the arrow keys. This time keep the ship inside the game with setCollideWorldBounds(true), or it can fly off the screen.",
        goal: "Keep the ship inside the screen, and move it left and right at 220 pixels per second. It stops when no key is held.",
        hint: "this.ship.setCollideWorldBounds(true) in create(). In update(): left is -220, right is 220, otherwise 0.",
        learned: "setCollideWorldBounds(true) stops a body at the edges of the world.",
        quiz: q("What stops the ship at the screen edge?", "setCollideWorldBounds(true)", "A tween", "A bigger velocity"),
        starter: mk({ fields: FIELDS, create: `${SHIP}\n// TODO: keep the ship inside the game`, update: "// TODO: move the ship" }),
        fixes: [
            ["// TODO: keep the ship inside the game", BOUNDS],
            ["// TODO: move the ship", MOVE],
        ],
        wrong: [[0, "this.ship.setBounce(1);"], [1, "if (this.cursors.left.isDown) {\n    this.ship.setVelocityX(-220);\n} else if (this.cursors.right.isDown) {\n    this.ship.setVelocityX(220);\n}"], [1, "this.ship.setVelocityX(0);"], [1, MOVE.split("220").join("22")]],
        run: { frames: 410, script: [down(5, "LEFT"), up(145, "LEFT"), down(150, "RIGHT"), up(180, "RIGHT"), down(250, "RIGHT"), up(400, "RIGHT")] },
        trace: (g) => bodies(g, "ship")[0]?.x ?? 0,
        check: (_g, t) => {
            const x = t as number[];
            const min = Math.min(...x);
            const max = Math.max(...x);
            if (min < 11.5) return "The ship flew off the left side. Keep it inside the world.";
            if (min > 12.5) return "Hold the left arrow: the ship should slide to the left edge.";
            if (Math.abs(x[240] - x[190]) > 1.5) return "The ship keeps sliding after you let go. Set the velocity to 0 when no key is held.";
            if (max > 468.5) return "The ship flew off the right side. Keep it inside the world.";
            return max > 467.5 ? null : "Hold the right arrow: the ship should slide to the right edge.";
        },
    },
    {
        kind: "code",
        id: "bullet-pool",
        world: 5,
        icon: "🔫",
        title: "Bullets from a pool",
        story: "Making and deleting objects all the time is slow. A pool reuses them: a group with maxSize holds at most 10 bullets. group.get(x, y) gives you an unused bullet, or makes one, or returns null when all 10 are flying. A bullet that left the screen is switched off with disableBody(true, true), so get can give it out again. A reused bullet needs enableBody(true, x, y, true, true) to switch its body back on.",
        goal: "Space fires a bullet upward at 300 pixels per second. Take it from the pool with get, switch it on with enableBody, and recycle bullets that leave the top of the screen.",
        hint: "In fire(): const bullet = this.bullets.get(x, y); if (bullet) { bullet.enableBody(true, x, y, true, true); bullet.setVelocityY(-300); }. In update(): disableBody(true, true) for active bullets with y < 0.",
        learned: "A pool (group with maxSize and get) reuses objects. disableBody(true, true) puts one back, enableBody(true, x, y, true, true) brings it out again.",
        quiz: q("What does bullets.get() return when the pool is full?", "null", "A new bullet anyway", "The oldest bullet"),
        starter: mk({
            fields: BULLET_FIELDS,
            create: `${SHIP}\n${BOUNDS}\n${BULLET_SETUP}`,
            update: `${MOVE}\n\n${FIRE_KEY}\n\n// TODO: recycle bullets that left the screen`,
            methods: fire("// TODO: take a bullet from the pool and shoot it upward"),
        }),
        fixes: [
            ["// TODO: take a bullet from the pool and shoot it upward", FIRE_BODY],
            ["// TODO: recycle bullets that left the screen", RECYCLE],
        ],
        wrong: [[0, `const bullet = this.bullets.get(this.ship.x, this.ship.y - 16) as Phaser.Physics.Arcade.Sprite | null;\nif (bullet) {\n    bullet.setVelocityY(-300);\n}`], [1, "// nothing"], [0, `const bullet = this.bullets.create(this.ship.x, this.ship.y - 16, "bullet") as Phaser.Physics.Arcade.Sprite;\nbullet.setVelocityY(-300);`], [0, FIRE_BODY.replace("-300", "300")]],
        run: { frames: 830, script: taps(10, 20, 40) },
        trace: (g) => {
            const all = bodies(g, "bullet");
            return [all.filter((b) => b.active).length, all.length];
        },
        check: (_g, t) => {
            const s = t as number[][];
            let rises = 0;
            for (let i = 1; i < s.length; i++) if (s[i][0] > s[i - 1][0]) rises++;
            const total = Math.max(...s.map((v) => v[1]));
            if (total === 0) return "Press Space: no bullet appeared. Use this.bullets.get(...) in fire().";
            if (total > 10) return "More than 10 bullets exist. Use get() so the pool of 10 is reused.";
            if (rises < 25) return `Only ${rises} of 40 shots fired. When 10 bullets are out, the next shot needs a free one: switch off bullets that left the screen, and switch reused bullets back on with enableBody.`;
            return null;
        },
    },
    {
        kind: "code",
        id: "spawn-timer",
        world: 5,
        icon: "⏲",
        title: "Waves of aliens",
        story: "this.time.addEvent runs a function after a delay, in milliseconds. With loop: true it runs again and again. That is how you spawn enemies on a rhythm. Phaser.Math.Between(a, b) picks a whole number from a to b.",
        goal: "Every 500 ms, create an alien at a random x (Phaser.Math.Between(20, 460)) and y = -10, falling down with velocity 60.",
        hint: 'this.time.addEvent({ delay: 500, loop: true, callback: () => { const alien = this.aliens.create(Phaser.Math.Between(20, 460), -10, "alien"); alien.setVelocityY(60); } })',
        learned: "time.addEvent({ delay, loop, callback }) repeats a function. Phaser.Math.Between gives random whole numbers.",
        quiz: q("What does loop: true do in addEvent?", "Repeats the callback every delay", "Runs it once", "Stops the game"),
        starter: mk({
            fields: `${FIELDS}\nprivate aliens!: Phaser.Physics.Arcade.Group;`,
            create: `${SHIP}\n${BOUNDS}\nthis.aliens = this.physics.add.group();\n\n// TODO: spawn an alien every 500 ms`,
            update: MOVE,
        }),
        fixes: [["// TODO: spawn an alien every 500 ms", `this.time.addEvent({\n    delay: 500,\n    loop: true,\n    callback: () => {\n        const x = Phaser.Math.Between(20, 460);\n        const alien = this.aliens.create(x, -10, "alien") as Phaser.Physics.Arcade.Sprite;\n        alien.setVelocityY(60);\n    },\n});`]],
        wrong: [`this.time.addEvent({\n    delay: 5000,\n    loop: true,\n    callback: () => {\n        const alien = this.aliens.create(100, -10, "alien") as Phaser.Physics.Arcade.Sprite;\n        alien.setVelocityY(60);\n    },\n});`, `this.time.addEvent({\n    delay: 500,\n    callback: () => {\n        const alien = this.aliens.create(100, -10, "alien") as Phaser.Physics.Arcade.Sprite;\n        alien.setVelocityY(60);\n    },\n});`, `this.time.addEvent({\n    delay: 500,\n    loop: true,\n    callback: () => {\n        this.aliens.create(100, -10, "alien");\n    },\n});`],
        run: { frames: 200 },
        check: (g) => {
            const a = bodies(g, "alien");
            if (a.length < 5) return `After 3 seconds I expect about 6 aliens, one every 500 ms. I see ${a.length}.`;
            if (a.length > 7) return `Too many aliens: ${a.length}. One every 500 ms is about 6 in 3 seconds.`;
            if (!a.some((s) => s.body.velocity.y === 60)) return "The aliens should fall with velocity y = 60.";
            const xs = new Set(a.map((s) => Math.round(s.x)));
            return xs.size >= 3 ? null : "Give each alien a random x with Phaser.Math.Between(20, 460).";
        },
    },
    {
        kind: "code",
        id: "shoot-score",
        world: 5,
        icon: "🎯",
        title: "Hit and score",
        story: "Now the bullets and the aliens meet. An overlap between two groups calls your function for each pair that touches, with one bullet and one alien. Switch both off, add 10 points, and update the score text. Five aliens sit in a row at the top. The ship will fire from the middle, then from the second column.",
        goal: "When a bullet touches an alien: disable both with disableBody(true, true), add 10 to the score and update the text.",
        hint: 'this.physics.add.overlap(this.bullets, this.aliens, (bullet, alien) => { (bullet as ...).disableBody(true, true); (alien as ...).disableBody(true, true); this.score += 10; this.scoreText.setText("Score: " + this.score); })',
        learned: "overlap(groupA, groupB, callback) gives you one object from each group. disableBody(true, true) removes it from play.",
        quiz: q("What does overlap(this.bullets, this.aliens, fn) pass to fn?", "One bullet and one alien that touch", "All bullets", "The score"),
        starter: mk({
            fields: `${BULLET_FIELDS}\n${SCORE_FIELDS}`,
            create: `${SHIP}\n${BOUNDS}\n${BULLET_SETUP}\n\nthis.aliens = this.physics.add.group({ allowGravity: false });\n${ALIEN_ROW}\n\nthis.scoreText = this.add.text(8, 8, "Score: 0", { fontSize: "16px", color: "#ffffff" });\n\n// TODO: bullets hit aliens`,
            update: `${MOVE}\n\n${FIRE_KEY}\n\n${RECYCLE}`,
            methods: fire(FIRE_BODY),
        }),
        fixes: [["// TODO: bullets hit aliens", `this.physics.add.overlap(this.bullets, this.aliens, (bullet, alien) => {\n    (bullet as Phaser.Physics.Arcade.Sprite).disableBody(true, true);\n    (alien as Phaser.Physics.Arcade.Sprite).disableBody(true, true);\n    this.score += 10;\n    this.scoreText.setText("Score: " + this.score);\n});`]],
        wrong: [`this.physics.add.overlap(this.bullets, this.aliens, (bullet, alien) => {\n    (bullet as Phaser.Physics.Arcade.Sprite).disableBody(true, true);\n    this.score += 10;\n    this.scoreText.setText("Score: " + this.score);\n});`, `this.physics.add.overlap(this.bullets, this.aliens, (bullet, alien) => {\n    (bullet as Phaser.Physics.Arcade.Sprite).disableBody(true, true);\n    (alien as Phaser.Physics.Arcade.Sprite).disableBody(true, true);\n    this.score += 10;\n});`, `this.physics.add.overlap(this.bullets, this.aliens, (bullet, alien) => {\n    (bullet as Phaser.Physics.Arcade.Sprite).disableBody(true, true);\n    (alien as Phaser.Physics.Arcade.Sprite).disableBody(true, true);\n    this.score += 1;\n    this.scoreText.setText("Score: " + this.score);\n});`, `this.physics.add.collider(this.ship, this.aliens);`],
        run: { frames: 170, script: [...taps(5, 1, 1), down(60, "LEFT"), up(85, "LEFT"), ...taps(90, 1, 1)] },
        check: (g) => {
            const left = bodies(g, "alien").filter((a) => a.active).length;
            if (left === 5) return "No alien was hit. Add an overlap between this.bullets and this.aliens.";
            if (!hasText(g, /^Score: 20$/)) return `Two aliens were shot, so the score text should say Score: 20. I see: ${textValues(g).join(" | ")}`;
            return left === 3 ? null : `Shot aliens must disappear. ${left} are still active, expected 3.`;
        },
    },
];
