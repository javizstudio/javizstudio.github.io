// Runs the learner's game live on a canvas with the teaching copy, at a fixed 60 steps per second.
import { svgDataUrl } from "./assets";
import { FRAME_MS, type Texture } from "./engine";
import { createInstance, type Instance } from "./runner";

const KEY_NAMES: Record<string, string> = { ArrowLeft: "LEFT", ArrowRight: "RIGHT", ArrowUp: "UP", ArrowDown: "DOWN", Space: "SPACE", ShiftLeft: "SHIFT", ShiftRight: "SHIFT", Enter: "ENTER", Escape: "ESC" };

export function keyName(code: string): string | null {
    if (KEY_NAMES[code]) return KEY_NAMES[code];
    const m = /^Key([A-Z])$/.exec(code);
    return m ? m[1] : null;
}

export class LiveRunner {
    private inst: Instance;
    private raf = 0;
    private last = 0;
    private acc = 0;
    private images = new Map<string, HTMLImageElement>();
    private reported = false;
    private stopped = false;

    constructor(
        private canvas: HTMLCanvasElement,
        source: string,
        overrides: Record<string, string>,
        private onError: (e: { where: string; message: string; line?: number }) => void,
    ) {
        this.inst = createInstance(source, { seed: 7, overrides });
        const g = this.inst.game;
        if (g) {
            canvas.width = g.config.width;
            canvas.height = g.config.height;
        }
    }

    private getImage = (t: Texture): CanvasImageSource | null => {
        let img = this.images.get(t.svg);
        if (!img) {
            img = new window.Image();
            img.src = svgDataUrl(t.svg);
            this.images.set(t.svg, img);
        }
        return img.complete && img.naturalWidth > 0 ? img : null;
    };

    start() {
        this.last = performance.now();
        const tick = (now: number) => {
            if (this.stopped) return;
            this.acc += Math.min(250, now - this.last);
            this.last = now;
            let n = 0;
            while (this.acc >= FRAME_MS && n++ < 8) {
                this.inst.step();
                this.acc -= FRAME_MS;
            }
            if (n >= 8) this.acc = 0;
            this.draw();
            if (this.inst.error && !this.reported) {
                this.reported = true;
                this.onError(this.inst.error);
            }
            this.raf = requestAnimationFrame(tick);
        };
        this.raf = requestAnimationFrame(tick);
        if (this.inst.error && !this.reported) {
            this.reported = true;
            this.onError(this.inst.error);
        }
    }

    private draw() {
        const ctx = this.canvas.getContext("2d");
        if (!ctx) return;
        if (this.inst.game) this.inst.game.draw(ctx, this.getImage);
        else {
            ctx.fillStyle = "#0f172a";
            ctx.fillRect(0, 0, this.canvas.width, this.canvas.height);
        }
    }

    stop() {
        this.stopped = true;
        cancelAnimationFrame(this.raf);
    }

    key(name: string, down: boolean) {
        this.inst.game?.keyEvent(name, down);
    }

    releaseAll() {
        const g = this.inst.game;
        if (g) for (const k of [...g.pressed]) g.keyEvent(k, false);
    }

    pointer(type: "down" | "up" | "move", clientX: number, clientY: number) {
        const g = this.inst.game;
        if (!g) return;
        const r = this.canvas.getBoundingClientRect();
        const x = ((clientX - r.left) * this.canvas.width) / r.width;
        const y = ((clientY - r.top) * this.canvas.height) / r.height;
        g.pointerEvent(type, x, y);
    }

    get logs() {
        return this.inst.logs;
    }
}
