"use client";

export type BeeMood = "idle" | "talk" | "happy" | "oops";

/** The bee, a hive and some flowers. The bee's mouth and eyes follow the mood. */
export default function BeeScene({ mood, className = "w-full" }: { mood: BeeMood; className?: string }) {
    const label = { idle: "A friendly bee waits", talk: "The bee is talking", happy: "The bee is happy", oops: "The bee says try again" }[mood];
    return (
        <svg viewBox="0 0 360 170" className={className} role="img" aria-label={label}>
            <defs>
                <clipPath id="bee-frame">
                    <rect width="360" height="170" rx="22" />
                </clipPath>
                <clipPath id="bee-body">
                    <ellipse cx="180" cy="92" rx="46" ry="32" />
                </clipPath>
            </defs>
            <g clipPath="url(#bee-frame)">
            <rect width="360" height="170" fill="#bae6fd" />
            <circle cx="40" cy="36" r="20" fill="#fde047" />
            <ellipse cx="290" cy="30" rx="30" ry="11" fill="#ffffff" opacity="0.85" />
            <ellipse cx="312" cy="38" rx="22" ry="9" fill="#ffffff" opacity="0.85" />
            <path d="M0 140 Q90 105 180 135 T360 125 V170 H0 Z" fill="#86efac" />
            <path d="M0 156 Q120 130 240 152 T360 146 V170 H0 Z" fill="#4ade80" />
            </g>
            {/* the hive */}
            <g>
                <line x1="300" y1="0" x2="300" y2="40" stroke="#78350f" strokeWidth="3" />
                <ellipse cx="300" cy="82" rx="36" ry="44" fill="#f59e0b" stroke="#b45309" strokeWidth="3" />
                <path d="M266 66 Q300 80 334 66" fill="none" stroke="#b45309" strokeWidth="3" />
                <path d="M264 90 Q300 106 336 90" fill="none" stroke="#b45309" strokeWidth="3" />
                <path d="M270 114 Q300 128 330 114" fill="none" stroke="#b45309" strokeWidth="3" />
                <ellipse cx="300" cy="96" rx="9" ry="12" fill="#451a03" />
            </g>
            {/* flowers */}
            {[
                [40, 140, "#f472b6"],
                [78, 150, "#fb923c"],
                [118, 144, "#a78bfa"],
            ].map(([x, y, c]) => (
                <g key={String(x)}>
                    <line x1={x as number} y1={(y as number) + 4} x2={x as number} y2={(y as number) + 22} stroke="#15803d" strokeWidth="3" />
                    {[0, 72, 144, 216, 288].map((a) => (
                        <circle key={a} cx={(x as number) + 7 * Math.cos((a * Math.PI) / 180)} cy={(y as number) + 7 * Math.sin((a * Math.PI) / 180)} r="5" fill={c as string} />
                    ))}
                    <circle cx={x as number} cy={y as number} r="4" fill="#fde047" />
                </g>
            ))}
            {/* the bee */}
            <g transform={mood === "happy" ? "translate(0 -6)" : undefined}>
                <ellipse cx="170" cy="52" rx="16" ry="26" fill="#ffffff" opacity="0.85" stroke="#7dd3fc" strokeWidth="2" transform="rotate(-25 170 70)" />
                <ellipse cx="200" cy="52" rx="16" ry="26" fill="#ffffff" opacity="0.85" stroke="#7dd3fc" strokeWidth="2" transform="rotate(25 200 70)" />
                <path d="M226 92 l16 -5 l0 10 z" fill="#451a03" />
                <ellipse cx="180" cy="92" rx="46" ry="32" fill="#fbbf24" />
                <g clipPath="url(#bee-body)">
                    <rect x="192" y="55" width="12" height="75" fill="#1c1917" />
                    <rect x="212" y="55" width="12" height="75" fill="#1c1917" />
                    <rect x="232" y="55" width="12" height="75" fill="#1c1917" />
                </g>
                <ellipse cx="180" cy="92" rx="46" ry="32" fill="none" stroke="#b45309" strokeWidth="3" />
                {/* antennae */}
                <path d="M152 64 Q146 46 134 42" fill="none" stroke="#451a03" strokeWidth="3" strokeLinecap="round" />
                <path d="M168 62 Q168 44 160 36" fill="none" stroke="#451a03" strokeWidth="3" strokeLinecap="round" />
                <circle cx="134" cy="42" r="4" fill="#451a03" />
                <circle cx="160" cy="36" r="4" fill="#451a03" />
                {/* face */}
                <circle cx="158" cy="86" r="8" fill="#ffffff" />
                <circle cx="176" cy="86" r="8" fill="#ffffff" />
                <circle cx={mood === "oops" ? 156 : 160} cy={mood === "oops" ? 88 : 87} r="4" fill="#1c1917" />
                <circle cx={mood === "oops" ? 174 : 178} cy={mood === "oops" ? 88 : 87} r="4" fill="#1c1917" />
                <circle cx="148" cy="100" r="5" fill="#fb7185" opacity="0.6" />
                <circle cx="186" cy="100" r="5" fill="#fb7185" opacity="0.6" />
                {mood === "idle" && <path d="M158 104 Q167 112 176 104" fill="none" stroke="#451a03" strokeWidth="3" strokeLinecap="round" />}
                {mood === "talk" && <ellipse cx="167" cy="107" rx="7" ry="6" fill="#7f1d1d" />}
                {mood === "happy" && <path d="M154 102 Q167 120 180 102 Z" fill="#7f1d1d" stroke="#451a03" strokeWidth="2" strokeLinejoin="round" />}
                {mood === "oops" && <path d="M158 110 Q167 102 176 110" fill="none" stroke="#451a03" strokeWidth="3" strokeLinecap="round" />}
            </g>
            {mood === "talk" && (
                <g fill="none" stroke="#0369a1" strokeWidth="3" strokeLinecap="round">
                    <path d="M118 80 Q111 92 118 104" />
                    <path d="M106 72 Q95 92 106 112" />
                </g>
            )}
            {mood === "happy" && (
                <g fill="#fde047" stroke="#ca8a04" strokeWidth="1.5">
                    <path d="M120 40 l4 9 l9 4 l-9 4 l-4 9 l-4 -9 l-9 -4 l9 -4 z" />
                    <path d="M236 36 l3 7 l7 3 l-7 3 l-3 7 l-3 -7 l-7 -3 l7 -3 z" />
                </g>
            )}
            {mood === "oops" && <path d="M128 70 q-5 9 0 13 q5 -4 0 -13 z" fill="#38bdf8" />}
        </svg>
    );
}
