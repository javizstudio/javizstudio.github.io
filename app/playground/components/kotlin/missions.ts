// Kotlin Quest: all missions, the worlds and the ranks.
import { rotateQuiz } from "../../python-course/kit";
import type { KMission } from "./kit";
import { part1 } from "./missions-1";
import { part2 } from "./missions-2";
import { part3 } from "./missions-3";

export const WORLDS = [
    { icon: "🌱", title: "Basics", summary: "val and var, numbers, string templates, if and when as expressions." },
    { icon: "🧰", title: "Functions", summary: "Single-expression, default and named arguments, extension functions, loops, vararg." },
    { icon: "🛟", title: "Null safety", summary: "String?, ?., ?:, let, !! and smart casts." },
    { icon: "🏗", title: "Classes", summary: "Constructors, data classes, object, companion, enum, sealed classes." },
    { icon: "🧬", title: "Interfaces and inheritance", summary: "Interfaces, open, abstract, override, super and polymorphism." },
    { icon: "📚", title: "Collections", summary: "map, filter, fold, groupBy, sorting, maps and sets, any/all, sequences." },
    { icon: "λ", title: "Lambdas", summary: "Trailing lambdas, closures, let/run/apply/also/with, function references." },
    { icon: "📦", title: "Generics", summary: "Generic classes and functions, bounds." },
    { icon: "🧯", title: "Exceptions", summary: "try/catch, require, custom exceptions, Result and runCatching." },
    { icon: "⏱", title: "Coroutines", summary: "suspend, delay, launch, async and await, structured concurrency (simplified)." },
    { icon: "🚀", title: "Projects", summary: "A shopping cart, a grade report, a word counter and a bank account." },
] as const;

export const RANKS = [
    { from: 0, icon: "🐣", title: "Newbie" },
    { from: 5, icon: "🌱", title: "Kotlin Sprout" },
    { from: 14, icon: "🛟", title: "Null Slayer" },
    { from: 24, icon: "📚", title: "Collection Pro" },
    { from: 34, icon: "⏱", title: "Coroutine Rider" },
    { from: 40, icon: "🚀", title: "Idiomatic Kotlin" },
] as const;

export function rankFor(completed: number, total: number) {
    if (completed >= total) return { icon: "🏅", title: "Kotlin Master" };
    return [...RANKS].reverse().find((r) => completed >= r.from)!;
}

export const missions: KMission[] = rotateQuiz([...part1, ...part2, ...part3]);
export const worldStart = (world: number) => missions.findIndex((m) => m.world === world);
