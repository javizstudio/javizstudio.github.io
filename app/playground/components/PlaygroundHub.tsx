"use client";

import Link from "next/link";
import { useState } from "react";

const activities = [
    {
        href: "/playground/typing-shark",
        icon: "🦈",
        title: "Typing Shark",
        description: "Improve your typing speed & accuracy by catching words before they escape.",
        difficulty: "All levels",
    },
];

export default function PlaygroundHub() {
    const [query, setQuery] = useState("");
    const filtered = activities.filter(
        (a) =>
            a.title.toLowerCase().includes(query.toLowerCase()) ||
            a.description.toLowerCase().includes(query.toLowerCase())
    );

    return (
        <div className="flex-1 bg-zinc-50 dark:bg-black px-6 py-12">
            <div className="max-w-4xl mx-auto">
                <h1 className="text-3xl font-bold mb-2">Playground</h1>
                <p className="text-gray-500 mb-4">Pick something to learn or play.</p>

                <input
                    type="text"
                    placeholder="Search activities..."
                    value={query}
                    onChange={(e) => setQuery(e.target.value)}
                    className="w-full max-w-sm mb-8 px-4 py-2 rounded-lg border bg-white dark:bg-zinc-900 text-sm outline-none focus:ring-2 focus:ring-blue-500"
                />

                {filtered.length === 0 ? (
                    <p className="text-gray-400 text-sm">No activities match your search.</p>
                ) : (
                    <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
                        {filtered.map((a) => (
                            <Link
                                key={a.href}
                                href={a.href}
                                className="group rounded-xl border bg-white dark:bg-zinc-900 p-6 transition-shadow hover:shadow-lg"
                            >
                                <span className="text-4xl">{a.icon}</span>
                                <h2 className="mt-3 text-lg font-semibold group-hover:text-blue-600 transition-colors">
                                    {a.title}
                                </h2>
                                <p className="mt-1 text-sm text-gray-500">{a.description}</p>
                                <span className="mt-3 inline-block text-xs text-gray-400 border rounded-full px-2 py-0.5">
                                    {a.difficulty}
                                </span>
                            </Link>
                        ))}
                    </div>
                )}
            </div>
        </div>
    );
}
