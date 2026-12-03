import Link from "next/link";

export const metadata = { title: "Algorithms — Javiz" };

const categories = [
    { icon: "📊", title: "Sorting", desc: "Bubble, merge, quick sort and more", soon: false },
    { icon: "🔍", title: "Searching", desc: "Binary search, BFS, DFS", soon: true },
    { icon: "🌳", title: "Trees & Graphs", desc: "Traversals, shortest paths", soon: true },
    { icon: "🧮", title: "Dynamic Programming", desc: "Memoization, tabulation", soon: true },
];

export default function AlgorithmsPage() {
    return (
        <div className="flex-1 px-6 py-12">
            <div className="max-w-4xl mx-auto">
                <h1 className="text-3xl font-extrabold mb-1">🧩 Algorithms</h1>
                <p className="text-muted-foreground mb-8">
                    Watch how algorithms work, step by step.
                </p>

                <div className="grid gap-4 sm:grid-cols-2">
                    {categories.map((c) => (
                        <div
                            key={c.title}
                            className="relative rounded-2xl border bg-card p-6 transition-all hover:shadow-md"
                        >
                            <span className="text-3xl">{c.icon}</span>
                            <h2 className="mt-2 text-base font-bold">{c.title}</h2>
                            <p className="mt-1 text-sm text-muted-foreground">{c.desc}</p>
                            {c.soon && (
                                <span className="absolute top-4 right-4 text-xs font-medium text-muted-foreground bg-muted rounded-full px-2 py-0.5">
                                    Coming soon
                                </span>
                            )}
                        </div>
                    ))}
                </div>
            </div>
        </div>
    );
}
