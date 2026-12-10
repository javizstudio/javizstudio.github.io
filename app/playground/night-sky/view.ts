// Night Sky: the planetarium camera. A stereographic view: wide, and circles on the sky stay circles.
import { RAD } from "./astro";

export interface View {
    az: number; // degrees, where the camera looks (north = 0, east = 90)
    alt: number; // degrees above the horizon
    fov: number; // horizontal field of view in degrees
    width: number;
    height: number;
}
export const MIN_FOV = 20;
export const MAX_FOV = 150;
export const MIN_ALT = -20;
export const MAX_ALT = 90;
export const clampView = (v: { az: number; alt: number; fov: number }) => ({
    az: ((v.az % 360) + 360) % 360,
    alt: Math.max(MIN_ALT, Math.min(MAX_ALT, v.alt)),
    fov: Math.max(MIN_FOV, Math.min(MAX_FOV, v.fov)),
});

/** Pixels per unit of stereographic radius */
export const scaleOf = (v: View) => v.width / 2 / (2 * Math.tan((v.fov * RAD) / 4));

const unit = (az: number, alt: number): [number, number, number] => [Math.cos(alt * RAD) * Math.sin(az * RAD), Math.cos(alt * RAD) * Math.cos(az * RAD), Math.sin(alt * RAD)];

/** Where a point of the sky lands on the screen. `front` is false for points behind the camera. */
export function project(az: number, alt: number, v: View): { x: number; y: number; front: boolean } {
    const p = unit(az, alt);
    const f = unit(v.az, v.alt);
    const r: [number, number, number] = [Math.cos(v.az * RAD), -Math.sin(v.az * RAD), 0];
    const u: [number, number, number] = [r[1] * f[2] - r[2] * f[1], r[2] * f[0] - r[0] * f[2], r[0] * f[1] - r[1] * f[0]];
    const a = p[0] * r[0] + p[1] * r[1] + p[2] * r[2];
    const b = p[0] * u[0] + p[1] * u[1] + p[2] * u[2];
    const c = p[0] * f[0] + p[1] * f[1] + p[2] * f[2];
    const k = 2 / (1 + Math.max(c, -0.985));
    const s = scaleOf(v);
    return { x: v.width / 2 + a * k * s, y: v.height / 2 - b * k * s, front: c > -0.6 };
}

/** The ground is a circle (or the lower half when the camera looks level). Returns an SVG path that fills the ground. */
export function groundPath(v: View): string {
    const s = scaleOf(v);
    const cx = v.width / 2;
    const cy = v.height / 2;
    const alt = Math.abs(v.alt) < 0.05 ? 0.05 : v.alt;
    const nz = Math.sin(alt * RAD);
    const ny = Math.cos(alt * RAD);
    const centreY = (2 * ny) / nz; // in stereographic units, up is positive
    const radius = 2 / Math.abs(nz);
    const px = cx;
    const py = cy - centreY * s;
    const pr = radius * s;
    const big = 1e5;
    const circle = `M ${px - pr} ${py} a ${pr} ${pr} 0 1 0 ${2 * pr} 0 a ${pr} ${pr} 0 1 0 ${-2 * pr} 0 Z`;
    if (alt < 0) return circle;
    return `M ${-big} ${-big} H ${big} V ${big} H ${-big} Z ${circle}`;
}
