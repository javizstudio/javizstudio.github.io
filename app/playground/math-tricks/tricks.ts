// The full list of tricks, grouped into worlds.
import { ADDSUB } from "./addsub";
import { DIVIDE } from "./divide";
import { MAGIC } from "./magic";
import { MULTIPLY } from "./multiply";
import { PERCENT } from "./percent";
import type { TrickDef, World } from "./util";

export const TRICKS: TrickDef[] = [...MULTIPLY, ...ADDSUB, ...DIVIDE, ...PERCENT, ...MAGIC];
export const trickById = (id: string) => TRICKS.find((t) => t.id === id);

export const WORLDS: { id: World; icon: string; title: string; blurb: string; color: string }[] = [
    { id: "multiply", icon: "✖️", title: "Speed Multiplying", blurb: "Beat the calculator with a few clever moves.", color: "#a78bfa" },
    { id: "addsub", icon: "➕", title: "Adding and Subtracting", blurb: "No borrowing, no fuss.", color: "#38bdf8" },
    { id: "divide", icon: "➗", title: "Dividing and Checking", blurb: "Spot a multiple at a glance. Catch mistakes fast.", color: "#34d399" },
    { id: "percent", icon: "％", title: "Percent Power", blurb: "Tips and discounts in your head.", color: "#fbbf24" },
    { id: "magic", icon: "🎩", title: "Magic and Fun Facts", blurb: "Tricks to play with, and the maths behind them.", color: "#f472b6" },
];
