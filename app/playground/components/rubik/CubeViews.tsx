import { STICKERS, faceStart, moveGeometry, rotatePoint, type Cube, type Face } from "../../rubik-cube/cube";

export const STICKER_COLOUR: Record<Face, string> = {
    U: "#facc15",
    D: "#f8fafc",
    F: "#22c55e",
    B: "#2563eb",
    R: "#f97316",
    L: "#dc2626",
};
const BODY = "#0b0f1a";

export type Anim = { move: string; p: number };
export const DEFAULT_YAW = -45;
export const DEFAULT_PITCH = 30;

type V3 = [number, number, number];
const SIZE = 54; // pixels per cubie in the 340 wide drawing
const rad = (d: number) => (d * Math.PI) / 180;

/** Turns a point into view space: first around the vertical axis (yaw), then tilted (pitch). */
function view(p: V3, yaw: number, pitch: number): V3 {
    const cy = Math.cos(rad(yaw));
    const sy = Math.sin(rad(yaw));
    const cp = Math.cos(rad(pitch));
    const sp = Math.sin(rad(pitch));
    const x1 = p[0] * cy + p[2] * sy;
    const z1 = -p[0] * sy + p[2] * cy;
    const y2 = p[1] * cp - z1 * sp;
    const z2 = p[1] * sp + z1 * cp;
    return [x1, -y2, z2];
}

type Quad = { key: number; depth: number; body: string; face: string; colour: Face };

/** Everything needed to paint the visible stickers, far ones first. Exported so tests and pictures can reuse it. */
export function cubeQuads(cube: Cube, yaw: number, pitch: number, anim: Anim | null): Quad[] {
    const geo = anim ? moveGeometry(anim.move) : null;
    const out: Quad[] = [];
    STICKERS.forEach((s, i) => {
        let pos: V3 = [s.pos[0], s.pos[1], s.pos[2]];
        let n: V3 = [s.normal[0], s.normal[1], s.normal[2]];
        const axisN = s.normal.findIndex((v) => v !== 0);
        const tangents: V3[] = [0, 1, 2]
            .filter((a) => a !== axisN)
            .map((a) => {
                const t: V3 = [0, 0, 0];
                t[a] = 1;
                return t;
            });
        if (geo && anim && (geo.layer === null || s.pos[geo.axis] === geo.layer)) {
            const deg = geo.degrees * anim.p;
            pos = rotatePoint(pos, geo.axis, deg);
            n = rotatePoint(n, geo.axis, deg);
            for (let k = 0; k < tangents.length; k++) tangents[k] = rotatePoint(tangents[k], geo.axis, deg);
        }
        const centre: V3 = [pos[0] + n[0] * 0.5, pos[1] + n[1] * 0.5, pos[2] + n[2] * 0.5];
        const vn = view(n, yaw, pitch);
        if (vn[2] <= 0.02) return; // facing away
        const poly = (h: number) =>
            ([
                [-1, -1],
                [1, -1],
                [1, 1],
                [-1, 1],
            ] as const)
                .map(([a, b]) => {
                    const p: V3 = [centre[0] + (tangents[0][0] * a + tangents[1][0] * b) * h, centre[1] + (tangents[0][1] * a + tangents[1][1] * b) * h, centre[2] + (tangents[0][2] * a + tangents[1][2] * b) * h];
                    const v = view(p, yaw, pitch);
                    return `${(v[0] * SIZE).toFixed(1)},${(v[1] * SIZE).toFixed(1)}`;
                })
                .join(" ");
        out.push({ key: i, depth: view(centre, yaw, pitch)[2], body: poly(0.5), face: poly(0.43), colour: cube[i] });
    });
    return out.sort((a, b) => a.depth - b.depth);
}

/** A dark block behind the stickers, so a turning layer shows a dark core and not the page behind it. */
function coreFaces(yaw: number, pitch: number): string[] {
    const out: string[] = [];
    for (let axis = 0; axis < 3; axis++)
        for (const sign of [-1, 1]) {
            const n: V3 = [0, 0, 0];
            n[axis] = sign;
            if (view(n, yaw, pitch)[2] <= 0.02) continue;
            const [a, b] = [0, 1, 2].filter((k) => k !== axis);
            out.push(
                [
                    [-1, -1],
                    [1, -1],
                    [1, 1],
                    [-1, 1],
                ]
                    .map(([u, v]) => {
                        const p: V3 = [0, 0, 0];
                        p[axis] = sign * 1.45;
                        p[a] = u * 1.45;
                        p[b] = v * 1.45;
                        const w = view(p, yaw, pitch);
                        return `${(w[0] * SIZE).toFixed(1)},${(w[1] * SIZE).toFixed(1)}`;
                    })
                    .join(" "),
            );
        }
    return out;
}

/** The 3D looking cube. Size comes from the parent (w-full). */
export function CubeSvg({ cube, yaw, pitch, anim, className = "" }: { cube: Cube; yaw: number; pitch: number; anim: Anim | null; className?: string }) {
    const quads = cubeQuads(cube, yaw, pitch, anim);
    return (
        <svg viewBox="-170 -170 340 340" className={`w-full select-none ${className}`} role="img" aria-label="The cube">
            {anim && coreFaces(yaw, pitch).map((pts, i) => <polygon key={`core${i}`} points={pts} fill={BODY} />)}
            {quads.map((q) => (
                <g key={q.key}>
                    <polygon points={q.body} fill={BODY} stroke={BODY} strokeWidth={1.5} strokeLinejoin="round" />
                    <polygon points={q.face} fill={STICKER_COLOUR[q.colour]} strokeLinejoin="round" stroke={STICKER_COLOUR[q.colour]} strokeWidth={2} />
                </g>
            ))}
        </svg>
    );
}

const NET_CELL = 22;
const NET_LAYOUT: Array<[Face, number, number]> = [
    ["U", 1, 0],
    ["L", 0, 1],
    ["F", 1, 1],
    ["R", 2, 1],
    ["B", 3, 1],
    ["D", 1, 2],
];
/** The flat net: U on top, then L F R B, then D under F. */
export function NetSvg({ cube, className = "" }: { cube: Cube; className?: string }) {
    const gap = 6;
    const face = NET_CELL * 3;
    const w = face * 4 + gap * 3;
    const h = face * 3 + gap * 2;
    return (
        <svg viewBox={`-2 -2 ${w + 4} ${h + 4}`} className={`w-full select-none ${className}`} role="img" aria-label="The cube as a flat net">
            {NET_LAYOUT.map(([f, cx, cy]) => {
                const ox = cx * (face + gap);
                const oy = cy * (face + gap);
                return (
                    <g key={f}>
                        <rect x={ox - 1} y={oy - 1} width={face + 2} height={face + 2} rx={3} fill={BODY} />
                        {Array.from({ length: 9 }, (_, k) => {
                            const r = Math.floor(k / 3);
                            const c = k % 3;
                            return <rect key={k} x={ox + c * NET_CELL + 1} y={oy + r * NET_CELL + 1} width={NET_CELL - 2} height={NET_CELL - 2} rx={2.5} fill={STICKER_COLOUR[cube[faceStart(f) + k]]} />;
                        })}
                        <text x={ox + face / 2} y={oy + face / 2 + 4} textAnchor="middle" fontSize={11} fontWeight={700} fill="#0b0f1a" opacity={0.55}>
                            {f}
                        </text>
                    </g>
                );
            })}
        </svg>
    );
}

