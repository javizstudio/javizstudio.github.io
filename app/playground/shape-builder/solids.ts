// 3D solids for Shape Builder: corner points and faces, and the numbers worked out from them.
import type { V3 } from "./geometry";

export type PolySolid = { type: "poly"; id: string; name: string; verts: V3[]; faces: number[][]; note: string };
export type CurvedSolid = { type: "curved"; id: string; name: string; flatFaces: number; curvedFaces: number; edges: number; vertices: number; note: string };
export type Solid = PolySolid | CurvedSolid;

function box(id: string, name: string, w: number, h: number, d: number, note: string): PolySolid {
    const verts: V3[] = [];
    for (const y of [-h / 2, h / 2]) for (const z of [-d / 2, d / 2]) for (const x of [-w / 2, w / 2]) verts.push({ x, y, z });
    // index = x + 2 z + 4 y
    const faces = [
        [0, 1, 3, 2], // bottom
        [4, 5, 7, 6], // top
        [0, 1, 5, 4], // back
        [2, 3, 7, 6], // front
        [0, 2, 6, 4], // left
        [1, 3, 7, 5], // right
    ];
    return { type: "poly", id, name, verts, faces, note };
}
function prism(id: string, name: string, n: number, r: number, h: number, note: string): PolySolid {
    const verts: V3[] = [];
    for (const y of [-h / 2, h / 2]) for (let i = 0; i < n; i++) verts.push({ x: r * Math.cos((2 * Math.PI * i) / n + Math.PI / 2), y, z: r * Math.sin((2 * Math.PI * i) / n + Math.PI / 2) });
    const faces: number[][] = [Array.from({ length: n }, (_, i) => i), Array.from({ length: n }, (_, i) => n + i)];
    for (let i = 0; i < n; i++) faces.push([i, (i + 1) % n, n + ((i + 1) % n), n + i]);
    return { type: "poly", id, name, verts, faces, note };
}
function pyramid(id: string, name: string, n: number, r: number, h: number, note: string): PolySolid {
    const verts: V3[] = Array.from({ length: n }, (_, i) => ({ x: r * Math.cos((2 * Math.PI * i) / n + Math.PI / 4), y: h / 2, z: r * Math.sin((2 * Math.PI * i) / n + Math.PI / 4) }));
    verts.push({ x: 0, y: -h / 2, z: 0 });
    const faces: number[][] = [Array.from({ length: n }, (_, i) => i)];
    for (let i = 0; i < n; i++) faces.push([i, (i + 1) % n, n]);
    return { type: "poly", id, name, verts, faces, note };
}

export const SOLIDS: Solid[] = [
    box("cube", "cube", 1.2, 1.2, 1.2, "All 6 faces are equal squares."),
    box("cuboid", "cuboid", 1.8, 1, 1.2, "Like a cube, but the faces are rectangles."),
    prism("tri-prism", "triangular prism", 3, 0.9, 1.6, "Two triangles joined by 3 rectangles."),
    prism("pent-prism", "pentagonal prism", 5, 0.8, 1.4, "Two pentagons joined by 5 rectangles."),
    pyramid("sq-pyramid", "square pyramid", 4, 0.95, 1.4, "A square base and 4 triangles that meet at the top."),
    pyramid("tetra", "triangular pyramid", 3, 1, 1.4, "4 triangle faces. Every face is a base."),
    { type: "curved", id: "cylinder", name: "cylinder", flatFaces: 2, curvedFaces: 1, edges: 2, vertices: 0, note: "2 flat circles and 1 curved side." },
    { type: "curved", id: "cone", name: "cone", flatFaces: 1, curvedFaces: 1, edges: 1, vertices: 1, note: "1 flat circle, 1 curved side and a point on top." },
    { type: "curved", id: "sphere", name: "sphere", flatFaces: 0, curvedFaces: 1, edges: 0, vertices: 0, note: "Round like a ball. No flat faces, no edges, no corners." },
];
export const solidById = (id: string) => SOLIDS.find((s) => s.id === id)!;

const edgeKey = (a: number, b: number) => (a < b ? `${a}-${b}` : `${b}-${a}`);
/** All edges of a polyhedron, worked out from its faces. */
export function edgesOf(s: PolySolid): [number, number][] {
    const seen = new Set<string>();
    const out: [number, number][] = [];
    for (const f of s.faces) {
        f.forEach((a, i) => {
            const b = f[(i + 1) % f.length];
            if (!seen.has(edgeKey(a, b))) {
                seen.add(edgeKey(a, b));
                out.push([Math.min(a, b), Math.max(a, b)]);
            }
        });
    }
    return out;
}
export type Counts = { faces: number; edges: number; vertices: number };
export function countsOf(s: Solid): Counts {
    if (s.type === "curved") return { faces: s.flatFaces + s.curvedFaces, edges: s.edges, vertices: s.vertices };
    return { faces: s.faces.length, edges: edgesOf(s).length, vertices: s.verts.length };
}
/** Euler's formula for solids with flat faces: V − E + F = 2. */
export const eulerEdges = (vertices: number, faces: number) => vertices + faces - 2;

// ---------- drawing ----------
export function project(v: V3, yaw: number, pitch: number): { x: number; y: number; z: number } {
    const x1 = v.x * Math.cos(yaw) + v.z * Math.sin(yaw);
    const z1 = -v.x * Math.sin(yaw) + v.z * Math.cos(yaw);
    const y2 = v.y * Math.cos(pitch) - z1 * Math.sin(pitch);
    const z2 = v.y * Math.sin(pitch) + z1 * Math.cos(pitch);
    return { x: x1, y: y2, z: z2 };
}
