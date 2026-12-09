"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { COIN, GENESIS_HASH, HALVING_INTERVAL, MAX_SUPPLY_SATS, MAX_TARGET_BITS, expectedHashes, formatBtc, headerHash, leadingZeroBits, serializeHeader, subsidy, supplyAt, toyBits, toyTarget } from "../../bitcoin-lab/chain";
import { startMining } from "../../bitcoin-lab/miner";
import { adjustRun } from "../../bitcoin-lab/missions";
import { COINBASE_FEES, COINBASE_HEIGHT, HEADER_BASE, HEADER_TXS, MIN_MINE_BITS, headerMerkle } from "../../bitcoin-lab/scenes";
import { hex } from "../../crypto-lab/bytes";
import { sfx } from "../../bitcoin-lab/sound";
import { Box, Btn, Mono, Note, Slider, ZeroHash, type LabProps } from "./ui";

const isHash = (s: string) => /^[0-9a-fA-F]{64}$/.test(s);
const fmt = (n: number) => n.toLocaleString("en-US");

const FIELD_COLORS = ["#fbbf24", "#38bdf8", "#4ade80", "#f472b6", "#a78bfa", "#f97316"];
const FIELD_NAMES = ["version (4)", "previous hash (32)", "Merkle root (32)", "time (4)", "bits (4)", "nonce (4)"];
const FIELD_SIZES = [4, 32, 32, 4, 4, 4];

/** Mission 20: assemble the 80 bytes. */
export function HeaderLab({ mission, onAnswer }: LabProps) {
    const [prev, setPrev] = useState(String(mission.start.prev ?? ""));
    const [merkle, setMerkle] = useState(String(mission.start.merkle ?? ""));
    const [zero, setZero] = useState(Number(mission.start.zeroBits ?? 10));
    const report = (p: string, m: string, z: number) => onAnswer({ prev: p, merkle: m, zeroBits: z });
    const ready = isHash(prev) && isHash(merkle);
    const header = { ...HEADER_BASE, prev: ready ? prev.toLowerCase() : HEADER_BASE.prev, merkle: ready ? merkle.toLowerCase() : HEADER_BASE.merkle, bits: toyBits(zero), nonce: 0 };
    const bytes = serializeHeader(header);
    const offsets = FIELD_SIZES.map((_, f) => FIELD_SIZES.slice(0, f).reduce((a, b) => a + b, 0));
    return (
        <div className="space-y-3">
            <Box title="Transactions in this block">
                <ul className="list-inside list-disc text-sm">
                    {HEADER_TXS.map((t) => (
                        <li key={t}>{t}</li>
                    ))}
                </ul>
            </Box>
            <label className="block text-sm font-semibold">
                Previous block hash (64 hex digits)
                <input value={prev} onChange={(e) => {
                    setPrev(e.target.value);
                    report(e.target.value, merkle, zero);
                }} spellCheck={false} className="mt-1 w-full rounded-xl border-2 border-border bg-background px-3 py-2 font-mono text-xs" />
            </label>
            <Btn
                onClick={() => {
                    setPrev(GENESIS_HASH);
                    report(GENESIS_HASH, merkle, zero);
                }}
                title="We build on the genesis block"
            >
                ⬅ Use previous block hash (genesis)
            </Btn>
            <label className="block text-sm font-semibold">
                Merkle root of the transactions
                <input value={merkle} onChange={(e) => {
                    setMerkle(e.target.value);
                    report(prev, e.target.value, zero);
                }} spellCheck={false} className="mt-1 w-full rounded-xl border-2 border-border bg-background px-3 py-2 font-mono text-xs" />
            </label>
            <Btn
                onClick={() => {
                    const m = headerMerkle();
                    setMerkle(m);
                    report(prev, m, zero);
                }}
            >
                🌳 Compute Merkle root
            </Btn>
            <Slider
                label="Toy difficulty (leading zero bits)"
                value={zero}
                min={8}
                max={20}
                onChange={(v) => {
                    setZero(v);
                    report(prev, merkle, v);
                }}
            />
            <Box title="The 80 bytes (hex)">
                <p className="break-all font-mono text-[11.5px] leading-snug" aria-label="Header bytes">
                    {FIELD_SIZES.map((n, f) => {
                        const part = hex(bytes.slice(offsets[f], offsets[f] + n));
                        const dim = !ready && (f === 1 || f === 2);
                        return (
                            <span key={f} style={{ color: FIELD_COLORS[f], opacity: dim ? 0.35 : 1 }} className="rounded bg-[#0f172a] px-0.5">
                                {part}
                            </span>
                        );
                    })}
                </p>
                <div className="mt-2 flex flex-wrap gap-x-3 gap-y-1 text-[11px]">
                    {FIELD_NAMES.map((n, f) => (
                        <span key={n}>
                            <span style={{ color: FIELD_COLORS[f] }}>■</span> {n}
                        </span>
                    ))}
                </div>
                <p className="mt-1 text-xs text-muted-foreground">
                    Total {bytes.length} bytes. Numbers are stored little-endian and hashes in internal byte order, so they look reversed next to the hashes people print.
                </p>
            </Box>
            {ready ? (
                <Box title="Double SHA-256 of the header, with nonce 0">
                    <ZeroHash hash={headerHash(header)} />
                </Box>
            ) : (
                <Note>Fill in both 64-digit hashes to see the header hash.</Note>
            )}
        </div>
    );
}

/** Mission 21: mine in small chunks so the page stays responsive. */
export function MineLab({ mission, onAnswer }: LabProps) {
    const [zero, setZero] = useState(Number(mission.start.zeroBits ?? MIN_MINE_BITS));
    const [running, setRunning] = useState(false);
    const [prog, setProg] = useState({ tries: 0, nonce: -1, hash: "", ms: 0 });
    const [found, setFound] = useState<{ nonce: number; hash: string } | null>(null);
    const stopRef = useRef<(() => void) | null>(null);
    const lastTick = useRef(0);

    useEffect(() => () => stopRef.current?.(), []);

    const stop = () => {
        stopRef.current?.();
        stopRef.current = null;
        setRunning(false);
    };
    const start = () => {
        stopRef.current?.();
        setFound(null);
        setProg({ tries: 0, nonce: -1, hash: "", ms: 0 });
        setRunning(true);
        onAnswer({ nonce: -1, zeroBits: zero });
        stopRef.current = startMining(
            zero,
            (p) => {
                setProg(p);
                if (p.ms - lastTick.current > 140) {
                    sfx.tick();
                    lastTick.current = p.ms;
                }
            },
            (p) => {
                setProg(p);
                setFound({ nonce: p.nonce, hash: p.hash });
                setRunning(false);
                sfx.chime();
                onAnswer({ nonce: p.nonce, zeroBits: zero });
            },
        );
        lastTick.current = 0;
    };
    const expected = expectedHashes(toyTarget(zero));
    const rate = prog.ms > 0 ? (prog.tries / prog.ms) * 1000 : 0;
    const best = prog.hash ? leadingZeroBits(prog.hash) : 0;
    return (
        <div className="space-y-3">
            <Slider
                label="Toy difficulty (leading zero bits)"
                value={zero}
                min={8}
                max={20}
                onChange={(v) => {
                    stop();
                    setZero(v);
                    setFound(null);
                    setProg({ tries: 0, nonce: -1, hash: "", ms: 0 });
                    onAnswer({ nonce: -1, zeroBits: v });
                }}
                show={`${zero} bits, about ${fmt(Math.round(expected))} hashes`}
            />
            <div className="flex flex-wrap gap-2">
                <Btn onClick={start} tone="go" disabled={running}>
                    ⛏ Start mining
                </Btn>
                <Btn onClick={stop} disabled={!running}>
                    ⏹ Stop
                </Btn>
            </div>
            {zero > 18 && <Note>At {zero} bits a browser can need a minute or more. 14 to 16 bits is quick.</Note>}
            <div className="grid grid-cols-3 gap-2 text-center text-sm">
                <Box title="Hashes tried">
                    <b>{fmt(prog.tries)}</b>
                </Box>
                <Box title="Time">
                    <b>{(prog.ms / 1000).toFixed(1)} s</b>
                </Box>
                <Box title="Speed">
                    <b>{fmt(Math.round(rate))}/s</b>
                </Box>
            </div>
            <Box title={found ? "A valid block hash" : running ? `Trying nonce ${fmt(Math.max(prog.nonce, 0))}…` : "Last hash tried"}>
                {prog.hash ? <ZeroHash hash={prog.hash} /> : <p className="text-sm text-muted-foreground">Nothing yet. Press Start.</p>}
                <div className="mt-2 h-3 overflow-hidden rounded-full bg-muted" aria-label={`${best} of ${zero} zero bits`}>
                    <div className={`h-full ${found ? "bg-mint" : "bg-sunny"}`} style={{ width: `${Math.min(100, (best / zero) * 100)}%` }} />
                </div>
                <p className="mt-1 text-xs text-muted-foreground">
                    {best} leading zero bits in the last hash. You need {zero}.
                </p>
            </Box>
            {found && (
                <Note tone="good">
                    ⛏ Found! Nonce {fmt(found.nonce)} after {fmt(prog.tries)} hashes (expected about {fmt(Math.round(expected))}). Anyone can check it with one hash.
                </Note>
            )}
            <p className="text-xs text-muted-foreground">This runs in your browser in short chunks, so the page stays usable. Real miners do trillions of hashes per second with special chips.</p>
        </div>
    );
}

/** Mission 22: target and difficulty. */
export function TargetLab({ mission, onAnswer }: LabProps) {
    const [bits, setBits] = useState(Number(mission.start.bits ?? 8));
    const target = toyTarget(bits);
    const full = target.toString(16).padStart(64, "0");
    const exp = expectedHashes(target);
    return (
        <div className="space-y-3">
            <Slider
                label="Required leading zero bits"
                value={bits}
                min={1}
                max={40}
                onChange={(v) => {
                    setBits(v);
                    onAnswer({ bits: v });
                }}
            />
            <Box title="Target (a hash must be at most this number)">
                <Mono>
                    <span className="text-[#4ade80]">{full.match(/^0*/)![0]}</span>
                    {full.slice(full.match(/^0*/)![0].length)}
                </Mono>
                <p className="mt-1 text-xs text-muted-foreground">Compact form stored in the header (&quot;bits&quot;): 0x{toyBits(bits).toString(16)}</p>
            </Box>
            <div className="grid grid-cols-2 gap-2 text-sm">
                <Box title="Expected hashes">
                    <b>{fmt(Math.round(exp))}</b>
                </Box>
                <Box title="At 1 million hashes per second">
                    <b>{exp / 1e6 < 1 ? `${(exp / 1e3).toFixed(1)} ms` : exp / 1e6 < 120 ? `${(exp / 1e6).toFixed(1)} s` : `${(exp / 1e6 / 3600).toFixed(1)} hours`}</b>
                </Box>
            </div>
            <p className="text-sm">
                Each extra zero bit halves the target and doubles the expected work. The first Bitcoin block used bits <code>0x{MAX_TARGET_BITS.toString(16)}</code>: about 32 leading zero bits, so about 4 billion hashes. That is difficulty 1.
            </p>
            <p className="text-xs text-muted-foreground">Real targets are 256-bit numbers, not just a count of zero bits, so difficulty can change in tiny steps.</p>
        </div>
    );
}

const MULTS = [0.25, 0.5, 1, 1.5, 2, 3, 5, 10];

/** Mission 23: difficulty adjustment with a hash-rate change. */
export function AdjustLab({ mission, onAnswer }: LabProps) {
    const [mult, setMult] = useState(Number(mission.start.mult ?? 1));
    const [periods, setPeriods] = useState(Number(mission.start.periods ?? 3));
    const run = useMemo(() => adjustRun(mult, periods), [mult, periods]);
    const set = (m: number, p: number) => {
        setMult(m);
        setPeriods(p);
        onAnswer({ mult: m, periods: p });
    };
    const maxMin = Math.max(12, ...run.map((r) => r.avgBlockMinutes));
    const W = 320;
    const H = 130;
    const bw = W / run.length;
    return (
        <div className="space-y-3">
            <p className="text-sm">Period 1 runs at the normal hash rate. From period 2 the miners switch to a new hash rate:</p>
            <div className="flex flex-wrap gap-1">
                {MULTS.map((m) => (
                    <Btn key={m} onClick={() => set(m, periods)} tone={m === mult ? "go" : "plain"}>
                        ×{m}
                    </Btn>
                ))}
            </div>
            <Slider label="Periods of 2,016 blocks to simulate" value={periods} min={2} max={8} onChange={(v) => set(mult, v)} />
            <svg viewBox={`0 0 ${W} ${H + 24}`} className="w-full rounded-2xl border-2 border-border bg-background" role="img" aria-label="Average block time per period">
                <line x1={0} x2={W} y1={H - (10 / maxMin) * (H - 10)} y2={H - (10 / maxMin) * (H - 10)} stroke="#22c55e" strokeDasharray="4 3" />
                <text x={4} y={H - (10 / maxMin) * (H - 10) - 3} fontSize={9} fill="#16a34a">
                    10 min goal
                </text>
                {run.map((r, i) => {
                    const h = (r.avgBlockMinutes / maxMin) * (H - 10);
                    return (
                        <g key={r.period}>
                            <rect x={i * bw + 6} y={H - h} width={bw - 12} height={h} rx={4} fill={Math.abs(r.avgBlockMinutes - 10) < 0.2 ? "#4ade80" : "#fbbf24"} />
                            <text x={i * bw + bw / 2} y={H - h - 3} textAnchor="middle" fontSize={9} fill="#334155">
                                {r.avgBlockMinutes.toFixed(1)}
                            </text>
                            <text x={i * bw + bw / 2} y={H + 12} textAnchor="middle" fontSize={9} fill="#64748b">
                                P{r.period}
                            </text>
                        </g>
                    );
                })}
            </svg>
            <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                    <thead>
                        <tr className="text-muted-foreground">
                            <th className="pr-2">Period</th>
                            <th className="pr-2">Hash rate</th>
                            <th className="pr-2">Difficulty</th>
                            <th className="pr-2">Minutes per block</th>
                            <th>Days</th>
                        </tr>
                    </thead>
                    <tbody>
                        {run.map((r) => (
                            <tr key={r.period} className="font-mono">
                                <td>{r.period}</td>
                                <td>×{r.hashrate}</td>
                                <td>{r.difficulty.toFixed(2)}</td>
                                <td>{r.avgBlockMinutes.toFixed(2)}</td>
                                <td>{r.daysTaken.toFixed(1)}</td>
                            </tr>
                        ))}
                    </tbody>
                </table>
            </div>
            <p className="text-xs text-muted-foreground">Rule: newTarget = oldTarget × actualTime ÷ 2 weeks, with actualTime kept between ¼ and 4 times two weeks. Hash rate and difficulty are relative numbers here.</p>
        </div>
    );
}

/** Mission 24: halving and supply. */
export function SupplyLab({ mission, onAnswer }: LabProps) {
    const [height, setHeight] = useState(Number(mission.start.height ?? 0));
    const era = Math.floor(height / HALVING_INTERVAL);
    const sub = subsidy(height);
    const sup = supplyAt(height);
    const set = (h: number) => {
        const v = Math.max(0, Math.min(7000000, Math.floor(h)));
        setHeight(v);
        onAnswer({ height: v });
    };
    const eras = useMemo(() => Array.from({ length: 34 }, (_, i) => ({ h: i * HALVING_INTERVAL, s: supplyAt(Math.max(0, i * HALVING_INTERVAL - 1)) })), []);
    const W = 320;
    const H = 120;
    const px = (h: number) => (h / (33 * HALVING_INTERVAL)) * W;
    const py = (s: number) => H - (s / MAX_SUPPLY_SATS) * (H - 6);
    return (
        <div className="space-y-3">
            <label className="block text-sm font-semibold">
                Block height (type a number or use the slider)
                <input inputMode="numeric" value={height} onChange={(e) => set(Number(e.target.value.replace(/[^0-9]/g, "")))} className="mt-1 w-full rounded-xl border-2 border-border bg-background px-3 py-2 font-mono text-sm" />
            </label>
            <input type="range" min={0} max={7000000} step={10000} value={height} onChange={(e) => set(Number(e.target.value))} aria-label="Block height" className="w-full accent-[#f97316]" />
            <div className="grid grid-cols-2 gap-2 text-sm">
                <Box title="Halvings so far">
                    <b>{era}</b>
                </Box>
                <Box title="Block reward (subsidy)">
                    <b>{formatBtc(sub)} BTC</b>
                    <p className="font-mono text-[11px] text-muted-foreground">{fmt(sub)} satoshis</p>
                </Box>
                <Box title="Coins created so far">
                    <b>{formatBtc(sup)} BTC</b>
                </Box>
                <Box title="Share of the final total">
                    <b>{((sup / MAX_SUPPLY_SATS) * 100).toFixed(3)} %</b>
                </Box>
            </div>
            <svg viewBox={`0 0 ${W} ${H + 18}`} className="w-full rounded-2xl border-2 border-border bg-background" role="img" aria-label="Coins created over time">
                <polyline fill="none" stroke="#f97316" strokeWidth={2} points={eras.map((e) => `${px(e.h)},${py(e.s)}`).join(" ")} />
                <circle cx={px(Math.min(height, 33 * HALVING_INTERVAL))} cy={py(sup)} r={5} fill="#0ea5e9" />
                <text x={4} y={12} fontSize={9} fill="#64748b">
                    21 million limit
                </text>
                <text x={W - 4} y={H + 12} textAnchor="end" fontSize={9} fill="#64748b">
                    block height →
                </text>
            </svg>
            <Box title="The whole sum, in integer satoshis">
                <p className="font-mono text-xs">
                    Σ over 33 eras of ⌊5,000,000,000 ÷ 2^era⌋ × 210,000
                    <br />= {fmt(MAX_SUPPLY_SATS)} satoshis = {formatBtc(MAX_SUPPLY_SATS)} BTC ({fmt(21000000 * COIN - MAX_SUPPLY_SATS)} satoshis short of 21 million)
                </p>
            </Box>
            <p className="text-xs text-muted-foreground">The reward is cut in half every 210,000 blocks (about 4 years) and rounded down to whole satoshis. After era 32 the reward would be less than one satoshi, so it becomes 0.</p>
        </div>
    );
}

/** Mission 25: the coinbase. */
export function CoinbaseLab({ onAnswer }: LabProps) {
    const [calc, setCalc] = useState(String(COINBASE_HEIGHT - 210000));
    const [answer, setAnswer] = useState("");
    const h = Number(calc.replace(/[^0-9]/g, "")) || 0;
    const fees = COINBASE_FEES.reduce((s, f) => s + f, 0);
    return (
        <div className="space-y-3">
            <Box title={`Block ${fmt(COINBASE_HEIGHT)}: transactions paying fees`}>
                <ul className="text-sm">
                    {COINBASE_FEES.map((f, i) => (
                        <li key={i}>
                            Transaction {i + 1}: fee {fmt(f)} sat
                        </li>
                    ))}
                </ul>
                <p className="mt-1 text-sm font-semibold">Total fees: {fmt(fees)} sat</p>
            </Box>
            <Box title="Subsidy calculator">
                <label className="block text-sm font-semibold">
                    Block height
                    <input inputMode="numeric" value={calc} onChange={(e) => setCalc(e.target.value)} className="mt-1 w-full rounded-lg border-2 border-border bg-background px-2 py-1 font-mono text-sm" />
                </label>
                <p className="mt-1 text-sm">
                    Subsidy at {fmt(h)}: <b>{fmt(subsidy(h))} satoshis</b> ({formatBtc(subsidy(h))} BTC)
                </p>
            </Box>
            <Box title="The coinbase transaction">
                <p className="text-sm">
                    inputs: <i>none (the &quot;coinbase&quot; input holds the height and a message)</i>
                </p>
                <label className="mt-2 block text-sm font-semibold">
                    Output to the miner (the most allowed, in satoshis)
                    <input
                        inputMode="numeric"
                        value={answer}
                        onChange={(e) => {
                            const v = e.target.value.replace(/[^0-9]/g, "");
                            setAnswer(v);
                            onAnswer({ sats: v ? Number(v) : 0 });
                        }}
                        className="mt-1 w-full rounded-lg border-2 border-border bg-background px-2 py-1 font-mono text-sm"
                    />
                </label>
            </Box>
            <p className="text-xs text-muted-foreground">Coinbase outputs can only be spent after 100 more blocks (&quot;maturity&quot;), so a miner cannot spend a reward that may disappear in a fork.</p>
        </div>
    );
}
