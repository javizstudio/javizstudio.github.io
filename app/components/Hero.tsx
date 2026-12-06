import Link from "next/link";

const features = [
    { icon: "🎬", label: "Watch code come alive", bg: "bg-sky/30" },
    { icon: "🧪", label: "Experiment and tinker", bg: "bg-mint/30" },
    { icon: "🏆", label: "Level up and earn stars", bg: "bg-sunny/40" },
];

// Decorative floating shapes (hidden from screen readers)
const bubbles = [
    { emoji: "⭐", cls: "top-[12%] left-[8%] text-4xl", delay: "0s" },
    { emoji: "🧩", cls: "top-[22%] right-[10%] text-5xl", delay: "1s" },
    { emoji: "💡", cls: "bottom-[18%] left-[12%] text-4xl", delay: "2s" },
    { emoji: "🔮", cls: "bottom-[14%] right-[14%] text-4xl", delay: "0.5s" },
];

export default function Hero() {
    return (
        <section className="relative flex-1 flex flex-col items-center justify-center overflow-hidden px-4 sm:px-6 py-16">
            <div aria-hidden="true" className="pointer-events-none absolute inset-0">
                {bubbles.map((b) => (
                    <span
                        key={b.emoji}
                        className={`absolute animate-bob opacity-80 ${b.cls}`}
                        style={{ animationDelay: b.delay }}
                    >
                        {b.emoji}
                    </span>
                ))}
            </div>

            <div className="relative max-w-3xl mx-auto text-center">
                <div className="inline-flex items-center gap-2 px-4 py-1.5 rounded-full bg-sunny text-[oklch(0.27_0.06_285)] text-sm font-bold mb-6 shadow-sm">
                    <span aria-hidden="true">✨</span>
                    Made for curious kids
                </div>

                <h1 className="text-5xl sm:text-6xl lg:text-7xl font-bold mb-6 leading-tight">
                    <span aria-hidden="true" className="animate-float inline-block mr-2">🚀</span>
                    Let&apos;s play with{" "}
                    <span className="text-transparent bg-clip-text bg-gradient-to-r from-primary via-grape to-coral">
                        code!
                    </span>
                </h1>

                <p className="text-xl text-muted-foreground max-w-xl mx-auto mb-10">
                    Watch sorting and searching turn into fun animations. Press play,
                    poke around, and see what happens!
                </p>

                <div className="flex flex-col sm:flex-row gap-5 justify-center mb-14">
                    <Link href="/playground" className="btn-chunky btn-chunky-primary">
                        <span aria-hidden="true">🎮</span> Start Playing
                    </Link>
                    <Link href="/algorithms" className="btn-chunky btn-chunky-sunny">
                        <span aria-hidden="true">🧩</span> Explore Puzzles
                    </Link>
                </div>

                <ul className="flex flex-wrap justify-center gap-4">
                    {features.map((f) => (
                        <li
                            key={f.label}
                            className={`flex items-center gap-2 rounded-full px-5 py-2.5 text-base font-semibold ${f.bg}`}
                        >
                            <span aria-hidden="true" className="text-2xl">{f.icon}</span>
                            {f.label}
                        </li>
                    ))}
                </ul>
            </div>
        </section>
    );
}
