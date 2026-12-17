"use client";

import { useMemo } from "react";
import { H, W } from "../../doodle-studio/geometry";
import { POSE_GROUPS } from "../../doodle-studio/pose-data";
import type { Lesson } from "../../doodle-studio/lessons";
import { sceneParts } from "../../doodle-studio/render";

function MiniThumb({ lesson, colour }: { lesson: Lesson; colour: boolean }) {
    const parts = useMemo(() => sceneParts(lesson.steps), [lesson]);
    // the figure is in the middle of the paper, so the little picture shows only the middle
    return (
        <svg viewBox={`60 60 ${W - 120} ${H - 90}`} className="aspect-[4/3] w-full rounded-lg border border-border bg-[#fffbeb]" style={colour ? undefined : { filter: "grayscale(1)", opacity: 0.55 }} aria-hidden="true">
            {parts.map((p, i) => (
                <path key={i} d={p.d} fill={p.fill} stroke={p.stroke} strokeWidth={p.width} strokeLinecap="round" strokeLinejoin="round" strokeDasharray={p.dash} />
            ))}
        </svg>
    );
}

/** The poses of the stick-figure world: small pictures in groups, each opens its lesson */
export default function PoseWorld({ lessons, stars, onOpen, onMaker }: { lessons: Lesson[]; stars: Record<string, number>; onOpen: (id: string) => void; onMaker: () => void }) {
    return (
        <div className="mt-4 flex flex-col gap-5">
            <button type="button" onClick={onMaker} className="card-pop flex items-center gap-3 p-3 text-left transition hover:-translate-y-0.5">
                <span className="text-3xl" aria-hidden="true">
                    🕹
                </span>
                <span>
                    <span className="block font-bold">Pose maker</span>
                    <span className="text-xs text-muted-foreground">Drag the joints of a stick figure and make your own pose.</span>
                </span>
            </button>
            {POSE_GROUPS.map((g) => {
                const list = lessons.filter((l) => l.group === g.id);
                const done = list.filter((l) => (stars[l.id] ?? 0) > 0).length;
                return (
                    <div key={g.id}>
                        <h3 className="flex items-baseline gap-2 text-lg font-extrabold">
                            <span>
                                {g.icon} {g.title}
                            </span>
                            <span className="text-xs font-semibold text-muted-foreground">
                                {done} of {list.length} drawn
                            </span>
                        </h3>
                        <p className="mb-2 text-sm text-muted-foreground">{g.blurb}</p>
                        <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5">
                            {list.map((l) => {
                                const s = stars[l.id] ?? 0;
                                return (
                                    <button key={l.id} type="button" onClick={() => onOpen(l.id)} className="card-pop flex flex-col gap-1 p-2 text-left transition hover:-translate-y-0.5" aria-label={`${l.title}, ${s} of 3 stars`}>
                                        <MiniThumb lesson={l} colour={s > 0} />
                                        <span className="text-sm font-bold leading-tight">{l.title}</span>
                                        <span className="text-xs" aria-hidden="true">
                                            {"⭐".repeat(s)}
                                            <span className="opacity-25">{"⭐".repeat(3 - s)}</span>
                                        </span>
                                    </button>
                                );
                            })}
                        </div>
                    </div>
                );
            })}
        </div>
    );
}
