// Story Studio runtime. Every script is a thread. All threads run in a fixed-step loop (30 frames a second).
// A thread runs until it has to wait: a wait, a say, a glide frame, or the end of one loop round.
// Then the next thread gets its turn. Same program and same inputs always give the same run.
import type { Block, Program, Script } from "./blocks";

export const FPS = 30;
export const STAGE_X = 240;
export const STAGE_Y = 180;
/** Most blocks one frame may run. A guard against messages that call each other forever. */
export const MAX_OPS = 5000;
export const MAX_FRAMES = 1800;

export type Kind = "cat" | "robot" | "dragon" | "ball";
export const KINDS: Kind[] = ["cat", "robot", "dragon", "ball"];
/** Size of the touch circle at 100% size. */
export const RADIUS: Record<Kind, number> = { cat: 34, robot: 34, dragon: 40, ball: 26 };
export const COSTUMES = 3;
export const NAMES: Record<Kind, string> = { cat: "Mango", robot: "Bolt", dragon: "Ember", ball: "Bouncy" };
export const MIN_SIZE = 20;
export const MAX_SIZE = 300;

export type SpriteSetup = { id: Kind; x: number; y: number; dir?: number; size?: number; costume?: number; visible?: boolean };
export type SpriteState = { id: Kind; x: number; y: number; dir: number; size: number; costume: number; visible: boolean; say: { text: string; think: boolean } | null };
export type Snap = { sprites: Record<string, SpriteState>; backdrop: number; score: number };

export type Ev =
    | { f: number; k: "say"; sprite: string; text: string; think: boolean; backdrop: number }
    | { f: number; k: "sound"; sprite: string; s: string }
    | { f: number; k: "costume"; sprite: string; n: number }
    | { f: number; k: "backdrop"; n: number }
    | { f: number; k: "broadcast"; sprite: string; msg: string }
    | { f: number; k: "tap"; sprite: string }
    | { f: number; k: "score"; value: number };

export type Run = { setups: SpriteSetup[]; snaps: Snap[]; events: Ev[]; stopped: null | "limit" };

export type Input = { frame: number; kind: "tap"; sprite: string } | { frame: number; kind: "key"; key: string; down: boolean };

type Frame = { list: Block[]; i: number; loop: "repeat" | "forever" | null; left: number };
type Glide = { f0: number; n: number; x0: number; y0: number; x1: number; y1: number };
type Thread = { key: string; hat: string; sprite: string; stack: Frame[]; wake: number; glide: Glide | null; clear: number | null; dead: boolean };

const rad = (d: number) => (d * Math.PI) / 180;
const r6 = (v: number) => Math.round(v * 1e6) / 1e6;
const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));
/** Direction in (-180, 180]. */
export function normDir(d: number): number {
    let x = d % 360;
    if (x > 180) x -= 360;
    if (x <= -180) x += 360;
    return r6(x);
}
export const framesFor = (secs: number) => Math.max(1, Math.round(secs * FPS));
export const radiusOf = (s: SpriteState) => (RADIUS[s.id] * s.size) / 100;

/** Do two sprites touch? Bounding circles, hidden sprites never touch. */
export function touching(a: SpriteState | undefined, b: SpriteState | undefined): boolean {
    if (!a || !b || a === b || !a.visible || !b.visible) return false;
    return Math.hypot(a.x - b.x, a.y - b.y) < radiusOf(a) + radiusOf(b);
}

/** Direction (0 = up, 90 = right) from one point to another. Null when they are the same point. */
export function directionTo(x0: number, y0: number, x1: number, y1: number): number | null {
    const dx = x1 - x0;
    const dy = y1 - y0;
    if (dx === 0 && dy === 0) return null;
    return normDir((Math.atan2(dx, dy) * 180) / Math.PI);
}

/** Move a sprite forward. 0° is up, 90° is right, like Scratch. The centre stays on the stage. */
export function moveForward(s: SpriteState, steps: number) {
    s.x = clamp(r6(s.x + steps * Math.sin(rad(s.dir))), -STAGE_X, STAGE_X);
    s.y = clamp(r6(s.y + steps * Math.cos(rad(s.dir))), -STAGE_Y, STAGE_Y);
}

/** If the sprite's circle crosses an edge: turn it away from that edge and push it back inside. */
export function bounceOnEdge(s: SpriteState) {
    const r = radiusOf(s);
    let dx = Math.sin(rad(s.dir));
    let dy = Math.cos(rad(s.dir));
    let hit = false;
    if (s.x - r <= -STAGE_X) {
        dx = Math.abs(dx);
        s.x = -STAGE_X + r;
        hit = true;
    }
    if (s.x + r >= STAGE_X) {
        dx = -Math.abs(dx);
        s.x = STAGE_X - r;
        hit = true;
    }
    if (s.y - r <= -STAGE_Y) {
        dy = Math.abs(dy);
        s.y = -STAGE_Y + r;
        hit = true;
    }
    if (s.y + r >= STAGE_Y) {
        dy = -Math.abs(dy);
        s.y = STAGE_Y - r;
        hit = true;
    }
    if (hit) s.dir = normDir((Math.atan2(dx, dy) * 180) / Math.PI);
}

export class Runtime {
    sprites: Record<string, SpriteState> = {};
    order: string[] = [];
    threads: Thread[] = [];
    frame = 0;
    backdrop = 0;
    score = 0;
    keys = new Set<string>();
    events: Ev[] = [];
    snaps: Snap[] = [];
    stopped: null | "limit" = null;
    private started = false;
    private ops = 0;
    private bubbleId = 0;
    private bubbleOf: Record<string, number> = {};

    constructor(
        private setups: SpriteSetup[],
        private program: Program,
        private backdrops = 3,
    ) {
        for (const s of setups) {
            this.sprites[s.id] = {
                id: s.id,
                x: s.x,
                y: s.y,
                dir: s.dir ?? 90,
                size: s.size ?? 100,
                costume: s.costume ?? 1,
                visible: s.visible ?? true,
                say: null,
            };
            this.order.push(s.id);
        }
    }

    get run(): Run {
        return { setups: this.setups, snaps: this.snaps, events: this.events, stopped: this.stopped };
    }

    /** True when no thread is left. */
    get idle() {
        return this.threads.every((t) => t.dead);
    }
    /** True when some sprite has a "when I am tapped" script. */
    get waitsForTaps() {
        return this.order.some((id) => (this.program.scripts[id] ?? []).some((s) => s.hat.t === "tap"));
    }

    private startScript(spriteId: string, sc: Script) {
        const key = `${spriteId}/${sc.id}`;
        for (const t of this.threads) {
            if (t.key !== key || t.dead) continue;
            t.dead = true;
            if (t.clear !== null && this.bubbleOf[t.sprite] === t.clear) this.sprites[t.sprite].say = null;
        }
        this.threads.push({ key, hat: sc.hat.id, sprite: spriteId, stack: [{ list: sc.body, i: 0, loop: null, left: 0 }], wake: 0, glide: null, clear: null, dead: false });
    }

    private startHat(type: "flag" | "tap" | "recv", spriteId: string | null, msg?: string) {
        for (const id of this.order) {
            if (spriteId && id !== spriteId) continue;
            for (const sc of this.program.scripts[id] ?? []) if (sc.hat.t === type && (type !== "recv" || sc.hat.s === msg)) this.startScript(id, sc);
        }
    }

    /** The player taps a sprite. Hidden sprites cannot be tapped. */
    tap(id: string) {
        const s = this.sprites[id];
        if (!s || !s.visible) return;
        this.events.push({ f: this.frame, k: "tap", sprite: id });
        this.startHat("tap", id);
    }
    keyDown(k: string) {
        this.keys.add(k);
    }
    keyUp(k: string) {
        this.keys.delete(k);
    }

    private say(sprite: SpriteState, text: string, think: boolean) {
        const id = ++this.bubbleId;
        this.bubbleOf[sprite.id] = id;
        sprite.say = { text, think };
        this.events.push({ f: this.frame, k: "say", sprite: sprite.id, text, think, backdrop: this.backdrop });
        return id;
    }

    /** Run one frame. */
    step() {
        if (this.stopped) return;
        if (!this.started) {
            this.started = true;
            this.startHat("flag", null);
        }
        this.ops = 0;
        for (let i = 0; i < this.threads.length; i++) {
            this.runThread(this.threads[i]);
            if (this.stopped) break;
        }
        this.threads = this.threads.filter((t) => !t.dead);
        this.snaps.push(this.snapshot());
        this.frame++;
    }

    /** Ids of the blocks being run right now (for lighting them up). */
    activeBlocks(): Set<string> {
        const out = new Set<string>();
        for (const t of this.threads) {
            if (t.dead) continue;
            out.add(t.hat);
            for (const f of t.stack) {
                const b = f.list[f.i - 1];
                if (b) out.add(b.id);
            }
        }
        return out;
    }

    snapshot(): Snap {
        const sprites: Record<string, SpriteState> = {};
        for (const id of this.order) {
            const s = this.sprites[id];
            sprites[id] = { ...s, say: s.say ? { ...s.say } : null };
        }
        return { sprites, backdrop: this.backdrop, score: this.score };
    }

    private runThread(t: Thread) {
        const me = this.sprites[t.sprite];
        while (!t.dead) {
            if (this.frame < t.wake) return;
            if (t.clear !== null) {
                if (this.bubbleOf[t.sprite] === t.clear) me.say = null;
                t.clear = null;
            }
            if (t.glide) {
                const g = t.glide;
                const k = (this.frame - g.f0) / g.n;
                if (k < 1) {
                    me.x = r6(g.x0 + (g.x1 - g.x0) * k);
                    me.y = r6(g.y0 + (g.y1 - g.y0) * k);
                    return;
                }
                me.x = g.x1;
                me.y = g.y1;
                t.glide = null;
            }
            const top = t.stack[t.stack.length - 1];
            if (!top) {
                t.dead = true;
                return;
            }
            if (top.i >= top.list.length) {
                if (top.loop === "forever") {
                    top.i = 0;
                    return;
                }
                if (top.loop === "repeat") {
                    top.left--;
                    if (top.left > 0) {
                        top.i = 0;
                        return;
                    }
                }
                t.stack.pop();
                continue;
            }
            if (++this.ops > MAX_OPS) {
                this.stopped = "limit";
                return;
            }
            this.exec(top.list[top.i++], t, me);
        }
    }

    private exec(b: Block, t: Thread, me: SpriteState) {
        const a = b.a ?? 0;
        switch (b.t) {
            case "move":
                moveForward(me, a);
                break;
            case "turn":
                me.dir = normDir(me.dir + a);
                break;
            case "changex":
                me.x = clamp(r6(me.x + a), -STAGE_X, STAGE_X);
                break;
            case "changey":
                me.y = clamp(r6(me.y + a), -STAGE_Y, STAGE_Y);
                break;
            case "goto":
                me.x = clamp(a, -STAGE_X, STAGE_X);
                me.y = clamp(b.b ?? 0, -STAGE_Y, STAGE_Y);
                break;
            case "glide": {
                const n = framesFor(a || 1);
                t.glide = { f0: this.frame, n, x0: me.x, y0: me.y, x1: clamp(b.b ?? 0, -STAGE_X, STAGE_X), y1: clamp(b.c ?? 0, -STAGE_Y, STAGE_Y) };
                t.wake = this.frame + 1;
                break;
            }
            case "point": {
                const o = this.sprites[b.s ?? ""];
                const d = o ? directionTo(me.x, me.y, o.x, o.y) : null;
                if (d !== null) me.dir = d;
                break;
            }
            case "bounce":
                bounceOnEdge(me);
                break;
            case "say":
            case "think": {
                t.clear = this.say(me, b.s ?? "", b.t === "think");
                t.wake = this.frame + framesFor(a || 1);
                break;
            }
            case "sayscore":
                t.clear = this.say(me, String(this.score), false);
                t.wake = this.frame + framesFor(a || 1);
                break;
            case "costume": {
                const n = clamp(Math.round(a), 1, COSTUMES);
                if (n !== me.costume) this.events.push({ f: this.frame, k: "costume", sprite: me.id, n });
                me.costume = n;
                break;
            }
            case "nextcostume":
                me.costume = (me.costume % COSTUMES) + 1;
                this.events.push({ f: this.frame, k: "costume", sprite: me.id, n: me.costume });
                break;
            case "size":
                me.size = clamp(me.size + a, MIN_SIZE, MAX_SIZE);
                break;
            case "show":
                me.visible = true;
                break;
            case "hide":
                me.visible = false;
                break;
            case "nextbackdrop":
                this.backdrop = (this.backdrop + 1) % this.backdrops;
                this.events.push({ f: this.frame, k: "backdrop", n: this.backdrop });
                break;
            case "sound":
                this.events.push({ f: this.frame, k: "sound", sprite: me.id, s: b.s ?? "beep" });
                break;
            case "wait":
                t.wake = this.frame + framesFor(a || 1);
                break;
            case "repeat":
                if (a >= 1 && b.body) t.stack.push({ list: b.body, i: 0, loop: "repeat", left: Math.floor(a) });
                break;
            case "forever":
                if (b.body) t.stack.push({ list: b.body, i: 0, loop: "forever", left: 0 });
                break;
            case "iftouch":
                if (b.body && touching(me, this.sprites[b.s ?? ""])) t.stack.push({ list: b.body, i: 0, loop: null, left: 0 });
                break;
            case "ifkey":
                if (b.body && this.keys.has(b.s ?? "")) t.stack.push({ list: b.body, i: 0, loop: null, left: 0 });
                break;
            case "broadcast":
                this.events.push({ f: this.frame, k: "broadcast", sprite: me.id, msg: b.s ?? "" });
                this.startHat("recv", null, b.s ?? "");
                break;
            case "setscore":
                this.score = Math.round(a);
                this.events.push({ f: this.frame, k: "score", value: this.score });
                break;
            case "addscore":
                this.score += Math.round(a);
                this.events.push({ f: this.frame, k: "score", value: this.score });
                break;
            default:
                break; // hats never appear inside a script body
        }
    }
}

/** Run a program headless. Inputs are taps and key presses at given frames. */
export function runProgram(setups: SpriteSetup[], program: Program, frames: number, inputs: Input[] = [], backdrops = 3): Run {
    const rt = new Runtime(setups, program, backdrops);
    for (let f = 0; f < Math.min(frames, MAX_FRAMES); f++) {
        for (const inp of inputs) {
            if (inp.frame !== f) continue;
            if (inp.kind === "tap") rt.tap(inp.sprite);
            else if (inp.down) rt.keyDown(inp.key);
            else rt.keyUp(inp.key);
        }
        rt.step();
        if (rt.stopped) break;
    }
    return rt.run;
}
