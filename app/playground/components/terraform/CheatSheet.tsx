"use client";

import { useState } from "react";
import { CHEAT, type Block } from "../../terraform-lab/cheatsheet";
import { Workflow } from "./Workflow";

function CodeBlock({ b }: { b: Block }) {
    const [copied, setCopied] = useState(false);
    return (
        <div className="mb-3">
            {b.title && <p className="mb-1 text-sm font-bold">{b.title}</p>}
            <div className="relative">
                <pre className="overflow-x-auto rounded-xl bg-[#0f172a] p-3 pr-16 font-mono text-[12px] leading-relaxed whitespace-pre text-[#e2e8f0]">{b.text}</pre>
                <button
                    type="button"
                    onClick={() => {
                        navigator.clipboard?.writeText(b.text).then(() => {
                            setCopied(true);
                            setTimeout(() => setCopied(false), 1200);
                        });
                    }}
                    className="absolute top-2 right-2 rounded-lg bg-[#334155] px-2 py-0.5 text-xs text-white hover:bg-[#475569]"
                >
                    {copied ? "Copied" : "Copy"}
                </button>
            </div>
        </div>
    );
}

/** Commands, block syntax and the plan symbols, with links to the official docs. It needs no game state. */
export function CheatSheet() {
    return (
        <section aria-label="Cheat sheet" className="flex min-h-80 flex-1 flex-col gap-4 overflow-y-auto rounded-3xl border-4 border-border bg-card p-4">
            <div>
                <h2 className="text-xl font-bold">📖 Terraform cheat sheet</h2>
                <p className="text-sm text-muted-foreground">Commands, block syntax and plan symbols. Copy what you need. The last section lists what this game simplifies.</p>
            </div>
            <Workflow />
            <nav aria-label="Sections" className="flex flex-wrap gap-2">
                {CHEAT.map((s) => (
                    <a key={s.id} href={`#tf-${s.id}`} className="rounded-full border-2 border-border bg-background px-3 py-1 text-sm font-semibold hover:bg-accent">
                        {s.icon} {s.title}
                    </a>
                ))}
            </nav>
            {CHEAT.map((s) => (
                <article key={s.id} id={`tf-${s.id}`} className="scroll-mt-4">
                    <h3 className="mb-2 border-b-2 border-border pb-1 text-lg font-bold">
                        {s.icon} {s.title}
                    </h3>
                    {s.blocks.map((b, i) =>
                        b.kind === "cmd" || b.kind === "code" ? (
                            <CodeBlock key={i} b={b} />
                        ) : (
                            <div key={i} className={`mb-3 rounded-xl border-2 p-3 text-sm ${b.kind === "warn" ? "border-[#f59e0b] bg-[#fffbeb] text-[#78350f]" : "border-border bg-background"}`}>
                                {b.title && <p className="font-bold">{b.title}</p>}
                                <p className="whitespace-pre-line">{b.text}</p>
                            </div>
                        ),
                    )}
                    {s.links.length > 0 && (
                        <>
                            <p className="mb-1 text-sm font-bold">Official docs</p>
                            <ul className="mb-2 list-disc pl-5 text-sm">
                                {s.links.map((l) => (
                                    <li key={l.url + l.label}>
                                        <a href={l.url} target="_blank" rel="noreferrer" className="text-primary underline">
                                            {l.label}
                                        </a>
                                    </li>
                                ))}
                            </ul>
                        </>
                    )}
                </article>
            ))}
        </section>
    );
}
