// Story Studio: questions you can ask about a recorded run. Levels combine these into a goal.
import { touching, type Ev, type Run, type Snap } from "./runtime";

type Say = Extract<Ev, { k: "say" }>;
type Sound = Extract<Ev, { k: "sound" }>;

export const lastSnap = (run: Run): Snap | undefined => run.snaps[run.snaps.length - 1];
export const snapAt = (run: Run, f: number): Snap | undefined => run.snaps[Math.min(f, run.snaps.length - 1)];

export const says = (run: Run, sprite?: string): Say[] => run.events.filter((e): e is Say => e.k === "say" && !e.think && (!sprite || e.sprite === sprite));

/** Frame of the first time `sprite` said `text`, or -1. `from` ignores earlier frames. */
export function saidAt(run: Run, sprite: string, text: string, from = 0): number {
    const e = says(run, sprite).find((x) => x.text === text && x.f >= from);
    return e ? e.f : -1;
}

/** Did the sprite get within `tol` of the point at some moment? */
export function reached(run: Run, sprite: string, x: number, y: number, tol: number): boolean {
    return run.snaps.some((s) => {
        const p = s.sprites[sprite];
        return !!p && Math.hypot(p.x - x, p.y - y) <= tol;
    });
}

export const xs = (run: Run, sprite: string) => run.snaps.map((s) => s.sprites[sprite]?.x ?? 0);

export function costumeChanges(run: Run, sprite: string): number {
    return run.events.filter((e) => e.k === "costume" && e.sprite === sprite).length;
}

/** All the turning a sprite did, in degrees, added up. */
export function turnedTotal(run: Run, sprite: string): number {
    let total = 0;
    let prev = run.setups.find((s) => s.id === sprite)?.dir ?? 90;
    for (let i = 0; i < run.snaps.length; i++) {
        const dir = run.snaps[i].sprites[sprite]?.dir ?? prev;
        let d = dir - prev;
        prev = dir;
        if (d > 180) d -= 360;
        if (d < -180) d += 360;
        total += Math.abs(d);
    }
    return total;
}

export const sounds = (run: Run): Sound[] => run.events.filter((e): e is Sound => e.k === "sound");

/** Backdrop numbers in the order they were switched to. */
export const backdropSeq = (run: Run): number[] => run.events.flatMap((e) => (e.k === "backdrop" ? [e.n] : []));

export const broadcasts = (run: Run, msg?: string) => run.events.filter((e) => e.k === "broadcast" && (!msg || e.msg === msg));

/** Frame of the first time two sprites touch, or -1. */
export function firstTouch(run: Run, a: string, b: string): number {
    return run.snaps.findIndex((s) => touching(s.sprites[a], s.sprites[b]));
}

/** True when `want` appears in `got` in this order (other items may sit in between). */
export function inOrder<T>(got: T[], want: T[]): boolean {
    let i = 0;
    for (const g of got) if (i < want.length && g === want[i]) i++;
    return i === want.length;
}
