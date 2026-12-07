"use client";

import Link from "next/link";
import type { ReactNode } from "react";
import type { Rank, SimMission, SimWorld } from "./types";

/** Top bar: back link, title, mission progress, world picker, outline, extra buttons, rank and stars. */
export function CourseTopBar({
    icon,
    title,
    worlds,
    missions,
    step,
    busy,
    onPickWorld,
    onOutline,
    extra,
    terminalLab,
    rank,
    stars,
    maxStars,
    pickerTitle,
}: {
    icon: string;
    title: string;
    worlds: readonly SimWorld[];
    missions: readonly SimMission[];
    step: number;
    busy: boolean;
    onPickWorld: (world: number) => void;
    onOutline: () => void;
    extra?: ReactNode;
    /** The lab id for the text-only terminal version, such as "docker" */
    terminalLab?: string;
    rank: Rank;
    stars: number;
    maxStars: number;
    pickerTitle: string;
}) {
    const world = missions[Math.min(step, missions.length - 1)]?.world ?? 0;
    return (
        <div className="mb-3 flex flex-wrap items-center gap-x-4 gap-y-2">
            <Link href="/playground" className="text-base font-semibold text-primary hover:underline">
                ← Playground
            </Link>
            <h1 className="text-2xl font-bold">
                <span aria-hidden="true">{icon}</span> {title}
            </h1>
            <ol className="flex min-w-40 flex-1 gap-0.5" aria-label="Missions">
                {missions.map((m, i) => (
                    <li
                        key={m.id}
                        title={`${worlds[m.world].title}: ${m.title}`}
                        aria-current={i === step ? "step" : undefined}
                        className={`h-2.5 flex-1 rounded-full ${i > 0 && missions[i - 1].world !== m.world ? "ml-1.5" : ""} ${i < step ? "bg-primary" : i === step ? "bg-sunny" : "bg-muted"}`}
                    />
                ))}
            </ol>
            <label className="text-sm font-semibold">
                <span className="sr-only">Jump to world</span>
                <select value={world} disabled={busy} onChange={(e) => onPickWorld(Number(e.target.value))} className="rounded-full border-2 border-border bg-card px-3 py-1" title={pickerTitle}>
                    {worlds.map((w, i) => (
                        <option key={w.title} value={i}>
                            {w.icon} World {i + 1}: {w.title}
                        </option>
                    ))}
                </select>
            </label>
            <button type="button" onClick={onOutline} className="rounded-full border-2 border-border bg-card px-3 py-1 text-sm font-semibold hover:bg-accent">
                📚 Outline
            </button>
            {terminalLab && (
                <Link href={`/playground/terminal?lab=${terminalLab}`} className="rounded-full border-2 border-border bg-card px-3 py-1 text-sm font-semibold hover:bg-accent" title="Play this lab with only the keyboard: type next for the next mission">
                    ⌨ Terminal mode
                </Link>
            )}
            {extra}
            <span className="text-base font-semibold" title="Your rank">
                {rank.icon} {rank.title}
            </span>
            <span className="text-base font-semibold" aria-label={`${stars} stars`}>
                ⭐ {stars}/{maxStars}
            </span>
        </div>
    );
}

/** "Welcome back" banner for saved progress */
export function SavedBanner({ title, step, busy, onContinue, onDismiss }: { title: string; step: number; busy: boolean; onContinue: () => void; onDismiss: () => void }) {
    return (
        <div className="card-pop mb-3 flex flex-wrap items-center gap-3 p-3">
            <span className="font-semibold">
                Welcome back! You were on mission {step + 1}: {title}.
            </span>
            <button type="button" className="btn-chunky btn-chunky-primary !py-1.5" disabled={busy} onClick={onContinue}>
                {busy ? "Setting up…" : "▶ Continue"}
            </button>
            <button type="button" className="text-sm font-semibold text-primary hover:underline" onClick={onDismiss}>
                Start fresh
            </button>
        </div>
    );
}

/** The screen at the end of the course: stars and everything learned, world by world. */
export function CourseDone({
    heading,
    rank,
    total,
    maxStars,
    worlds,
    missions,
    actions,
}: {
    heading: string;
    rank: Rank;
    total: number;
    maxStars: number;
    worlds: readonly SimWorld[];
    missions: readonly SimMission[];
    actions: ReactNode;
}) {
    return (
        <div className="flex-1 px-4 py-12 sm:px-6">
            <div className="mx-auto max-w-2xl text-center">
                <p aria-hidden="true" className="mb-4 animate-float text-7xl">
                    {rank.icon}
                </p>
                <h1 className="mb-2 text-4xl font-bold">{heading}</h1>
                <p className="mb-6 text-xl text-muted-foreground">
                    You earned <strong className="text-foreground">{total}</strong> of {maxStars} ⭐
                </p>
                <div className="card-pop mb-8 p-5 text-left">
                    <h2 className="mb-3 text-xl font-bold">What you learned</h2>
                    {worlds.map((w, wi) => (
                        <div key={w.title} className="mb-4 last:mb-0">
                            <h3 className="mb-1 text-sm font-bold uppercase text-muted-foreground">
                                {w.icon} World {wi + 1} · {w.title}
                            </h3>
                            <ul className="space-y-2 text-base">
                                {missions
                                    .filter((m) => m.world === wi)
                                    .map((m) => (
                                        <li key={m.id}>
                                            <span aria-hidden="true">{m.icon}</span> <strong>{m.title}:</strong> {m.learned}
                                        </li>
                                    ))}
                            </ul>
                        </div>
                    ))}
                </div>
                <div className="flex flex-col justify-center gap-4 sm:flex-row">
                    {actions}
                    <Link href="/playground" className="btn-chunky btn-chunky-sunny">
                        🎮 More games
                    </Link>
                </div>
            </div>
        </div>
    );
}
