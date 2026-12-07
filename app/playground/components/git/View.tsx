import type { Git } from "../../git-lab/engine";

const LANE = ["#2563eb", "#16a34a", "#db2777", "#ea580c", "#7c3aed", "#0891b2"];

/** Commits from newest to oldest, each on a lane: one lane per branch, following first parents */
function layout(g: Git) {
    const tips: [string, string][] = [["main", g.branches.main], ...Object.entries(g.branches).filter(([b]) => b !== "main"), ...Object.entries(g.tracking).map(([b, id]) => [`origin/${b}`, id] as [string, string])];
    if (g.detached) tips.push(["HEAD", g.detached]);
    const lane = new Map<string, number>();
    let next = 0;
    for (const [, tip] of tips) {
        if (!tip || lane.has(tip)) continue;
        const l = next++;
        for (let c: string | undefined = tip; c && !lane.has(c); c = g.commit(c)?.parents[0]) lane.set(c, l);
    }
    // the rest (merged-in side commits not on a branch tip any more)
    const all = [...new Set(tips.flatMap(([, t]) => (t ? g.ancestors(t) : [])))];
    for (const c of all) if (!lane.has(c)) lane.set(c, next++);
    // newest first: a commit always comes before its parents
    const order: string[] = [];
    const placed = new Set<string>();
    const visit = (c: string) => {
        if (placed.has(c)) return;
        for (const child of all.filter((x) => g.commit(x)!.parents.includes(c))) visit(child);
        placed.add(c);
        order.push(c);
    };
    for (const c of all) visit(c);
    return { order, lane };
}

export function GitView({ g }: { g: Git }) {
    const { order, lane } = layout(g);
    const row = new Map(order.map((c, i) => [c, i]));
    const X = (c: string) => 16 + (lane.get(c) ?? 0) * 22;
    const Y = (c: string) => 16 + (row.get(c) ?? 0) * 30;
    const head = g.head();
    const labels = (id: string) => [
        ...Object.entries(g.branches).filter(([, v]) => v === id).map(([b]) => ({ text: b, kind: b === g.headBranch && !g.detached ? "head" : "branch" })),
        ...Object.entries(g.tracking).filter(([, v]) => v === id).map(([b]) => ({ text: `origin/${b}`, kind: "remote" })),
        ...Object.entries(g.tags).filter(([, v]) => v === id).map(([t]) => ({ text: `🏷 ${t}`, kind: "tag" })),
        ...(g.detached === id ? [{ text: "HEAD (detached)", kind: "head" }] : []),
    ];
    const width = 16 + Math.max(1, ...[...lane.values()].map((l) => l + 1)) * 22;
    const c = g.changed();
    const files = [...new Set([...Object.keys(g.work), ...Object.keys(g.index), ...Object.keys(g.headTree())])].sort();
    const state = (f: string) => (g.merging && /^<<<<<<< /m.test(g.work[f] ?? "") ? "conflict" : c.untracked.includes(f) ? "untracked" : c.staged.includes(f) && !c.unstaged.includes(f) ? "staged" : c.unstaged.includes(f) ? (f in g.work ? "modified" : "deleted") : "clean");
    const BADGE: Record<string, string> = { conflict: "bg-red-200 text-red-900", untracked: "bg-slate-200 text-slate-800", staged: "bg-green-200 text-green-900", modified: "bg-amber-200 text-amber-900", deleted: "bg-rose-200 text-rose-900", clean: "" };
    return (
        <>
            <section className="card-pop p-3" aria-live="polite">
                <h3 className="mb-1 text-sm font-bold">
                    🌳 History {g.detached ? "· HEAD is detached" : `· on ${g.headBranch}`}
                    {g.merging && <span className="ml-2 rounded-full bg-red-200 px-2 text-xs text-red-900">merging: fix the conflicts</span>}
                </h3>
                <div className="overflow-x-auto">
                    <svg width={Math.max(320, width + 360)} height={order.length * 30 + 10} role="img" aria-label="Commit graph">
                        {order.flatMap((id) =>
                            g.commit(id)!.parents.filter((p) => row.has(p)).map((p, k) => (
                                <path key={`${id}-${p}`} d={`M${X(id)},${Y(id)} C${X(id)},${Y(id) + 15} ${X(p)},${Y(p) - 15} ${X(p)},${Y(p)}`} stroke={LANE[(lane.get(k === 0 ? id : p) ?? 0) % LANE.length]} strokeWidth={2.5} fill="none" />
                            )),
                        )}
                        {order.map((id) => {
                            const cm = g.commit(id)!;
                            return (
                                <g key={id}>
                                    <circle cx={X(id)} cy={Y(id)} r={id === head ? 7 : 5.5} fill={id === head ? "#facc15" : LANE[(lane.get(id) ?? 0) % LANE.length]} stroke="#1e293b" strokeWidth={id === head ? 2.5 : 1.5} />
                                    <text x={width + 4} y={Y(id) + 4} fontSize="12" fontFamily="ui-monospace, monospace" fill="currentColor">
                                        <tspan fill="#94a3b8">{id}</tspan> {cm.message.length > 34 ? cm.message.slice(0, 33) + "…" : cm.message}
                                        {cm.author !== "you" ? ` (${cm.author})` : ""}
                                    </text>
                                </g>
                            );
                        })}
                    </svg>
                </div>
                <div className="mt-1 flex flex-wrap gap-1 text-xs">
                    {order.flatMap((id) =>
                        labels(id).map((l) => (
                            <span key={id + l.text} className={`rounded-full px-2 py-0.5 font-semibold ${l.kind === "head" ? "bg-yellow-300 text-yellow-950" : l.kind === "remote" ? "bg-slate-300 text-slate-900" : l.kind === "tag" ? "bg-purple-200 text-purple-900" : "bg-blue-200 text-blue-900"}`}>
                                {l.text} → {id}
                            </span>
                        )),
                    )}
                </div>
            </section>
            <section className="card-pop p-3">
                <h3 className="mb-1 text-sm font-bold">📁 Your folder</h3>
                {files.length === 0 && <p className="text-xs italic text-muted-foreground">empty</p>}
                {files.map((f) => {
                    const s = state(f);
                    return (
                        <div key={f} className="border-t border-border py-1 first:border-0">
                            <p className="flex items-center gap-2 text-sm">
                                <code className="font-bold">{f}</code>
                                {s !== "clean" && <span className={`rounded-full px-2 text-xs font-semibold ${BADGE[s]}`}>{s}</span>}
                            </p>
                            {f in g.work && <pre className="whitespace-pre-wrap text-xs text-muted-foreground">{g.work[f]}</pre>}
                        </div>
                    );
                })}
                {g.stash.length > 0 && <p className="mt-2 text-xs">🗄 Stash: {g.stash.map((s, i) => `stash@{${i}}: ${s.message}`).join(" · ")}</p>}
            </section>
        </>
    );
}
