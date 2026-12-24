import Link from "next/link";
import { ArrowRight, Box, Braces, Eye, Film, GraduationCap, Mic, Puzzle } from "lucide-react";

const BLUE = "#5bc4e0";
const ORANGE = "#f0ad60";

const code = `import { defscene, play, create, write, circle, tex } from "@javizstudio/tsanim";

defscene(
  "hello",
  play(
    create("circle", circle({ radius: 1.5, color: "#58c4dd" })),
    write("formula", tex("e^{i\\\\pi}+1=0", { fontSize: 72 })),
  ),
);`;

const words = ["see", "watch", "play with", "learn from"];

const tags = [
    "LaTeX", "3D surfaces", "Graphs", "Chess", "Algorithms", "Physics", "Maps", "Hanzi",
    "Data structures", "MP4 export", "Narration", "Live preview", "TypeScript", "Small games",
];

const features = [
    { icon: Braces, title: "Typed scene API", text: "Build animations in TypeScript with full editor autocomplete." },
    { icon: Box, title: "2D and 3D", text: "Shapes, text, LaTeX, graphs, cameras, surfaces and solids." },
    { icon: Eye, title: "Live preview", text: "Scrub, pause and inspect every scene right in the browser." },
    { icon: Film, title: "Export to video", text: "Render MP4 or PNG frames from the command line." },
    { icon: Mic, title: "Narration", text: "Synchronize spoken words with what happens on screen." },
    { icon: Puzzle, title: "Plugins", text: "Chess, algorithms, data structures, physics, maps and Hanzi." },
];

const btnPrimary =
    "inline-flex items-center justify-center gap-2 rounded-full px-6 py-3 text-sm font-bold text-[#0a0f1e] transition hover:brightness-110 hover:-translate-y-0.5";
const btnGhost =
    "inline-flex items-center justify-center gap-2 rounded-full border border-border px-6 py-3 text-sm font-bold hover:bg-accent transition";

function Preview() {
    return (
        <div className="relative aspect-[16/10] w-full overflow-hidden rounded-xl bg-[#0a0f1e] ring-1 ring-white/10">
            <div
                aria-hidden="true"
                className="absolute inset-0 opacity-30"
                style={{
                    backgroundImage:
                        "linear-gradient(rgba(255,255,255,.07) 1px,transparent 1px),linear-gradient(90deg,rgba(255,255,255,.07) 1px,transparent 1px)",
                    backgroundSize: "32px 32px",
                }}
            />
            <svg viewBox="0 0 320 200" role="img" aria-label="An animated circle and Euler's identity" className="relative size-full">
                <circle cx="160" cy="84" r="52" fill="none" stroke={BLUE} strokeWidth="3" pathLength={1} className="jv-draw" />
                <text x="160" y="172" textAnchor="middle" fill="#fff" fontSize="22" fontFamily="Georgia, serif" fontStyle="italic" className="jv-fade">
                    e<tspan dy="-7" fontSize="14">iπ</tspan>
                    <tspan dy="7"> + 1 = 0</tspan>
                </text>
            </svg>
            <span className="absolute left-3 top-3 rounded-full bg-white/10 px-2.5 py-1 font-mono text-[10px] uppercase tracking-wider text-white/60">
                Live preview
            </span>
        </div>
    );
}

export default function Hero() {
    return (
        <div className="flex flex-col flex-1 overflow-x-clip font-[family-name:var(--font-system)] [&_h1]:font-[inherit] [&_h2]:font-[inherit] [&_h3]:font-[inherit]">
            {/* Hero */}
            <section className="relative">
                <div
                    aria-hidden="true"
                    className="pointer-events-none absolute inset-x-0 top-0 h-[34rem]"
                    style={{
                        background: `radial-gradient(40rem 22rem at 25% 0%, ${BLUE}26, transparent 70%), radial-gradient(36rem 20rem at 80% 10%, ${ORANGE}22, transparent 70%)`,
                    }}
                />
                <div className="relative mx-auto max-w-5xl px-5 sm:px-8 pt-20 pb-16 sm:pt-28 sm:pb-24 text-center">
                    <h1 className="mx-auto max-w-3xl text-4xl sm:text-6xl font-extrabold leading-[1.05] tracking-[-0.03em] text-balance">
                        Turn code into something
                        <br />
                        <span className="jv-words text-[#1d9bc4] dark:text-[#5bc4e0]">
                            {words.map((w) => (
                                <span key={w}>
                                    you can {w}
                                    <span style={{ color: ORANGE }}>.</span>
                                </span>
                            ))}
                        </span>
                    </h1>
                    <p className="mx-auto mt-6 max-w-xl text-lg text-muted-foreground text-balance">
                        Javiz Studio makes tools for explaining and learning: an animation library for explainer videos, and a school built from small games.
                    </p>
                    <div className="mt-9 flex flex-col sm:flex-row gap-3 justify-center">
                        <a href="#tsanim" className={btnPrimary} style={{ backgroundColor: BLUE }}>
                            Explore tsanim <ArrowRight className="size-4" />
                        </a>
                        <a href="#quest-school" className={btnGhost}>
                            Try Quest School
                        </a>
                    </div>
                    <p className="mt-8 inline-block rounded-full border border-border bg-card/60 px-4 py-2 font-mono text-xs sm:text-sm text-muted-foreground">
                        <span className="select-none" style={{ color: ORANGE }}>$ </span>npm install @javizstudio/tsanim three@0.170.0
                    </p>
                </div>
            </section>

            {/* Scrolling strip */}
            <div className="jv-marquee overflow-hidden border-t border-border py-5" aria-hidden="true">
                <ul>
                    {[...tags, ...tags].map((t, i) => (
                        <li key={i} className="flex items-center gap-4 px-4 text-sm font-semibold text-muted-foreground whitespace-nowrap">
                            <span className="size-1.5 rounded-full" style={{ backgroundColor: i % 2 ? ORANGE : BLUE }} />
                            {t}
                        </li>
                    ))}
                </ul>
            </div>

            {/* tsanim */}
            <section id="tsanim" className="scroll-mt-16 border-t border-border">
                <div className="mx-auto max-w-5xl px-5 sm:px-8 py-20">
                    <span className="inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-semibold" style={{ backgroundColor: `${BLUE}1f`, color: BLUE }}>
                        <Film className="size-3.5" /> Animation library
                    </span>
                    <h2 className="mt-4 text-3xl sm:text-4xl font-bold tracking-tight">tsanim</h2>
                    <p className="mt-3 max-w-2xl text-lg text-muted-foreground">
                        Create math and technical explainer videos in TypeScript. A Manim-style library for the browser and Node.js.
                    </p>

                    <div className="mt-10 grid gap-5 lg:grid-cols-2">
                        <div className="overflow-hidden rounded-xl border border-white/10 bg-[#0e1424] text-[#d6deeb]">
                            <div className="flex items-center gap-1.5 border-b border-white/10 px-4 py-2.5">
                                <span className="size-2.5 rounded-full bg-[#ff5f57]" />
                                <span className="size-2.5 rounded-full bg-[#febc2e]" />
                                <span className="size-2.5 rounded-full bg-[#28c840]" />
                                <span className="ml-3 font-mono text-xs text-white/40">src/scene.ts</span>
                            </div>
                            <pre className="overflow-x-auto p-5 text-[12.5px] leading-relaxed font-mono">
                                <code>{code}</code>
                            </pre>
                        </div>
                        <div className="flex flex-col gap-3">
                            <Preview />
                            <p className="text-sm text-muted-foreground">
                                The scene on the left, rendered. Preview it live, then run <code className="font-mono text-foreground">npx tsanim render src/scene.ts -ql</code> for an MP4.
                            </p>
                        </div>
                    </div>

                    <ul className="mt-12 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
                        {features.map(({ icon: Icon, title, text }) => (
                            <li key={title} className="rounded-xl border border-border bg-card/60 p-5 transition hover:-translate-y-0.5 hover:border-[#5bc4e0]/50">
                                <span className="inline-flex size-10 items-center justify-center rounded-lg" style={{ backgroundColor: `${BLUE}22`, color: BLUE }}>
                                    <Icon className="size-5" />
                                </span>
                                <h3 className="mt-4 font-bold">{title}</h3>
                                <p className="mt-1 text-sm text-muted-foreground">{text}</p>
                            </li>
                        ))}
                    </ul>

                    <div className="mt-10 flex flex-col sm:flex-row gap-3">
                        <a href="https://github.com/javizstudio/tsanim" target="_blank" rel="noopener noreferrer" className={btnPrimary} style={{ backgroundColor: BLUE }}>
                            View on GitHub <ArrowRight className="size-4" />
                        </a>
                    </div>
                </div>
            </section>

            {/* Quest School */}
            <section id="quest-school" className="scroll-mt-16 border-t border-border">
                <div className="mx-auto max-w-5xl px-5 sm:px-8 py-20">
                    <div
                        className="relative overflow-hidden rounded-2xl border border-border p-8 sm:p-12"
                        style={{ background: `radial-gradient(34rem 18rem at 100% 0%, ${ORANGE}26, transparent 70%)` }}
                    >
                        <span className="inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-semibold" style={{ backgroundColor: `${ORANGE}24`, color: ORANGE }}>
                            <GraduationCap className="size-3.5" /> Learn by playing
                        </span>
                        <h2 className="mt-4 text-3xl sm:text-4xl font-bold tracking-tight">Quest School</h2>
                        <p className="mt-3 max-w-xl text-lg text-muted-foreground">
                            A school where every lesson is a small game. Pick a quest, try things out, and get an answer straight away. It runs in the browser, so there is nothing to install.
                        </p>
                        <a
                            href="https://javizstudio.github.io/quest-school/"
                            target="_blank"
                            rel="noopener noreferrer"
                            className={`${btnPrimary} mt-8`}
                            style={{ backgroundColor: ORANGE }}
                        >
                            Start a quest <ArrowRight className="size-4" />
                        </a>
                    </div>
                </div>
            </section>

            <footer className="mt-auto border-t border-border">
                <div className="mx-auto flex max-w-5xl flex-wrap items-center gap-x-6 gap-y-2 px-5 sm:px-8 py-8 text-sm text-muted-foreground">
                    <span className="mr-auto">© Javiz Studio</span>
                    <Link href="/playground" className="hover:text-foreground">Playground</Link>
                    <Link href="/algorithms" className="hover:text-foreground">Puzzles</Link>
                    <a href="https://github.com/javizstudio" className="hover:text-foreground">GitHub</a>
                </div>
            </footer>
        </div>
    );
}
