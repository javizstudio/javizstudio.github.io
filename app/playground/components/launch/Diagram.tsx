"use client";

/** The whole system on one picture. Shown in the Map tab and at the top of the cheat sheet. */
export function Diagram() {
    const box = (x: number, y: number, w: number, h: number, fill: string, title: string, sub: string) => (
        <g>
            <rect x={x} y={y} width={w} height={h} rx={14} fill={fill} stroke="#1e293b" strokeWidth={2} />
            <text x={x + w / 2} y={y + h / 2 - 4} textAnchor="middle" fontSize={14} fontWeight={700} fill="#0f172a">
                {title}
            </text>
            <text x={x + w / 2} y={y + h / 2 + 15} textAnchor="middle" fontSize={11} fill="#1e293b">
                {sub}
            </text>
        </g>
    );
    const arrow = (d: string, label: string, lx: number, ly: number, color = "#334155", dashed = false) => (
        <g>
            <path d={d} fill="none" stroke={color} strokeWidth={2.2} markerEnd="url(#launch-arrow)" strokeDasharray={dashed ? "6 4" : undefined} />
            <text x={lx} y={ly} fontSize={10.5} fontWeight={600} fill={color} textAnchor="middle">
                {label}
            </text>
        </g>
    );
    return (
        <svg viewBox="0 0 800 340" role="img" aria-label="Browser loads the site from Cloudflare Pages and talks to Supabase. Lemon Squeezy sends signed webhooks to a Cloudflare Worker, which writes to Supabase." className="w-full">
            <defs>
                <marker id="launch-arrow" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse">
                    <path d="M 0 0 L 10 5 L 0 10 z" fill="#475569" />
                </marker>
            </defs>
            <rect x={0} y={0} width={800} height={340} rx={16} fill="#f8fafc" />
            {box(20, 20, 170, 70, "#e0f2fe", "Player's browser", "your static site runs here")}
            {box(305, 20, 170, 70, "#fed7aa", "Cloudflare Pages", "serves the out/ folder")}
            {box(590, 20, 170, 70, "#bbf7d0", "Supabase", "Auth + Postgres + RLS")}
            {box(20, 235, 170, 70, "#fef08a", "Lemon Squeezy", "checkout + signed webhooks")}
            {box(305, 235, 170, 70, "#fed7aa", "Cloudflare Worker", "checks the signature")}
            {arrow("M 190 55 L 303 55", "loads the site", 247, 45)}
            {arrow("M 150 92 C 220 190 520 190 620 94", "sign in, save progress, read paid levels", 385, 190, "#047857")}
            <text x={385} y={204} fontSize={10.5} textAnchor="middle" fill="#047857">
                (publishable key, RLS decides)
            </text>
            {arrow("M 60 92 L 60 233", "", 0, 0, "#a16207")}
            <text x={72} y={165} fontSize={10.5} fontWeight={600} fill="#a16207">
                checkout link + user_id
            </text>
            {arrow("M 190 270 L 303 270", "signed webhook", 247, 260, "#a16207")}
            {arrow("M 475 270 C 600 270 640 200 640 92", "", 0, 0, "#b91c1c")}
            <text x={656} y={205} fontSize={10.5} fontWeight={600} fill="#b91c1c">
                writes entitlements
            </text>
            <text x={656} y={219} fontSize={10.5} fill="#b91c1c">
                (secret key, server only)
            </text>
            <text x={400} y={330} fontSize={12} textAnchor="middle" fill="#475569">
                Paid access = a verified webhook wrote a row + a database policy checks it.
            </text>
        </svg>
    );
}
