// World 5: a top-down game. Tilemap from a 2D array, tile collision, camera, animation, pointer.
import { arcade, gameConfig, program, scene } from "./code";
import { bodies, layers } from "./inspect";
import type { CodeMission } from "./types";
import { down, up } from "./m-platformer";

type Q = { question: string; options: [string, string, string]; answer: 0 };
const q = (question: string, right: string, w1: string, w2: string): Q => ({ question, options: [right, w1, w2], answer: 0 });

const mapData = (w: number, h: number, wall: boolean) => `// The map is an array of rows. Each number is a tile: 0 grass, 1 wall, 3 flowers.
const data: number[][] = [];
for (let y = 0; y < ${h}; y++) {
    const row: number[] = [];
    for (let x = 0; x < ${w}; x++) {
        const edge = x === 0 || y === 0 || x === ${w - 1} || y === ${h - 1};
        ${wall ? "const wall = x === 20 && y >= 3 && y <= 16;\n        " : ""}const flower = (x * 7 + y * 3) % 11 === 0;
        row.push(edge${wall ? " || wall" : ""} ? 1 : flower ? 3 : 0);
    }
    data.push(row);
}`;

const MAKE_MAP = `const map = this.make.tilemap({ data: data, tileWidth: 16, tileHeight: 16 });
const tileset = map.addTilesetImage("tiles");`;
const LAYER = `const layer = map.createLayer(0, tileset!, 0, 0)!;`;
const PRE_TILES = `this.load.image("tiles", "assets/tiles.png");`;
const PRE_HERO = `this.load.spritesheet("hero", "assets/hero.png", { frameWidth: 16, frameHeight: 24 });`;
const PLAYER = `this.player = this.physics.add.sprite(240, 160, "hero");
this.player.setCollideWorldBounds(true);
this.cursors = this.input.keyboard!.createCursorKeys();`;
const FIELDS = `private player!: Phaser.Physics.Arcade.Sprite;
private cursors!: Phaser.Types.Input.Keyboard.CursorKeys;`;
const WALK = `this.player.setVelocity(0);
if (this.cursors.left.isDown) {
    this.player.setVelocityX(-120);
} else if (this.cursors.right.isDown) {
    this.player.setVelocityX(120);
}
if (this.cursors.up.isDown) {
    this.player.setVelocityY(-120);
} else if (this.cursors.down.isDown) {
    this.player.setVelocityY(120);
}`;
const COLLIDE = `layer.setCollision([1]);
this.physics.add.collider(this.player, layer);`;
const CAMERA = `this.physics.world.setBounds(0, 0, map.widthInPixels, map.heightInPixels);
this.cameras.main.setBounds(0, 0, map.widthInPixels, map.heightInPixels);
this.cameras.main.startFollow(this.player);`;

const config = gameConfig("GameScene", arcade(0), "#14532d");
const mk = (p: { fields?: string; preload: string; create: string; update?: string }) => program(scene("GameScene", "Game", { fields: p.fields, preload: p.preload, create: p.create, update: p.update }), config);

export const topdownMissions: Array<CodeMission> = [
    {
        kind: "code",
        id: "tilemap",
        world: 4,
        icon: "🗺",
        title: "A map from an array",
        story: "A tilemap builds a level from a grid of numbers. Each number says which tile picture to use. Give make.tilemap the data and the size of one tile. Then add the tileset (the picture that holds all tile images, here 4 tiles side by side) and create a layer to draw it.",
        goal: "Make the tilemap from data with 16 by 16 tiles, add the tileset image \"tiles\", and create layer 0.",
        hint: 'const map = this.make.tilemap({ data: data, tileWidth: 16, tileHeight: 16 }); const tileset = map.addTilesetImage("tiles"); map.createLayer(0, tileset!, 0, 0);',
        learned: "make.tilemap({ data, tileWidth, tileHeight }) reads a 2D array. addTilesetImage gives the tile pictures. createLayer draws them.",
        quiz: q("What does each number in the data array mean?", "Which tile picture to draw there", "How many seconds to wait", "The colour of the player"),
        starter: mk({ preload: PRE_TILES, create: `${mapData(30, 20, false)}\n\n// TODO: make the map, the tileset and the layer` }),
        fixes: [["// TODO: make the map, the tileset and the layer", `${MAKE_MAP}\nmap.createLayer(0, tileset!, 0, 0);`]],
        wrong: [`${MAKE_MAP}`, `const map = this.make.tilemap({ data: data, tileWidth: 32, tileHeight: 32 });\nconst tileset = map.addTilesetImage("tiles");\nmap.createLayer(0, tileset!, 0, 0);`, `const map = this.make.tilemap({ data: data, tileWidth: 16, tileHeight: 16 });\nmap.createLayer(0, "tiles", 0, 0);`],
        run: { frames: 5 },
        check: (g) => {
            const l = layers(g)[0];
            if (!l) return "I don't see a map layer. Did you call map.createLayer(...)?";
            if (l.tilemap.widthInPixels !== 480 || l.tilemap.heightInPixels !== 320) return "The map should be 480 by 320 pixels: 30 by 20 tiles of 16 pixels.";
            if (l.tileset.key !== "tiles") return 'Use the tileset image "tiles".';
            return l.getTileAt(0, 0)?.index === 1 ? null : "The map data looks wrong.";
        },
    },
    {
        kind: "code",
        id: "topdown-move",
        world: 4,
        icon: "🧭",
        title: "Walk in four directions",
        story: "In a top-down game there is no gravity, so you move on both axes. Start every frame by setting the velocity to 0 with setVelocity(0), then add speed for each key that is held. That way the player stops by itself when you let go.",
        goal: "Move at 120 pixels per second: left and right on x, up and down on y. Stop when no key is held.",
        hint: "this.player.setVelocity(0); then if left.isDown setVelocityX(-120)... and the same for up and down.",
        learned: "Reset the velocity to 0 each frame, then add speed for each held key. With no gravity, you control both x and y.",
        quiz: q("Why call setVelocity(0) at the start of update()?", "So the player stops when no key is held", "To hide the player", "To start the animation"),
        starter: mk({ fields: FIELDS, preload: `${PRE_TILES}\n${PRE_HERO}`, create: `${mapData(30, 20, false)}\n\n${MAKE_MAP}\nmap.createLayer(0, tileset!, 0, 0);\n\n${PLAYER}`, update: "// TODO: walk in four directions" }),
        fixes: [["// TODO: walk in four directions", WALK]],
        wrong: ["if (this.cursors.left.isDown) {\n    this.player.setVelocityX(-120);\n} else if (this.cursors.right.isDown) {\n    this.player.setVelocityX(120);\n}", "this.player.setVelocity(0);\nif (this.cursors.left.isDown) {\n    this.player.setVelocityX(-120);\n} else if (this.cursors.right.isDown) {\n    this.player.setVelocityX(120);\n}", WALK.split("120").join("12")],
        run: { frames: 100, script: [down(10, "RIGHT"), up(40, "RIGHT"), down(50, "DOWN"), up(80, "DOWN")] },
        trace: (g) => {
            const p = bodies(g, "hero")[0];
            return p ? [p.x, p.y] : [0, 0];
        },
        check: (_g, t) => {
            const p = t as number[][];
            const [x, y] = p[99];
            if (x < 290) return "Right arrow should walk the player right at 120 pixels per second.";
            if (y < 205) return "Down arrow should walk the player down.";
            return Math.abs(p[99][0] - p[60][0]) < 1 && Math.abs(p[99][1] - p[90][1]) < 1 ? null : "The player keeps moving after you let go. Reset the velocity each frame.";
        },
    },
    {
        kind: "code",
        id: "tile-collision",
        world: 4,
        icon: "🚧",
        title: "Walls you can't walk through",
        story: "Tiles do not collide by themselves. Tell the layer which tile numbers are solid with setCollision([1]). Then add a collider between the player and the layer, just like with a group. There is a wall of tiles at x = 20 now.",
        goal: "Make tile number 1 solid and add a collider between the player and the layer. Walking right should stop at the wall.",
        hint: "layer.setCollision([1]); this.physics.add.collider(this.player, layer);",
        learned: "layer.setCollision([indexes]) makes tiles solid. A collider with the layer stops bodies at them.",
        quiz: q("What does layer.setCollision([1]) do?", "Makes every tile with index 1 solid", "Deletes tile 1", "Moves the camera"),
        starter: mk({ fields: FIELDS, preload: `${PRE_TILES}\n${PRE_HERO}`, create: `${mapData(30, 20, true)}\n\n${MAKE_MAP}\n${LAYER}\n\n${PLAYER}\n\n// TODO: make the walls solid`, update: WALK }),
        fixes: [["// TODO: make the walls solid", COLLIDE]],
        wrong: ["layer.setCollision([2]);\nthis.physics.add.collider(this.player, layer);", "layer.setCollision([1]);", "this.physics.add.collider(this.player, layer);"],
        run: { frames: 120, script: [down(5, "RIGHT"), up(115, "RIGHT")] },
        trace: (g) => bodies(g, "hero")[0]?.x ?? 0,
        check: (_g, t) => {
            const x = (t as number[])[119];
            if (x > 314) return "The player walked through the wall. Make tile 1 solid and add a collider.";
            return x > 300 ? null : "The player should walk right until it touches the wall (x about 312).";
        },
    },
    {
        kind: "code",
        id: "camera",
        world: 4,
        icon: "🎥",
        title: "A camera that follows",
        story: "Big worlds do not fit on the screen. The camera shows a window onto the world. startFollow(target) keeps the target in the middle. setBounds keeps the camera inside the map so you never see empty space. The physics world has its own bounds, so set those to the map size too, or the player stops at the screen edge. This map is 960 by 640.",
        goal: "Set the physics world bounds and the camera bounds to the map size, and make the camera follow the player.",
        hint: "this.physics.world.setBounds(0, 0, map.widthInPixels, map.heightInPixels); this.cameras.main.setBounds(...same...); this.cameras.main.startFollow(this.player);",
        learned: "cameras.main.startFollow keeps a target centred. setBounds on the camera and on the physics world match them to the map size.",
        quiz: q("What does the camera's setBounds do?", "Stops the camera from showing outside the map", "Makes the player faster", "Adds a wall"),
        starter: mk({
            fields: FIELDS,
            preload: `${PRE_TILES}\n${PRE_HERO}`,
            create: `${mapData(60, 40, false)}\n\n${MAKE_MAP}\n${LAYER}\n\n${PLAYER.replace("(240, 160,", "(100, 100,")}\n\n${COLLIDE}\n\n// TODO: world bounds, camera bounds, follow`,
            update: WALK,
        }),
        fixes: [["// TODO: world bounds, camera bounds, follow", CAMERA]],
        wrong: ["this.cameras.main.setBounds(0, 0, map.widthInPixels, map.heightInPixels);", "this.cameras.main.startFollow(this.player);", "this.cameras.main.setBounds(0, 0, map.widthInPixels, map.heightInPixels);\nthis.cameras.main.startFollow(this.player);"],
        run: { frames: 310, script: [down(5, "RIGHT"), up(300, "RIGHT")] },
        trace: (g) => {
            const c = g.current!.cameras.main;
            return [c.scrollX, c.scrollY, bodies(g, "hero")[0]?.x ?? 0];
        },
        check: (_g, t) => {
            const s = t as number[][];
            if (s.some((v) => v[0] < -0.5 || v[1] < -0.5)) return "The camera shows empty space left of or above the map. Set the camera bounds.";
            const [sx, , px] = s[309];
            if (sx < 100) return "The camera should follow the player as it walks right.";
            if (px < 500) return "The player should be able to walk further than the screen. Set the physics world bounds to the map size.";
            return Math.abs(sx - (px - 240)) < 2 ? null : "The player should stay in the middle of the screen while it walks.";
        },
    },
    {
        kind: "code",
        id: "animation",
        world: 4,
        icon: "🚶",
        title: "Walking animation",
        story: "A sprite sheet holds frames side by side. Load it with load.spritesheet and the size of one frame. Then create an animation: the frames to play (generateFrameNumbers), how fast (frameRate in frames per second) and repeat: -1 to loop. Play it while the player moves, stop it when the player stops, and show frame 0 (standing).",
        goal: 'Create the animation "walk" from frames 0 to 3 at 8 frames per second, looping. While a key is held play it, otherwise stop and show frame 0.',
        hint: 'this.anims.create({ key: "walk", frames: this.anims.generateFrameNumbers("hero", { start: 0, end: 3 }), frameRate: 8, repeat: -1 }); then play("walk", true) when moving.',
        learned: "anims.create makes an animation from sheet frames. sprite.anims.play(key, true) plays it without restarting, anims.stop() stops it.",
        quiz: q("What does repeat: -1 mean for an animation?", "Loop forever", "Play backwards", "Play once"),
        starter: mk({
            fields: FIELDS,
            preload: `${PRE_TILES}\n${PRE_HERO}`,
            create: `${mapData(30, 20, false)}\n\n${MAKE_MAP}\nmap.createLayer(0, tileset!, 0, 0);\n\n${PLAYER}\n\n// TODO: create the walk animation`,
            update: `${WALK}\n\nconst moving = this.cursors.left.isDown || this.cursors.right.isDown || this.cursors.up.isDown || this.cursors.down.isDown;\n// TODO: play the animation while moving, stop when not`,
        }),
        fixes: [
            ["// TODO: create the walk animation", `this.anims.create({\n    key: "walk",\n    frames: this.anims.generateFrameNumbers("hero", { start: 0, end: 3 }),\n    frameRate: 8,\n    repeat: -1,\n});`],
            ["// TODO: play the animation while moving, stop when not", `if (moving) {\n    this.player.anims.play("walk", true);\n} else {\n    this.player.anims.stop();\n    this.player.setFrame(0);\n}`],
        ],
        wrong: [[0, `this.anims.create({\n    key: "walk",\n    frames: this.anims.generateFrameNumbers("hero", { start: 0, end: 1 }),\n    frameRate: 8,\n    repeat: -1,\n});`], [0, `this.anims.create({\n    key: "walk",\n    frames: this.anims.generateFrameNumbers("hero", { start: 0, end: 3 }),\n    frameRate: 1,\n    repeat: -1,\n});`], [1, `if (moving) {\n    this.player.anims.play("walk", true);\n}`], [1, `this.player.anims.play("walk", true);`]],
        run: { frames: 100, script: [down(10, "RIGHT"), up(70, "RIGHT")] },
        trace: (g) => {
            const p = bodies(g, "hero")[0];
            return p ? [p.frameIndex, p.anims.isPlaying ? 1 : 0] : [0, 0];
        },
        check: (_g, t) => {
            const s = t as number[][];
            const seen = new Set(s.slice(12, 70).map((v) => v[0]));
            if (seen.size < 4) return `While walking I only see ${seen.size} different frame(s). The walk should cycle through frames 0, 1, 2 and 3 (8 frames per second).`;
            const last = s[99];
            return last[0] === 0 && last[1] === 0 ? null : "When the player stops, stop the animation and show frame 0.";
        },
    },
    {
        kind: "code",
        id: "pointer",
        world: 4,
        icon: "👆",
        title: "Click and tap",
        story: "this.input.on('pointerdown', callback) runs when the mouse is pressed or a finger touches. The pointer has x and y on the screen, and worldX and worldY in the game world. When the camera has scrolled they are different, and objects live in world coordinates, so use worldX and worldY.",
        goal: "When the player clicks, move the player to the spot that was clicked, using pointer.worldX and pointer.worldY.",
        hint: 'this.input.on("pointerdown", (pointer: Phaser.Input.Pointer) => { this.player.setPosition(pointer.worldX, pointer.worldY); });',
        learned: "input.on('pointerdown', fn) handles mouse and touch. Use pointer.worldX and worldY for positions in the world, x and y for the screen.",
        quiz: q("When does pointer.worldX differ from pointer.x?", "When the camera has scrolled", "Never", "Only on phones"),
        starter: mk({
            fields: FIELDS,
            preload: `${PRE_TILES}\n${PRE_HERO}`,
            create: `${mapData(60, 40, false)}\n\n${MAKE_MAP}\n${LAYER}\n\n${PLAYER.replace("(240, 160,", "(100, 100,")}\n\n${COLLIDE}\n\n${CAMERA}\n\n// TODO: move the player to where you click`,
            update: WALK,
        }),
        fixes: [["// TODO: move the player to where you click", `this.input.on("pointerdown", (pointer: Phaser.Input.Pointer) => {\n    this.player.setPosition(pointer.worldX, pointer.worldY);\n});`]],
        wrong: [`this.input.on("pointerdown", (pointer: Phaser.Input.Pointer) => {\n    this.player.setPosition(pointer.x, pointer.y);\n});`, `this.input.on("pointerup", (pointer: Phaser.Input.Pointer) => {\n    this.player.setPosition(pointer.worldX, pointer.worldY);\n});`, `this.input.on("pointerdown", (pointer: Phaser.Input.Pointer) => {\n    this.player.setPosition(pointer.worldY, pointer.worldX);\n});`],
        run: { frames: 150, script: [down(5, "RIGHT"), up(105, "RIGHT"), { frame: 140, type: "pointerdown", x: 100, y: 100 }] },
        trace: (g) => {
            const p = bodies(g, "hero")[0];
            return [p?.x ?? 0, p?.y ?? 0, g.current!.cameras.main.scrollX];
        },
        check: (_g, t) => {
            const s = t as number[][];
            const scroll = s[139][2];
            if (scroll < 30) return "The camera should have scrolled before the click. Is the camera following the player?";
            const [x, y] = s[140];
            return Math.abs(x - (100 + scroll)) < 3 && Math.abs(y - 100) < 3 ? null : "The player should jump to the spot you click. The camera has scrolled, so use worldX and worldY.";
        },
    },
];
