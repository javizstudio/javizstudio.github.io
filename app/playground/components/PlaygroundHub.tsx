"use client";

import Link from "next/link";
import { useState } from "react";
import { Search } from "lucide-react";

const activities = [
    {
        href: "/playground/typing-shark",
        icon: "🦈",
        title: "Typing Shark",
        description: "Type fast to catch words before the shark escapes!",
        tag: "Typing",
        color: "from-blue-500/5 to-cyan-500/5 border-blue-400/15",
    },
];

export default function PlaygroundHub() {
    const [query, setQuery] = useState("");
    const filtered = activities.filter(
        (a) =>
            a.title.toLowerCase().includes(query.toLowerCase()) ||
            a.description.toLowerCase().includes(query.toLowerCase()) ||
            a.tag.toLowerCase().includes(query.toLowerCase())
    );

    return (
        <div className="flex-1 px-6 py-12">
            <div className="max-w-4xl mx-auto">
                <div className="mb-8">
                    <h1 className="text-3xl font-extrabold mb-1">
                        🎮 Playground
                    </h1>
                    <p className="text-muted-foreground">Games and tools to sharpen your skills.</p>
                </div>

                <div className="relative max-w-sm mb-8">
                    <Search className="absolute left-3 top-1/2 -translate-y-1/2 size-4 text-muted-foreground" />
                    <input
                        type="text"
                        placeholder="Search activities..."
                        value={query}
                        onChange={(e) => setQuery(e.target.value)}
                        className="w-full pl-9 pr-4 py-2 rounded-full border bg-card text-sm outline-none focus:ring-2 focus:ring-primary/50 transition-shadow"
                    />
                </div>

                {filtered.length === 0 ? (
                    <p className="text-muted-foreground text-sm">
                        🔍 No activities found. Try a different search!
                    </p>
                ) : (
                    <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
                        {filtered.map((a) => (
                            <Link
                                key={a.href}
                                href={a.href}
                                className={`group rounded-2xl border bg-gradient-to-br ${a.color} p-6 transition-all hover:shadow-lg hover:-translate-y-0.5`}
                            >
                                <span className="text-4xl block mb-3 group-hover:animate-wiggle">{a.icon}</span>
                                <h2 className="text-base font-bold group-hover:text-primary transition-colors">
                                    {a.title}
                                </h2>
                                <p className="mt-1 text-sm text-muted-foreground leading-relaxed">
                                    {a.description}
                                </p>
                                <span className="mt-3 inline-block text-xs font-medium text-primary bg-primary/10 rounded-full px-2.5 py-0.5">
                                    {a.tag}
                                </span>
                            </Link>
                        ))}
                    </div>
                )}
            </div>
        </div>
    );
}
