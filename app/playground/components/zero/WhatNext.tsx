"use client";

import Link from "next/link";
import { useEffect } from "react";

const TIPS = [
    ["⏱", "A little every day", "Fifteen minutes a day beats three hours once a week. Your brain learns while you sleep, so short and regular wins."],
    ["🛠", "Build tiny tools for your own life", "A bill splitter, a packing list, a habit counter, a recipe scaler. Small tools you really use keep you going."],
    ["💥", "Break things on purpose", "Change a number, delete a bracket, misspell a name, and see what the message says. You learn to read errors, which is half of programming."],
    ["🔍", "Read the error first", "The message names the line and says what went wrong. Read it slowly before you change anything."],
    ["✂", "Make it smaller", "When something does not work, cut the program down to the smallest piece that still fails. The bug is usually easy to see there."],
    ["📚", "Look things up", "Professionals look things up all day. The free MDN Web Docs guide to JavaScript is written for learners and has examples for every tool you used here."],
] as const;

const NEXT = [
    { icon: "🎨", title: "HTML and CSS", text: "The language that builds how a web page looks. No logic yet, so it is a gentle next step, and you see results at once." },
    { icon: "🖱", title: "JavaScript in the browser", text: "Make buttons and forms react. Everything you learned here carries over. You will add the page around it." },
    { icon: "🐍", title: "Python", text: "Another beginner-friendly language, popular for data and automation. The ideas are the same, only the words differ.", href: "/playground/python-captain", cta: "Try Python Captain" },
    { icon: "🗄", title: "Data and SQL", text: "Ask questions of tables of data, like \"which customers spent most?\". Many jobs use this every day.", href: "/playground/sql-quest", cta: "Try SQL Quest" },
] as const;

/** The "what next" page: how to keep learning. */
export function WhatNext({ onClose }: { onClose?: () => void }) {
    useEffect(() => {
        if (!onClose) return;
        const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
        window.addEventListener("keydown", onKey);
        return () => window.removeEventListener("keydown", onKey);
    }, [onClose]);
    const body = (
        <div className="card-pop my-6 w-full max-w-3xl p-5 text-left" onClick={(e) => e.stopPropagation()}>
            <div className="flex items-center justify-between gap-3">
                <h2 className="text-2xl font-bold">🌱 What next?</h2>
                {onClose && (
                    <button type="button" onClick={onClose} className="rounded-full border-2 border-border px-3 py-1 text-sm font-semibold hover:bg-accent" aria-label="Close">
                        ✕ Close
                    </button>
                )}
            </div>
            <p className="mt-2">You can now read and write real code: boxes, text, maths, decisions, lists, loops, functions and objects. That is the core of every programming language. Here is how to keep going.</p>
            <h3 className="mt-4 text-lg font-bold">How to keep learning</h3>
            <ul className="mt-2 grid gap-2 sm:grid-cols-2">
                {TIPS.map(([icon, title, text]) => (
                    <li key={title} className="rounded-xl border-2 border-border p-3 text-sm">
                        <strong>
                            {icon} {title}
                        </strong>
                        <br />
                        {text}
                    </li>
                ))}
            </ul>
            <h3 className="mt-4 text-lg font-bold">Good next steps</h3>
            <ul className="mt-2 grid gap-2 sm:grid-cols-2">
                {NEXT.map((n) => (
                    <li key={n.title} className="rounded-xl border-2 border-border p-3 text-sm">
                        <strong>
                            {n.icon} {n.title}
                        </strong>
                        <br />
                        {n.text}
                        {"href" in n && (
                            <>
                                <br />
                                <Link href={n.href} className="font-semibold text-primary hover:underline">
                                    {n.cta} →
                                </Link>
                            </>
                        )}
                    </li>
                ))}
            </ul>
            <p className="mt-4 rounded-xl bg-muted p-3 text-sm">
                <strong>Good to know:</strong> this course ran a small, safe part of JavaScript on a little engine built for this page. Real JavaScript has more tools (for example classes, <code>switch</code>, and the shorter <code>==</code>), and real programs also read files, talk to servers and wait for clicks. You have the foundation to learn all of that.
            </p>
        </div>
    );
    if (!onClose) return body;
    return (
        <div role="dialog" aria-modal="true" aria-label="What next" className="fixed inset-0 z-50 flex items-start justify-center overflow-y-auto bg-black/50 p-4" onClick={onClose}>
            {body}
        </div>
    );
}
