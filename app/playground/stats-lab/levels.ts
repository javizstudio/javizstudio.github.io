// Stats Lab: all worlds and levels (no React here).
import { WORLD1, WORLD2 } from "./levels-describe";
import { WORLD3, WORLD4 } from "./levels-sampling";
import { WORLD5, WORLD6 } from "./levels-tests";
import { WORLD7 } from "./levels-relations";
import type { Level, World } from "./types";

export const WORLDS: World[] = [
    { title: "Describing data", icon: "📏", blurb: "Mean, median, spread, percentiles, outliers and skew. Pick the summary that does not lie." },
    { title: "Distributions", icon: "🔔", blurb: "Shapes, the normal curve, counts, and why averages turn bell-shaped." },
    { title: "Sampling and bias", icon: "🎯", blurb: "Who is in your data, who is missing, and the paradox where a trend flips." },
    { title: "Estimation", icon: "📐", blurb: "Standard error, confidence intervals, and what \"95%\" really means." },
    { title: "Hypothesis tests", icon: "⚖️", blurb: "p-values by formula and by shuffling, t-tests, chi-square, power, and p-hacking." },
    { title: "A/B testing", icon: "🧪", blurb: "Plan the sample, do not peek, and tell significant from important." },
    { title: "Relationships", icon: "📈", blurb: "Correlation, confounders, least squares lines, R² and the limits of a line." },
];

export const LEVELS: Level[] = [...WORLD1, ...WORLD2, ...WORLD3, ...WORLD4, ...WORLD5, ...WORLD6, ...WORLD7];

export const worldLevels = (w: number) => LEVELS.filter((l) => l.world === w);
export const maxStars = () => LEVELS.length * 3;
export const starsFor = (hintUsed: boolean, tries: number, quizRight: boolean) => 1 + (!hintUsed && tries <= 2 ? 1 : 0) + (quizRight ? 1 : 0);
