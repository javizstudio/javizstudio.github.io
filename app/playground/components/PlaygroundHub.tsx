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
        edge: "oklch(0.78 0.12 235)",
    },
    {
        href: "/playground/chinese-flashcards",
        icon: "🀄",
        title: "Chinese Flash Cards",
        description: "Learn every HSK 1 & HSK 2 word, topic by topic!",
        tag: "Language",
        edge: "oklch(0.72 0.14 30)",
    },
    {
        href: "/playground/ds-python",
        icon: "🐍",
        title: "Data Structures in Python",
        description: "Write a Stack, a linked list, a hash table, a search tree, a heap and graph searches in real Python. Hidden tests check your code, and how fast it is.",
        tag: "Coding",
        edge: "oklch(0.8 0.12 130)",
    },
    {
        href: "/playground/redis-lab",
        icon: "🧰",
        title: "Redis Lab",
        description: "Type real Redis commands against a simulator: strings, lists, hashes, sets, sorted sets, expiry, pub/sub and streams. See what each command costs.",
        tag: "Coding",
        edge: "oklch(0.7 0.18 25)",
    },
    {
        href: "/playground/kafka-lab",
        icon: "📨",
        title: "Kafka Lab",
        description: "Run a tiny Kafka cluster: topics, partitions, key hashing, consumer groups, offsets, lag and broker failures.",
        tag: "Coding",
        edge: "oklch(0.7 0.12 250)",
    },
    {
        href: "/playground/neetcode-path",
        icon: "🧠",
        title: "NeetCode Path",
        description: "62 classic interview problems in 15 categories, from arrays and two pointers to dynamic programming. Write real Python. Hidden tests check it, and how fast it is.",
        tag: "Coding",
        edge: "oklch(0.72 0.14 280)",
    },
    {
        href: "/playground/advanced-ds",
        icon: "🏗",
        title: "Advanced Data Structures",
        description: "Write a trie, union-find, Fenwick and segment trees, an LRU cache, an AVL tree, a Bloom filter and Dijkstra in real Python. Slow code is rejected.",
        tag: "Coding",
        edge: "oklch(0.7 0.13 200)",
    },
    {
        href: "/playground/spring-integration",
        icon: "🌱",
        title: "Spring Integration Lab",
        description: "Wire channels, filters, routers, splitters and aggregators with short commands, and watch every message hop. Learn queue, direct and pub/sub channels, wire taps and error channels.",
        tag: "Coding",
        edge: "oklch(0.74 0.15 150)",
    },
    {
        href: "/playground/chess-kingdom",
        icon: "♞",
        title: "Chess Kingdom",
        description: "A colourful chess course for kids: how each piece moves, the special rules, checkmate in 1 and 2 puzzles, tactics, and a game against the Baby Bot.",
        tag: "Kids",
        edge: "oklch(0.78 0.14 60)",
    },
    {
        href: "/playground/pattern-planet",
        icon: "🪐",
        title: "Pattern Planet",
        description: "Find the pattern for kids: red, blue, red, blue... 1, 2, 3... triangle, square, pentagon, which shape is next? Colours, numbers, letters and shapes, read aloud.",
        tag: "Kids",
        edge: "oklch(0.76 0.14 330)",
    },
    {
        href: "/playground/doodle-studio",
        icon: "🎨",
        title: "Doodle Studio",
        description: "Learn to draw by tracing: lines, circles, faces, a book and a tree, then pencil shading (hatching, light and shadow), people in action (biking, swimming, studying, playing) and little story pictures (reading, playing together, a cute little wizard) with a funny meme caption. Hand-drawn look with rough.js.",
        tag: "Kids",
        edge: "oklch(0.78 0.14 20)",
    },
    {
        href: "/playground/terminal",
        icon: "⌨️",
        title: "Lab Terminal",
        description: "Play the Docker, EKS, AWS, Redis, Kafka and Spring Integration labs in a plain terminal, with only the keyboard. Type next for the next mission, hint for a hint, edit to change a file.",
        tag: "Coding",
        edge: "oklch(0.7 0.05 250)",
    },
    {
        href: "/playground/sql-quest",
        icon: "🗄",
        title: "SQL Quest",
        description: "Learn SQL from SELECT to GROUP BY, joins, CTEs, window functions with PARTITION BY, and making slow queries fast with indexes and query plans. Real SQLite runs in your browser.",
        tag: "Coding",
        edge: "oklch(0.72 0.12 210)",
    },
    {
        href: "/playground/quant-arena",
        icon: "📈",
        title: "Quant Arena",
        description: "Probability, statistics and game theory for quant trading interviews: expected value, Bayes, distributions, Kelly betting, Nash equilibria, and a market-making game. Simulate any answer.",
        tag: "Coding",
        edge: "oklch(0.72 0.14 160)",
    },
    {
        href: "/playground/git-lab",
        icon: "🌳",
        title: "Git Lab",
        description: "Learn Git by typing real commands and watching the commit graph: commit, branch, merge and fix conflicts, reset and revert, push and pull with a teammate, stash, cherry-pick and rebase.",
        tag: "Coding",
        edge: "oklch(0.7 0.15 40)",
    },
    {
        href: "/playground/physics",
        icon: "🧲",
        title: "Physics Playground",
        description: "Play with light, springs, throws and rivers: drag and turn mirrors to steer a laser, tune a spring's mass and stiffness, throw into the wind and swim across a drifting river.",
        tag: "Kids",
        edge: "oklch(0.72 0.16 150)",
    },
    {
        href: "/playground/ds-lab",
        icon: "🧱",
        title: "Data Structure Lab",
        description: "Learn arrays, stacks, queues, linked lists, hash maps, trees, heaps and graphs by running commands and watching the steps each one costs.",
        tag: "Coding",
        edge: "oklch(0.8 0.1 190)",
    },
    {
        href: "/playground/ielts",
        icon: "🎧",
        title: "IELTS Vocab and Listening",
        description: "Memorise 112 IELTS words with spaced-repetition cards and quizzes, and train your ears with numbers, dates, spelled names and short talks.",
        tag: "Language",
        edge: "oklch(0.78 0.11 260)",
    },
    {
        href: "/playground/math-p1",
        icon: "🦁",
        title: "Maths with Leo",
        description: "Primary 1 maths for Singapore: counting, adding, time, money, shapes and more, with stars, stickers and read-aloud.",
        tag: "Maths",
        edge: "oklch(0.82 0.12 70)",
    },
    {
        href: "/playground/tsanim-captain",
        icon: "🎬",
        title: "Tsanim Captain",
        description: "Learn the tsanim animation engine by writing real scenes: shapes, transforms, text, maths, trackers and 3D.",
        tag: "Coding",
        edge: "oklch(0.76 0.13 340)",
    },
    {
        href: "/playground/tsanim-playground",
        icon: "🧪",
        title: "Tsanim Playground",
        description: "Write tsanim code and watch it animate: a Manim-style engine in your browser, with examples and video export.",
        tag: "Coding",
        edge: "oklch(0.74 0.12 20)",
    },
    {
        href: "/playground/piano-notes",
        icon: "🎹",
        title: "Piano Notes",
        description: "Learn to read notes and find them on the keyboard, then play simple songs along in time. Lessons teach the basic techniques.",
        tag: "Music",
        edge: "oklch(0.74 0.12 300)",
    },
    {
        href: "/playground/eks-captain",
        icon: "☸️",
        title: "EKS Captain",
        description: "Zero to hero on a simulated EKS cluster: kubectl, YAML, Ingress, Helm, RBAC and Karpenter.",
        tag: "Cloud",
        edge: "oklch(0.8 0.1 175)",
    },
    {
        href: "/playground/python-captain",
        icon: "🐍",
        title: "Python Captain",
        description: "Learn Python by writing real code: variables, loops, functions, dicts and classes, checked by hidden tests.",
        tag: "Coding",
        edge: "oklch(0.8 0.13 105)",
    },
    {
        href: "/playground/tailwind-captain",
        icon: "🌬",
        title: "Tailwind Captain",
        description: "Learn Tailwind CSS by styling real pages: spacing, flexbox, grid, hover states, responsive layouts and themes.",
        tag: "Coding",
        edge: "oklch(0.78 0.12 215)",
    },
    {
        href: "/playground/docker-captain",
        icon: "🐳",
        title: "Docker Captain",
        description: "Learn Docker on a simulated laptop: containers, images, Dockerfiles, volumes and more.",
        tag: "Cloud",
        edge: "oklch(0.7 0.13 250)",
    },
    {
        href: "/playground/aws-captain",
        icon: "☁",
        title: "AWS Captain",
        description: "Get ready for the AWS Cloud Practitioner exam in a simulated AWS account: Regions, IAM, security services and more.",
        tag: "Cloud",
        edge: "oklch(0.78 0.15 65)",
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
        <div className="flex-1 px-4 sm:px-6 py-12">
            <div className="max-w-4xl mx-auto">
                <div className="mb-8">
                    <h1 className="text-4xl sm:text-5xl font-bold mb-2">
                        <span aria-hidden="true">🎮</span> Playground
                    </h1>
                    <p className="text-lg text-muted-foreground">
                        Pick a game and have fun while you learn!
                    </p>
                </div>

                <div className="relative max-w-md mb-10">
                    <Search aria-hidden="true" className="absolute left-4 top-1/2 -translate-y-1/2 size-5 text-muted-foreground" />
                    <label htmlFor="activity-search" className="sr-only">Search activities</label>
                    <input
                        id="activity-search"
                        type="search"
                        placeholder="Search games..."
                        value={query}
                        onChange={(e) => setQuery(e.target.value)}
                        className="w-full h-12 pl-12 pr-5 rounded-full border-2 bg-card text-base outline-none focus:border-primary transition-colors"
                    />
                </div>

                {filtered.length === 0 ? (
                    <p className="text-lg text-muted-foreground">
                        🔍 Nothing found. Try a different word!
                    </p>
                ) : (
                    <div className="grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
                        {filtered.map((a) => (
                            <Link
                                key={a.href}
                                href={a.href}
                                className="card-pop group p-6 block"
                                style={{ "--card-edge": a.edge } as React.CSSProperties}
                            >
                                <span aria-hidden="true" className="text-6xl block mb-3 group-hover:animate-wiggle">{a.icon}</span>
                                <h2 className="text-2xl font-bold group-hover:text-primary transition-colors">
                                    {a.title}
                                </h2>
                                <p className="mt-1 text-base text-muted-foreground">
                                    {a.description}
                                </p>
                                <span className="mt-4 inline-block text-sm font-bold bg-sky/40 rounded-full px-3 py-1">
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
