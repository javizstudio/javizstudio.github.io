"use client";

import { useEffect, useRef } from "react";
import type { Device, Frame, Net, Step } from "../../packet-quest/net";
import type { useTrace } from "./useTrace";

const W = 1000;
const H = 560;
const NODE_W = 94;

export const frameColor = (f: Frame | undefined) => (!f ? "#94a3b8" : f.arp ? "#fb923c" : f.ip?.payload.kind === "tcp" ? "#4ade80" : f.ip?.payload.kind === "udp" ? "#22d3ee" : "#f472b6");

const pos = (d: Device) => ({ x: d.x * 10, y: d.y * 5.6 });

function links(net: Net): [string, string][] {
    const out: [string, string][] = [];
    for (const id of net.order)
        for (const i of net.devices[id].ifaces) if (i.peer && id < i.peer.dev) out.push([id, i.peer.dev]);
    return out;
}

export type TraceApi = ReturnType<typeof useTrace>;

/** The network map: devices, cables, and the packet that is travelling right now. */
export function NetMap({ layout, addrs, trace, selected, onDevice, focus }: { layout: Net; addrs: Record<string, string[]>; trace: TraceApi; selected: string | null; onDevice: (id: string) => void; focus?: string[] }) {
    const { steps, pos: p, t } = trace;
    const cur: Step | undefined = steps[p];
    const from = cur?.kind === "hop" ? layout.devices[cur.at] : undefined;
    const to = cur?.kind === "hop" && cur.to ? layout.devices[cur.to] : undefined;
    const color = frameColor(cur?.frame);
    const dot = from && to ? { x: pos(from).x + (pos(to).x - pos(from).x) * Math.min(1, t), y: pos(from).y + (pos(to).y - pos(from).y) * Math.min(1, t) } : null;
    const at = cur && cur.kind !== "hop" ? layout.devices[cur.at] : undefined;
    const dropMid = cur?.kind === "drop" && cur.to && at ? { x: (pos(at).x + pos(layout.devices[cur.to]).x) / 2, y: (pos(at).y + pos(layout.devices[cur.to]).y) / 2 } : null;
    const hot = new Set<string>();
    if (cur) {
        hot.add(cur.at);
        if (cur.to && cur.kind === "hop") hot.add(cur.to);
    }
    return (
        <svg viewBox={`0 0 ${W} ${H}`} className="w-full rounded-2xl bg-[#0b1220]" role="img" aria-label="Network map: three home devices, a switch, a home router, the internet, a DNS server and a web server">
            <rect x={20} y={20} width={490} height={520} rx={22} fill="#0f172a" stroke="#334155" strokeWidth={2} strokeDasharray="8 6" />
            <text x={36} y={46} fill="#94a3b8" fontSize={15} fontWeight={700}>
                🏠 Home network 192.168.1.0/24 (private)
            </text>
            <ellipse cx={650} cy={218} rx={130} ry={158} fill="#172554" fillOpacity={0.55} stroke="#3b82f6" strokeOpacity={0.5} strokeWidth={2} />
            <text x={650} y={78} textAnchor="middle" fill="#93c5fd" fontSize={15} fontWeight={700}>
                🌍 The internet
            </text>
            <rect x={785} y={20} width={205} height={520} rx={22} fill="#0f172a" stroke="#334155" strokeWidth={2} strokeDasharray="8 6" />
            <text x={800} y={46} fill="#94a3b8" fontSize={15} fontWeight={700}>
                🏢 Servers
            </text>

            {links(layout).map(([a, b]) => {
                const A = pos(layout.devices[a]);
                const B = pos(layout.devices[b]);
                const live = cur?.kind === "hop" && ((cur.at === a && cur.to === b) || (cur.at === b && cur.to === a));
                return <line key={a + b} x1={A.x} y1={A.y} x2={B.x} y2={B.y} stroke={live ? color : "#475569"} strokeWidth={live ? 5 : 3} strokeLinecap="round" />;
            })}

            {layout.order.map((id) => {
                const d = layout.devices[id];
                const c = pos(d);
                const lines = addrs[id] ?? [];
                const h = 50 + lines.length * 13;
                const isHot = hot.has(id) || cur?.at === id;
                const isFocus = focus?.includes(id);
                return (
                    <g
                        key={id}
                        transform={`translate(${c.x - NODE_W / 2} ${c.y - h / 2})`}
                        onClick={() => onDevice(id)}
                        onKeyDown={(e) => (e.key === "Enter" || e.key === " ") && onDevice(id)}
                        tabIndex={0}
                        role="button"
                        aria-label={`${d.label}. Press to see its tables.`}
                        style={{ cursor: "pointer" }}
                    >
                        <rect width={NODE_W} height={h} rx={14} fill={selected === id ? "#1e3a8a" : "#1e293b"} stroke={isHot ? color : isFocus ? "#fde68a" : selected === id ? "#60a5fa" : "#475569"} strokeWidth={isHot || isFocus ? 4 : 2} />
                        <text x={NODE_W / 2} y={24} textAnchor="middle" fontSize={22}>
                            {d.icon}
                        </text>
                        <text x={NODE_W / 2} y={39} textAnchor="middle" fill="#f1f5f9" fontSize={12} fontWeight={700}>
                            {d.label}
                        </text>
                        {lines.map((l, i) => (
                            <text key={i} x={NODE_W / 2} y={53 + i * 13} textAnchor="middle" fill="#94a3b8" fontSize={10.5} fontFamily="monospace">
                                {l}
                            </text>
                        ))}
                    </g>
                );
            })}

            {cur?.kind === "note" && at && <circle cx={pos(at).x} cy={pos(at).y} r={58} fill="none" stroke="#fde68a" strokeWidth={3} strokeDasharray="6 5" opacity={0.9} />}
            {cur?.kind === "drop" && (
                <text x={(dropMid ?? pos(at!)).x} y={(dropMid ?? pos(at!)).y + 12} textAnchor="middle" fontSize={34} fill="#f87171">
                    ✖
                </text>
            )}
            {dot && (
                <g>
                    <circle cx={dot.x} cy={dot.y} r={15} fill={color} opacity={0.3} />
                    <rect x={dot.x - 10} y={dot.y - 7} width={20} height={14} rx={3} fill={color} stroke="#0b1220" strokeWidth={2} />
                    <path d={`M${dot.x - 10} ${dot.y - 7} L${dot.x} ${dot.y + 1} L${dot.x + 10} ${dot.y - 7}`} fill="none" stroke="#0b1220" strokeWidth={1.5} />
                </g>
            )}
        </svg>
    );
}

/** Play, pause, step and speed. */
export function TraceControls({ trace }: { trace: TraceApi }) {
    const { steps, pos, playing, speed } = trace;
    const has = steps.length > 0;
    const btn = "min-h-10 min-w-10 rounded-full border-2 border-border bg-card px-3 text-sm font-semibold hover:bg-accent disabled:opacity-40";
    return (
        <div className="flex flex-wrap items-center gap-2" role="group" aria-label="Packet playback">
            <button type="button" className={btn} disabled={!has} onClick={() => trace.step(-1)} aria-label="Previous step">
                ◀
            </button>
            <button type="button" className={`${btn} !bg-primary !text-primary-foreground`} disabled={!has} onClick={trace.toggle} aria-label={playing ? "Pause" : "Play"}>
                {playing ? "⏸ Pause" : "▶ Play"}
            </button>
            <button type="button" className={btn} disabled={!has} onClick={() => trace.step(1)} aria-label="Next step">
                ▶|
            </button>
            <button type="button" className={btn} disabled={!has} onClick={trace.skip} aria-label="Skip to the end">
                ⏭
            </button>
            <label className="flex items-center gap-1 text-sm font-semibold">
                Speed
                <select value={speed} onChange={(e) => trace.setSpeed(Number(e.target.value))} className="rounded-full border-2 border-border bg-card px-2 py-1">
                    <option value={0.5}>slow</option>
                    <option value={1}>normal</option>
                    <option value={2.5}>fast</option>
                    <option value={6}>very fast</option>
                </select>
            </label>
            <span className="text-sm text-muted-foreground">{has ? `step ${pos + 1} of ${steps.length}` : "nothing is travelling yet"}</span>
        </div>
    );
}

const ICON: Record<Step["kind"], string> = { hop: "➜", note: "📝", drop: "✖" };

/** Every step as a list. Click one to jump there and open its packet. */
export function StepList({ trace, layout }: { trace: TraceApi; layout: Net }) {
    const box = useRef<HTMLOListElement>(null);
    const { steps, pos } = trace;
    useEffect(() => {
        const box_ = box.current;
        const el = box_?.children[pos] as HTMLElement | undefined;
        if (!box_ || !el) return;
        if (el.offsetTop < box_.scrollTop || el.offsetTop + el.offsetHeight > box_.scrollTop + box_.clientHeight) box_.scrollTop = el.offsetTop - box_.clientHeight / 2;
    }, [pos]);
    if (!steps.length) return <p className="text-sm text-muted-foreground">Run a command in the terminal. Every packet step will be listed here.</p>;
    return (
        <ol ref={box} className="relative max-h-56 space-y-0.5 overflow-y-auto rounded-xl bg-[#0f172a] p-2 text-[12.5px] text-[#e2e8f0]" aria-label="Packet steps">
            {steps.map((s, i) => (
                <li key={s.n}>
                    <button type="button" onClick={() => trace.seek(i)} aria-current={i === pos ? "step" : undefined} className={`flex w-full items-start gap-2 rounded-lg px-2 py-1 text-left ${i === pos ? "bg-[#1e3a8a]" : "hover:bg-[#1e293b]"}`}>
                        <span style={{ color: s.kind === "drop" ? "#f87171" : s.kind === "note" ? "#fde68a" : frameColor(s.frame) }}>{ICON[s.kind]}</span>
                        <span>
                            {s.kind === "hop" ? <b>{layout.devices[s.at].label} → {layout.devices[s.to!].label}: </b> : <b>{layout.devices[s.at].label}: </b>}
                            {s.text}
                        </span>
                    </button>
                </li>
            ))}
        </ol>
    );
}

/** What a device knows: its MAC table, ARP cache, routes and NAT table. */
export function DeviceInfo({ d }: { d: Device }) {
    const row = "font-mono text-[12px]";
    return (
        <div className="space-y-2 rounded-xl bg-[#0f172a] p-3 text-[13px] text-[#e2e8f0]">
            <p className="font-bold">
                {d.icon} {d.label}
            </p>
            <ul className={row}>
                {d.ifaces.map((i) => (
                    <li key={i.name}>
                        {i.name}: {i.mac}
                        {i.ip !== null ? ` · ${[i.ip >>> 24, (i.ip >>> 16) & 255, (i.ip >>> 8) & 255, i.ip & 255].join(".")}/${i.prefix}` : ""}
                    </li>
                ))}
            </ul>
            {d.kind === "switch" && (
                <div>
                    <p className="text-[#93c5fd]">MAC table (what the switch has learned)</p>
                    {Object.keys(d.macTable).length ? Object.entries(d.macTable).map(([m, port]) => <p key={m} className={row}>{m} → port {port}</p>) : <p className="text-[#94a3b8]">empty</p>}
                </div>
            )}
            {d.kind !== "switch" && (
                <div>
                    <p className="text-[#93c5fd]">ARP cache</p>
                    {Object.keys(d.arp).length ? Object.entries(d.arp).map(([ip, m]) => <p key={ip} className={row}>{ip} → {m}</p>) : <p className="text-[#94a3b8]">empty</p>}
                </div>
            )}
            {d.nat && (
                <div>
                    <p className="text-[#93c5fd]">NAT table</p>
                    {d.nat.table.length ? d.nat.table.map((e, i) => <p key={i} className={row}>{e.proto} {[e.insideIp >>> 24, (e.insideIp >>> 16) & 255, (e.insideIp >>> 8) & 255, e.insideIp & 255].join(".")}:{e.insidePort} ↔ public port {e.outsidePort}</p>) : <p className="text-[#94a3b8]">empty</p>}
                </div>
            )}
            {Object.keys(d.dnsCache).length > 0 && (
                <div>
                    <p className="text-[#93c5fd]">DNS cache</p>
                    {Object.entries(d.dnsCache).map(([n, e]) => <p key={n} className={row}>{n} → {[e.ip >>> 24, (e.ip >>> 16) & 255, (e.ip >>> 8) & 255, e.ip & 255].join(".")} (until t={e.expires} s)</p>)}
                </div>
            )}
        </div>
    );
}
