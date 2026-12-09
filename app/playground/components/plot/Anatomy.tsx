/** The parts of a matplotlib figure, as a simple drawing. Pure SVG, no state. */
export function Anatomy() {
    const label = (x: number, y: number, text: string, anchor: "start" | "middle" | "end" = "start") => (
        <text x={x} y={y} textAnchor={anchor} fontSize="11" fontWeight="700" fill="#fde68a">
            {text}
        </text>
    );
    const arrow = (x1: number, y1: number, x2: number, y2: number) => <line x1={x1} y1={y1} x2={x2} y2={y2} stroke="#fde68a" strokeWidth="1.2" markerEnd="url(#plot-anatomy-arrow)" />;
    return (
        <svg viewBox="0 0 440 280" role="img" aria-label="A figure with its parts named: Figure, Axes, title, x label, y label, tick labels, legend, line, grid" className="w-full rounded-xl border border-[#334155] bg-[#0b1220]">
            <defs>
                <marker id="plot-anatomy-arrow" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse">
                    <path d="M0 0 L10 5 L0 10 z" fill="#fde68a" />
                </marker>
            </defs>
            {/* the Figure */}
            <rect x="8" y="8" width="300" height="264" rx="6" fill="#f8fafc" stroke="#94a3b8" strokeWidth="2" />
            {/* the Axes */}
            <rect x="58" y="44" width="236" height="170" fill="#ffffff" stroke="#0f172a" strokeWidth="1.5" />
            {/* grid */}
            {[0, 1, 2, 3].map((i) => (
                <line key={"h" + i} x1="58" x2="294" y1={78 + i * 40} y2={78 + i * 40} stroke="#cbd5e1" strokeWidth="0.8" />
            ))}
            {[0, 1, 2, 3].map((i) => (
                <line key={"v" + i} y1="44" y2="214" x1={105 + i * 47} x2={105 + i * 47} stroke="#cbd5e1" strokeWidth="0.8" />
            ))}
            {/* two lines */}
            <polyline points="70,190 120,150 170,160 220,102 280,70" fill="none" stroke="#1f77b4" strokeWidth="2.5" />
            <polyline points="70,170 120,185 170,130 220,140 280,112" fill="none" stroke="#ff7f0e" strokeWidth="2.5" strokeDasharray="6 4" />
            {/* ticks and tick labels */}
            {[0, 1, 2, 3, 4].map((i) => (
                <g key={"t" + i}>
                    <line x1={70 + i * 52.5} x2={70 + i * 52.5} y1="214" y2="219" stroke="#0f172a" />
                    <text x={70 + i * 52.5} y="232" textAnchor="middle" fontSize="10" fill="#0f172a">
                        {i * 2}
                    </text>
                </g>
            ))}
            {[0, 1, 2, 3].map((i) => (
                <g key={"y" + i}>
                    <line x1="53" x2="58" y1={198 - i * 40} y2={198 - i * 40} stroke="#0f172a" />
                    <text x="50" y={202 - i * 40} textAnchor="end" fontSize="10" fill="#0f172a">
                        {i * 5}
                    </text>
                </g>
            ))}
            {/* title and labels */}
            <text x="176" y="32" textAnchor="middle" fontSize="14" fontWeight="700" fill="#0f172a">
                Title
            </text>
            <text x="176" y="256" textAnchor="middle" fontSize="12" fill="#0f172a">
                x label
            </text>
            <text x="20" y="130" textAnchor="middle" fontSize="12" fill="#0f172a" transform="rotate(-90 20 130)">
                y label
            </text>
            {/* legend */}
            <rect x="72" y="50" width="70" height="34" rx="3" fill="#ffffff" stroke="#94a3b8" />
            <line x1="78" x2="96" y1="60" y2="60" stroke="#1f77b4" strokeWidth="2.5" />
            <text x="101" y="64" fontSize="10" fill="#0f172a">
                Sales
            </text>
            <line x1="78" x2="96" y1="74" y2="74" stroke="#ff7f0e" strokeWidth="2.5" strokeDasharray="5 3" />
            <text x="101" y="78" fontSize="10" fill="#0f172a">
                Costs
            </text>
            {/* the names */}
            {label(318, 24, "Figure: the whole page")}
            {arrow(316, 28, 296, 50)}
            {label(318, 74, "Axes: one plot")}
            {arrow(316, 78, 296, 96)}
            {label(318, 144, "Line: ax.plot()")}
            {arrow(316, 148, 274, 76)}
            {label(318, 184, "Grid: ax.grid()")}
            {arrow(316, 188, 242, 158)}
            {label(318, 104, "Legend: ax.legend()")}
            {arrow(316, 100, 146, 60)}
            {label(318, 244, "Ticks and tick labels")}
            {arrow(316, 248, 200, 228)}
            {label(318, 268, "Title, x label, y label")}
        </svg>
    );
}
