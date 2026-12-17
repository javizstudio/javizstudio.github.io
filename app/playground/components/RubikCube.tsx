"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { LESSONS } from "../rubik-cube/lessons";
import Course from "./rubik/Course";
import Practice from "./rubik/Practice";

type Saved = { done: Record<string, boolean>; times: number[]; lesson: string };
const SAVE_KEY = "rubik-cube-v1";
const EMPTY: Saved = { done: {}, times: [], lesson: LESSONS[0].id };

function readSaved(): Saved {
    try {
        const raw = JSON.parse(localStorage.getItem(SAVE_KEY) ?? "{}") as Partial<Saved>;
        return {
            done: raw.done && typeof raw.done === "object" ? raw.done : {},
            times: Array.isArray(raw.times) ? raw.times.filter((t) => typeof t === "number" && t > 0).slice(-200) : [],
            lesson: typeof raw.lesson === "string" ? raw.lesson : LESSONS[0].id,
        };
    } catch {
        return EMPTY;
    }
}

export default function RubikCube() {
    const [saved, setSaved] = useState<Saved | null>(null);
    const [tab, setTab] = useState<"course" | "practice">("course");

    useEffect(() => {
        const t = setTimeout(() => setSaved(readSaved()), 0);
        return () => clearTimeout(t);
    }, []);
    useEffect(() => {
        if (saved) localStorage.setItem(SAVE_KEY, JSON.stringify(saved));
    }, [saved]);

    const doneCount = saved ? Object.keys(saved.done).length : 0;
    const startAt = saved ? Math.max(0, LESSONS.findIndex((l) => l.id === saved.lesson)) : 0;

    return (
        <div className="mx-auto flex w-full max-w-6xl flex-1 flex-col gap-4 px-3 py-5">
            <header className="flex flex-wrap items-center gap-3">
                <div>
                    <Link href="/playground" className="text-sm font-semibold text-primary hover:underline">
                        ← Playground
                    </Link>
                    <h1 className="text-3xl font-extrabold">🧊 Cube Coach</h1>
                    <p className="text-muted-foreground">Learn to solve the 3x3 cube with the beginner method. Then get faster.</p>
                </div>
                <p className="ml-auto rounded-full border-2 border-border bg-card px-4 py-1 text-lg font-bold">
                    {doneCount} / {LESSONS.length} lessons
                </p>
            </header>
            <div className="flex gap-2">
                {(["course", "practice"] as const).map((t) => (
                    <button key={t} onClick={() => setTab(t)} className={`rounded-full px-4 py-1.5 text-sm font-bold ${tab === t ? "bg-primary text-primary-foreground" : "border border-border bg-card hover:bg-muted"}`}>
                        {t === "course" ? "📘 Course" : "⏱️ Practice and speed"}
                    </button>
                ))}
            </div>
            {!saved ? (
                <p className="text-muted-foreground">Loading…</p>
            ) : tab === "course" ? (
                <Course
                    key="course"
                    startAt={startAt}
                    done={saved.done}
                    onPass={(id) => setSaved((s) => (s && !s.done[id] ? { ...s, done: { ...s.done, [id]: true }, lesson: id } : s))}
                />
            ) : (
                <Practice key="practice" times={saved.times} onTime={(ms) => setSaved((s) => (s ? { ...s, times: [...s.times, Math.round(ms)].slice(-200) } : s))} onClear={() => setSaved((s) => (s ? { ...s, times: [] } : s))} />
            )}
        </div>
    );
}
