"use client";

/** A small system diagram for the STRIDE mission: browser, web app and database, with the trust boundary. */
export type DiagramPart = "browser" | "flow1" | "app" | "flow2" | "db";

const ON = "#f59e0b";
const OFF = "#64748b";

export function ThreatDiagram({ active }: { active?: string }) {
    const c = (p: DiagramPart) => (active === p ? ON : OFF);
    const w = (p: DiagramPart) => (active === p ? 4 : 2);
    return (
        <svg viewBox="0 0 640 250" role="img" aria-label="Diagram: a browser sends requests to a web app, which queries a database. A dashed line marks the trust boundary between the internet and your servers." className="h-auto w-full rounded-2xl border-2 border-border bg-card">
            <defs>
                <marker id="sec-arrow" markerWidth="10" markerHeight="10" refX="8" refY="5" orient="auto" markerUnits="userSpaceOnUse">
                    <path d="M0,0 L10,5 L0,10 z" fill="#64748b" />
                </marker>
                <marker id="sec-arrow-on" markerWidth="10" markerHeight="10" refX="8" refY="5" orient="auto" markerUnits="userSpaceOnUse">
                    <path d="M0,0 L10,5 L0,10 z" fill={ON} />
                </marker>
            </defs>
            <rect x="10" y="10" width="190" height="215" rx="14" fill="#f1f5f9" />
            <text x="105" y="34" textAnchor="middle" fontSize="14" fontWeight="700" fill="#475569">
                The internet
            </text>
            <rect x="225" y="10" width="405" height="215" rx="14" fill="#ecfdf5" />
            <text x="427" y="34" textAnchor="middle" fontSize="14" fontWeight="700" fill="#047857">
                Your servers
            </text>
            <line x1="212" y1="10" x2="212" y2="228" stroke="#dc2626" strokeWidth="3" strokeDasharray="8 6" />
            <text x="212" y="242" textAnchor="middle" fontSize="11" fontWeight="700" fill="#dc2626">
                trust boundary
            </text>

            <rect x="35" y="85" width="140" height="80" rx="12" fill="#fff" stroke={c("browser")} strokeWidth={w("browser")} />
            <text x="105" y="120" textAnchor="middle" fontSize="16" fontWeight="700" fill="#0f172a">
                Browser
            </text>
            <text x="105" y="142" textAnchor="middle" fontSize="12" fill="#475569">
                (the user)
            </text>

            <rect x="285" y="85" width="140" height="80" rx="12" fill="#fff" stroke={c("app")} strokeWidth={w("app")} />
            <text x="355" y="120" textAnchor="middle" fontSize="16" fontWeight="700" fill="#0f172a">
                Web app
            </text>
            <text x="355" y="142" textAnchor="middle" fontSize="12" fill="#475569">
                (login, orders)
            </text>

            <rect x="485" y="85" width="125" height="80" rx="12" fill="#fff" stroke={c("db")} strokeWidth={w("db")} />
            <text x="547" y="120" textAnchor="middle" fontSize="16" fontWeight="700" fill="#0f172a">
                Database
            </text>
            <text x="547" y="142" textAnchor="middle" fontSize="12" fill="#475569">
                (customers)
            </text>

            <line x1="177" y1="125" x2="282" y2="125" stroke={c("flow1")} strokeWidth={w("flow1")} markerEnd={active === "flow1" ? "url(#sec-arrow-on)" : "url(#sec-arrow)"} />
            <text x="250" y="112" textAnchor="middle" fontSize="11" fill="#475569">
                requests
            </text>
            <line x1="427" y1="125" x2="482" y2="125" stroke={c("flow2")} strokeWidth={w("flow2")} markerEnd={active === "flow2" ? "url(#sec-arrow-on)" : "url(#sec-arrow)"} />
            <text x="455" y="114" textAnchor="middle" fontSize="11" fill="#475569">
                queries
            </text>
        </svg>
    );
}
