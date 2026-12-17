/** Colours as [r, g, b] arrays with components in 0..1. */
                                             

/** Manim-like named colours. */
export const palette                         = {
  white: "#FFFFFF", black: "#000000", grey: "#888888",
  blue: "#58C4DD", teal: "#5CD0B3", green: "#83C167",
  yellow: "#FFFF00", gold: "#F0AC5F", orange: "#FF862F",
  red: "#FC6255", maroon: "#C55F73", pink: "#D147BD", purple: "#9A72AC",
};

export function hexToRgb(s        )      {
  const ch = (i        ) => parseInt(s.substring(i, i + 2), 16) / 255;
  return [ch(1), ch(3), ch(5)];
}

/** Accept "blue" (a palette name), "#58C4DD" or [r, g, b]. Unknown names are white. */
export function toRgb(c       )      {
  if (typeof c === "string") return c.startsWith("#") ? hexToRgb(c) : hexToRgb(palette[c] ?? "#FFFFFF");
  return c       ;
}
