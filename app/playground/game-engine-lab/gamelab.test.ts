/* eslint-disable @typescript-eslint/no-explicit-any */
// Checks Game Engine Lab: the TypeScript stripper (against the real TypeScript compiler, here in the test only),
// the physics (against hand-computed values), the SVG art, and every mission: solvable, not solved at the
// start, wrong answers rejected, quiz valid.
// Run with: npx tsx app/playground/game-engine-lab/gamelab.test.ts
import ts from "typescript";
import { Body, World, overlaps, separate } from "./arcade";
import { ASSETS, assetName, svgSize } from "./assets";
import { CHEAT } from "./cheatsheet";
import { evaluate, solutionOf, wrongCodes } from "./check";
import { Game } from "./engine";
import { missions, RANKS, WORLDS, rankFor } from "./missions";
import { PHASER_CDN, buildFrameHtml } from "./phaser-frame";
import { compile, createInstance, runHeadless } from "./runner";
import { STRIP_CASES } from "./strip-cases";
import { StripError, guardLoops, stripTypes } from "./strip";
import { parseSvg } from "./svgcheck";
import { bodies, hasText, images, layers, textValues } from "./inspect";

let failed = 0;
const fail = (msg: string) => {
    failed++;
    console.log(`✗ ${msg}`);
};
const eq = (name: string, got: unknown, want: unknown) => {
    if (JSON.stringify(got) !== JSON.stringify(want)) fail(`${name}: got ${JSON.stringify(got)}, want ${JSON.stringify(want)}`);
};
const near = (name: string, got: number, want: number, tol = 1e-9) => {
    if (!(Math.abs(got - want) <= tol)) fail(`${name}: got ${got}, want ${want} ± ${tol}`);
};
const ok = (name: string, cond: boolean) => {
    if (!cond) fail(name);
};

// ================= the type stripper =================
/** Tokens of JavaScript as the real TypeScript parser sees them, without ; and ( ) (TypeScript removes the brackets around casts) */
function tokens(js: string): string {
    const sf = ts.createSourceFile("x.js", js, ts.ScriptTarget.ESNext, true, ts.ScriptKind.JS);
    const out: string[] = [];
    const walk = (n: ts.Node) => {
        if (n.getChildCount(sf) === 0) {
            const t = n.getText(sf);
            if (t && t !== ";" && t !== "(" && t !== ")") out.push(t);
        } else n.getChildren(sf).forEach(walk);
    };
    walk(sf);
    return out.join(" ");
}
const reference = (code: string) =>
    ts
        .transpileModule(code, { compilerOptions: { target: ts.ScriptTarget.ESNext, module: ts.ModuleKind.ESNext, useDefineForClassFields: true } })
        .outputText.replace(/\nexport \{\};?\s*$/, "\n");

let stripChecked = 0;
let stripRun = 0;
for (const c of STRIP_CASES) {
    let mine = "";
    try {
        mine = stripTypes(c.code);
    } catch (e) {
        fail(`stripper threw on "${c.name}": ${(e as Error).message}`);
        continue;
    }
    if (tokens(mine) !== tokens(reference(c.code))) fail(`stripper differs from TypeScript on "${c.name}"\n   mine: ${tokens(mine)}\n    ref: ${tokens(reference(c.code))}`);
    else stripChecked++;
    if (/\bimport\b|\bexport\b/.test(c.code)) continue;
    try {
        new Function(mine);
    } catch (e) {
        fail(`stripped code is not valid JavaScript for "${c.name}": ${(e as Error).message}`);
        continue;
    }
    if (c.run) {
        const a = new Function(mine)();
        const b = new Function(reference(c.code))();
        if (JSON.stringify(a) !== JSON.stringify(b) || (a === undefined && !/return/.test(c.code))) fail(`"${c.name}" returns ${JSON.stringify(a)} but TypeScript's version returns ${JSON.stringify(b)}`);
        else stripRun++;
    }
    // line numbers must stay the same
    if (mine.split("\n").length !== c.code.split("\n").length) fail(`stripper changed the number of lines in "${c.name}"`);
}
ok("at least 80 strip snippets", STRIP_CASES.length >= 80);

// things the stripper refuses, with a clear message
const refused: Array<[string, string, RegExp]> = [
    ["enum", "enum Color { Red, Green }", /enum/],
    ["namespace", "namespace A { const x = 1; }", /namespace/],
    ["decorator", "@dec class A {}", /Decorators/],
    ["parameter property", "class A { constructor(private x: number) {} }", /constructor parameters/],
    ["unclosed bracket", "function f( { }", /Line 1/],
    ["unclosed string", "const a = 'x;\n", /not closed/],
];
for (const [name, code, re] of refused) {
    try {
        stripTypes(code);
        fail(`stripper should refuse ${name}`);
    } catch (e) {
        if (!(e instanceof StripError) || !re.test(e.message)) fail(`stripper refused ${name} with the wrong message: ${(e as Error).message}`);
    }
}
eq("error line numbers", (() => { try { stripTypes("const a = 1;\nconst b = 2;\nenum E { A }"); } catch (e) { return (e as StripError).line; } return 0; })(), 3);

// loop guard
{
    const g = guardLoops("while (x < 3) { x++; }\nfor (let i = 0; i < 3; i++) { y++; }\ndo { z++; } while (z < 3);\nfor (const a of [1]) y += a;");
    eq("guard inserted in 3 loops", (g.match(/__tick\(\);/g) ?? []).length, 3);
    for (const bad of ["while (true) x++;", "for (;;) y++;"]) {
        try {
            guardLoops(bad);
            fail(`guardLoops should refuse a loop without braces: ${bad}`);
        } catch (e) {
            ok("loop message", e instanceof StripError && /\{ \}/.test(e.message));
        }
    }
    const inst = createInstance("let n = 0; while (true) { n++; }\nnew Phaser.Game({});");
    ok("an endless loop stops with a message", !!inst.error && /loop/i.test(inst.error.message));
}

// compile: imports and exports
{
    const withImport = 'import Phaser from "phaser";\nexport class A extends Phaser.Scene { constructor() { super("A"); } }\nnew Phaser.Game({ width: 100, height: 100, scene: A });';
    const c = compile(withImport);
    ok("import Phaser and export class compile", c.ok);
    const r = runHeadless(withImport, { frames: 3 });
    ok("a game with import and export runs", !r.error && r.game?.current?.key === "A");
    ok("other imports are refused", !compile('import x from "lodash";\nnew Phaser.Game({});').ok);
    ok("syntax errors are reported", !compile("const = ;").ok);
    ok("window is hidden from the learner's code", (() => { const i = createInstance("window.alert(1);"); return !!i.error; })());
}

// ================= physics against hand-computed values =================
const dt = 1 / 60;
const owner = (x: number, y: number, w: number, h: number) => ({ x: x + w / 2, y: y + h / 2, displayWidth: w, displayHeight: h, originX: 0.5, originY: 0.5, active: true });
const mk = (x: number, y: number, w: number, h: number, isStatic = false) => new Body(owner(x, y, w, h), isStatic);

{
    // free fall: y after n steps is g * n * (n + 1) / 2 * dt^2  (semi-implicit Euler, like Arcade Physics)
    const w = new World(1000, 1000);
    w.gravity = { x: 0, y: 600 };
    const b = mk(0, 0, 10, 10);
    w.add(b);
    for (let i = 0; i < 60; i++) w.step(dt);
    near("free fall for 1 s: y = 305", b.go.y - 5, 305, 1e-6);
    near("free fall for 1 s: vy = 600", b.velocity.y, 600, 1e-9);
    for (let i = 0; i < 60; i++) w.step(dt);
    near("free fall for 2 s: y = 600*(120*121/2)/3600", b.go.y - 5, (600 * ((120 * 121) / 2)) / 3600, 1e-6);
}
{
    const w = new World(1000, 1000);
    const b = mk(0, 0, 10, 10);
    b.velocity.x = 120;
    b.velocity.y = -60;
    w.add(b);
    for (let i = 0; i < 30; i++) w.step(dt);
    near("velocity 120 for 0.5 s moves 60", b.go.x - 5, 60, 1e-9);
    near("velocity -60 for 0.5 s moves -30", b.go.y - 5, -30, 1e-9);
}
{
    // drag: 100 px/s with drag 50 loses 50 px/s each second
    const w = new World(10000, 10000);
    const b = mk(0, 0, 10, 10);
    b.velocity.x = 100;
    b.drag.x = 50;
    w.add(b);
    for (let i = 0; i < 60; i++) w.step(dt);
    near("drag after 1 s", b.velocity.x, 50, 1e-9);
    for (let i = 0; i < 90; i++) w.step(dt);
    near("drag stops at 0", b.velocity.x, 0, 1e-12);
    const c = mk(0, 0, 10, 10);
    c.velocity.x = 500;
    c.maxVelocity.x = 200;
    w.add(c);
    w.step(dt);
    near("max velocity", c.velocity.x, 200, 1e-12);
    const d = mk(0, 0, 10, 10);
    d.velocity.y = 100;
    d.allowGravity = false;
    w.gravity = { x: 0, y: 1000 };
    w.add(d);
    w.step(dt);
    near("allowGravity false", d.velocity.y, 100, 1e-12);
}
{
    // world bounds and bounce: box 10 high from y = 80 falling at 60 px/s in a 100 high world, bounce 0.5.
    // Each step moves 1. At step 10 the bottom is exactly 100. At step 11 it is 101, so y becomes 90 and vy = -30.
    const w = new World(100, 100);
    const b = mk(0, 80, 10, 10);
    b.velocity.y = 60;
    b.bounce.y = 0.5;
    b.collideWorldBounds = true;
    w.add(b);
    for (let i = 0; i < 10; i++) w.step(dt);
    near("bottom at 100 after 10 steps", b.go.y + 5, 100, 1e-9);
    ok("not blocked yet", !b.blocked.down);
    w.step(dt);
    near("clamped to the floor", b.go.y + 5, 100, 1e-9);
    near("bounce 0.5 gives -30", b.velocity.y, -30, 1e-9);
    ok("blocked.down and touching.down", b.blocked.down && b.touching.down && b.onFloor());
    w.step(dt);
    ok("flags clear when moving away", !b.blocked.down);
    near("moving up at -30 for one step", b.go.y + 5, 100 - 0.5, 1e-9);
    // left wall, ceiling, right wall
    const l = mk(5, 40, 10, 10);
    l.velocity.x = -120;
    l.bounce.x = 1;
    l.collideWorldBounds = true;
    w.add(l);
    for (let i = 0; i < 3; i++) w.step(dt);
    near("left wall: x = 0 and velocity flipped", l.go.x - 5, 0, 1e-9);
    near("left wall bounce 1", l.velocity.x, 120, 1e-9);
}
{
    // AABB resolution, vertical: A lands on a static floor, overlap of 5
    const a = mk(0, 15, 10, 10);
    a.prevX = 0;
    a.prevY = 5;
    a.velocity.y = 100;
    const floor = mk(-20, 20, 100, 10, true);
    ok("overlap is detected", overlaps(a, floor));
    ok("separate returns true", separate(a, floor, false));
    near("pushed up by 5", a.y, 10, 1e-12);
    near("bounce 0 stops it", a.velocity.y, 0, 1e-12);
    ok("touching.down", a.touching.down && floor.touching.up);
    ok("the static body did not move", floor.y === 20 && floor.x === -20);
    const b = mk(0, 15, 10, 10);
    b.prevY = 5;
    b.velocity.y = 100;
    b.bounce.y = 0.5;
    separate(b, floor, false);
    near("bounce 0.5 gives -50", b.velocity.y, -50, 1e-12);
    // horizontal: A hits a wall from the left
    const c = mk(18, 0, 10, 10);
    c.prevX = 8;
    c.prevY = 0;
    c.velocity.x = 60;
    const wall = mk(20, -5, 10, 30, true);
    separate(c, wall, false);
    near("pushed left by 8", c.x, 10, 1e-12);
    ok("touching.right", c.touching.right && wall.touching.left && !c.touching.down);
    near("velocity x is 0", c.velocity.x, 0, 1e-12);
    // from below: head hits a ceiling
    const d = mk(0, 24, 10, 10);
    d.prevY = 34;
    d.velocity.y = -80;
    const ceil = mk(-20, 20, 100, 10, true);
    separate(d, ceil, false);
    near("pushed down by 6", d.y, 30, 1e-12);
    ok("touching.up", d.touching.up);
    // a corner hit (not overlapping on either axis last frame): the shallower overlap is resolved
    const k = mk(14, 10, 10, 10);
    k.prevX = 4;
    k.prevY = 0;
    const kb = mk(20, 18, 10, 10, true);
    separate(k, kb, false);
    eq("corner hit: pushed up by 2 (overlap 2 in y, 4 in x)", [k.x, k.y], [14, 8]);
    // no overlap, no change
    const e = mk(0, 0, 10, 10);
    const f = mk(10, 0, 10, 10, true);
    ok("touching edges are not an overlap", !overlaps(e, f) && !separate(e, f, false));
    // two moving bodies, equal mass: they swap speeds when bounce is 1, and each moves half the overlap
    const p = mk(5, 0, 10, 10);
    p.prevX = 0;
    p.velocity.x = 100;
    p.bounce.x = 1;
    const q = mk(12, 0, 10, 10);
    q.prevX = 20;
    q.velocity.x = -100;
    q.bounce.x = 1;
    separate(p, q, false);
    near("p moves 1.5 left", p.x, 3.5, 1e-12);
    near("q moves 1.5 right", q.x, 13.5, 1e-12);
    near("p bounces back", p.velocity.x, -100, 1e-12);
    near("q bounces back", q.velocity.x, 100, 1e-12);
    const r = mk(5, 0, 10, 10);
    r.prevX = 0;
    r.velocity.x = 100;
    r.bounce.x = 1;
    const s = mk(12, 0, 10, 10);
    s.prevX = 20;
    s.bounce.x = 1;
    separate(r, s, false);
    near("a moving body hits a resting one: it stops (Newton's cradle)", r.velocity.x, 0, 1e-12);
    near("and the resting one moves off at 100", s.velocity.x, 100, 1e-12);
    // an immovable dynamic body is not pushed
    const g = mk(0, 15, 10, 10);
    g.prevY = 5;
    const h = mk(-20, 20, 100, 10);
    h.immovable = true;
    h.prevY = 20;
    separate(g, h, false);
    near("pushed out of an immovable body", g.y, 10, 1e-12);
    near("the immovable body stayed", h.y, 20, 1e-12);
}
{
    // a collider in a world: a box falling onto a static floor comes to rest on top of it
    const w = new World(1000, 1000);
    w.gravity = { x: 0, y: 600 };
    const box = mk(0, 0, 10, 10);
    const floor = mk(-50, 100, 200, 10, true);
    const go = { body: box };
    const fl = { body: floor };
    w.add(box);
    w.add(floor);
    w.addCollider(go, fl, false);
    for (let i = 0; i < 120; i++) w.step(dt);
    near("the box rests on the floor (top at 100)", box.y + 10, 100, 1e-9);
    ok("and knows it is standing", box.touching.down);
    // overlap tells but does not push
    const w2 = new World(1000, 1000);
    w2.gravity = { x: 0, y: 600 };
    const box2 = mk(0, 80, 10, 10);
    const area = mk(-50, 100, 200, 10, true);
    let hits = 0;
    w2.add(box2);
    w2.add(area);
    w2.addCollider({ body: box2 }, { body: area }, true, () => hits++);
    for (let i = 0; i < 30; i++) w2.step(dt);
    ok("an overlap fires but does not stop the box", hits > 0 && box2.y > 100);
    // a disabled body is ignored
    const w3 = new World(1000, 1000);
    w3.gravity = { x: 0, y: 600 };
    const off = mk(0, 0, 10, 10);
    off.enable = false;
    w3.add(off);
    w3.step(dt);
    near("disabled bodies do not move", off.y, 0, 1e-12);
}

// ================= scene systems: timers, tweens, animation, camera, tilemap, input, groups =================
const boot = `class S extends Phaser.Scene {
    constructor() { super("S"); }
    preload() {
        this.load.image("ball", "assets/ball.png");
        this.load.spritesheet("hero", "assets/hero.png", { frameWidth: 16, frameHeight: 24 });
        this.load.image("tiles", "assets/tiles.png");
    }
    create() { BODY }
    update(time, delta) { UPDATE }
}
new Phaser.Game({ width: 480, height: 320, physics: { default: "arcade", arcade: { gravity: { y: 0 } } }, scene: S });`;
const scene = (body: string, update = "") => boot.replace("BODY", body).replace("UPDATE", update);

{
    const r = runHeadless(scene(`this.n = 0; this.time.addEvent({ delay: 500, loop: true, callback: () => { this.n++; } }); this.time.delayedCall(1000, () => { this.once = (this.once || 0) + 1; });`), { frames: 125 });
    const s = r.game!.current as unknown as { n: number; once: number };
    eq("a looping timer fires 4 times in 2.08 s", s.n, 4);
    eq("delayedCall fires once", s.once, 1);
    const r2 = runHeadless(scene(`this.n = 0; this.time.addEvent({ delay: 100, repeat: 2, callback: () => { this.n++; } });`), { frames: 60 });
    eq("repeat: 2 means 3 runs", (r2.game!.current as unknown as { n: number }).n, 3);
}
{
    // tween: linear, 1000 ms from x = 0 to 100, halfway after 30 steps; yoyo returns; the end value is exact
    const r = runHeadless(scene(`this.o = { x: 0 }; this.tw = this.tweens.add({ targets: this.o, x: 100, duration: 1000 });`), { frames: 30 });
    near("a linear tween is halfway after 500 ms", (r.game!.current as unknown as { o: { x: number } }).o.x, 50, 0.01);
    const r2 = runHeadless(scene(`this.o = { x: 0 }; this.tweens.add({ targets: this.o, x: 100, duration: 1000 });`), { frames: 70 });
    near("a finished tween ends exactly on the target", (r2.game!.current as unknown as { o: { x: number } }).o.x, 100, 1e-9);
    const r3 = runHeadless(scene(`this.o = { x: 0 }; this.tweens.add({ targets: this.o, x: 100, duration: 1000, yoyo: true });`), { frames: 90 });
    near("yoyo: at 1.5 s the value is back at 50", (r3.game!.current as unknown as { o: { x: number } }).o.x, 50, 0.1);
    const r4 = runHeadless(scene(`this.o = { x: 10 }; this.tweens.add({ targets: this.o, x: "+=40", duration: 100 });`), { frames: 20 });
    near("+= is relative to the start value", (r4.game!.current as unknown as { o: { x: number } }).o.x, 50, 1e-9);
    const r5 = runHeadless(scene(`this.o = { x: 0 }; this.tweens.add({ targets: this.o, x: 100, duration: 1000, ease: "Quad.easeIn" });`), { frames: 30 });
    near("Quad.easeIn at 50% is 25%", (r5.game!.current as unknown as { o: { x: number } }).o.x, 25, 0.01);
    const r6 = runHeadless(scene(`this.o = { x: 0 }; this.tweens.add({ targets: this.o, x: 100, duration: 200, delay: 500 });`), { frames: 20 });
    near("a delayed tween has not started", (r6.game!.current as unknown as { o: { x: number } }).o.x, 0, 1e-9);
}
{
    // animation: 8 fps, frames 0..3, looping. Frame i lasts 125 ms.
    const body = `this.p = this.add.sprite(100, 100, "hero"); this.anims.create({ key: "w", frames: this.anims.generateFrameNumbers("hero", { start: 0, end: 3 }), frameRate: 8, repeat: -1 }); this.p.anims.play("w");`;
    const at = (frames: number) => (runHeadless(scene(body), { frames }).game!.current as unknown as { p: { frame: { name: number } } }).p.frame.name;
    eq("animation frame at 17 steps (283 ms)", at(17), 2);
    eq("animation frame at 40 steps (667 ms)", at(40), 1);
    eq("animation loops: at 70 steps (1167 ms)", at(70), 1);
    const once = runHeadless(scene(body.replace("repeat: -1", "repeat: 0")), { frames: 120 }).game!.current as unknown as { p: { frame: { name: number }; anims: { isPlaying: boolean } } };
    ok("an animation without repeat stops on its last frame", once.p.frame.name === 3 && !once.p.anims.isPlaying);
    const sheet = runHeadless(scene(body), { frames: 1 }).game!;
    eq("the hero sheet has 4 frames", sheet.textures.get("hero").frames, 4);
}
{
    // camera: follow, centre on target, and clamp to bounds
    const body = `this.t = this.add.rectangle(1000, 500, 10, 10, 0xffffff); this.cameras.main.setBounds(0, 0, 2000, 1000); this.cameras.main.startFollow(this.t);`;
    const cam = runHeadless(scene(body), { frames: 2 }).game!.current!.cameras.main;
    near("camera centres the target (x)", cam.scrollX, 1000 - 240, 1e-9);
    near("camera centres the target (y)", cam.scrollY, 500 - 160, 1e-9);
    const cam2 = runHeadless(scene(body.replace("1000, 500", "100, 50")), { frames: 2 }).game!.current!.cameras.main;
    near("camera stops at the left edge", cam2.scrollX, 0, 1e-9);
    near("camera stops at the top edge", cam2.scrollY, 0, 1e-9);
    const cam3 = runHeadless(scene(body.replace("1000, 500", "1990, 990")), { frames: 2 }).game!.current!.cameras.main;
    near("camera stops at the right edge", cam3.scrollX, 2000 - 480, 1e-9);
    near("camera stops at the bottom edge", cam3.scrollY, 1000 - 320, 1e-9);
    const lerp = runHeadless(scene(`this.t = this.add.rectangle(480, 160, 10, 10, 0xffffff); this.cameras.main.startFollow(this.t, false, 0.5, 0.5);`), { frames: 1 }).game!.current!.cameras.main;
    near("lerp 0.5 moves half the way in one frame", lerp.scrollX, 120, 1e-9);
}
{
    // tilemap: tiles from a 2D array, collisions, helpers
    const body = `const data = [[1,1,1,1],[1,0,0,1],[1,0,3,1],[1,1,1,1]]; const map = this.make.tilemap({ data, tileWidth: 16, tileHeight: 16 }); const ts = map.addTilesetImage("tiles"); this.layer = map.createLayer(0, ts, 0, 0); this.layer.setCollision([1]); this.map = map;`;
    const s = runHeadless(scene(body), { frames: 1 }).game!.current as unknown as { layer: any; map: any };
    eq("map size in pixels", [s.map.widthInPixels, s.map.heightInPixels], [64, 64]);
    eq("tile index from the array", [s.layer.getTileAt(0, 0).index, s.layer.getTileAt(1, 1).index, s.layer.getTileAt(2, 2).index], [1, 0, 3]);
    eq("collision flags", [s.layer.getTileAt(0, 0).collides, s.layer.getTileAt(1, 1).collides, s.layer.getTileAt(2, 2).collides], [true, false, false]);
    eq("worldToTile", [s.layer.worldToTileX(33), s.layer.worldToTileY(15.9)], [2, 0]);
    eq("outside the map", s.layer.getTileAt(9, 9), null);
    eq("the tileset is cut into 4 tiles", runHeadless(scene(body), { frames: 1 }).game!.textures.get("tiles").frames, 4);
    // a body walking into a wall tile stops at its edge: tile (3,1) is solid at x = 48
    const walk = scene(`${body} this.p = this.physics.add.sprite(24, 24, "ball"); this.p.setScale(0.25); this.physics.add.collider(this.p, this.layer);`, "this.p.setVelocityX(120);");
    const w = runHeadless(walk, { frames: 60 }).game!.current as unknown as { p: { x: number; y: number; body: Body } };
    near("stops against the wall tile (right edge at 48, ball is 8 wide)", w.p.x, 44, 1e-9);
    ok("blocked on the right", w.p.body.blocked.right);
}
{
    // input: keys, JustDown, pointer, events
    const body = `this.keys = this.input.keyboard.createCursorKeys(); this.space = this.input.keyboard.addKey(Phaser.Input.Keyboard.KeyCodes.SPACE); this.downs = 0; this.clicks = []; this.input.on("pointerdown", (p) => this.clicks.push([p.x, p.y, p.worldX, p.worldY])); this.input.keyboard.on("keydown-SPACE", () => { this.ev = (this.ev || 0) + 1; });`;
    const r = runHeadless(scene(body, `if (Phaser.Input.Keyboard.JustDown(this.space)) this.downs++;`), {
        frames: 40,
        script: [
            { frame: 3, type: "keydown", key: "LEFT" },
            { frame: 10, type: "keydown", key: "SPACE" },
            { frame: 20, type: "keyup", key: "SPACE" },
            { frame: 25, type: "keydown", key: "SPACE" },
            { frame: 26, type: "keyup", key: "LEFT" },
            { frame: 30, type: "pointerdown", x: 100, y: 50 },
        ],
    });
    const s = r.game!.current as unknown as { keys: { left: { isDown: boolean }; right: { isDown: boolean } }; downs: number; ev: number; clicks: number[][] };
    ok("left is up after keyup, right never down", !s.keys.left.isDown && !s.keys.right.isDown);
    eq("JustDown counts presses, not frames", s.downs, 2);
    eq("keydown-SPACE event", s.ev, 2);
    eq("pointer position", s.clicks, [[100, 50, 100, 50]]);
    const click = runHeadless(scene(`this.b = this.add.rectangle(100, 100, 40, 40, 0xff0000).setInteractive(); this.hits = 0; this.b.on("pointerdown", () => this.hits++);`), { frames: 10, script: [{ frame: 2, type: "pointerdown", x: 110, y: 90 }, { frame: 4, type: "pointerdown", x: 300, y: 300 }] });
    eq("setInteractive: only a click inside counts", (click.game!.current as unknown as { hits: number }).hits, 1);
}
{
    // groups: create, repeat and setXY, pooling with maxSize
    const g = runHeadless(scene(`this.g = this.physics.add.group({ key: "ball", repeat: 4, setXY: { x: 10, y: 20, stepX: 30, stepY: 5 } });`), { frames: 1 }).game!.current as unknown as { g: any };
    eq("repeat: 4 makes 5", g.g.getLength(), 5);
    eq("setXY steps", g.g.getChildren().map((c: { x: number; y: number }) => [c.x, c.y]), [[10, 20], [40, 25], [70, 30], [100, 35], [130, 40]]);
    const pool = runHeadless(scene(`this.g = this.physics.add.group({ defaultKey: "ball", maxSize: 2 }); this.a = this.g.get(1, 1); this.b = this.g.get(2, 2); this.c = this.g.get(3, 3); this.g.killAndHide(this.a); this.d = this.g.get(9, 9);`), { frames: 1 }).game!.current as unknown as { g: any; a: unknown; b: unknown; c: unknown; d: { x: number; active: boolean } };
    eq("a full pool gives null", pool.c, null);
    ok("a killed member is reused", pool.d === pool.a && pool.d.x === 9 && pool.d.active);
    eq("the pool never grows beyond maxSize", pool.g.getLength(), 2);
    const it = runHeadless(scene(`this.g = this.add.group(); for (let i = 0; i < 4; i++) { this.g.create(i, 0, "ball"); } this.seen = 0; this.g.children.iterate((c) => { this.seen++; return c.x < 1; });`), { frames: 1 }).game!.current as unknown as { seen: number };
    eq("iterate stops when the callback returns false", it.seen, 2);
    const dis = runHeadless(scene(`this.p = this.physics.add.sprite(0, 0, "ball"); this.p.setVelocity(100, 100); this.p.disableBody(true, true);`), { frames: 30 }).game!.current as unknown as { p: { x: number; visible: boolean; active: boolean } };
    ok("disableBody(true, true) stops and hides", dis.p.x === 0 && !dis.p.visible && !dis.p.active);
    const en = runHeadless(scene(`this.p = this.physics.add.sprite(0, 0, "ball"); this.p.disableBody(true, true); this.p.enableBody(true, 50, 60, true, true); this.p.setVelocityX(60);`), { frames: 30 }).game!.current as unknown as { p: { x: number; y: number; visible: boolean } };
    near("enableBody resets the position, then it moves", en.p.x, 50 + 30, 1e-6);
    ok("enableBody shows it again", en.p.visible && en.p.y === 60);
}
{
    // scenes: data, init order, the same object is reused, errors, physics must be configured
    const code = `class A extends Phaser.Scene { constructor() { super("A"); this.log = []; this.count = 0; }
        init(d) { this.log.push("init:" + JSON.stringify(d)); } preload() { this.log.push("preload"); } create() { this.log.push("create"); this.count++; if (this.count < 2) this.scene.start("B", { n: 7 }); } }
    class B extends Phaser.Scene { constructor() { super("B"); } init(d) { this.n = d.n; } create() { this.scene.start("A", { again: true }); } }
    new Phaser.Game({ width: 100, height: 100, scene: [A, B] });`;
    const r = runHeadless(code, { frames: 3 });
    const a = r.game!.scenes[0] as unknown as { log: string[]; count: number };
    eq("scene life order, and data goes to init", a.log, ["init:undefined", "preload", "create", 'init:{"again":true}', "preload", "create"]);
    eq("the same scene object is reused (fields keep their values)", a.count, 2);
    ok("scene.start from create switches before the first update", r.game!.current?.key === "A");
    const bad = runHeadless(`class A extends Phaser.Scene { constructor() { super("A"); } create() { this.physics.add.sprite(1, 1, "x"); } }\nnew Phaser.Game({ width: 100, height: 100, scene: A });`, { frames: 2 });
    ok("physics without the config is an error with a place", !!bad.error && /create/.test(bad.error.where));
    const missing = runHeadless(`class A extends Phaser.Scene { constructor() { super("A"); } create() { this.add.image(10, 10, "nothing"); } }\nnew Phaser.Game({ width: 100, height: 100, scene: A });`, { frames: 2 });
    ok("an unknown texture key gives the missing texture", !missing.error && images(missing.game!)[0].texture.missing);
    const noscene = runHeadless(`class A extends Phaser.Scene { constructor() { super("A"); } create() { this.scene.start("Nope"); } }\nnew Phaser.Game({ width: 100, height: 100, scene: A });`, { frames: 2 });
    ok("starting a scene that does not exist is an error", !!noscene.error && /Nope/.test(noscene.error.message));
    const seedA = runHeadless(scene(`this.r = [Phaser.Math.Between(1, 100), Phaser.Math.Between(1, 100)];`), { frames: 1, seed: 5 }).game!.current as unknown as { r: number[] };
    const seedB = runHeadless(scene(`this.r = [Phaser.Math.Between(1, 100), Phaser.Math.Between(1, 100)];`), { frames: 1, seed: 5 }).game!.current as unknown as { r: number[] };
    eq("the random numbers repeat with the same seed", seedA.r, seedB.r);
    ok("and stay in range", seedA.r.every((v) => v >= 1 && v <= 100));
    const snd = runHeadless(`class A extends Phaser.Scene { constructor() { super("A"); } create() { this.sound.play("zap"); } }\nnew Phaser.Game({ width: 100, height: 100, scene: A });`, { frames: 1 });
    ok("playing an unloaded sound is an error (like Phaser)", !!snd.error && /zap/.test(snd.error.message));
}

// ================= the pictures =================
{
    let sheets = 0;
    for (const [name, a] of Object.entries(ASSETS)) {
        const p = parseSvg(a.svg);
        if (!p.ok) {
            fail(`asset ${name} is not valid for the SVG reader: ${p.error}`);
            continue;
        }
        const size = svgSize(a.svg);
        if (!size || size.w !== a.w || size.h !== a.h) fail(`asset ${name}: viewBox ${JSON.stringify(size)} does not match ${a.w}x${a.h}`);
        if (a.w % a.fw !== 0 || a.h % a.fh !== 0) fail(`asset ${name}: the frame size does not divide the picture`);
        if (a.w > a.fw) sheets++;
    }
    eq("asset names come from file paths", [assetName("assets/ball.png"), assetName("/a/b/Coin.SVG?x=1"), assetName("hero")], ["ball", "coin", "hero"]);
    ok("at least two sprite sheets", sheets >= 2);
    ok("the reader rejects bad SVG", ["<svg><circle></svg>", "<svg><script>x</script></svg>", "<svg onload='x()'></svg>", "<svg></svg><svg></svg>", "hello", "<svg><circle r='1'></svg>"].every((s) => !parseSvg(s).ok));
    ok("the reader accepts good SVG with comments", parseSvg('<svg viewBox="0 0 1 1"><!-- hi --><circle r="1"/><g><rect/></g></svg>').ok);
}

// ================= the real Phaser view =================
{
    const html = buildFrameHtml('console.log("</script><script>alert(1)</script>");', { coin: "<svg/>" });
    ok("the frame loads Phaser from the CDN", html.includes(PHASER_CDN) && /phaser@\d+\.\d+\.\d+/.test(PHASER_CDN));
    ok("code cannot close the script tag", !html.includes("</script><script>alert"));
    ok("art overrides are passed on", html.includes('"coin":"<svg/>"'));
    ok("the frame reports back to the page", html.includes("postMessage"));
}

// ================= the course =================
let solved = 0;
let rejected = 0;
let notAtStart = 0;
let codeMissions = 0;
let svgMissions = 0;
let readMissions = 0;
const ids = new Set<string>();
const worldsSeen = new Set<number>();
for (const m of missions) {
    if (ids.has(m.id)) fail(`duplicate mission id ${m.id}`);
    ids.add(m.id);
    worldsSeen.add(m.world);
    if (m.world < 0 || m.world >= WORLDS.length) fail(`${m.id}: bad world`);
    if (new Set(m.quiz.options).size !== 3) fail(`${m.id}: quiz needs 3 distinct options`);
    if (!(m.quiz.answer >= 0 && m.quiz.answer < 3)) fail(`${m.id}: quiz answer out of range`);
    for (const f of ["story", "goal", "hint", "learned", "title", "icon"] as const) if (!m[f] || !m[f].trim()) fail(`${m.id}: empty ${f}`);
    if (m.kind === "read") {
        readMissions++;
        if (m.blocks.length < 2 || m.checklist.length < 4) fail(`${m.id}: reading missions need blocks and a checklist`);
        if (!/check the current (Phaser|docs)|Check the current/i.test(m.hint)) fail(`${m.id}: reading missions must say to check the current docs`);
        continue;
    }
    if (m.kind === "code") codeMissions++;
    else svgMissions++;
    // fixes must fit the starter
    for (const [from] of m.fixes) if (!m.starter.includes(from)) fail(`${m.id}: fix text not in the starter: ${from.slice(0, 40)}`);
    const sol = solutionOf(m);
    if (sol === m.starter) fail(`${m.id}: the solution equals the starter`);
    const start = evaluate(m, m.starter);
    if (start.passed) fail(`${m.id}: solved at the start`);
    else {
        notAtStart++;
        if (!start.message) fail(`${m.id}: failing without a message`);
    }
    const good = evaluate(m, sol);
    if (!good.passed) fail(`${m.id}: the solution is not accepted: ${good.message}`);
    else solved++;
    // solution works twice the same way
    if (m.kind === "code" && evaluate(m, sol).passed !== good.passed) fail(`${m.id}: not deterministic`);
    const wrong = wrongCodes(m);
    if (wrong.length < 2) fail(`${m.id}: needs at least 2 wrong answers`);
    for (const w of wrong) {
        if (w === sol) {
            fail(`${m.id}: a wrong answer equals the solution`);
            continue;
        }
        const v = evaluate(m, w);
        if (v.passed) fail(`${m.id}: this wrong answer was accepted:\n${w.slice(0, 300)}`);
        else {
            rejected++;
            if (!v.message) fail(`${m.id}: rejected without a message`);
        }
    }
    if (m.kind === "code") {
        // every starter and solution is valid TypeScript for the stripper, and agrees with the real compiler
        for (const code of [m.starter, sol]) {
            const c = compile(code);
            if (!c.ok) fail(`${m.id}: does not compile: ${c.error}`);
            else if (tokens(stripTypes(code)) !== tokens(reference(code))) fail(`${m.id}: the stripper differs from TypeScript on the mission code`);
        }
        // every API the solution uses is on the cheat sheet
        const used = sol.match(/this\.(?:physics\.add|physics\.world|physics|add|tweens|time|anims|load|input\.keyboard|input|cameras\.main|make|sound|scene|registry)\.\w+|\.(?:setBounce|setVelocity[XY]?|setCollideWorldBounds|disableBody|enableBody|startFollow|setCollision|getTileAt|setOrigin|setText|setScale|setInteractive)\b/g) ?? [];
        const cheat = CHEAT.map((r) => r.code).join(" ");
        for (const u of used) {
            const name = u.split(".").pop()!;
            if (!cheat.includes(name)) fail(`${m.id}: ${u} is not on the cheat sheet`);
        }
    }
}
ok("about 35 missions", missions.length >= 35 && missions.length <= 40);
eq("every world has missions", worldsSeen.size, WORLDS.length);
ok("the answer positions are spread", new Set(missions.map((m) => m.quiz.answer)).size === 3);
ok("ranks start at 0 and rise", RANKS.every((r, i) => i === 0 || r.from > RANKS[i - 1].from) && RANKS[0].from === 0);
eq("rank at the end", rankFor(missions.length, missions.length).title, "Game Maker");
for (const r of CHEAT) if (!/Phaser\./.test(r.docs)) fail(`cheat sheet row without a Phaser docs name: ${r.code}`);
ok("the cheat sheet has no duplicate rows", new Set(CHEAT.map((r) => r.code)).size === CHEAT.length);

// the first world's games really are the teaching examples: a spot check of a whole solved game
{
    const m = missions.find((x) => x.id === "collect")!;
    if (m.kind === "code") {
        const r = runHeadless(solutionOf(m), { frames: 250, script: m.run.script });
        ok("the collect solution ends with Score: 10 and no coins left", hasText(r.game!, /^Score: 10$/) && bodies(r.game!, "coin").every((c) => !c.active));
        ok("the platformer solution shows its texts", textValues(r.game!).length >= 1);
    }
    const t = missions.find((x) => x.id === "tilemap")!;
    if (t.kind === "code") {
        const r = runHeadless(solutionOf(t), { frames: 3 });
        eq("tilemap solution: one layer of 30 x 20 tiles", [layers(r.game!).length, layers(r.game!)[0].tiles.length, layers(r.game!)[0].tiles[0].length], [1, 20, 30]);
    }
}

// the Game class can also be used without a page (nothing reads the DOM)
ok("Game is a class", typeof Game === "function");

if (failed) {
    console.log(`\n${failed} problem(s)`);
    process.exit(1);
}
console.log(`all good: ${stripChecked} snippets match the real TypeScript output (${stripRun} also give the same result when run), ${missions.length} missions in ${WORLDS.length} worlds (${codeMissions} code, ${svgMissions} SVG art, ${readMissions} reading) - ${solved}/${codeMissions + svgMissions} solvable, ${notAtStart} not solved at the start, ${rejected} wrong answers rejected, physics and scene values match hand calculations`);
