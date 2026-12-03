import Link from "next/link";

const features = [
    { icon: "🎬", label: "Watch algorithms come alive" },
    { icon: "🧪", label: "Experiment with code" },
    { icon: "🏆", label: "Level up your skills" },
];

export default function Hero() {
    return (
        <section className="flex-1 flex flex-col items-center justify-center px-4 sm:px-6 py-16">
            <div className="max-w-3xl mx-auto text-center">
                <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-primary/10 text-primary text-sm font-medium mb-6">
                    <span className="w-2 h-2 rounded-full bg-primary animate-pulse" />
                    Built for curious minds
                </div>

                <h1 className="text-4xl sm:text-5xl lg:text-6xl font-extrabold tracking-tight mb-6">
                    <span className="animate-float inline-block mr-2">🚀</span>
                    See code{" "}
                    <span className="text-transparent bg-clip-text bg-gradient-to-r from-indigo-400 via-purple-400 to-pink-400">
                        in action
                    </span>
                </h1>

                <p className="text-lg text-muted-foreground max-w-xl mx-auto mb-10 leading-relaxed">
                    A visual playground where algorithms become animations.
                    Sort, search, and explore — step by step, at your own pace.
                </p>

                <div className="flex flex-col sm:flex-row gap-3 justify-center mb-14">
                    <Link
                        href="/playground"
                        className="px-7 py-3 rounded-full font-semibold text-sm bg-gradient-to-r from-indigo-500 to-purple-500 text-white shadow-md shadow-purple-500/15 hover:shadow-purple-500/25 transition-shadow"
                    >
                        🎮 Start Playing
                    </Link>
                    <Link
                        href="/algorithms"
                        className="px-7 py-3 rounded-full font-semibold text-sm border border-border bg-card hover:bg-accent transition-colors"
                    >
                        🧩 Explore Algorithms
                    </Link>
                </div>

                <div className="flex flex-wrap justify-center gap-6">
                    {features.map((f) => (
                        <div key={f.label} className="flex items-center gap-2 text-sm text-muted-foreground">
                            <span className="text-lg">{f.icon}</span>
                            {f.label}
                        </div>
                    ))}
                </div>
            </div>
        </section>
    );
}
