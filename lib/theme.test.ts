// Checks the Terminal theme: it defines every colour the other themes define, its text is easy to read (WCAG contrast),
// its accent colours are muted, and the theme is wired into the layout and the toggle.
// Run with: npm run test:theme
import { readFileSync } from "node:fs";
import { join } from "node:path";

let failed = 0;
const problems: string[] = [];
const fail = (msg: string) => {
    failed++;
    problems.push(msg);
};
const read = (p: string) => readFileSync(join(process.cwd(), p), "utf8");

const css = read("app/globals.css");
/** The variables declared in the first rule that starts with this selector */
function block(selector: string): Map<string, string> {
    const i = css.indexOf(`\n${selector} {`);
    const start = i < 0 ? css.indexOf(`${selector} {`) : i + 1;
    const end = css.indexOf("\n}", start);
    const out = new Map<string, string>();
    for (const m of css.slice(start, end).matchAll(/(--[\w-]+):\s*([^;]+);/g)) out.set(m[1], m[2].trim());
    return out;
}
const root = block(":root");
const dark = block(".dark");
const term = block(".terminal");

// ---------- the same colours are defined ----------
const colours = [...root.keys()].filter((k) => k !== "--radius");
for (const k of colours) {
    if (!term.has(k)) fail(`the terminal theme does not define ${k}`);
    if (!dark.has(k)) fail(`the dark theme does not define ${k}`);
}
if (!term.has("--radius")) fail("the terminal theme has no --radius");
if (!/--radius:\s*0?\.\d+rem/.test(`--radius: ${term.get("--radius")}`) || parseFloat(term.get("--radius") ?? "1") > 0.4) fail("the corners should be small in the terminal theme");

// ---------- colour maths (OKLCH to sRGB, then WCAG contrast) ----------
type RGB = [number, number, number];
function oklch(value: string): { rgb: RGB; l: number; c: number } {
    const m = /oklch\(\s*([\d.]+)\s+([\d.]+)\s+([\d.]+)/.exec(value);
    if (!m) throw new Error(`not an oklch colour: ${value}`);
    const [L, C, h] = [Number(m[1]), Number(m[2]), (Number(m[3]) * Math.PI) / 180];
    const a = C * Math.cos(h);
    const b = C * Math.sin(h);
    const l_ = (L + 0.3963377774 * a + 0.2158037573 * b) ** 3;
    const m_ = (L - 0.1055613458 * a - 0.0638541728 * b) ** 3;
    const s_ = (L - 0.0894841775 * a - 1.291485548 * b) ** 3;
    const lin: RGB = [4.0767416621 * l_ - 3.3077115913 * m_ + 0.2309699292 * s_, -1.2684380046 * l_ + 2.6097574011 * m_ - 0.3413193965 * s_, -0.0041960863 * l_ - 0.7034186147 * m_ + 1.707614701 * s_];
    return { rgb: lin.map((v) => Math.min(1, Math.max(0, v))) as RGB, l: L, c: C };
}
const luminance = (rgb: RGB) => 0.2126 * rgb[0] + 0.7152 * rgb[1] + 0.0722 * rgb[2];
function contrast(a: string, b: string, theme = term): number {
    const [x, y] = [luminance(oklch(theme.get(a)!).rgb), luminance(oklch(theme.get(b)!).rgb)];
    return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05);
}
// sanity check of the maths against known colours
const white = oklch("oklch(1 0 0)");
const black = oklch("oklch(0 0 0)");
if (Math.abs(luminance(white.rgb) - 1) > 0.01 || luminance(black.rgb) > 0.001) fail("the colour maths is wrong for black and white");
if (Math.abs((1.05 / 0.05) - contrast("--w", "--b", new Map([["--w", "oklch(1 0 0)"], ["--b", "oklch(0 0 0)"]]))) > 0.5) fail("black on white should have a contrast of 21");

// ---------- easy to read ----------
const must: [string, string, number, string][] = [
    ["--foreground", "--background", 10, "text on the page"],
    ["--card-foreground", "--card", 10, "text on cards"],
    ["--popover-foreground", "--popover", 10, "text in menus"],
    ["--muted-foreground", "--background", 4.5, "grey text on the page"],
    ["--muted-foreground", "--muted", 4.5, "grey text on muted areas"],
    ["--muted-foreground", "--card", 4.5, "grey text on cards"],
    ["--primary", "--background", 7, "green links and buttons on the page"],
    ["--primary-foreground", "--primary", 7, "text on green buttons"],
    ["--secondary-foreground", "--secondary", 7, "text on secondary buttons"],
    ["--accent-foreground", "--accent", 7, "text on hovered items"],
    ["--destructive", "--background", 4.5, "error text"],
    ["--border", "--background", 1.5, "lines are visible"],
    ["--ring", "--background", 3, "the keyboard focus ring"],
];
for (const [a, b, min, what] of must) {
    const got = contrast(a, b);
    if (got < min) fail(`${what}: contrast ${got.toFixed(1)} is below ${min} (${a} on ${b})`);
}

// ---------- calm colours ----------
for (const k of ["--sunny", "--coral", "--mint", "--sky", "--grape", "--chart-1", "--chart-2", "--chart-3", "--chart-4", "--chart-5"]) {
    const c = oklch(term.get(k)!).c;
    if (c > 0.13) fail(`${k} is too colourful for a calm theme (chroma ${c})`);
}
const lightGrape = oklch(root.get("--grape")!).c;
if (oklch(term.get("--grape")!).c > lightGrape / 1.5) fail("the terminal accents should be much less saturated than the playful theme");
const bg = oklch(term.get("--background")!);
if (bg.l > 0.25) fail("the terminal background should be dark");

// ---------- the plain style rules exist ----------
for (const [what, re] of [
    ["one monospaced font", /\.terminal \*[\s\S]*?font-family: var\(--terminal-font\)/],
    ["thin borders", /\.terminal \[class~="border-4"\][\s\S]*?border-width: 1px/],
    ["flat buttons", /\.terminal \.btn-chunky \{[\s\S]*?box-shadow: none/],
    ["flat cards", /\.terminal \.card-pop \{[\s\S]*?box-shadow: none/],
    ["no animations", /\.terminal \.animate-float[\s\S]*?animation: none/],
    ["dark: styles also apply", /@custom-variant dark \(&:is\(\.dark \*, \.terminal \*\)\)/],
] as [string, RegExp][]) if (!re.test(css)) fail(`the CSS is missing: ${what}`);

// ---------- wired in ----------
const layout = read("app/layout.tsx");
const toggle = read("components/theme-toggle.tsx");
if (!/themes=\{\["light", "dark", "terminal"\]\}/.test(layout)) fail("the layout does not list the terminal theme");
if (!/t === 'terminal'[\s\S]*classList\.add\('terminal'\)/.test(layout)) fail("the page-load script does not apply the terminal theme (it would flash light first)");
for (const id of ["light", "dark", "terminal"]) if (!new RegExp(`id: "${id}"`).test(toggle)) fail(`the theme button does not offer ${id}`);
if (!/\(index \+ 1\) % THEMES\.length/.test(toggle)) fail("the theme button does not go round the themes");

console.log(failed ? `${failed} failure(s)` : `all good: the terminal theme defines all ${colours.length} colours, passes the contrast checks (text ${contrast("--foreground", "--background").toFixed(1)}:1) and is wired into the layout and the toggle`);
if (failed) {
    for (const p of problems) console.log(` ✗ ${p}`);
    process.exit(1);
}
