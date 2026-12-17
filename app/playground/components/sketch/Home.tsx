"use client";

import Link from "next/link";
import { useEffect, useRef } from "react";
import { DRILLS, UNITS, drillsOf } from "../../sketch-academy/drills";
import { PASS_SCORE } from "../../sketch-academy/score";
import { dayKey, decodeGray, starsOf, streak, THUMB_H, THUMB_W, totalDays, unitStars, type GalleryItem, type Progress } from "../../sketch-academy/store";

// Checked against (all loaded on the date of writing):
//   https://drawabox.com/                       construction exercises: lines, ellipses, boxes
//   https://www.youtube.com/@ProkoTV            Proko: figure, gesture and Loomis head basics
//   https://en.wikipedia.org/wiki/Andrew_Loomis the Loomis method and its author
const LINKS = [
    { href: "https://drawabox.com/", title: "Drawabox", note: "Free course on construction, lines, ellipses and boxes. Strict and very good for hand control." },
    { href: "https://www.youtube.com/@ProkoTV", title: "Proko (YouTube)", note: "Free videos on gesture, figure drawing, anatomy and the Loomis head." },
    { href: "https://en.wikipedia.org/wiki/Andrew_Loomis", title: "Andrew Loomis", note: "Background on the Loomis method for the head, taught from the 1930s." },
];

function Thumb({ item }: { item: GalleryItem }) {
    const ref = useRef<HTMLCanvasElement>(null);
    useEffect(() => {
        const ctx = ref.current?.getContext("2d");
        if (!ctx) return;
        const bytes = decodeGray(item.g);
        const img = ctx.createImageData(THUMB_W, THUMB_H);
        for (let i = 0; i < THUMB_W * THUMB_H; i++) {
            const g = bytes[i] ?? 255;
            img.data[i * 4] = g;
            img.data[i * 4 + 1] = g;
            img.data[i * 4 + 2] = g * 0.96;
            img.data[i * 4 + 3] = 255;
        }
        ctx.putImageData(img, 0, 0);
    }, [item]);
    return <canvas ref={ref} width={THUMB_W} height={THUMB_H} className="h-auto w-full rounded-lg border-2 border-border" role="img" aria-label={item.title} />;
}

export default function Home({ progress, today, onOpen, onDeleteGallery }: { progress: Progress; today: string; onOpen: (id: string) => void; onDeleteGallery: (id: string) => void }) {
    const next = DRILLS.find((d) => (progress.best[d.id] ?? 0) < PASS_SCORE) ?? DRILLS[0];
    const total = DRILLS.reduce((s, d) => s + starsOf(progress, d.id), 0);
    const run = streak(progress.log, today);
    const days = Array.from({ length: 28 }, (_, i) => {
        const [y, m, d] = today.split("-").map(Number);
        const key = dayKey(new Date(y, m - 1, d - (27 - i)));
        return { key, n: progress.log[key] ?? 0 };
    });
    return (
        <div className="mx-auto flex w-full max-w-5xl flex-1 flex-col gap-5 px-3 py-5">
            <header className="flex flex-wrap items-start gap-3">
                <div className="max-w-2xl">
                    <Link href="/playground" className="text-sm font-semibold text-primary hover:underline">
                        ← Playground
                    </Link>
                    <h1 className="text-3xl font-extrabold">✏️ Sketch Academy</h1>
                    <p className="text-muted-foreground">
                        A pencil-sketching course for teens and adults who can already draw a little. It is the grown-up next step after{" "}
                        <Link href="/playground/doodle-studio" className="font-semibold text-primary hover:underline">
                            Doodle Studio
                        </Link>
                        . You get a real graphite pencil that reacts to pressure, tilt and paper grain, plus {DRILLS.length} drills in {UNITS.length} units.
                    </p>
                </div>
                <p className="ml-auto rounded-full border-2 border-border bg-card px-4 py-1 text-lg font-bold">
                    ⭐ {total} / {DRILLS.length * 3}
                </p>
            </header>

            <p className="rounded-xl border-2 border-[#fcd34d] bg-[#fef9c3] p-3 text-sm text-[#713f12]">
                <strong>What the scores mean.</strong> Each score checks one skill that can be measured: how straight a line is, how close a tone is to the target, how well your lines point at a vanishing point. It does not judge whether a drawing is good art. Use it as a mirror, not a grade. Use a mouse, a finger, or a pen. A pen with pressure and tilt gives the best feel.
            </p>

            <div className="flex flex-wrap items-center gap-3">
                <button type="button" onClick={() => onOpen(next.id)} className="btn-chunky btn-chunky-primary">
                    ▶ {Object.keys(progress.best).length ? "Continue" : "Start"}: {next.title}
                </button>
                <p className="text-sm text-muted-foreground">Every unit is open. Start anywhere.</p>
            </div>

            <div className="grid gap-4 md:grid-cols-2">
                {UNITS.map((u, ui) => {
                    const ds = drillsOf(u.id);
                    const st = unitStars(progress, ds.map((d) => d.id));
                    return (
                        <section key={u.id} className="card-pop p-4">
                            <h2 className="text-xl font-bold">
                                {u.icon} Unit {ui + 1}: {u.title}
                            </h2>
                            <p className="mb-2 text-sm text-muted-foreground">{u.blurb}</p>
                            <p className="mb-2 text-xs font-semibold text-muted-foreground">
                                ⭐ {st.got} / {st.max}
                            </p>
                            <div className="flex flex-col gap-2">
                                {ds.map((d) => {
                                    const s = starsOf(progress, d.id);
                                    return (
                                        <button key={d.id} type="button" onClick={() => onOpen(d.id)} className="flex items-center gap-2 rounded-xl border-2 border-border bg-card px-3 py-2 text-left font-semibold hover:bg-accent">
                                            <span className="flex-1">{d.title}</span>
                                            {progress.best[d.id] !== undefined && <span className="text-xs text-muted-foreground">{progress.best[d.id]}</span>}
                                            <span aria-label={`${s} of 3 stars`}>
                                                {"⭐".repeat(s)}
                                                <span className="opacity-30">{"⭐".repeat(3 - s)}</span>
                                            </span>
                                        </button>
                                    );
                                })}
                            </div>
                        </section>
                    );
                })}
            </div>

            <section className="card-pop p-4">
                <h2 className="text-xl font-bold">📅 Practice log</h2>
                <p className="text-sm text-muted-foreground">
                    Streak: <strong>{run}</strong> day{run === 1 ? "" : "s"} in a row. Days practised in total: <strong>{totalDays(progress.log)}</strong>. A little every day beats a lot once a month.
                </p>
                <div className="mt-2 flex flex-wrap gap-1" aria-label="Last 28 days">
                    {days.map((d) => (
                        <span key={d.key} title={`${d.key}: ${d.n} drill${d.n === 1 ? "" : "s"}`} className={`h-5 w-5 rounded ${d.n === 0 ? "bg-[#e2e8f0]" : d.n < 3 ? "bg-[#86efac]" : "bg-[#16a34a]"}`} />
                    ))}
                </div>
            </section>

            <section className="card-pop p-4">
                <h2 className="text-xl font-bold">🖼 Gallery</h2>
                {progress.gallery.length === 0 ? (
                    <p className="text-sm text-muted-foreground">Nothing saved yet. Use “Save to gallery” in a drill. Small copies are kept in this browser only. Use ⬇ PNG to keep a full-size file.</p>
                ) : (
                    <div className="mt-2 grid grid-cols-2 gap-3 sm:grid-cols-4">
                        {progress.gallery.map((g) => (
                            <figure key={g.id} className="flex flex-col gap-1">
                                <Thumb item={g} />
                                <figcaption className="flex items-center gap-1 text-xs">
                                    <span className="flex-1 truncate">
                                        {g.title} · {g.day}
                                    </span>
                                    <button type="button" onClick={() => onDeleteGallery(g.id)} className="rounded px-1 hover:bg-accent" aria-label={`Delete ${g.title}`}>
                                        🗑
                                    </button>
                                </figcaption>
                            </figure>
                        ))}
                    </div>
                )}
            </section>

            <section className="card-pop p-4">
                <h2 className="text-xl font-bold">📚 Learn more, free</h2>
                <ul className="mt-1 flex flex-col gap-1 text-sm">
                    {LINKS.map((l) => (
                        <li key={l.href}>
                            <a href={l.href} target="_blank" rel="noopener noreferrer" className="font-semibold text-primary hover:underline">
                                {l.title}
                            </a>{" "}
                            <span className="text-muted-foreground">{l.note}</span>
                        </li>
                    ))}
                </ul>
                <p className="mt-2 text-xs text-muted-foreground">The ideas here (contour drawing, negative space, five elements of light, the Loomis head, gesture and construction) are standard teaching in drawing books and ateliers, such as Betty Edwards, “Drawing on the Right Side of the Brain”. This course is a practice tool, not a replacement for a teacher.</p>
            </section>
        </div>
    );
}
