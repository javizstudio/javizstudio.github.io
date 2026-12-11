/* eslint-disable @typescript-eslint/no-explicit-any */
// The physics of the teaching copy. It follows the shape of Phaser's Arcade Physics:
// velocity, gravity, bounce, drag, world bounds, and AABB (box) collision with separation.
// Each frame: velocity += gravity * dt, then position += velocity * dt, then colliders are resolved.
// Simplified: boxes only, equal masses, one pass per collider.

export type V2 = { x: number; y: number };
export type Flags = { none: boolean; up: boolean; down: boolean; left: boolean; right: boolean };

export interface BodyOwner {
    x: number;
    y: number;
    displayWidth: number;
    displayHeight: number;
    originX: number;
    originY: number;
    active: boolean;
}

const newFlags = (): Flags => ({ none: true, up: false, down: false, left: false, right: false });
const rebound = (v: number, bounce: number) => 0 - v * bounce;

export class Body {
    enable = true;
    immovable = false;
    allowGravity = true;
    collideWorldBounds = false;
    velocity: V2 = { x: 0, y: 0 };
    gravity: V2 = { x: 0, y: 0 };
    bounce: V2 = { x: 0, y: 0 };
    drag: V2 = { x: 0, y: 0 };
    maxVelocity: V2 = { x: 10000, y: 10000 };
    x = 0;
    y = 0;
    width = 0;
    height = 0;
    prevX = 0;
    prevY = 0;
    touching = newFlags();
    blocked = newFlags();
    destroyed = false;

    constructor(
        public go: BodyOwner,
        public isStatic: boolean,
    ) {
        this.sync();
        this.prevX = this.x;
        this.prevY = this.y;
    }

    get right() {
        return this.x + this.width;
    }
    get bottom() {
        return this.y + this.height;
    }
    get center(): V2 {
        return { x: this.x + this.width / 2, y: this.y + this.height / 2 };
    }
    get speed() {
        return Math.hypot(this.velocity.x, this.velocity.y);
    }
    get fixed() {
        return this.isStatic || this.immovable;
    }

    /** Copy size and position from the game object */
    sync() {
        const g = this.go;
        this.width = Math.abs(g.displayWidth);
        this.height = Math.abs(g.displayHeight);
        this.x = g.x - this.width * g.originX;
        this.y = g.y - this.height * g.originY;
    }
    writeBack() {
        this.go.x = this.x + this.width * this.go.originX;
        this.go.y = this.y + this.height * this.go.originY;
    }
    clearFlags() {
        this.touching = newFlags();
        this.blocked = newFlags();
    }
    private mark(f: Flags, side: "up" | "down" | "left" | "right") {
        f[side] = true;
        f.none = false;
    }
    markTouch(side: "up" | "down" | "left" | "right", hard: boolean) {
        this.mark(this.touching, side);
        if (hard) this.mark(this.blocked, side);
    }
    onFloor() {
        return this.blocked.down;
    }
    onCeiling() {
        return this.blocked.up;
    }
    onWall() {
        return this.blocked.left || this.blocked.right;
    }

    setVelocity(x: number, y?: number) {
        this.velocity.x = x;
        this.velocity.y = y ?? x;
        return this;
    }
    setVelocityX(x: number) {
        this.velocity.x = x;
        return this;
    }
    setVelocityY(y: number) {
        this.velocity.y = y;
        return this;
    }
    setBounce(x: number, y?: number) {
        this.bounce.x = x;
        this.bounce.y = y ?? x;
        return this;
    }
    setGravity(x: number, y?: number) {
        this.gravity.x = x;
        this.gravity.y = y ?? x;
        return this;
    }
    setGravityY(y: number) {
        this.gravity.y = y;
        return this;
    }
    setDrag(x: number, y?: number) {
        this.drag.x = x;
        this.drag.y = y ?? x;
        return this;
    }
    setAllowGravity(v = true) {
        this.allowGravity = v;
        return this;
    }
    setImmovable(v = true) {
        this.immovable = v;
        return this;
    }
    setCollideWorldBounds(v = true) {
        this.collideWorldBounds = v;
        return this;
    }
    setMaxVelocity(x: number, y?: number) {
        this.maxVelocity.x = x;
        this.maxVelocity.y = y ?? x;
        return this;
    }
    reset(x: number, y: number) {
        this.go.x = x;
        this.go.y = y;
        this.velocity.x = 0;
        this.velocity.y = 0;
        this.sync();
        this.prevX = this.x;
        this.prevY = this.y;
    }
    stop() {
        this.velocity.x = 0;
        this.velocity.y = 0;
        return this;
    }
}

export type Rect = { x: number; y: number; width: number; height: number };

export function overlaps(a: Rect, b: Rect) {
    return a.x < b.x + b.width && a.x + a.width > b.x && a.y < b.y + b.height && a.y + a.height > b.y;
}

/**
 * Push two overlapping boxes apart along the axis they were NOT overlapping on last frame
 * (or the shallower axis when that is unclear). Returns true when the boxes overlapped.
 * `hard` marks the contact as "blocked" (tiles and world edges) as well as "touching".
 */
export function separate(a: Body, b: Body, hard: boolean): boolean {
    if (!overlaps(a, b)) return false;
    if (a.fixed && b.fixed) return true;
    const ox = Math.min(a.right, b.right) - Math.max(a.x, b.x);
    const oy = Math.min(a.bottom, b.bottom) - Math.max(a.y, b.y);
    const prevOx = Math.min(a.prevX + a.width, b.prevX + b.width) - Math.max(a.prevX, b.prevX) > 0;
    const prevOy = Math.min(a.prevY + a.height, b.prevY + b.height) - Math.max(a.prevY, b.prevY) > 0;
    let vertical: boolean;
    if (prevOx && !prevOy) vertical = true;
    else if (prevOy && !prevOx) vertical = false;
    else vertical = oy <= ox;

    const ca = a.center;
    const cb = b.center;
    if (vertical) {
        const aAbove = ca.y < cb.y;
        const push = oy;
        if (a.fixed) b.y += aAbove ? push : -push;
        else if (b.fixed) a.y += aAbove ? -push : push;
        else {
            a.y += aAbove ? -push / 2 : push / 2;
            b.y += aAbove ? push / 2 : -push / 2;
        }
        a.markTouch(aAbove ? "down" : "up", hard);
        b.markTouch(aAbove ? "up" : "down", hard);
        exchange(a, b, "y");
    } else {
        const aLeft = ca.x < cb.x;
        const push = ox;
        if (a.fixed) b.x += aLeft ? push : -push;
        else if (b.fixed) a.x += aLeft ? -push : push;
        else {
            a.x += aLeft ? -push / 2 : push / 2;
            b.x += aLeft ? push / 2 : -push / 2;
        }
        a.markTouch(aLeft ? "right" : "left", hard);
        b.markTouch(aLeft ? "left" : "right", hard);
        exchange(a, b, "x");
    }
    return true;
}

/** New velocities after a collision on one axis */
function exchange(a: Body, b: Body, axis: "x" | "y") {
    const v1 = a.velocity[axis];
    const v2 = b.velocity[axis];
    if (a.fixed && b.fixed) return;
    if (b.fixed) {
        a.velocity[axis] = v2 - v1 * a.bounce[axis];
    } else if (a.fixed) {
        b.velocity[axis] = v1 - v2 * b.bounce[axis];
    } else {
        // equal masses: swap the speeds, softened by the bounce, like Arcade Physics
        const avg = (v1 + v2) / 2;
        a.velocity[axis] = avg + ((v2 - v1) / 2) * a.bounce[axis];
        b.velocity[axis] = avg + ((v1 - v2) / 2) * b.bounce[axis];
    }
}

export interface TileSource {
    /** Solid tile boxes near a body */
    solidTilesNear(b: Body): Body[];
}

export type Collider = {
    a: unknown;
    b: unknown;
    overlapOnly: boolean;
    cb?: (a: any, b: any) => void;
    ctx?: unknown;
    active: boolean;
    destroy(): void;
};

type Resolved = { bodies: Body[] } | { tiles: TileSource };

export class World {
    gravity: V2 = { x: 0, y: 0 };
    bounds: Rect;
    paused = false;
    bodies = new Set<Body>();
    colliders: Collider[] = [];
    debug = false;

    constructor(width: number, height: number) {
        this.bounds = { x: 0, y: 0, width, height };
    }

    setBounds(x: number, y: number, width: number, height: number) {
        this.bounds = { x, y, width, height };
        return this;
    }
    pause() {
        this.paused = true;
        return this;
    }
    resume() {
        this.paused = false;
        return this;
    }
    add(body: Body) {
        this.bodies.add(body);
    }
    addCollider(a: unknown, b: unknown, overlapOnly: boolean, cb?: (a: any, b: any) => void, ctx?: unknown): Collider {
        const c: Collider = {
            a,
            b,
            overlapOnly,
            cb,
            ctx,
            active: true,
            destroy: () => {
                this.colliders = this.colliders.filter((x) => x !== c);
            },
        };
        this.colliders.push(c);
        return c;
    }

    private resolve(t: unknown): Resolved {
        const o = t as any;
        if (Array.isArray(t)) return { bodies: t.flatMap((x) => (this.resolve(x) as { bodies?: Body[] }).bodies ?? []) };
        if (o && typeof o.solidTilesNear === "function") return { tiles: o as TileSource };
        if (o && o.body instanceof Body) return { bodies: [o.body] };
        if (o && typeof o.getChildren === "function") return { bodies: (o.getChildren() as any[]).map((c) => c.body).filter((b) => b instanceof Body) };
        return { bodies: [] };
    }

    private live(b: Body) {
        return b.enable && !b.destroyed && b.go.active;
    }

    step(dt: number) {
        if (this.paused) return;
        const dyn: Body[] = [];
        for (const b of this.bodies) {
            if (b.destroyed) {
                this.bodies.delete(b);
                continue;
            }
            if (!this.live(b)) continue;
            b.clearFlags();
            if (b.isStatic) continue;
            b.sync();
            b.prevX = b.x;
            b.prevY = b.y;
            dyn.push(b);
        }
        for (const b of dyn) {
            if (b.allowGravity) {
                b.velocity.x += (this.gravity.x + b.gravity.x) * dt;
                b.velocity.y += (this.gravity.y + b.gravity.y) * dt;
            }
            for (const ax of ["x", "y"] as const) {
                const d = b.drag[ax] * dt;
                if (d > 0) {
                    const v = b.velocity[ax];
                    b.velocity[ax] = v > 0 ? Math.max(0, v - d) : v < 0 ? Math.min(0, v + d) : 0;
                }
                const m = b.maxVelocity[ax];
                b.velocity[ax] = Math.max(-m, Math.min(m, b.velocity[ax]));
            }
            b.x += b.velocity.x * dt;
            b.y += b.velocity.y * dt;
            if (b.collideWorldBounds) this.checkBounds(b);
        }
        for (const c of [...this.colliders]) {
            if (!c.active) continue;
            this.runCollider(c);
        }
        for (const b of dyn) if (this.live(b)) b.writeBack();
    }

    private checkBounds(b: Body) {
        const w = this.bounds;
        if (b.x < w.x) {
            b.x = w.x;
            b.velocity.x = rebound(b.velocity.x, b.bounce.x);
            b.markTouch("left", true);
        } else if (b.right > w.x + w.width) {
            b.x = w.x + w.width - b.width;
            b.velocity.x = rebound(b.velocity.x, b.bounce.x);
            b.markTouch("right", true);
        }
        if (b.y < w.y) {
            b.y = w.y;
            b.velocity.y = rebound(b.velocity.y, b.bounce.y);
            b.markTouch("up", true);
        } else if (b.bottom > w.y + w.height) {
            b.y = w.y + w.height - b.height;
            b.velocity.y = rebound(b.velocity.y, b.bounce.y);
            b.markTouch("down", true);
        }
    }

    private runCollider(c: Collider) {
        const ra = this.resolve(c.a);
        const rb = this.resolve(c.b);
        if (!("bodies" in ra)) return;
        for (const a of [...ra.bodies]) {
            if (!this.live(a)) continue;
            if ("tiles" in rb) {
                if (c.overlapOnly) {
                    for (const t of rb.tiles.solidTilesNear(a)) if (overlaps(a, t)) c.cb?.call(c.ctx, a.go, t.go);
                } else {
                    for (const t of rb.tiles.solidTilesNear(a)) {
                        if (!this.live(a)) break;
                        if (separate(a, t, true)) c.cb?.call(c.ctx, a.go, t.go);
                    }
                }
                continue;
            }
            for (const b of [...rb.bodies]) {
                if (a === b || !this.live(a) || !this.live(b)) continue;
                if (c.overlapOnly) {
                    if (overlaps(a, b)) c.cb?.call(c.ctx, a.go, b.go);
                } else if (separate(a, b, false)) c.cb?.call(c.ctx, a.go, b.go);
            }
        }
    }
}
