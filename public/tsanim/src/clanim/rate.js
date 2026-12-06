/** Rate functions (easing), like Manim's `rate_functions`: raw progress 0..1 -> eased progress. */
                                               

export const clamp01 = (x        ) => Math.max(0, Math.min(1, x));

export const linear         = t => clamp01(t);

/** Manim's default: smoothstep, slow-fast-slow. */
export const smooth         = t => { const x = clamp01(t); return x * x * (3 - 2 * x); };

export const smoother         = t => { const x = clamp01(t); return x * x * x * (10 + x * (x * 6 - 15)); };

export const easeIn         = t => { const x = clamp01(t); return x * x; };

export const easeOut         = t => { const x = 1 - clamp01(t); return 1 - x * x; };

export const rushInto         = t => 2 * smooth(0.5 * clamp01(t));

export const rushFrom         = t => 2 * smooth(0.5 * (1 + clamp01(t))) - 1;

/** 0 -> 1 at the middle -> back to 0. Good for pulses (see `indicate`). */
export const thereAndBack         = t => { const x = clamp01(t); return smooth(x < 0.5 ? 2 * x : 2 * (1 - x)); };

/** Decaying oscillation that starts and ends at 0. */
export const wiggle         = t => { const x = clamp01(t); return Math.sin(6 * Math.PI * x) * (1 - x); };

export const byName                         = {
  linear, smooth, smoother,
  "ease-in": easeIn, "ease-out": easeOut,
  "rush-into": rushInto, "rush-from": rushFrom,
  "there-and-back": thereAndBack, wiggle,
};

/** Accept a name ("smooth") or a function; return the function. Unknown names are smooth. */
export function toFn(r                         )         {
  if (typeof r === "function") return r;
  return (r && byName[r]) || smooth;
}
