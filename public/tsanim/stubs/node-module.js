// Stand-in for "node:module" in the browser (see the import map): tex.ts imports createRequire
// for its Node route, which the browser never takes (it uses window.MathJax instead).
export function createRequire() {
  throw new Error("clanim: node:module is not available in the browser (MathJax comes from tex-svg.js)");
}
