// NeetCode Path: about 60 classic interview problems in 15 categories, solved in real Python.
// The code runs in the browser (Pyodide) and hidden tests check it, including how fast it is.
// The categories follow the well-known NeetCode roadmap. The problem statements here are written from scratch.

import { rotateQuiz, type PyMission } from "../python-course/kit";
import { part1 } from "./part1";
import { part2 } from "./part2";
import { part3 } from "./part3";

export const WORLDS = [
    { icon: "🗂", title: "Arrays & hashing", summary: "Sets and dicts turn slow searches into one step: duplicates, anagrams, two sum, counting." },
    { icon: "👉", title: "Two pointers", summary: "Walk in from both ends of sorted or symmetric data." },
    { icon: "🪟", title: "Sliding window", summary: "A window that grows and shrinks over the data, in one pass." },
    { icon: "🥞", title: "Stack", summary: "Brackets, expressions and 'next warmer day' with a stack." },
    { icon: "🎯", title: "Binary search", summary: "Halve the problem each step, in lists and on answers." },
    { icon: "🔗", title: "Linked list", summary: "Change pointers: reverse, merge, find loops, remove from the end." },
    { icon: "🌳", title: "Trees", summary: "Recursion on binary trees, and breadth-first by level." },
    { icon: "⛰", title: "Heap", summary: "heapq for the k biggest, the closest, and a running median." },
    { icon: "🧭", title: "Backtracking", summary: "Choose, explore, undo: subsets, orderings, combinations." },
    { icon: "🕸", title: "Graphs", summary: "Flood fill, topological order and breadth-first from many sources." },
    { icon: "📚", title: "1-D dynamic programming", summary: "Reuse small answers: stairs, robbing houses, coins, sequences." },
    { icon: "🧮", title: "2-D dynamic programming", summary: "Tables for grids and for two strings." },
    { icon: "🏃", title: "Greedy", summary: "A locally best choice that is provably right." },
    { icon: "📅", title: "Intervals", summary: "Merge, count overlaps and schedule." },
    { icon: "🔢", title: "Math & bits", summary: "XOR, bit tricks and formulas instead of data structures." },
] as const;

export const RANKS = [
    { from: 0, icon: "🐣", title: "Newbie" },
    { from: 8, icon: "🥉", title: "Bronze Coder" },
    { from: 20, icon: "🥈", title: "Silver Coder" },
    { from: 35, icon: "🥇", title: "Gold Coder" },
    { from: 50, icon: "🧙", title: "Interview Wizard" },
] as const;

export function rankFor(completed: number, total: number) {
    if (completed >= total) return { icon: "🏅", title: "NeetCode Master" };
    return [...RANKS].reverse().find((r) => completed >= r.from)!;
}

export type Mission = PyMission;

export const missions: Mission[] = rotateQuiz([...part1, ...part2, ...part3]);

export const worldStart = (world: number) => missions.findIndex((m) => m.world === world);
