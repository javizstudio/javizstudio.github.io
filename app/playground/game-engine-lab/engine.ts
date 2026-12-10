/* eslint-disable @typescript-eslint/no-explicit-any */
// A small TEACHING COPY of a subset of Phaser, written for this lab. It is not Phaser.
// It mirrors the shape of the real API (new Phaser.Game(config), Scene with preload/create/update,
// this.add.*, this.physics.add.*, groups, keys, pointer, tweens, timers, animations, camera, tilemaps,
// scene switching) so the code you write here is the code you would write with the real library.
// It runs on a fixed 60 steps per second, so it can be played on a canvas AND checked without a screen.

import { ASSETS, MISSING, assetName, svgSize, type AssetDef } from "./assets";
import { Body, World, type TileSource } from "./arcade";

export const FRAME_MS = 1000 / 60;
export const DT = 1 / 60;

type Fn = (...a: any[]) => any;

// ---------- events ----------
export class Emitter {
    private handlers = new Map<string, Array<{ fn: Fn; ctx: unknown; once: boolean }>>();
    on(ev: string, fn: Fn, ctx?: unknown) {
        const l = this.handlers.get(ev) ?? [];
        l.push({ fn, ctx, once: false });
        this.handlers.set(ev, l);
        return this;
    }
    once(ev: string, fn: Fn, ctx?: unknown) {
        this.on(ev, fn, ctx);
        const l = this.handlers.get(ev)!;
        l[l.length - 1].once = true;
        return this;
    }
    off(ev: string, fn?: Fn) {
        const l = this.handlers.get(ev);
        if (l) this.handlers.set(ev, fn ? l.filter((h) => h.fn !== fn) : []);
        return this;
    }
    emit(ev: string, ...args: any[]) {
        const l = this.handlers.get(ev);
        if (!l || !l.length) return false;
        for (const h of [...l]) {
            if (h.once) this.off(ev, h.fn);
            h.fn.apply(h.ctx, args);
        }
        return true;
    }
    removeAllListeners() {
        this.handlers.clear();
        return this;
    }
}

// ---------- textures ----------
export class Texture {
    missing = false;
    frames: number;
    constructor(
        public key: string,
        public def: AssetDef,
        public svg: string,
        fw?: number,
        fh?: number,
    ) {
        if (fw && fh) {
            this.fw = fw;
            this.fh = fh;
        } else {
            this.fw = def.w;
            this.fh = def.h;
        }
        this.frames = Math.max(1, Math.floor(def.w / this.fw) * Math.floor(def.h / this.fh));
    }
    fw: number;
    fh: number;
}

// ---------- game objects ----------
export class GameObject extends Emitter {
    type = "GameObject";
    x = 0;
    y = 0;
    originX = 0.5;
    originY = 0.5;
    scaleX = 1;
    scaleY = 1;
    rotation = 0;
    alpha = 1;
    depth = 0;
    visible = true;
    active = true;
    scrollFactorX = 1;
    scrollFactorY = 1;
    width = 0;
    height = 0;
    body: Body | null = null;
    name = "";
    interactive = false;
    destroyed = false;
    groups = new Set<Group>();
    private store = new Map<string, unknown>();

    constructor(public scene: Scene) {
        super();
    }

    get displayWidth() {
        return this.width * Math.abs(this.scaleX);
    }
    get displayHeight() {
        return this.height * Math.abs(this.scaleY);
    }
    get angle() {
        return (this.rotation * 180) / Math.PI;
    }
    set angle(v: number) {
        this.rotation = (v * Math.PI) / 180;
    }
    get scale() {
        return this.scaleX;
    }
    set scale(v: number) {
        this.scaleX = v;
        this.scaleY = v;
    }
    get displayOriginX() {
        return this.width * this.originX;
    }
    get displayOriginY() {
        return this.height * this.originY;
    }

    setPosition(x = 0, y = x) {
        this.x = x;
        this.y = y;
        return this;
    }
    setX(x: number) {
        this.x = x;
        return this;
    }
    setY(y: number) {
        this.y = y;
        return this;
    }
    setOrigin(x = 0.5, y = x) {
        this.originX = x;
        this.originY = y;
        return this;
    }
    setScale(x = 1, y = x) {
        this.scaleX = x;
        this.scaleY = y;
        return this;
    }
    setAlpha(a = 1) {
        this.alpha = a;
        return this;
    }
    setDepth(d: number) {
        this.depth = d;
        return this;
    }
    setVisible(v: boolean) {
        this.visible = v;
        return this;
    }
    setActive(v: boolean) {
        this.active = v;
        return this;
    }
    setAngle(d = 0) {
        this.angle = d;
        return this;
    }
    setRotation(r = 0) {
        this.rotation = r;
        return this;
    }
    setScrollFactor(x = 1, y = x) {
        this.scrollFactorX = x;
        this.scrollFactorY = y;
        return this;
    }
    setName(n: string) {
        this.name = n;
        return this;
    }
    setInteractive() {
        this.interactive = true;
        return this;
    }
    disableInteractive() {
        this.interactive = false;
        return this;
    }
    setData(k: string, v: unknown) {
        this.store.set(k, v);
        return this;
    }
    getData(k: string) {
        return this.store.get(k);
    }
    getBounds() {
        const w = this.displayWidth;
        const h = this.displayHeight;
        const x = this.x - w * this.originX;
        const y = this.y - h * this.originY;
        return { x, y, width: w, height: h, left: x, top: y, right: x + w, bottom: y + h, centerX: x + w / 2, centerY: y + h / 2 };
    }
    getCenter() {
        const b = this.getBounds();
        return { x: b.centerX, y: b.centerY };
    }
    get displayList() {
        return this.scene.children;
    }
    preUpdate(dt: number) {
        void dt;
    }
    destroy() {
        if (this.destroyed) return;
        this.destroyed = true;
        this.active = false;
        this.visible = false;
        this.emit("destroy");
        this.scene.children = this.scene.children.filter((c) => c !== this);
        for (const g of this.groups) g.children.entries = g.children.entries.filter((c) => c !== this);
        this.groups.clear();
        if (this.body) this.body.destroyed = true;
        this.removeAllListeners();
    }
}

export class Image extends GameObject {
    texture!: Texture;
    frameIndex = 0;
    flipX = false;
    flipY = false;
    constructor(scene: Scene, x: number, y: number, key: string, frame?: number | string) {
        super(scene);
        this.type = "Image";
        this.x = x;
        this.y = y;
        this.setTexture(key, frame);
    }
    get frame() {
        return { name: this.frameIndex };
    }
    setTexture(key: string, frame?: number | string) {
        this.texture = this.scene.game.textures.get(key);
        this.width = this.texture.fw;
        this.height = this.texture.fh;
        this.frameIndex = 0;
        if (frame !== undefined) this.setFrame(frame);
        return this;
    }
    setFrame(frame: number | string) {
        const n = Number(frame);
        this.frameIndex = Number.isFinite(n) ? Math.max(0, Math.min(this.texture.frames - 1, Math.floor(n))) : 0;
        return this;
    }
    setFlipX(v = true) {
        this.flipX = v;
        return this;
    }
    setFlipY(v = true) {
        this.flipY = v;
        return this;
    }
    setFlip(x: boolean, y: boolean) {
        this.flipX = x;
        this.flipY = y;
        return this;
    }
}

export type AnimDef = { key: string; frames: number[]; msPerFrame: number; repeat: number };

export class AnimationState {
    current: AnimDef | null = null;
    index = 0;
    acc = 0;
    repeatsDone = 0;
    isPlaying = false;
    constructor(private sprite: Sprite) {}
    get currentAnim() {
        return this.current;
    }
    get currentFrame() {
        return this.current ? { index: this.index, textureFrame: this.current.frames[this.index] } : null;
    }
    play(key: string, ignoreIfPlaying = false) {
        if (ignoreIfPlaying && this.isPlaying && this.current?.key === key) return this.sprite;
        const def = this.sprite.scene.game.anims.get(key);
        if (!def) throw new Error(`Animation "${key}" does not exist. Create it first with this.anims.create({ key: "${key}", ... }).`);
        this.current = def;
        this.index = 0;
        this.acc = 0;
        this.repeatsDone = 0;
        this.isPlaying = true;
        this.sprite.setFrame(def.frames[0]);
        return this.sprite;
    }
    stop() {
        this.isPlaying = false;
        return this.sprite;
    }
    update(dt: number) {
        const a = this.current;
        if (!this.isPlaying || !a) return;
        this.acc += dt;
        while (this.isPlaying && this.acc >= a.msPerFrame) {
            this.acc -= a.msPerFrame;
            if (this.index + 1 < a.frames.length) this.index++;
            else if (a.repeat === -1 || this.repeatsDone < a.repeat) {
                this.repeatsDone++;
                this.index = 0;
            } else {
                this.isPlaying = false;
                this.sprite.emit("animationcomplete", a);
            }
            this.sprite.setFrame(a.frames[this.index]);
        }
    }
}

export class Sprite extends Image {
    anims = new AnimationState(this);
    constructor(scene: Scene, x: number, y: number, key: string, frame?: number | string) {
        super(scene, x, y, key, frame);
        this.type = "Sprite";
    }
    play(key: string, ignoreIfPlaying = false) {
        return this.anims.play(key, ignoreIfPlaying);
    }
    stop() {
        return this.anims.stop();
    }
    preUpdate(dt: number) {
        this.anims.update(dt);
    }
}

/** A sprite with an Arcade Physics body (what this.physics.add.sprite returns) */
export class ArcadeSprite extends Sprite {
    declare body: Body;
    setVelocity(x: number, y?: number) {
        this.body.setVelocity(x, y);
        return this;
    }
    setVelocityX(x: number) {
        this.body.velocity.x = x;
        return this;
    }
    setVelocityY(y: number) {
        this.body.velocity.y = y;
        return this;
    }
    setBounce(x: number, y?: number) {
        this.body.setBounce(x, y);
        return this;
    }
    setBounceX(x: number) {
        this.body.bounce.x = x;
        return this;
    }
    setBounceY(y: number) {
        this.body.bounce.y = y;
        return this;
    }
    setCollideWorldBounds(v = true) {
        this.body.collideWorldBounds = v;
        return this;
    }
    setGravity(x: number, y?: number) {
        this.body.setGravity(x, y);
        return this;
    }
    setGravityX(x: number) {
        this.body.gravity.x = x;
        return this;
    }
    setGravityY(y: number) {
        this.body.gravity.y = y;
        return this;
    }
    setImmovable(v = true) {
        this.body.immovable = v;
        return this;
    }
    setDrag(x: number, y?: number) {
        this.body.setDrag(x, y);
        return this;
    }
    setMaxVelocity(x: number, y?: number) {
        this.body.setMaxVelocity(x, y);
        return this;
    }
    /** For static bodies: copy the sprite's new position and size into the body */
    refreshBody() {
        this.body.sync();
        this.body.prevX = this.body.x;
        this.body.prevY = this.body.y;
        return this;
    }
    enableBody(reset: boolean, x: number, y: number, enableGameObject: boolean, showGameObject: boolean) {
        if (reset) this.body.reset(x, y);
        if (enableGameObject) this.active = true;
        if (showGameObject) this.visible = true;
        this.body.enable = true;
        return this;
    }
    disableBody(disableGameObject = false, hideGameObject = false) {
        this.body.enable = false;
        if (disableGameObject) this.active = false;
        if (hideGameObject) this.visible = false;
        return this;
    }
}

export class Text extends GameObject {
    text = "";
    style: Record<string, any>;
    constructor(scene: Scene, x: number, y: number, text: string | string[], style: Record<string, any> = {}) {
        super(scene);
        this.type = "Text";
        this.x = x;
        this.y = y;
        this.originX = 0;
        this.originY = 0;
        this.style = { fontFamily: "monospace", fontSize: "16px", color: "#ffffff", ...style };
        if (style.fill && !style.color) this.style.color = style.fill;
        this.setText(text);
    }
    get fontSizePx() {
        const n = parseFloat(String(this.style.fontSize));
        return Number.isFinite(n) && n > 0 ? n : 16;
    }
    get lines() {
        return this.text.split("\n");
    }
    setText(t: string | number | string[]) {
        this.text = Array.isArray(t) ? t.join("\n") : String(t);
        const lines = this.text.split("\n");
        this.width = Math.max(...lines.map((l) => l.length)) * this.fontSizePx * 0.6;
        this.height = lines.length * this.fontSizePx * 1.2;
        return this;
    }
    setColor(c: string) {
        this.style.color = c;
        return this;
    }
    setFill(c: string) {
        return this.setColor(c);
    }
    setFontSize(s: number | string) {
        this.style.fontSize = typeof s === "number" ? `${s}px` : s;
        return this.setText(this.text);
    }
    setStyle(s: Record<string, any>) {
        Object.assign(this.style, s);
        return this.setText(this.text);
    }
}

export class Rectangle extends GameObject {
    fillColor: number;
    fillAlpha: number;
    constructor(scene: Scene, x: number, y: number, w = 128, h = 128, color = 0xffffff, alpha = 1) {
        super(scene);
        this.type = "Rectangle";
        this.x = x;
        this.y = y;
        this.width = w;
        this.height = h;
        this.fillColor = color;
        this.fillAlpha = alpha;
    }
    setFillStyle(color: number, alpha = 1) {
        this.fillColor = color;
        this.fillAlpha = alpha;
        return this;
    }
    setSize(w: number, h: number) {
        this.width = w;
        this.height = h;
        return this;
    }
}

// ---------- groups ----------
export class Group {
    children = {
        entries: [] as GameObject[],
        get size() {
            return this.entries.length;
        },
        /** Like Phaser: stops early when the callback returns false */
        iterate(cb: (c: any, i: number) => unknown, ctx?: unknown) {
            const list = [...this.entries];
            for (let i = 0; i < list.length; i++) if (cb.call(ctx, list[i], i) === false) break;
        },
        each(cb: (c: any) => void, ctx?: unknown) {
            [...this.entries].forEach((c) => cb.call(ctx, c));
        },
    };
    maxSize = -1;
    defaultKey?: string;
    constructor(
        public scene: Scene,
        public mode: "plain" | "physics" | "static",
        config: Record<string, any> = {},
    ) {
        if (config.maxSize !== undefined) this.maxSize = config.maxSize;
        this.defaultKey = config.key ?? config.defaultKey;
        this.config = config;
        if (config.key !== undefined && (config.repeat !== undefined || config.setXY)) this.createMultiple(config);
    }
    config: Record<string, any>;

    getChildren() {
        return this.children.entries;
    }
    getLength() {
        return this.children.entries.length;
    }
    get length() {
        return this.children.entries.length;
    }
    countActive(value = true) {
        return this.children.entries.filter((c) => c.active === value).length;
    }
    isFull() {
        return this.maxSize !== -1 && this.children.entries.length >= this.maxSize;
    }
    add(go: GameObject) {
        if (!this.children.entries.includes(go)) {
            this.children.entries.push(go);
            go.groups.add(this);
        }
        return this;
    }
    remove(go: GameObject, removeFromScene = false, destroyChild = false) {
        this.children.entries = this.children.entries.filter((c) => c !== go);
        go.groups.delete(this);
        if (destroyChild) go.destroy();
        else if (removeFromScene) this.scene.children = this.scene.children.filter((c) => c !== go);
        return this;
    }
    create(x = 0, y = 0, key?: string, frame?: number | string, visible = true, active = true): any {
        if (this.isFull()) return null;
        const k = key ?? this.defaultKey;
        if (k === undefined) throw new Error("group.create needs a texture key: group.create(x, y, 'coin'), or set defaultKey in the group config.");
        const go = this.mode === "plain" ? new Sprite(this.scene, x, y, k, frame) : (this.scene.physics.makeSprite(x, y, k, frame, this.mode === "static") as ArcadeSprite);
        go.visible = visible;
        go.active = active;
        if (this.mode === "plain") this.scene.children.push(go);
        const c = this.config;
        if (go.body && this.mode === "physics") {
            if (c.collideWorldBounds) go.body.collideWorldBounds = true;
            if (c.allowGravity === false) go.body.allowGravity = false;
            if (c.immovable) go.body.immovable = true;
            if (c.bounceX !== undefined) go.body.bounce.x = c.bounceX;
            if (c.bounceY !== undefined) go.body.bounce.y = c.bounceY;
            if (c.velocityX !== undefined) go.body.velocity.x = c.velocityX;
            if (c.velocityY !== undefined) go.body.velocity.y = c.velocityY;
        }
        this.add(go);
        return go;
    }
    createMultiple(cfg: Record<string, any>) {
        const out: any[] = [];
        const count = (cfg.repeat ?? 0) + 1;
        const q = cfg.frameQuantity ?? 1;
        const xy = cfg.setXY ?? { x: 0, y: 0 };
        for (let i = 0; i < count * q; i++) {
            const n = Math.floor(i / q);
            const go = this.create((xy.x ?? 0) + n * (xy.stepX ?? 0), (xy.y ?? 0) + n * (xy.stepY ?? 0), cfg.key, cfg.frame);
            if (go && cfg.setScale) go.setScale(cfg.setScale.x ?? 1, cfg.setScale.y ?? cfg.setScale.x ?? 1);
            if (go && this.mode === "static") go.refreshBody();
            if (go) out.push(go);
        }
        return out;
    }
    /** Pooling: reuse the first inactive member, or create a new one, or return null when the group is full */
    get(x = 0, y = 0, key?: string, frame?: number | string): any {
        const dead = this.children.entries.find((c) => !c.active);
        if (dead) {
            dead.x = x;
            dead.y = y;
            if (key !== undefined && dead instanceof Image) dead.setTexture(key, frame);
            dead.active = true;
            dead.visible = true;
            return dead;
        }
        return this.create(x, y, key, frame);
    }
    getFirst(active: boolean, createIfNull = false, x?: number, y?: number, key?: string): any {
        const f = this.children.entries.find((c) => c.active === active);
        if (f) return f;
        return createIfNull ? this.create(x, y, key) : null;
    }
    getFirstDead(createIfNull = false, x?: number, y?: number, key?: string): any {
        return this.getFirst(false, createIfNull, x, y, key);
    }
    getFirstAlive(): any {
        return this.getFirst(true);
    }
    killAndHide(go: GameObject) {
        go.active = false;
        go.visible = false;
        return this;
    }
    clear(removeFromScene = false, destroyChild = false) {
        for (const c of [...this.children.entries]) this.remove(c, removeFromScene, destroyChild);
        return this;
    }
    setVelocityX(v: number) {
        for (const c of this.children.entries) (c as ArcadeSprite).body.velocity.x = v;
        return this;
    }
    setVelocityY(v: number) {
        for (const c of this.children.entries) (c as ArcadeSprite).body.velocity.y = v;
        return this;
    }
    refresh() {
        for (const c of this.children.entries) (c as ArcadeSprite).refreshBody?.();
        return this;
    }
    destroy(destroyChildren = false) {
        this.clear(false, destroyChildren);
    }
}

// ---------- tilemaps ----------
export class Tile {
    collides = false;
    constructor(
        public index: number,
        public x: number,
        public y: number,
        public width: number,
        public height: number,
    ) {}
    get pixelX() {
        return this.x * this.width;
    }
    get pixelY() {
        return this.y * this.height;
    }
}

export class Tileset {
    constructor(
        public name: string,
        public key: string,
        public tileWidth: number,
        public tileHeight: number,
    ) {}
}

export class TilemapLayer extends GameObject implements TileSource {
    tiles: Tile[][];
    constructor(
        scene: Scene,
        public tilemap: Tilemap,
        public tileset: Tileset,
        x: number,
        y: number,
    ) {
        super(scene);
        this.type = "TilemapLayer";
        this.x = x;
        this.y = y;
        this.originX = 0;
        this.originY = 0;
        const { tileWidth: tw, tileHeight: th } = tilemap;
        this.tiles = tilemap.data.map((row, ty) => row.map((idx, tx) => new Tile(idx, tx, ty, tw, th)));
        this.width = tilemap.widthInPixels;
        this.height = tilemap.heightInPixels;
    }
    private each(cb: (t: Tile) => void) {
        for (const row of this.tiles) for (const t of row) cb(t);
    }
    setCollision(indexes: number | number[], collides = true) {
        const list = Array.isArray(indexes) ? indexes : [indexes];
        this.each((t) => {
            if (list.includes(t.index)) t.collides = collides;
        });
        return this;
    }
    setCollisionBetween(start: number, stop: number, collides = true) {
        this.each((t) => {
            if (t.index >= start && t.index <= stop) t.collides = collides;
        });
        return this;
    }
    setCollisionByExclusion(indexes: number[], collides = true) {
        this.each((t) => {
            if (!indexes.includes(t.index)) t.collides = collides;
        });
        return this;
    }
    getTileAt(tx: number, ty: number): Tile | null {
        return this.tiles[ty]?.[tx] ?? null;
    }
    putTileAt(index: number, tx: number, ty: number) {
        const t = this.getTileAt(tx, ty);
        if (!t) return null;
        const was = t.collides;
        t.index = index;
        t.collides = was;
        return t;
    }
    worldToTileX(wx: number) {
        return Math.floor((wx - this.x) / this.tilemap.tileWidth);
    }
    worldToTileY(wy: number) {
        return Math.floor((wy - this.y) / this.tilemap.tileHeight);
    }
    tileToWorldX(tx: number) {
        return this.x + tx * this.tilemap.tileWidth;
    }
    tileToWorldY(ty: number) {
        return this.y + ty * this.tilemap.tileHeight;
    }
    solidTilesNear(b: Body): Body[] {
        const { tileWidth: tw, tileHeight: th } = this.tilemap;
        const x0 = Math.floor((b.x - this.x) / tw);
        const x1 = Math.floor((b.right - this.x - 1e-9) / tw);
        const y0 = Math.floor((b.y - this.y) / th);
        const y1 = Math.floor((b.bottom - this.y - 1e-9) / th);
        const out: Body[] = [];
        for (let ty = y0; ty <= y1; ty++) {
            for (let tx = x0; tx <= x1; tx++) {
                const t = this.getTileAt(tx, ty);
                if (!t || !t.collides) continue;
                const owner = Object.assign(Object.create(t), { x: this.x + tx * tw + tw / 2, y: this.y + ty * th + th / 2, displayWidth: tw, displayHeight: th, originX: 0.5, originY: 0.5, active: true });
                out.push(new Body(owner, true));
            }
        }
        return out;
    }
}

export class Tilemap {
    widthInPixels: number;
    heightInPixels: number;
    width: number;
    height: number;
    layers: TilemapLayer[] = [];
    tilesets: Tileset[] = [];
    constructor(
        public scene: Scene,
        public data: number[][],
        public tileWidth: number,
        public tileHeight: number,
    ) {
        this.height = data.length;
        this.width = Math.max(0, ...data.map((r) => r.length));
        this.widthInPixels = this.width * tileWidth;
        this.heightInPixels = this.height * tileHeight;
    }
    addTilesetImage(name: string, key?: string, tw?: number, th?: number) {
        const k = key ?? name;
        const tex = this.scene.game.textures.get(k);
        const ts = new Tileset(name, k, tw ?? this.tileWidth, th ?? this.tileHeight);
        if (tex.fw !== ts.tileWidth || tex.fh !== ts.tileHeight) {
            // the sheet is cut into tiles of the tile size
            tex.fw = ts.tileWidth;
            tex.fh = ts.tileHeight;
            tex.frames = Math.max(1, Math.floor(tex.def.w / tex.fw) * Math.floor(tex.def.h / tex.fh));
        }
        this.tilesets.push(ts);
        return ts;
    }
    createLayer(_layer: number | string, tileset: Tileset | string, x = 0, y = 0) {
        const ts = typeof tileset === "string" ? (this.tilesets.find((t) => t.name === tileset) ?? null) : tileset;
        if (!ts) throw new Error("createLayer needs the tileset that addTilesetImage returned.");
        const layer = new TilemapLayer(this.scene, this, ts, x, y);
        this.layers.push(layer);
        this.scene.children.push(layer);
        return layer;
    }
    getTileAt(tx: number, ty: number) {
        return this.layers[0]?.getTileAt(tx, ty) ?? null;
    }
}

// ---------- timers and tweens ----------
export class TimerEvent {
    elapsed: number;
    repeatCount: number;
    paused = false;
    removed = false;
    delay: number;
    loop: boolean;
    callback?: Fn;
    callbackScope?: unknown;
    args: unknown[];
    constructor(cfg: Record<string, any>) {
        this.delay = cfg.delay ?? 0;
        this.loop = !!cfg.loop;
        this.repeatCount = cfg.repeat ?? 0;
        this.callback = cfg.callback;
        this.callbackScope = cfg.callbackScope;
        this.args = cfg.args ?? [];
        this.elapsed = cfg.startAt ?? 0;
        this.paused = !!cfg.paused;
    }
    getRepeatCount() {
        return this.repeatCount;
    }
    remove() {
        this.removed = true;
    }
    destroy() {
        this.removed = true;
    }
}

export class Clock {
    now = 0;
    events: TimerEvent[] = [];
    addEvent(cfg: Record<string, any>) {
        const e = new TimerEvent(cfg);
        this.events.push(e);
        return e;
    }
    delayedCall(delay: number, callback: Fn, args?: unknown[], scope?: unknown) {
        return this.addEvent({ delay, callback, args, callbackScope: scope });
    }
    removeEvent(e: TimerEvent) {
        e.remove();
        return this;
    }
    removeAllEvents() {
        for (const e of this.events) e.removed = true;
        return this;
    }
    update(dt: number) {
        this.now += dt;
        for (const e of [...this.events]) {
            if (e.removed || e.paused) continue;
            e.elapsed += dt;
            let guard = 0;
            while (!e.removed && e.elapsed >= e.delay && guard++ < 1000) {
                e.callback?.apply(e.callbackScope, e.args);
                if (e.loop || e.repeatCount > 0) {
                    if (!e.loop) e.repeatCount--;
                    e.elapsed -= Math.max(e.delay, 1e-6);
                } else e.removed = true;
            }
        }
        this.events = this.events.filter((e) => !e.removed);
    }
}

const easeIn: Record<string, (t: number) => number> = {
    Linear: (t) => t,
    Power0: (t) => t,
    Quad: (t) => t * t,
    Power1: (t) => t * t,
    Cubic: (t) => t * t * t,
    Power2: (t) => t * t * t,
    Sine: (t) => 1 - Math.cos((t * Math.PI) / 2),
    Back: (t) => t * t * (2.70158 * t - 1.70158),
    Bounce: (t) => 1 - bounceOut(1 - t),
};
function bounceOut(t: number) {
    if (t < 1 / 2.75) return 7.5625 * t * t;
    if (t < 2 / 2.75) return 7.5625 * (t -= 1.5 / 2.75) * t + 0.75;
    if (t < 2.5 / 2.75) return 7.5625 * (t -= 2.25 / 2.75) * t + 0.9375;
    return 7.5625 * (t -= 2.625 / 2.75) * t + 0.984375;
}
export function easeFn(name: string | undefined): (t: number) => number {
    if (!name) return (t) => t;
    const [base, kind = "easeIn"] = name.split(".");
    const f = easeIn[base] ?? easeIn.Linear;
    if (base === "Linear" || base === "Power0") return f;
    if (base === "Bounce" && kind === "easeOut") return bounceOut;
    if (kind === "easeOut") return (t) => 1 - f(1 - t);
    if (kind === "easeInOut") return (t) => (t < 0.5 ? f(t * 2) / 2 : 1 - f((1 - t) * 2) / 2);
    return f;
}

const TWEEN_RESERVED = new Set(["targets", "duration", "delay", "ease", "yoyo", "repeat", "repeatDelay", "hold", "onComplete", "onUpdate", "onStart", "onRepeat", "callbackScope", "paused", "loop", "completeDelay"]);

export class Tween {
    state: "delay" | "run" | "done" | "paused" = "delay";
    elapsed = 0;
    waited = 0;
    iteration = 0;
    props: Array<{ key: string; from: number; to: number; spec: any }> = [];
    targets: any[];
    duration: number;
    delay: number;
    ease: (t: number) => number;
    yoyo: boolean;
    repeat: number;
    repeatDelay: number;
    started = false;
    constructor(public cfg: Record<string, any>) {
        const t = cfg.targets ?? cfg.target;
        this.targets = Array.isArray(t) ? t : [t];
        this.duration = Math.max(1, cfg.duration ?? 1000);
        this.delay = cfg.delay ?? 0;
        this.ease = easeFn(cfg.ease);
        this.yoyo = !!cfg.yoyo;
        this.repeat = cfg.loop ? -1 : (cfg.repeat ?? 0);
        this.repeatDelay = cfg.repeatDelay ?? 0;
        if (cfg.paused) this.state = "paused";
    }
    isPlaying() {
        return this.state === "run" || this.state === "delay";
    }
    pause() {
        if (this.state !== "done") this.state = "paused";
        return this;
    }
    resume() {
        if (this.state === "paused") this.state = this.started ? "run" : "delay";
        return this;
    }
    stop() {
        this.state = "done";
        return this;
    }
    remove() {
        return this.stop();
    }
    private begin() {
        this.started = true;
        this.props = [];
        for (const key of Object.keys(this.cfg)) {
            if (TWEEN_RESERVED.has(key)) continue;
            let spec = this.cfg[key];
            const first = this.targets[0];
            if (first === undefined || first === null) continue;
            const from0 = Number(first[key]);
            let from = from0;
            let to: number;
            if (typeof spec === "object" && spec !== null) {
                if ("from" in spec) from = Number(spec.from);
                spec = spec.to ?? spec.value ?? spec;
            }
            if (typeof spec === "string" && /^[+-]=/.test(spec)) to = from0 + (spec[0] === "-" ? -1 : 1) * Number(spec.slice(2));
            else to = Number(spec);
            this.props.push({ key, from, to, spec });
        }
        this.cfg.onStart?.call(this.cfg.callbackScope, this, this.targets);
    }
    private apply(p: number) {
        const e = this.ease(Math.max(0, Math.min(1, p)));
        for (const t of this.targets) {
            if (!t || t.destroyed) continue;
            for (const pr of this.props) t[pr.key] = pr.from + (pr.to - pr.from) * e;
        }
        this.cfg.onUpdate?.call(this.cfg.callbackScope, this, this.targets[0]);
    }
    update(dt: number) {
        if (this.state === "done" || this.state === "paused") return;
        let left = dt;
        if (this.state === "delay") {
            this.waited += left;
            if (this.waited < this.delay) return;
            left = this.waited - this.delay;
            this.state = "run";
            this.begin();
            this.apply(0);
        }
        this.elapsed += left;
        const cycle = this.duration * (this.yoyo ? 2 : 1);
        for (let guard = 0; guard < 1000 && this.state === "run"; guard++) {
            if (this.elapsed < cycle) {
                const t = this.elapsed;
                this.apply(t < this.duration ? t / this.duration : 1 - (t - this.duration) / this.duration);
                return;
            }
            const more = this.repeat === -1 || this.iteration < this.repeat;
            this.apply(this.yoyo ? 0 : 1);
            if (more) {
                this.iteration++;
                this.elapsed -= cycle + this.repeatDelay;
                this.cfg.onRepeat?.call(this.cfg.callbackScope, this, this.targets[0]);
                if (this.elapsed < 0) this.elapsed = 0;
            } else {
                this.state = "done";
                this.cfg.onComplete?.call(this.cfg.callbackScope, this, this.targets);
            }
        }
    }
}

export class TweenManager {
    list: Tween[] = [];
    add(cfg: Record<string, any>) {
        const t = new Tween(cfg);
        this.list.push(t);
        return t;
    }
    killTweensOf(target: unknown) {
        for (const t of this.list) if (t.targets.includes(target)) t.stop();
        return this;
    }
    getTweensOf(target: unknown) {
        return this.list.filter((t) => t.targets.includes(target) && t.state !== "done");
    }
    update(dt: number) {
        for (const t of [...this.list]) t.update(dt);
        this.list = this.list.filter((t) => t.state !== "done");
    }
}

// ---------- input ----------
export const KEY_CODES: Record<string, number> = { LEFT: 37, UP: 38, RIGHT: 39, DOWN: 40, SPACE: 32, SHIFT: 16, ENTER: 13, ESC: 27 };
for (let i = 0; i < 26; i++) KEY_CODES[String.fromCharCode(65 + i)] = 65 + i;
const CODE_TO_NAME = new Map(Object.entries(KEY_CODES).map(([n, c]) => [c, n]));

export class Key extends Emitter {
    isDown = false;
    _justDown = false;
    _justUp = false;
    timeDown = 0;
    constructor(
        public name: string,
        public keyCode: number,
    ) {
        super();
    }
    get isUp() {
        return !this.isDown;
    }
}

export class KeyboardPlugin extends Emitter {
    keys: Key[] = [];
    addKey(k: string | number | Key) {
        if (k instanceof Key) return k;
        const name = typeof k === "number" ? (CODE_TO_NAME.get(k) ?? String(k)) : k.toUpperCase();
        const code = KEY_CODES[name];
        if (code === undefined) throw new Error(`Unknown key "${k}". Try a name like "SPACE", "LEFT" or "W".`);
        const key = new Key(name, code);
        this.keys.push(key);
        return key;
    }
    addKeys(spec: string | Record<string, string | number>) {
        const out: Record<string, Key> = {};
        if (typeof spec === "string") for (const n of spec.split(",")) out[n.trim()] = this.addKey(n.trim());
        else for (const [name, v] of Object.entries(spec)) out[name] = this.addKey(v);
        return out;
    }
    createCursorKeys() {
        return { left: this.addKey("LEFT"), right: this.addKey("RIGHT"), up: this.addKey("UP"), down: this.addKey("DOWN"), space: this.addKey("SPACE"), shift: this.addKey("SHIFT") };
    }
    removeKey(k: Key) {
        this.keys = this.keys.filter((x) => x !== k);
        return this;
    }
    dispatch(name: string, down: boolean, now: number) {
        for (const key of this.keys) {
            if (key.name !== name) continue;
            if (down && !key.isDown) {
                key.isDown = true;
                key._justDown = true;
                key.timeDown = now;
                key.emit("down", key);
            } else if (!down && key.isDown) {
                key.isDown = false;
                key._justUp = true;
                key.emit("up", key);
            }
        }
        this.emit(down ? `keydown-${name}` : `keyup-${name}`, { key: name });
        this.emit(down ? "keydown" : "keyup", { key: name, code: KEY_CODES[name] });
    }
}

export class Pointer {
    x = 0;
    y = 0;
    worldX = 0;
    worldY = 0;
    isDown = false;
    downX = 0;
    downY = 0;
}

export class InputPlugin extends Emitter {
    keyboard: KeyboardPlugin | null = new KeyboardPlugin();
    activePointer = new Pointer();
    mousePointer = this.activePointer;
    pointer1 = this.activePointer;
    hovered: GameObject | null = null;
    setDefaultCursor(cursor: string) {
        void cursor;
    }
}

// ---------- cameras ----------
export class Camera {
    scrollX = 0;
    scrollY = 0;
    bounds: { x: number; y: number; width: number; height: number } | null = null;
    follow: { target: any; lerpX: number; lerpY: number; offX: number; offY: number } | null = null;
    backgroundColor: string | null = null;
    constructor(
        public width: number,
        public height: number,
    ) {}
    setBounds(x: number, y: number, width: number, height: number) {
        this.bounds = { x, y, width, height };
        return this;
    }
    startFollow(target: any, roundPixels = false, lerpX = 1, lerpY = 1, offsetX = 0, offsetY = 0) {
        void roundPixels;
        this.follow = { target, lerpX, lerpY, offX: offsetX, offY: offsetY };
        return this;
    }
    stopFollow() {
        this.follow = null;
        return this;
    }
    setBackgroundColor(c: string | number) {
        this.backgroundColor = typeof c === "number" ? cssColor(c) : c;
        return this;
    }
    setScroll(x: number, y = this.scrollY) {
        this.scrollX = x;
        this.scrollY = y;
        return this;
    }
    centerOn(x: number, y: number) {
        this.scrollX = x - this.width / 2;
        this.scrollY = y - this.height / 2;
        return this;
    }
    private clamp(v: number, lo: number, size: number, view: number) {
        if (size <= view) return lo + size / 2 - view / 2;
        return Math.max(lo, Math.min(lo + size - view, v));
    }
    update() {
        const f = this.follow;
        if (f && f.target && !f.target.destroyed) {
            const goalX = f.target.x - f.offX - this.width / 2;
            const goalY = f.target.y - f.offY - this.height / 2;
            this.scrollX += (goalX - this.scrollX) * f.lerpX;
            this.scrollY += (goalY - this.scrollY) * f.lerpY;
        }
        if (this.bounds) {
            this.scrollX = this.clamp(this.scrollX, this.bounds.x, this.bounds.width, this.width);
            this.scrollY = this.clamp(this.scrollY, this.bounds.y, this.bounds.height, this.height);
        }
    }
}

export const cssColor = (n: number) => `#${(n & 0xffffff).toString(16).padStart(6, "0")}`;

// ---------- the scene and its helpers ----------
export type SceneState = "idle" | "starting" | "running";

export class Scene {
    key: string;
    game!: Game;
    sys: { settings: { key: string } };
    add!: Factory;
    make!: { tilemap(cfg: Record<string, any>): Tilemap };
    physics!: PhysicsPlugin;
    input!: InputPlugin;
    time!: Clock;
    tweens!: TweenManager;
    anims!: AnimsManager;
    cameras!: { main: Camera };
    load!: Loader;
    textures!: TextureManager;
    scene!: ScenePlugin;
    registry!: Registry;
    sound!: SoundManager;
    scale!: { width: number; height: number };
    events = new Emitter();
    children: GameObject[] = [];
    state: SceneState = "idle";
    constructor(config?: string | { key?: string }) {
        this.key = typeof config === "string" ? config : (config?.key ?? "default");
        this.sys = { settings: { key: this.key } };
    }
}

export class Registry {
    private m = new Map<string, unknown>();
    set(k: string, v: unknown) {
        this.m.set(k, v);
        return this;
    }
    get(k: string) {
        return this.m.get(k);
    }
    has(k: string) {
        return this.m.has(k);
    }
    remove(k: string) {
        this.m.delete(k);
        return this;
    }
}

export class SoundManager {
    mute = false;
    volume = 1;
    constructor(
        private log: string[],
        private keys: Set<string>,
    ) {}
    private need(key: string) {
        if (!this.keys.has(key)) throw new Error(`Audio key "${key}" is missing from the cache. Load it in preload() with this.load.audio("${key}", "assets/${key}.mp3").`);
    }
    play(key: string, config?: unknown) {
        void config;
        this.need(key);
        this.log.push(key);
        return true;
    }
    add(key: string, config?: unknown) {
        void config;
        this.need(key);
        const log = this.log;
        const s = {
            key,
            isPlaying: false,
            play() {
                log.push(key);
                s.isPlaying = true;
                return true;
            },
            stop() {
                s.isPlaying = false;
                return s;
            },
            pause() {
                return s;
            },
            resume() {
                return s;
            },
            setVolume() {
                return s;
            },
        };
        return s;
    }
    stopAll() {}
}

export class TextureManager {
    map = new Map<string, Texture>();
    constructor(private missing: Texture) {}
    exists(key: string) {
        return this.map.has(key);
    }
    get(key: string): Texture {
        return this.map.get(key) ?? this.missing;
    }
}

export class AnimsManager {
    map = new Map<string, AnimDef>();
    constructor(private game: Game) {}
    create(cfg: Record<string, any>) {
        if (!cfg || typeof cfg.key !== "string") throw new Error("anims.create needs a key, like { key: 'walk', frames: ..., frameRate: 8 }");
        const frames: number[] = (cfg.frames ?? []).map((f: any) => (typeof f === "number" ? f : Number(f.frame ?? 0)));
        if (!frames.length) throw new Error(`The animation "${cfg.key}" has no frames. Use this.anims.generateFrameNumbers('hero', { start: 0, end: 3 }).`);
        const rate = cfg.frameRate ?? (cfg.duration ? (frames.length * 1000) / cfg.duration : 24);
        const def = { key: cfg.key, frames, msPerFrame: 1000 / rate, repeat: cfg.repeat ?? 0 };
        this.map.set(cfg.key, def);
        return def;
    }
    exists(key: string) {
        return this.map.has(key);
    }
    get(key: string) {
        return this.map.get(key);
    }
    generateFrameNumbers(key: string, cfg: { start?: number; end?: number; frames?: number[] } = {}) {
        const tex = this.game.textures.get(key);
        if (cfg.frames) return cfg.frames.map((f) => ({ key, frame: f }));
        const start = cfg.start ?? 0;
        const end = cfg.end ?? tex.frames - 1;
        const out: Array<{ key: string; frame: number }> = [];
        for (let i = start; start <= end ? i <= end : i >= end; i += start <= end ? 1 : -1) out.push({ key, frame: i });
        return out;
    }
}

export class Loader {
    private queue: Array<() => void> = [];
    path = "";
    constructor(private game: Game) {}
    setPath(p: string) {
        this.path = p;
        return this;
    }
    private find(url: string) {
        const name = assetName(url);
        const custom = this.game.env.overrides[name];
        if (custom) {
            const size = svgSize(custom);
            if (size) return { def: { w: size.w, h: size.h, fw: size.w, fh: size.h, svg: custom } as AssetDef, name };
        }
        const def = ASSETS[name];
        return { def, name };
    }
    image(key: string, url: string) {
        this.queue.push(() => {
            const { def, name } = this.find(url);
            this.game.addTexture(key, def, name, url);
        });
        return this;
    }
    svg(key: string, url: string, cfg?: { width?: number; height?: number }) {
        this.queue.push(() => {
            const { def, name } = this.find(url);
            if (def && cfg?.width && cfg?.height) this.game.addTexture(key, { ...def, w: cfg.width, h: cfg.height, fw: cfg.width, fh: cfg.height }, name, url);
            else this.game.addTexture(key, def, name, url);
        });
        return this;
    }
    spritesheet(key: string, url: string, cfg: { frameWidth: number; frameHeight: number }) {
        if (!cfg || !cfg.frameWidth || !cfg.frameHeight) throw new Error("spritesheet needs { frameWidth, frameHeight }");
        this.queue.push(() => {
            const { def, name } = this.find(url);
            this.game.addTexture(key, def, name, url, cfg.frameWidth, cfg.frameHeight);
        });
        return this;
    }
    audio(key: string, url: string | string[]) {
        void url;
        this.queue.push(() => this.game.audioKeys.add(key));
        return this;
    }
    flush() {
        const q = this.queue;
        this.queue = [];
        for (const f of q) f();
    }
}

export class ScenePlugin {
    constructor(
        private game: Game,
        private scene: Scene,
    ) {}
    get key() {
        return this.scene.key;
    }
    start(key?: string, data?: unknown) {
        this.game.pending.push({ key: key ?? this.scene.key, data });
        return this;
    }
    restart(data?: unknown) {
        return this.start(this.scene.key, data);
    }
    get(key: string) {
        return this.game.scenes.find((s) => s.key === key) ?? null;
    }
    isActive(key?: string) {
        return this.game.current?.key === (key ?? this.scene.key);
    }
}

export class Factory {
    constructor(private scene: Scene) {}
    private push<T extends GameObject>(go: T): T {
        this.scene.children.push(go);
        return go;
    }
    image(x: number, y: number, key: string, frame?: number | string) {
        return this.push(new Image(this.scene, x, y, key, frame));
    }
    sprite(x: number, y: number, key: string, frame?: number | string) {
        return this.push(new Sprite(this.scene, x, y, key, frame));
    }
    text(x: number, y: number, text: string | string[], style?: Record<string, any>) {
        return this.push(new Text(this.scene, x, y, text, style));
    }
    rectangle(x: number, y: number, w?: number, h?: number, color?: number, alpha?: number) {
        return this.push(new Rectangle(this.scene, x, y, w, h, color, alpha));
    }
    group(config?: Record<string, any>) {
        return new Group(this.scene, "plain", config);
    }
    existing<T extends GameObject>(go: T) {
        if (!this.scene.children.includes(go)) this.scene.children.push(go);
        return go;
    }
}

export class PhysicsPlugin {
    world: World;
    add: PhysicsFactory;
    constructor(
        private scene: Scene,
        cfg: Record<string, any>,
    ) {
        const g = this.scene.game.config;
        this.world = new World(g.width, g.height);
        const a = cfg.arcade ?? {};
        this.world.gravity = { x: a.gravity?.x ?? 0, y: a.gravity?.y ?? 0 };
        this.world.debug = !!a.debug;
        this.add = new PhysicsFactory(scene, this);
    }
    makeSprite(x: number, y: number, key: string, frame: number | string | undefined, isStatic: boolean) {
        const s = new ArcadeSprite(this.scene, x, y, key, frame);
        s.body = new Body(s, isStatic);
        this.world.add(s.body);
        if (!this.scene.children.includes(s)) this.scene.children.push(s);
        return s;
    }
    pause() {
        this.world.pause();
        return this;
    }
    resume() {
        this.world.resume();
        return this;
    }
}

export class PhysicsFactory {
    constructor(
        private scene: Scene,
        private p: PhysicsPlugin,
    ) {}
    sprite(x: number, y: number, key: string, frame?: number | string) {
        return this.p.makeSprite(x, y, key, frame, false);
    }
    image(x: number, y: number, key: string, frame?: number | string) {
        return this.p.makeSprite(x, y, key, frame, false);
    }
    staticSprite(x: number, y: number, key: string, frame?: number | string) {
        return this.p.makeSprite(x, y, key, frame, true);
    }
    staticImage(x: number, y: number, key: string, frame?: number | string) {
        return this.p.makeSprite(x, y, key, frame, true);
    }
    group(config?: Record<string, any>) {
        return new Group(this.scene, "physics", config);
    }
    staticGroup(config?: Record<string, any>) {
        return new Group(this.scene, "static", config);
    }
    existing<T extends GameObject>(go: T, isStatic = false) {
        if (!this.scene.children.includes(go)) this.scene.children.push(go);
        if (!go.body) {
            go.body = new Body(go, isStatic);
            this.p.world.add(go.body);
        }
        return go;
    }
    collider(a: unknown, b: unknown, cb?: Fn, _process?: Fn, ctx?: unknown) {
        return this.p.world.addCollider(a, b, false, cb, ctx);
    }
    overlap(a: unknown, b: unknown, cb?: Fn, _process?: Fn, ctx?: unknown) {
        return this.p.world.addCollider(a, b, true, cb, ctx);
    }
}

// ---------- the game ----------
export type GameEnv = { seed: number; overrides: Record<string, string>; game: Game | null; rng: () => number };

export function makeRng(seed: number) {
    let a = seed >>> 0;
    return () => {
        a = (a + 0x6d2b79f5) >>> 0;
        let t = a;
        t = Math.imul(t ^ (t >>> 15), t | 1);
        t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
}

export type GameError = { where: string; message: string; line?: number };

export class Game {
    config: Record<string, any>;
    scenes: Scene[] = [];
    current: Scene | null = null;
    pending: Array<{ key: string; data?: unknown }> = [];
    textures: TextureManager;
    anims: AnimsManager;
    registry = new Registry();
    soundLog: string[] = [];
    sound: SoundManager;
    audioKeys = new Set<string>();
    warnings: string[] = [];
    error: GameError | null = null;
    frame = 0;
    time = 0;
    pressed = new Set<string>();

    constructor(
        config: Record<string, any>,
        public env: GameEnv,
    ) {
        if (!config || typeof config !== "object") throw new Error("new Phaser.Game(config) needs a config object, like { width: 480, height: 320, scene: MyScene }.");
        this.config = { width: 800, height: 600, backgroundColor: "#000000", ...config };
        const missing = new Texture("__MISSING", MISSING, MISSING.svg);
        missing.missing = true;
        this.textures = new TextureManager(missing);
        this.anims = new AnimsManager(this);
        this.sound = new SoundManager(this.soundLog, this.audioKeys);
        env.game = this;
        const list = Array.isArray(config.scene) ? config.scene : config.scene ? [config.scene] : [];
        for (const entry of list) this.scenes.push(this.makeScene(entry));
        if (!this.scenes.length) this.warnings.push("The game has no scene. Add scene: MyScene to the config.");
        else this.startScene(this.scenes[0].key, undefined);
    }

    private makeScene(entry: any): Scene {
        let s: Scene;
        if (typeof entry === "function") s = new entry();
        else if (entry instanceof Scene) s = entry;
        else if (entry && typeof entry === "object") {
            s = new Scene(entry.key);
            for (const k of ["init", "preload", "create", "update"]) if (typeof entry[k] === "function") (s as any)[k] = entry[k];
        } else throw new Error("scene: needs a Scene class, like scene: [MenuScene, GameScene].");
        if (!(s instanceof Scene)) throw new Error("A scene must extend Phaser.Scene.");
        s.game = this;
        return s;
    }

    addTexture(key: string, def: AssetDef | undefined, name: string, url: string, fw?: number, fh?: number) {
        if (!def) {
            this.warnings.push(`Could not load "${url}". This lab only knows these files: ${Object.keys(ASSETS).join(", ")}.`);
            return;
        }
        this.textures.map.set(key, new Texture(key, def, def.svg, fw, fh));
        void name;
    }

    fail(where: string, e: unknown) {
        if (this.error) return;
        const err = e as Error;
        let message = err?.message ?? String(e);
        if (/is not a function/.test(message)) message += ". Check the spelling, or look in the cheat sheet: this lab's engine copies only part of Phaser.";
        if (/undefined \(reading/.test(message)) message += ". Is the thing you use set up in the game config or in create()?";
        this.error = { where, message, line: lineFromStack(err) };
    }

    private guard(where: string, fn: () => void) {
        if (this.error) return;
        try {
            fn();
        } catch (e) {
            this.fail(where, e);
        }
    }

    private shutdown(s: Scene) {
        for (const c of [...s.children]) c.destroy();
        s.children = [];
        s.time?.removeAllEvents();
        s.input?.removeAllListeners();
        s.input?.keyboard?.removeAllListeners();
        s.state = "idle";
    }

    startScene(key: string, data: unknown) {
        const s = this.scenes.find((x) => x.key === key);
        if (!s) {
            this.fail("scene.start", new Error(`There is no scene with the key "${key}". Scenes: ${this.scenes.map((x) => `"${x.key}"`).join(", ")}.`));
            return;
        }
        if (this.current) this.shutdown(this.current);
        this.current = s;
        s.state = "starting";
        s.children = [];
        const cfg = this.config;
        s.add = new Factory(s);
        s.make = { tilemap: (c) => new Tilemap(s, c.data ?? [[]], c.tileWidth ?? 16, c.tileHeight ?? 16) };
        s.input = new InputPlugin();
        s.time = new Clock();
        s.tweens = new TweenManager();
        s.anims = this.anims;
        s.cameras = { main: new Camera(cfg.width, cfg.height) };
        s.load = new Loader(this);
        s.textures = this.textures;
        s.scene = new ScenePlugin(this, s);
        s.registry = this.registry;
        s.sound = this.sound;
        s.scale = { width: cfg.width, height: cfg.height };
        const usesPhysics = cfg.physics && (cfg.physics.default === "arcade" || cfg.physics.arcade);
        s.physics = usesPhysics ? new PhysicsPlugin(s, cfg.physics) : (undefined as unknown as PhysicsPlugin);
        const anyS = s as any;
        this.guard(`${key}.init()`, () => anyS.init?.(data));
        this.guard(`${key}.preload()`, () => anyS.preload?.());
        this.guard("loading files", () => s.load.flush());
        this.guard(`${key}.create()`, () => anyS.create?.(data));
        s.state = "running";
    }

    /** Run one fixed step (1/60 s) */
    step() {
        if (this.error || !this.current) return;
        for (let n = 0; this.pending.length && n < 50; n++) {
            const p = this.pending.shift()!;
            this.startScene(p.key, p.data);
        }
        const s = this.current;
        if (!s || this.error) return;
        this.time += FRAME_MS;
        this.guard(`${s.key} timers`, () => s.time.update(FRAME_MS));
        this.guard(`${s.key} tweens`, () => s.tweens.update(FRAME_MS));
        for (const c of [...s.children]) if (c.active) c.preUpdate(FRAME_MS);
        if (s.physics) this.guard(`${s.key} physics`, () => s.physics.world.step(DT));
        this.guard(`${s.key}.update()`, () => (s as any).update?.(this.time, FRAME_MS));
        s.cameras.main.update();
        this.frame++;
        for (let n = 0; this.pending.length && n < 50; n++) {
            const p = this.pending.shift()!;
            this.startScene(p.key, p.data);
        }
    }

    // ----- input from the page or from a test script -----
    keyEvent(name: string, down: boolean) {
        const n = name.toUpperCase();
        if (down) this.pressed.add(n);
        else this.pressed.delete(n);
        const s = this.current;
        if (!s || this.error) return;
        this.guard(`${s.key} keyboard`, () => s.input.keyboard?.dispatch(n, down, this.time));
    }

    pointerEvent(type: "down" | "up" | "move", x: number, y: number) {
        const s = this.current;
        if (!s || this.error) return;
        const p = s.input.activePointer;
        const cam = s.cameras.main;
        p.x = x;
        p.y = y;
        p.worldX = x + cam.scrollX;
        p.worldY = y + cam.scrollY;
        if (type === "down") {
            p.isDown = true;
            p.downX = x;
            p.downY = y;
        } else if (type === "up") p.isDown = false;
        const hit = this.hitTest(s, x, y);
        this.guard(`${s.key} pointer`, () => {
            if (type === "move") {
                if (hit !== s.input.hovered) {
                    s.input.hovered?.emit("pointerout", p);
                    hit?.emit("pointerover", p);
                    s.input.hovered = hit;
                }
            }
            hit?.emit(`pointer${type}`, p);
            s.input.emit(`pointer${type}`, p, hit ? [hit] : []);
        });
    }

    private hitTest(s: Scene, x: number, y: number): GameObject | null {
        const cam = s.cameras.main;
        const list = [...s.children].filter((c) => c.interactive && c.visible && c.active);
        list.sort((a, b) => a.depth - b.depth);
        for (let i = list.length - 1; i >= 0; i--) {
            const c = list[i];
            const b = c.getBounds();
            const wx = x + cam.scrollX * c.scrollFactorX;
            const wy = y + cam.scrollY * c.scrollFactorY;
            if (wx >= b.left && wx <= b.right && wy >= b.top && wy <= b.bottom) return c;
        }
        return null;
    }

    // ----- drawing -----
    draw(ctx: CanvasRenderingContext2D, getImage: (t: Texture) => CanvasImageSource | null) {
        const s = this.current;
        const W = this.config.width;
        const H = this.config.height;
        ctx.save();
        ctx.clearRect(0, 0, W, H);
        const bg = s?.cameras.main.backgroundColor ?? (typeof this.config.backgroundColor === "number" ? cssColor(this.config.backgroundColor) : this.config.backgroundColor);
        ctx.fillStyle = bg;
        ctx.fillRect(0, 0, W, H);
        if (!s) {
            ctx.restore();
            return;
        }
        const cam = s.cameras.main;
        const list = s.children.map((c, i) => ({ c, i })).filter(({ c }) => c.visible);
        list.sort((a, b) => a.c.depth - b.c.depth || a.i - b.i);
        for (const { c } of list) {
            const sx = c.x - cam.scrollX * c.scrollFactorX;
            const sy = c.y - cam.scrollY * c.scrollFactorY;
            ctx.save();
            ctx.globalAlpha = Math.max(0, Math.min(1, c.alpha));
            if (c instanceof TilemapLayer) {
                const tex = this.textures.get(c.tileset.key);
                const img = getImage(tex);
                const tw = c.tilemap.tileWidth;
                const th = c.tilemap.tileHeight;
                const cols = Math.max(1, Math.floor(tex.def.w / tex.fw));
                for (const row of c.tiles)
                    for (const t of row) {
                        if (t.index < 0) continue;
                        const dx = sx + t.x * tw;
                        const dy = sy + t.y * th;
                        if (dx > W || dy > H || dx + tw < 0 || dy + th < 0) continue;
                        if (img) ctx.drawImage(img, (t.index % cols) * tex.fw, Math.floor(t.index / cols) * tex.fh, tex.fw, tex.fh, Math.round(dx), Math.round(dy), tw + 0.5, th + 0.5);
                        else {
                            ctx.fillStyle = "#94a3b8";
                            ctx.fillRect(dx, dy, tw, th);
                        }
                    }
            } else if (c instanceof Image) {
                const tex = c.texture;
                const img = getImage(tex);
                ctx.translate(sx, sy);
                ctx.rotate(c.rotation);
                ctx.scale(c.scaleX * (c.flipX ? -1 : 1), c.scaleY * (c.flipY ? -1 : 1));
                const cols = Math.max(1, Math.floor(tex.def.w / tex.fw));
                if (img) ctx.drawImage(img, (c.frameIndex % cols) * tex.fw, Math.floor(c.frameIndex / cols) * tex.fh, tex.fw, tex.fh, -c.originX * c.width, -c.originY * c.height, c.width, c.height);
                else {
                    ctx.fillStyle = "#cbd5e1";
                    ctx.fillRect(-c.originX * c.width, -c.originY * c.height, c.width, c.height);
                }
            } else if (c instanceof Rectangle) {
                ctx.translate(sx, sy);
                ctx.rotate(c.rotation);
                ctx.scale(c.scaleX, c.scaleY);
                ctx.globalAlpha *= c.fillAlpha;
                ctx.fillStyle = cssColor(c.fillColor);
                ctx.fillRect(-c.originX * c.width, -c.originY * c.height, c.width, c.height);
            } else if (c instanceof Text) {
                ctx.translate(sx, sy);
                ctx.rotate(c.rotation);
                ctx.scale(c.scaleX, c.scaleY);
                const size = c.fontSizePx;
                ctx.font = `${size}px ${c.style.fontFamily}`;
                ctx.textBaseline = "top";
                if (c.style.backgroundColor) {
                    ctx.fillStyle = c.style.backgroundColor;
                    ctx.fillRect(-c.originX * c.width, -c.originY * c.height, c.width, c.height);
                }
                ctx.fillStyle = c.style.color;
                c.lines.forEach((line, i) => ctx.fillText(line, -c.originX * c.width, -c.originY * c.height + i * size * 1.2));
            }
            ctx.restore();
        }
        if (s.physics?.world.debug) {
            ctx.strokeStyle = "#ec4899";
            ctx.lineWidth = 1;
            for (const b of s.physics.world.bodies) if (b.enable && !b.destroyed && b.go.active) ctx.strokeRect(Math.round(b.x - cam.scrollX) + 0.5, Math.round(b.y - cam.scrollY) + 0.5, b.width, b.height);
        }
        ctx.restore();
    }
}

function lineFromStack(e: Error | undefined): number | undefined {
    const m = /<anonymous>:(\d+):\d+/.exec(e?.stack ?? "");
    return m ? Math.max(1, Number(m[1]) - 2) : undefined;
}

// ---------- the Phaser namespace the learner's code sees ----------
export function createPhaser(opts: { seed?: number; overrides?: Record<string, string> } = {}) {
    const env: GameEnv = { seed: opts.seed ?? 1, overrides: opts.overrides ?? {}, game: null, rng: makeRng(opts.seed ?? 1) };
    class PhaserGame extends Game {
        constructor(config: Record<string, any>) {
            super(config, env);
        }
    }
    const Math2 = {
        Between: (a: number, b: number) => Math.floor(env.rng() * (b - a + 1)) + a,
        FloatBetween: (a: number, b: number) => env.rng() * (b - a) + a,
        Clamp: (v: number, a: number, b: number) => Math.max(a, Math.min(b, v)),
        Linear: (p0: number, p1: number, t: number) => (p1 - p0) * t + p0,
        DegToRad: (d: number) => (d * Math.PI) / 180,
        RadToDeg: (r: number) => (r * 180) / Math.PI,
        Distance: { Between: (x1: number, y1: number, x2: number, y2: number) => Math.hypot(x2 - x1, y2 - y1) },
        Angle: { Between: (x1: number, y1: number, x2: number, y2: number) => Math.atan2(y2 - y1, x2 - x1) },
    };
    const Phaser = {
        AUTO: 0,
        CANVAS: 1,
        WEBGL: 2,
        Game: PhaserGame,
        Scene,
        Math: Math2,
        Scale: { FIT: 3, NONE: 0, RESIZE: 5, CENTER_BOTH: 1, CENTER_HORIZONTALLY: 2, NO_CENTER: 0 },
        Input: {
            Keyboard: {
                KeyCodes: KEY_CODES,
                JustDown(k: Key) {
                    const v = k._justDown;
                    k._justDown = false;
                    return v;
                },
                JustUp(k: Key) {
                    const v = k._justUp;
                    k._justUp = false;
                    return v;
                },
            },
        },
        GameObjects: { Image, Sprite, Text, Rectangle, Group },
        Physics: { Arcade: { Sprite: ArcadeSprite, Body, Group } },
    };
    return { Phaser, env };
}
