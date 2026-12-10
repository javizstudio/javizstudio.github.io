// World 4: a platformer. Jump, platforms, coins, an enemy.
import { arcade, gameConfig, program, scene } from "./code";
import { bodies, hasText, images, textValues } from "./inspect";
import type { InputEvent } from "./runner";
import type { CodeMission } from "./types";

type Q = { question: string; options: [string, string, string]; answer: 0 };
const q = (question: string, right: string, w1: string, w2: string): Q => ({ question, options: [right, w1, w2], answer: 0 });

export const down = (frame: number, key: string): InputEvent => ({ frame, type: "keydown", key });
export const up = (frame: number, key: string): InputEvent => ({ frame, type: "keyup", key });

const FIELDS = `private player!: Phaser.Physics.Arcade.Sprite;
private platforms!: Phaser.Physics.Arcade.StaticGroup;
private cursors!: Phaser.Types.Input.Keyboard.CursorKeys;`;

const PRELOAD = `this.load.image("sky", "assets/sky.png");
this.load.image("platform", "assets/platform.png");
this.load.image("player", "assets/player.png");
this.load.image("coin", "assets/coin.png");
this.load.image("enemy", "assets/enemy.png");`;

const WORLD = `this.add.image(240, 160, "sky");

this.platforms = this.physics.add.staticGroup();
for (let i = 0; i < 5; i++) {
    this.platforms.create(48 + i * 96, 312, "platform");
}

this.player = this.physics.add.sprite(20, 200, "player");
this.player.setCollideWorldBounds(true);
this.cursors = this.input.keyboard!.createCursorKeys();`;

const COLLIDER = "this.physics.add.collider(this.player, this.platforms);";

const MOVE = `if (this.cursors.left.isDown) {
    this.player.setVelocityX(-160);
} else if (this.cursors.right.isDown) {
    this.player.setVelocityX(160);
} else {
    this.player.setVelocityX(0);
}`;

const JUMP = `if (this.cursors.up.isDown && (this.player.body as Phaser.Physics.Arcade.Body).touching.down) {
    this.player.setVelocityY(-330);
}`;

const COINS = `this.coins = this.physics.add.group({
    key: "coin",
    repeat: 9,
    setXY: { x: 40, y: 0, stepX: 40 },
});
this.physics.add.collider(this.coins, this.platforms);`;

const SCORE_FIELDS = `private coins!: Phaser.Physics.Arcade.Group;
private score = 0;
private scoreText!: Phaser.GameObjects.Text;`;

const SCORE_TEXT = `this.scoreText = this.add.text(8, 8, "Score: 0", { fontSize: "16px", color: "#0f172a" });`;

const COLLECT = `this.physics.add.overlap(this.player, this.coins, (player, coin) => {
    (coin as Phaser.Physics.Arcade.Sprite).disableBody(true, true);
    this.score += 1;
    this.scoreText.setText("Score: " + this.score);
});`;

const ENEMY = `this.enemy = this.physics.add.sprite(300, 296, "enemy");
(this.enemy.body as Phaser.Physics.Arcade.Body).setAllowGravity(false);`;

const TWEEN = `this.tweens.add({ targets: this.enemy, x: 420, duration: 1500, yoyo: true, repeat: -1 });`;

const cfg = gameConfig("GameScene", arcade(600), "#0ea5e9");
const mk = (parts: { fields?: string; create: string; update?: string }) =>
    program(scene("GameScene", "Game", { fields: parts.fields ?? FIELDS, preload: PRELOAD, create: parts.create, update: parts.update }), cfg);

export const platformerMissions: Array<CodeMission> = [
    {
        kind: "code",
        id: "collider",
        world: 3,
        icon: "🧱",
        title: "Stand on the ground",
        story: "A static group holds things that never move, like platforms. Physics bodies fall through each other unless you add a collider. A collider says: these two groups are solid to each other. The player has gravity (600), so right now it falls through the ground.",
        goal: "Add a collider between the player and the platforms so the player stands on the ground.",
        hint: "this.physics.add.collider(this.player, this.platforms)",
        learned: "A collider makes two bodies solid to each other. Static groups are for things that never move.",
        quiz: q("What do you need so a falling sprite stops on a platform?", "A collider between them", "A bigger gravity", "A tween"),
        starter: mk({ create: `${WORLD}\n\n// TODO: make the player stand on the platforms`, fields: FIELDS }),
        fixes: [["// TODO: make the player stand on the platforms", COLLIDER]],
        wrong: ["this.physics.add.overlap(this.player, this.platforms);", "this.physics.add.collider(this.platforms, this.platforms);", "this.physics.add.collider(this.player, this.player);"],
        run: { frames: 120 },
        check: (g) => {
            const p = bodies(g, "player")[0];
            if (!p) return "The player is missing.";
            if (p.y > 300) return "The player fell through the ground. Add a collider.";
            return Math.abs(p.y - 292) < 2 && p.body.touching.down ? null : "The player should be standing on the platforms (y about 292).";
        },
    },
    {
        kind: "code",
        id: "cursor-move",
        world: 3,
        icon: "⌨",
        title: "Walk with the arrow keys",
        story: "this.input.keyboard.createCursorKeys() gives you left, right, up, down, space and shift keys. Each has isDown. Check them in update() and set the player's velocity. Remember to stop when no key is held, or the player keeps sliding.",
        goal: "Left arrow: velocity -160. Right arrow: velocity 160. No key: velocity 0.",
        hint: "if (left.isDown) setVelocityX(-160); else if (right.isDown) setVelocityX(160); else setVelocityX(0);",
        learned: "createCursorKeys gives keys with isDown. Set velocity in update(), and set it to 0 when no key is held.",
        quiz: q("Where do you usually read the keys?", "In update(), every frame", "In preload()", "Only once in create()"),
        starter: mk({ create: `${WORLD}\n\n${COLLIDER}`, update: "// TODO: walk left and right" }),
        fixes: [["// TODO: walk left and right", MOVE]],
        wrong: [`if (this.cursors.left.isDown) {\n    this.player.setVelocityX(-160);\n} else if (this.cursors.right.isDown) {\n    this.player.setVelocityX(160);\n}`, `if (this.cursors.left.isDown) {\n    this.player.setVelocityX(160);\n} else if (this.cursors.right.isDown) {\n    this.player.setVelocityX(-160);\n} else {\n    this.player.setVelocityX(0);\n}`, `if (this.cursors.right.isDown) {\n    this.player.setVelocityX(160);\n} else {\n    this.player.setVelocityX(0);\n}`],
        run: { frames: 140, script: [down(20, "RIGHT"), up(80, "RIGHT"), down(100, "LEFT"), up(130, "LEFT")] },
        trace: (g) => bodies(g, "player")[0]?.x ?? 0,
        check: (_g, t) => {
            const x = t as number[];
            if (x[79] < 160) return "Holding the right arrow should walk the player to the right.";
            if (Math.abs(x[100] - x[85]) > 1) return "The player keeps sliding after you let go. Set velocity to 0 when no key is held.";
            return x[139] < x[100] - 60 ? null : "Holding the left arrow should walk the player to the left.";
        },
    },
    {
        kind: "code",
        id: "jump",
        world: 3,
        icon: "🦘",
        title: "Jump",
        story: "A jump is a big upward velocity: negative y is up. But only jump from the ground, or the player can fly by holding the key. A body knows when it stands on something: body.touching.down is true. In TypeScript, body can be a few types, so cast it with as Phaser.Physics.Arcade.Body.",
        goal: "When the up arrow is held AND the player touches the ground, set velocity y to -330. Holding the key must not make the player fly.",
        hint: "if (this.cursors.up.isDown && (this.player.body as Phaser.Physics.Arcade.Body).touching.down) { this.player.setVelocityY(-330); }",
        learned: "A jump sets a negative velocity y. Check body.touching.down so the player can only jump from the ground.",
        quiz: q("Why check touching.down before jumping?", "So the player cannot jump in mid-air", "To make gravity stronger", "To make the jump higher"),
        starter: mk({ create: `${WORLD}\n\n${COLLIDER}`, update: `${MOVE}\n\n// TODO: jump, but only from the ground` }),
        fixes: [["// TODO: jump, but only from the ground", JUMP]],
        wrong: [`if (this.cursors.up.isDown) {\n    this.player.setVelocityY(-330);\n}`, `if (this.cursors.up.isDown && (this.player.body as Phaser.Physics.Arcade.Body).touching.down) {\n    this.player.setVelocityY(-60);\n}`, `if (this.cursors.up.isDown && (this.player.body as Phaser.Physics.Arcade.Body).touching.down) {\n    this.player.setVelocityY(330);\n}`],
        run: { frames: 220, script: [down(60, "UP"), up(200, "UP")] },
        trace: (g) => bodies(g, "player")[0]?.y ?? 0,
        check: (_g, t) => {
            const y = t as number[];
            const top = Math.min(...y.slice(55));
            if (top > 235) return "The player did not jump when the up arrow was held.";
            if (top < 190) return "The player jumped too high or flew. Only jump when touching.down is true.";
            return null;
        },
    },
    {
        kind: "code",
        id: "coins",
        world: 3,
        icon: "🪙",
        title: "A group of coins",
        story: "A group manages many objects at once. In a physics group you can give a config: key is the picture, repeat is how many EXTRA copies to make, and setXY is where the first one goes and the step between them. The coins fall, so they need a collider with the platforms too.",
        goal: 'Make 10 coins in a physics group: key "coin", repeat 9, setXY { x: 40, y: 0, stepX: 40 }. Add a collider so they rest on the platforms.',
        hint: 'this.physics.add.group({ key: "coin", repeat: 9, setXY: { x: 40, y: 0, stepX: 40 } }) and a collider with this.platforms.',
        learned: "A group config with key, repeat and setXY makes many sprites in one go. repeat: 9 makes 10 in total.",
        quiz: q("How many coins does repeat: 9 make?", "10", "9", "11"),
        starter: mk({ fields: `${FIELDS}\nprivate coins!: Phaser.Physics.Arcade.Group;`, create: `${WORLD}\n\n${COLLIDER}\n\n// TODO: make the 10 coins`, update: `${MOVE}\n\n${JUMP}` }),
        fixes: [["// TODO: make the 10 coins", COINS]],
        wrong: [`this.coins = this.physics.add.group({ key: "coin", repeat: 9, setXY: { x: 40, y: 0, stepX: 40 } });`, `this.coins = this.physics.add.group({ key: "coin", repeat: 4, setXY: { x: 40, y: 0, stepX: 40 } });\nthis.physics.add.collider(this.coins, this.platforms);`, `this.coins = this.physics.add.group({ key: "coin", repeat: 9, setXY: { x: 40, y: 0, stepX: 400 } });\nthis.physics.add.collider(this.coins, this.platforms);`],
        run: { frames: 120 },
        check: (g) => {
            const c = bodies(g, "coin");
            if (c.length !== 10) return `I count ${c.length} coins. I expect 10 (repeat: 9 makes 10).`;
            if (c.some((k) => k.y > 300)) return "The coins fall through the ground. Add a collider between the coins and the platforms.";
            const xs = c.map((k) => k.x).sort((a, b) => a - b);
            if (Math.abs(xs[0] - 40) > 1 || Math.abs(xs[9] - 400) > 1) return "The coins should go from x = 40 to x = 400, 40 apart.";
            return c.every((k) => Math.abs(k.y - 296) < 2) ? null : "The coins should rest on the platforms.";
        },
    },
    {
        kind: "code",
        id: "collect",
        world: 3,
        icon: "✨",
        title: "Collect coins, count points",
        story: "An overlap does not push things apart. It just tells you when two bodies touch, which is perfect for pickups. The callback receives the two objects. Hide a coin with disableBody(true, true): it turns off the body and hides the sprite. Then update the score text.",
        goal: "When the player overlaps a coin: disable and hide the coin, add 1 to the score, and update the text. Walking along the ground should end with Score: 10.",
        hint: 'this.physics.add.overlap(this.player, this.coins, (player, coin) => { coin.disableBody(true, true); this.score += 1; this.scoreText.setText("Score: " + this.score); })',
        learned: "overlap(a, b, callback) fires when bodies touch without pushing. disableBody(true, true) removes a pickup. setText updates the score.",
        quiz: q("What is the difference between overlap and collider?", "Overlap only reports touching. A collider also pushes apart", "Overlap is for text", "There is none"),
        starter: mk({
            fields: `${FIELDS}\n${SCORE_FIELDS}`,
            create: `${WORLD}\n\n${COLLIDER}\n\n${COINS}\n\n${SCORE_TEXT}\n\n// TODO: collect the coins`,
            update: `${MOVE}\n\n${JUMP}`,
        }),
        fixes: [["// TODO: collect the coins", COLLECT]],
        wrong: [`this.physics.add.overlap(this.player, this.coins, (player, coin) => {\n    this.score += 1;\n    this.scoreText.setText("Score: " + this.score);\n});`, `this.physics.add.overlap(this.player, this.coins, (player, coin) => {\n    (coin as Phaser.Physics.Arcade.Sprite).disableBody(true, true);\n});`, `this.physics.add.overlap(this.player, this.coins, (player, coin) => {\n    (coin as Phaser.Physics.Arcade.Sprite).disableBody(true, true);\n    this.score += 10;\n    this.scoreText.setText("Score: " + this.score);\n});`],
        run: { frames: 250, script: [down(70, "RIGHT")] },
        check: (g) => {
            const left = bodies(g, "coin").filter((c) => c.active).length;
            if (left > 0) return `${left} coins are still there. Walk through them: each one should disappear.`;
            return hasText(g, /^Score: 10$/) ? null : `The score text should say Score: 10. I see: ${textValues(g).join(" | ")}`;
        },
    },
    {
        kind: "code",
        id: "enemy-patrol",
        world: 3,
        icon: "👾",
        title: "An enemy that patrols",
        story: "Enemies often walk back and forth. A tween does that with one line, and it needs no update code. The enemy is a physics sprite so it can overlap with the player later, but gravity would pull it down, so its body has setAllowGravity(false).",
        goal: "Tween the enemy's x to 420 in 1500 ms, back again (yoyo), forever.",
        hint: "this.tweens.add({ targets: this.enemy, x: 420, duration: 1500, yoyo: true, repeat: -1 })",
        learned: "Tweens can drive physics sprites too. setAllowGravity(false) keeps a body from falling.",
        quiz: q("Why turn gravity off for this enemy?", "A tween moves it, and gravity would pull it down", "To make it faster", "Enemies are not affected anyway"),
        starter: mk({
            fields: `${FIELDS}\n${SCORE_FIELDS}\nprivate enemy!: Phaser.Physics.Arcade.Sprite;`,
            create: `${WORLD}\n\n${COLLIDER}\n\n${COINS}\n\n${SCORE_TEXT}\n\n${COLLECT}\n\n${ENEMY}\n\n// TODO: patrol with a tween`,
            update: `${MOVE}\n\n${JUMP}`,
        }),
        fixes: [["// TODO: patrol with a tween", TWEEN]],
        wrong: ["this.tweens.add({ targets: this.enemy, x: 420, duration: 1500 });", "this.tweens.add({ targets: this.enemy, x: 420, duration: 1500, yoyo: true });", "this.tweens.add({ targets: this.enemy, y: 100, duration: 1500, yoyo: true, repeat: -1 });"],
        run: { frames: 420 },
        trace: (g) => images(g, "enemy")[0]?.x ?? 0,
        check: (_g, t) => {
            const x = t as number[];
            if (Math.max(...x) < 415) return "The enemy should walk to x = 420.";
            const hi = x.findIndex((v) => v >= 419);
            if (!x.slice(hi).some((v) => v < 310)) return "The enemy should walk back to its start (yoyo).";
            return x.slice(300).some((v) => v > 330) || x[x.length - 1] > 301 ? null : "The enemy should keep patrolling forever (repeat: -1).";
        },
    },
    {
        kind: "code",
        id: "enemy-hit",
        world: 3,
        icon: "💥",
        title: "Game over",
        story: "When the player touches the enemy, the game should end. An overlap callback can show text and call this.physics.pause(), which freezes every body. The callback runs on every frame the two touch, so pausing also stops it from showing the text again and again.",
        goal: 'When the player overlaps the enemy: show the text Game Over at 240, 160 (size 32px), centred, and pause the physics.',
        hint: 'this.physics.add.overlap(this.player, this.enemy, () => { this.add.text(240, 160, "Game Over", { fontSize: "32px", color: "#ffffff" }).setOrigin(0.5); this.physics.pause(); })',
        learned: "An overlap callback is a good place for game over. this.physics.pause() freezes all bodies.",
        quiz: q("What would happen without this.physics.pause()?", "Game Over text would be added again every frame", "The game would run faster", "Nothing, it is optional"),
        starter: mk({
            fields: `${FIELDS}\n${SCORE_FIELDS}\nprivate enemy!: Phaser.Physics.Arcade.Sprite;`,
            create: `${WORLD}\n\n${COLLIDER}\n\n${COINS}\n\n${SCORE_TEXT}\n\n${COLLECT}\n\n${ENEMY}\n\n${TWEEN}\n\n// TODO: game over when the player touches the enemy`,
            update: `${MOVE}\n\n${JUMP}`,
        }),
        fixes: [["// TODO: game over when the player touches the enemy", `this.physics.add.overlap(this.player, this.enemy, () => {\n    this.add.text(240, 160, "Game Over", { fontSize: "32px", color: "#ffffff" }).setOrigin(0.5);\n    this.physics.pause();\n});`]],
        wrong: [`this.physics.add.overlap(this.player, this.enemy, () => {\n    this.add.text(240, 160, "Game Over", { fontSize: "32px", color: "#ffffff" }).setOrigin(0.5);\n});`, `this.physics.add.overlap(this.player, this.enemy, () => {\n    this.add.text(240, 160, "Game over", { fontSize: "32px", color: "#ffffff" }).setOrigin(0.5);\n    this.physics.pause();\n});`, `this.physics.add.overlap(this.player, this.enemy, () => {\n    this.physics.pause();\n});`],
        run: { frames: 320, script: [down(70, "RIGHT")] },
        check: (g) => {
            const n = textValues(g).filter((t) => /Game Over/.test(t)).length;
            if (n === 0) return "Walk into the enemy: the text Game Over should appear.";
            if (n > 1) return "The Game Over text was added many times. Pause the physics so the overlap stops firing.";
            return g.current?.physics.world.paused ? null : "Pause the physics with this.physics.pause().";
        },
    },
];
