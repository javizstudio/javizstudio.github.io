/**
 * Lit 3D surfaces. A "surface" mobject is a (nu+1) x (nv+1) grid of vertices:
 *
 *     { kind: "surface", grid: [nu, nv], verts: [[x, y, z], ...], fillColor: [r, g, b], ... }
 *
 * All built-in solids use the same default grid, so they morph into each other with
 * `transform` (sphere -> torus -> cube -> image).
 *
 * Textures (`texture` option on any surface):
 *
 *     "textures/earth.jpg"                              an image URL, mapped with u -> x, v -> y
 *     { checker: ["blue", "teal"], n: [16, 8] }         a generated checkerboard (Manim's look)
 *     { pixels: (u, v) => [r, g, b], size: [256, 256] } computed pixels (an image array)
 *
 * Grid point (i, j) gets texture coordinate (i/nu, j/nv).
 */
import * as g from "./geom.js";
import { toRgb } from "./color.js";
import { base, place, colorize,                } from "./shapes.js";
                                                              

export const defaultRes                   = [48, 24];

                                                
                                                                     
                                                         
 

/**
 * Parametric surface: f(u, v) -> [x, y, z], u in `u: [u0, u1]`, v in `v: [v0, v1]`.
 * Options: `res: [nu, nv]`, `flat: true` for faceted shading, `texture` (see the module doc),
 * `unlit: true` to ignore lights (images, flat colour), plus the common ones.
 */
export function surface(f                                 , opts              = {})          {
  const { u = [0, 1], v = [0, 1], res = defaultRes, flat, texture, unlit } = opts;
  const [nu, nv] = res;
  const [u0, u1] = u;
  const [v0, v1] = v;
  const verts = [];
  for (let j = 0; j <= nv; j++)
    for (let i = 0; i <= nu; i++) verts.push(g.v3(f(g.lerp(u0, u1, i / nu), g.lerp(v0, v1, j / nv))));
  const m          = {
    ...base, kind: "surface", grid: res, verts, flat: !!flat, unlit: !!unlit, texture,
    strokeColor: toRgb("blue"), fillColor: toRgb("blue"),
  };
  return place(colorize(m, texture ? { ...opts, color: opts.color ?? "white" } : opts), opts);   // textures untinted
}

function spherePoint(r        , u        , v        )        {
  return [r * Math.sin(v) * Math.cos(u), r * Math.sin(v) * Math.sin(u), r * Math.cos(v)];
}

/** A sphere of `radius` (default 1) on the standard grid. */
export function sphere(opts                                    = {})          {
  const { radius = 1 } = opts;
  return surface((u, v) => spherePoint(radius, u, v),
    { u: [0, g.tau], v: [g.pi, 0], ...opts });          // v: south -> north, image top = north
}

/** A torus: `major` radius 1.5, `minor` radius 0.5. */
export function torus(opts                                                   = {})          {
  const { major = 1.5, minor = 0.5 } = opts;
  return surface((u, v) => {
    const r = major + minor * Math.cos(v);
    return [r * Math.cos(u), r * Math.sin(u), minor * Math.sin(v)];
  }, { u: [0, g.tau], v: [0, g.tau], color: "teal", ...opts });
}

/**
 * A cube built on the sphere grid (each sphere point pushed out to the cube), so it morphs
 * cleanly with sphere/torus. Edges are slightly rounded. `side` defaults to 2.
 */
export function cube(opts                                  = {})          {
  const { side = 2 } = opts;
  return surface((u, v) => {
    const p = spherePoint(1, u, v);
    const m = Math.max(...p.map(Math.abs));
    return p.map(x => (side / 2) * (x / m));
  }, { u: [0, g.tau], v: [g.pi, 0], flat: true, color: "red", ...opts });
}

/**
 * A picture on a flat rectangle (Manim's ImageMobject). It is a surface on the same grid as
 * the solids, so it can morph into a sphere, torus or cube.
 *
 *     image("textures/photo.jpg", { width: 4, height: 3 })
 */
export function image(src             , opts                                                    = {})          {
  const { width = 4, height = 3 } = opts;
  return surface((u, v) => [width * (u - 0.5), height * (v - 0.5), 0],
    { texture: src, unlit: true, ...opts });
}
