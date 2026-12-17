export const metadata = { title: "Algorithms — Javiz" };

const categories = [
    { icon: "📊", title: "Sorting", desc: "Line things up! Bubble, merge, quick sort and more.", soon: false, edge: "oklch(0.78 0.12 235)" },
    { icon: "🔍", title: "Searching", desc: "Hunt for hidden treasure with binary search, BFS and DFS.", soon: true, edge: "oklch(0.8 0.15 165)" },
    { icon: "🌳", title: "Trees & Graphs", desc: "Explore maps and find the shortest path.", soon: true, edge: "oklch(0.72 0.18 30)" },
    { icon: "🧮", title: "Dynamic Programming", desc: "Remember answers so you never repeat work.", soon: true, edge: "oklch(0.87 0.17 95)" },
];

export default function AlgorithmsPage() {
    return (
        <div className="flex-1 px-4 sm:px-6 py-12">
            <div className="max-w-4xl mx-auto">
                <h1 className="text-4xl sm:text-5xl font-bold mb-2">
                    <span aria-hidden="true">🧩</span> Puzzles &amp; Algorithms
                </h1>
                <p className="text-lg text-muted-foreground mb-10">
                    Pick a topic and watch how it works, one step at a time.
                </p>

                <ul className="grid gap-6 sm:grid-cols-2">
                    {categories.map((c) => (
                        <li
                            key={c.title}
                            className={`card-pop relative p-6 ${c.soon ? "opacity-80" : ""}`}
                            style={{ "--card-edge": c.edge } as React.CSSProperties}
                        >
                            <span aria-hidden="true" className="text-5xl">{c.icon}</span>
                            <h2 className="mt-3 text-2xl font-bold">{c.title}</h2>
                            <p className="mt-1 text-base text-muted-foreground">{c.desc}</p>
                            {c.soon && (
                                <span className="absolute top-4 right-4 text-sm font-bold bg-sunny text-[oklch(0.27_0.06_285)] rounded-full px-3 py-1">
                                    Coming soon
                                </span>
                            )}
                        </li>
                    ))}
                </ul>
            </div>
        </div>
    );
}
