// World 7: scenes. Menu, game, game over, passing data, restarting, and a sound note.
import { gameConfig, program, scene } from "./code";
import { hasText, images, sceneKey, textValues } from "./inspect";
import type { CodeMission } from "./types";

type Q = { question: string; options: [string, string, string]; answer: 0 };
const q = (question: string, right: string, w1: string, w2: string): Q => ({ question, options: [right, w1, w2], answer: 0 });

const title = (y: number, text: string, size = 24) => `this.add.text(240, ${y}, "${text}", { fontSize: "${size}px", color: "#ffffff" }).setOrigin(0.5);`;

const menuScene = (extra: string) => scene("MenuScene", "Menu", { create: `${title(120, "SPACE RUN", 32)}\n${title(180, "Click to start", 18)}\n${extra}` });
const playingScene = scene("GameScene", "Game", { create: title(160, "Playing") });

const GAME_TIMERS = `this.time.addEvent({
    delay: 500,
    loop: true,
    callback: () => {
        this.score += 10;
        this.label.setText("Score: " + this.score);
    },
});`;

export const sceneMissions: Array<CodeMission> = [
    {
        kind: "code",
        id: "scene-flow",
        world: 6,
        icon: "🚪",
        title: "Menu to game",
        story: "Most games have several scenes: a menu, the game, a game over screen. Each is its own class with its own key. Put them all in the config's scene list. The first one starts. From inside a scene, this.scene.start(\"Key\") stops this scene and starts another.",
        goal: 'Register both scenes in the config. In the menu, a click should start the "Game" scene.',
        hint: 'scene: [MenuScene, GameScene], and in the menu: this.input.once("pointerdown", () => { this.scene.start("Game"); })',
        learned: "The config lists every scene. The first one starts. this.scene.start(key) switches to another scene.",
        quiz: q("Which scene starts first?", "The first one in the scene list", "The one named Game", "The last one"),
        starter: program(menuScene("// TODO: start the Game scene on a click"), playingScene, gameConfig("[MenuScene]", "", "#312e81")),
        fixes: [
            ["// TODO: start the Game scene on a click", `this.input.once("pointerdown", () => {\n    this.scene.start("Game");\n});`],
            ["scene: [MenuScene],", "scene: [MenuScene, GameScene],"],
        ],
        wrong: [[0, `this.input.once("pointerdown", () => {\n    this.scene.start("game");\n});`], [0, `this.input.once("pointerdown", () => {\n    this.scene.start("Menu");\n});`], [0, `this.scene.start("Game");`], [1, "scene: [GameScene, MenuScene],"]],
        run: { frames: 30, script: [{ frame: 10, type: "pointerdown", x: 100, y: 100 }] },
        trace: (g) => sceneKey(g),
        check: (g, t) => {
            if ((t as string[])[5] !== "Menu") return "The game should start in the Menu scene and wait for a click.";
            if (sceneKey(g) !== "Game") return `After a click the scene should be Game, but it is ${sceneKey(g) || "none"}.`;
            return hasText(g, /Playing/) ? null : "The Game scene should show the text Playing.";
        },
    },
    {
        kind: "code",
        id: "scene-data",
        world: 6,
        icon: "📦",
        title: "Pass data to the next scene",
        story: "scene.start can carry data: this.scene.start('GameOver', { score: 40 }). The next scene receives it in its init(data) method, which runs before preload and create. Keep it in a field, because create() runs later. The game ends by itself after about two seconds.",
        goal: "Send the score to the GameOver scene. In init(), keep data.score in this.finalScore. The text should say Final score: 40.",
        hint: 'this.scene.start("GameOver", { score: this.score }) and this.finalScore = data.score',
        learned: "scene.start(key, data) passes an object. The next scene gets it in init(data).",
        quiz: q("Where does the next scene receive the data?", "In init(data)", "In update()", "In the config"),
        starter: program(
            scene("GameScene", "Game", {
                fields: "private score = 0;\nprivate label!: Phaser.GameObjects.Text;",
                create: `this.label = this.add.text(8, 8, "Score: 0", { fontSize: "16px", color: "#ffffff" });\n${GAME_TIMERS}\nthis.time.delayedCall(2100, () => {\n    // TODO: send the score to the next scene\n});`,
            }),
            scene("GameOverScene", "GameOver", {
                fields: "private finalScore = 0;",
                init: "// TODO: keep the score you were sent",
                create: `this.add.text(240, 160, "Final score: " + this.finalScore, { fontSize: "24px", color: "#ffffff" }).setOrigin(0.5);`,
            }),
            gameConfig("[GameScene, GameOverScene]", "", "#312e81"),
        ),
        fixes: [
            ["// TODO: send the score to the next scene", `this.scene.start("GameOver", { score: this.score });`],
            ["// TODO: keep the score you were sent", "this.finalScore = data.score;"],
        ],
        wrong: [[0, `this.scene.start("GameOver");`], [0, `this.scene.start("GameOver", { score: 0 });`], [1, "// forgot"]],
        run: { frames: 150 },
        check: (g) => {
            if (sceneKey(g) !== "GameOver") return "After about 2 seconds the GameOver scene should start.";
            if (hasText(g, /Final score: 40$/)) return null;
            return `The GameOver text should say Final score: 40. I see: ${textValues(g).join(" | ")}`;
        },
    },
    {
        kind: "code",
        id: "scene-restart",
        world: 6,
        icon: "🔁",
        title: "Play again: reset your state",
        story: "A classic trap. Phaser makes each scene object ONCE. When you start a scene again it is the same object, and fields like score keep their old values. create() runs again but your field does not reset by itself. So set your starting values inside create() (or init). In this game the round ends after 1.1 seconds, then a click plays again.",
        goal: "Make every round start with Score: 0, even after a round that ended with a higher score.",
        hint: "Put this.score = 0; at the top of create(), before the text is made.",
        learned: "A scene object is reused when it restarts. Reset fields in create() or init() so each round starts fresh.",
        quiz: q("Why did the score not start from 0 on the second round?", "The scene object is reused, so its fields keep old values", "Phaser saves scores for you", "The timer is broken"),
        starter: program(
            scene("GameScene", "Game", {
                fields: "private score = 0;\nprivate label!: Phaser.GameObjects.Text;",
                create: `// TODO: start every round from zero\nthis.label = this.add.text(8, 8, "Score: " + this.score, { fontSize: "16px", color: "#ffffff" });\n${GAME_TIMERS}\nthis.time.delayedCall(1100, () => {\n    this.scene.start("GameOver");\n});`,
            }),
            scene("GameOverScene", "GameOver", {
                create: `${title(150, "Game over")}\n${title(190, "Click to play again", 16)}\nthis.input.once("pointerdown", () => {\n    this.scene.start("Game");\n});`,
            }),
            gameConfig("[GameScene, GameOverScene]", "", "#312e81"),
        ),
        fixes: [["// TODO: start every round from zero", "this.score = 0;"]],
        wrong: ["this.score = 10;", "// no reset", "this.score += 0;"],
        run: { frames: 112, script: [{ frame: 100, type: "pointerdown", x: 100, y: 100 }] },
        trace: (g) => sceneKey(g),
        check: (g, t) => {
            const keys = t as string[];
            if (!keys.includes("GameOver")) return "The round should end in the GameOver scene.";
            if (keys[keys.length - 1] !== "Game") return "A click on the GameOver scene should start the Game scene again.";
            return hasText(g, /^Score: 0$/) ? null : `The second round should start at Score: 0. I see: ${textValues(g).join(" | ")}`;
        },
    },
    {
        kind: "code",
        id: "sound-note",
        world: 6,
        icon: "🔊",
        title: "Sound (a note)",
        story: "Phaser plays sound with the same pattern as pictures: load in preload, play later. load.audio takes a key and one or more files (mp3 and ogg, so every browser can play one). this.sound.play(key) plays it. Browsers only allow sound after a click or tap. This lab does not play audio. It writes down which sounds you asked for, and checks that list.",
        goal: 'Load the audio key coin from "assets/coin.mp3" and "assets/coin.ogg". When the coin is clicked, play the sound coin and destroy the coin.',
        hint: 'this.load.audio("coin", ["assets/coin.mp3", "assets/coin.ogg"]) in preload, and this.sound.play("coin"); this.coin.destroy(); in the click handler.',
        learned: "load.audio(key, files) then this.sound.play(key). Browsers need a click first. Asking for a key you never loaded is an error.",
        quiz: q("Why does a page need a click before sound plays?", "Browsers block autoplay sound", "Phaser has a bug", "Sound files are too big"),
        starter: program(
            scene("GameScene", "Game", {
                fields: "private coin!: Phaser.GameObjects.Image;",
                preload: `this.load.image("coin", "assets/coin.png");\n// TODO: load the coin sound`,
                create: `this.coin = this.add.image(240, 160, "coin").setScale(3).setInteractive();\nthis.coin.on("pointerdown", () => {\n    // TODO: play the sound and remove the coin\n});`,
            }),
            gameConfig("GameScene", "", "#312e81"),
        ),
        fixes: [
            ["// TODO: load the coin sound", `this.load.audio("coin", ["assets/coin.mp3", "assets/coin.ogg"]);`],
            ["// TODO: play the sound and remove the coin", `this.sound.play("coin");\nthis.coin.destroy();`],
        ],
        wrong: [[1, "this.coin.destroy();"], [1, "this.sound.play(\"coin\");"], [0, "// forgot to load"], [1, `this.sound.play("coins");\nthis.coin.destroy();`]],
        run: { frames: 20, script: [{ frame: 5, type: "pointerdown", x: 240, y: 160 }] },
        check: (g) => {
            const log = g.soundLog;
            if (!log.length) return "No sound was played yet. Click the coin, and call this.sound.play(\"coin\").";
            if (log.join() !== "coin") return `I expected one play of "coin". The sounds played: ${log.join(", ")}.`;
            return images(g, "coin").some((c) => !c.destroyed) ? "The coin should be destroyed after the click." : null;
        },
    },
];
