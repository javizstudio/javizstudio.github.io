// Original farm pictures drawn with plain SVG shapes. Each piece takes a position and draws itself around it.

export function Barn({ x, y, open }: { x: number; y: number; open: boolean }) {
    return (
        <g transform={`translate(${x} ${y})`}>
            <rect x={0} y={20} width={110} height={70} fill="#b91c1c" stroke="#7f1d1d" strokeWidth={2} />
            <polygon points="-8,22 55,-14 118,22" fill="#7c2d12" stroke="#431407" strokeWidth={2} />
            <polygon points="20,20 55,-2 90,20" fill="#991b1b" />
            <rect x={34} y={42} width={42} height={48} fill={open ? "#451a03" : "#fef3c7"} stroke="#fef3c7" strokeWidth={3} />
            <path d="M34 42 L76 90 M76 42 L34 90" stroke="#fef3c7" strokeWidth={3} opacity={open ? 0 : 1} />
            <rect x={48} y={26} width={14} height={10} fill="#fde68a" stroke="#fef3c7" strokeWidth={2} />
        </g>
    );
}

export function Stall({ x, y, busy }: { x: number; y: number; busy: boolean }) {
    return (
        <g transform={`translate(${x} ${y})`}>
            <rect x={4} y={30} width={6} height={50} fill="#78350f" />
            <rect x={90} y={30} width={6} height={50} fill="#78350f" />
            <rect x={4} y={58} width={92} height={10} fill="#a16207" />
            {[0, 1, 2, 3, 4].map((i) => (
                <rect key={i} x={i * 20} y={14} width={20} height={20} fill={i % 2 ? "#fef3c7" : "#16a34a"} stroke="#14532d" strokeWidth={1} />
            ))}
            <circle cx={30} cy={54} r={5} fill="#dc2626" />
            <circle cx={42} cy={55} r={5} fill="#f59e0b" />
            <circle cx={54} cy={54} r={5} fill="#dc2626" />
            {busy && <rect x={66} y={50} width={14} height={8} fill="#fde68a" stroke="#92400e" />}
        </g>
    );
}

export function Cow({ x, y, graze }: { x: number; y: number; graze: boolean }) {
    return (
        <g transform={`translate(${x} ${y})`}>
            <rect x={-14} y={8} width={5} height={14} fill="#334155" />
            <rect x={8} y={8} width={5} height={14} fill="#334155" />
            <ellipse cx={0} cy={0} rx={19} ry={11} fill="#f8fafc" stroke="#334155" strokeWidth={1.5} />
            <ellipse cx={-6} cy={-3} rx={6} ry={4} fill="#1e293b" />
            <ellipse cx={7} cy={3} rx={5} ry={3} fill="#1e293b" />
            <g transform={graze ? "translate(22 8) rotate(40)" : "translate(22 -6)"}>
                <ellipse cx={0} cy={0} rx={9} ry={7} fill="#f8fafc" stroke="#334155" strokeWidth={1.5} />
                <ellipse cx={4} cy={2} rx={4} ry={3} fill="#fbcfe8" />
                <circle cx={-1} cy={-2} r={1.2} fill="#0f172a" />
                <path d="M-5 -6 l-3 -4 M3 -6 l3 -4" stroke="#334155" strokeWidth={1.5} />
            </g>
            <path d="M-19 -2 q-8 4 -6 14" stroke="#334155" strokeWidth={1.5} fill="none" />
        </g>
    );
}

export function Hen({ x, y, peck }: { x: number; y: number; peck: boolean }) {
    return (
        <g transform={`translate(${x} ${y})`}>
            <ellipse cx={0} cy={0} rx={8} ry={6} fill="#fef3c7" stroke="#92400e" strokeWidth={1.2} />
            <g transform={peck ? "translate(7 2) rotate(30)" : "translate(7 -3)"}>
                <circle cx={0} cy={0} r={4} fill="#fef3c7" stroke="#92400e" strokeWidth={1.2} />
                <polygon points="3,0 7,1 3,2" fill="#f59e0b" />
                <circle cx={1} cy={-1} r={0.9} fill="#0f172a" />
                <path d="M-1 -4 q1 -3 3 -1" stroke="#dc2626" strokeWidth={1.6} fill="none" />
            </g>
            <path d="M-8 -1 q-5 -3 -4 -8 q4 1 5 6" fill="#fcd34d" stroke="#92400e" strokeWidth={1} />
            <path d="M-2 6 v4 M2 6 v4" stroke="#f59e0b" strokeWidth={1.4} />
        </g>
    );
}

export function Tractor({ x, y, spin }: { x: number; y: number; spin: number }) {
    const spokes = (cx: number, cy: number, r: number) => [0, 1, 2].map((i) => {
        const a = spin + (i * Math.PI) / 3;
        return <line key={i} x1={cx - Math.cos(a) * r} y1={cy - Math.sin(a) * r} x2={cx + Math.cos(a) * r} y2={cy + Math.sin(a) * r} stroke="#fde68a" strokeWidth={1.5} />;
    });
    return (
        <g transform={`translate(${x} ${y})`}>
            <rect x={-6} y={-30} width={4} height={14} fill="#1f2937" />
            <rect x={6} y={-16} width={32} height={14} rx={3} fill="#15803d" stroke="#14532d" strokeWidth={1.5} />
            <rect x={-14} y={-26} width={20} height={20} rx={3} fill="#bbf7d0" stroke="#14532d" strokeWidth={1.5} />
            <rect x={-12} y={-24} width={16} height={9} fill="#e0f2fe" />
            <rect x={-18} y={-8} width={58} height={6} fill="#166534" />
            <circle cx={-8} cy={0} r={13} fill="#1f2937" />
            <circle cx={-8} cy={0} r={6} fill="#b45309" />
            {spokes(-8, 0, 6)}
            <circle cx={30} cy={4} r={8} fill="#1f2937" />
            <circle cx={30} cy={4} r={3.5} fill="#b45309" />
            {spokes(30, 4, 3.5)}
        </g>
    );
}

export function Truck({ x, y, spin }: { x: number; y: number; spin: number }) {
    return (
        <g transform={`translate(${x} ${y})`}>
            <rect x={-30} y={-24} width={38} height={22} rx={2} fill="#f8fafc" stroke="#475569" strokeWidth={1.5} />
            <rect x={8} y={-18} width={16} height={16} rx={2} fill="#2563eb" stroke="#1e3a8a" strokeWidth={1.5} />
            <rect x={13} y={-15} width={8} height={6} fill="#e0f2fe" />
            {[-18, 14].map((cx) => (
                <g key={cx}>
                    <circle cx={cx} cy={0} r={6} fill="#1f2937" />
                    <line x1={cx - Math.cos(spin) * 4} y1={-Math.sin(spin) * 4} x2={cx + Math.cos(spin) * 4} y2={Math.sin(spin) * 4} stroke="#cbd5e1" strokeWidth={1.5} />
                </g>
            ))}
            <path d="M-26 -14 h28" stroke="#16a34a" strokeWidth={3} />
        </g>
    );
}

export function Worker({ x, y, color, working, t }: { x: number; y: number; color: string; working: boolean; t: number }) {
    const bob = working ? Math.sin(t * 14) * 1.6 : 0;
    return (
        <g transform={`translate(${x} ${y + bob})`}>
            <ellipse cx={0} cy={12 - bob} rx={8} ry={2.5} fill="#000" opacity={0.15} />
            <rect x={-5} y={-4} width={10} height={14} rx={3} fill={color} stroke="#1e293b" strokeWidth={1.2} />
            <circle cx={0} cy={-10} r={6} fill="#fcd9b6" stroke="#1e293b" strokeWidth={1.2} />
            <path d="M-8 -12 h16 M-5 -12 q5 -9 10 0" fill="#f59e0b" stroke="#92400e" strokeWidth={1.4} />
            <path d={working ? "M5 -1 l8 -3" : "M5 0 l3 6"} stroke="#1e293b" strokeWidth={2} />
        </g>
    );
}

/** One crop plant. `grow` goes from 0 (seed) to 1 (ripe). */
export function Plant({ x, y, grow }: { x: number; y: number; grow: number }) {
    const h = 3 + grow * 17;
    const green = grow < 0.5 ? "#86efac" : "#16a34a";
    return (
        <g transform={`translate(${x} ${y})`}>
            <ellipse cx={0} cy={1} rx={5} ry={2} fill="#78350f" opacity={0.6} />
            <path d={`M0 0 L0 ${-h}`} stroke="#166534" strokeWidth={1.6} />
            <ellipse cx={-3.5} cy={-h * 0.55} rx={3.5} ry={1.8} fill={green} transform={`rotate(-30 ${-3.5} ${-h * 0.55})`} />
            <ellipse cx={3.5} cy={-h * 0.75} rx={3.5} ry={1.8} fill={green} transform={`rotate(30 ${3.5} ${-h * 0.75})`} />
            {grow > 0.8 && <circle cx={0} cy={-h - 1} r={3} fill="#ef4444" stroke="#991b1b" strokeWidth={0.8} />}
        </g>
    );
}

export function Sun({ x, y }: { x: number; y: number }) {
    return (
        <g transform={`translate(${x} ${y})`}>
            <circle r={16} fill="#fde047" stroke="#f59e0b" strokeWidth={2} />
            {Array.from({ length: 8 }, (_, i) => (
                <line key={i} x1={Math.cos((i * Math.PI) / 4) * 20} y1={Math.sin((i * Math.PI) / 4) * 20} x2={Math.cos((i * Math.PI) / 4) * 27} y2={Math.sin((i * Math.PI) / 4) * 27} stroke="#f59e0b" strokeWidth={2.5} strokeLinecap="round" />
            ))}
        </g>
    );
}

export function Cloud({ x, y, dark }: { x: number; y: number; dark: boolean }) {
    const c = dark ? "#64748b" : "#ffffff";
    return (
        <g transform={`translate(${x} ${y})`} fill={c} opacity={0.95}>
            <ellipse cx={0} cy={0} rx={22} ry={9} />
            <ellipse cx={-10} cy={-6} rx={11} ry={9} />
            <ellipse cx={8} cy={-8} rx={13} ry={10} />
        </g>
    );
}

export function Fence({ x, y, n }: { x: number; y: number; n: number }) {
    return (
        <g transform={`translate(${x} ${y})`} stroke="#92400e" strokeWidth={2.5}>
            <path d={`M0 -8 H${n * 14}`} />
            <path d={`M0 -2 H${n * 14}`} />
            {Array.from({ length: n + 1 }, (_, i) => (
                <path key={i} d={`M${i * 14} -12 V4`} />
            ))}
        </g>
    );
}
