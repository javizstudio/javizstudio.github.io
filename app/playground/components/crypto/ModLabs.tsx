"use client";

import { useMemo, useState } from "react";
import { dlogBrute, egcd, mod, modinv, modpow, modpowSteps } from "../../crypto-lab/modular";
import { BIG_ALICE, BIG_B_PUBLIC, DH_G, DH_P } from "../../crypto-lab/missions";
import { P127 } from "../../crypto-lab/modular";
import { Box, Field, Mono, Note, Toy, type LabProps } from "./ui";

const B_0 = BigInt("0");
const B_1 = BigInt("1");
const B_2 = BigInt("2");
const B_5 = BigInt("5");
const B_8 = BigInt("8");
const B_23 = BigInt("23");
const B_60 = BigInt("60");

const big = (s: string): bigint | null => (/^-?\d{1,200}$/.test(s.trim()) ? BigInt(s.trim()) : null);

export function ClockLab() {
    const [n, setN] = useState(12);
    const [h, setH] = useState(9);
    const [add, setAdd] = useState(1000);
    const r = mod(BigInt(h + add), BigInt(n));
    const pos = (v: number) => {
        const a = (v / n) * 2 * Math.PI - Math.PI / 2;
        return { x: 100 + 78 * Math.cos(a), y: 100 + 78 * Math.sin(a) };
    };
    const p0 = pos(h % n);
    const p1 = pos(Number(r));
    return (
        <div className="space-y-3">
            <svg viewBox="0 0 200 200" className="mx-auto w-full max-w-[260px]" role="img" aria-label={`A clock with ${n} positions`}>
                <circle cx={100} cy={100} r={92} fill="#0f172a" stroke="#475569" strokeWidth={3} />
                {Array.from({ length: n }, (_, i) => {
                    const p = pos(i);
                    return (
                        <text key={i} x={p.x} y={p.y + 4} textAnchor="middle" fontSize={n > 16 ? 8 : 11} fill={i === Number(r) ? "#86efac" : "#cbd5e1"} fontWeight={i === Number(r) ? 700 : 400}>
                            {i}
                        </text>
                    );
                })}
                <line x1={100} y1={100} x2={p0.x * 0.7 + 30} y2={p0.y * 0.7 + 30} stroke="#64748b" strokeWidth={2} strokeDasharray="4 3" />
                <line x1={100} y1={100} x2={p1.x * 0.8 + 20} y2={p1.y * 0.8 + 20} stroke="#4ade80" strokeWidth={3.5} strokeLinecap="round" />
                <circle cx={100} cy={100} r={4} fill="#e2e8f0" />
            </svg>
            <div className="grid grid-cols-3 gap-2">
                <Field label="Positions on the clock" type="number" value={String(n)} onChange={(s) => setN(Math.max(2, Math.min(24, Number(s) || 12)))} />
                <Field label="Start" type="number" value={String(h)} onChange={(s) => setH(Number(s) || 0)} />
                <Field label="Hours later" type="number" value={String(add)} onChange={(s) => setAdd(Number(s) || 0)} />
            </div>
            <p className="text-sm">
                ({h} + {add}) mod {n} = <strong className="text-[#86efac]">{String(r)}</strong>. On a 12-hour clock position 0 is written 12.
            </p>
        </div>
    );
}

export function ModexpLab({ mission }: LabProps) {
    const isBig = mission.id === "m-bigdh";
    const [b, setB] = useState(isBig ? String(BIG_B_PUBLIC) : "7");
    const [e, setE] = useState(isBig ? String(BIG_ALICE) : "222");
    const [m, setM] = useState(isBig ? String(P127) : "1009");
    const [B, E, M] = [big(b), big(e), big(m)];
    const ok = B !== null && E !== null && M !== null && E >= B_0 && M > B_1;
    const steps = useMemo(() => (ok ? modpowSteps(B, E, M) : []), [ok, B, E, M]);
    return (
        <div className="space-y-3">
            <div className="grid gap-2 sm:grid-cols-3">
                <Field label="base" value={b} onChange={setB} />
                <Field label="exponent" value={e} onChange={setE} />
                <Field label="modulus" value={m} onChange={setM} />
            </div>
            {!ok && <Note>Use whole numbers. The modulus must be at least 2.</Note>}
            {ok && (
                <>
                    <Box title="Result">
                        <Mono className="text-[#86efac]">{String(modpow(B, E, M))}</Mono>
                        <Note>{steps.length} squarings, {steps.filter((s) => s.bit === "1").length} multiplications. The exponent has {E.toString(2).length} bits.</Note>
                    </Box>
                    {steps.length <= 40 && (
                        <Box title="Square and multiply, from the top bit">
                            <div className="overflow-x-auto">
                                <table className="w-full font-mono text-[12px]">
                                    <thead className="text-left text-[#94a3b8]">
                                        <tr>
                                            <th>bit</th>
                                            <th>square</th>
                                            <th>then × base if bit is 1</th>
                                        </tr>
                                    </thead>
                                    <tbody>
                                        {steps.map((s, i) => (
                                            <tr key={i}>
                                                <td>{s.bit}</td>
                                                <td>{String(s.squared)}</td>
                                                <td className={s.bit === "1" ? "text-[#fde68a]" : "text-[#64748b]"}>{String(s.result)}</td>
                                            </tr>
                                        ))}
                                    </tbody>
                                </table>
                            </div>
                        </Box>
                    )}
                </>
            )}
            {isBig && <Toy>p = 2^127 − 1 is far too small for real use.</Toy>}
        </div>
    );
}

export function InverseLab() {
    const [a, setA] = useState("17");
    const [n, setN] = useState("3120");
    const [A, N] = [big(a), big(n)];
    const ok = A !== null && N !== null && N > B_1 && A > B_0;
    const rows = useMemo(() => {
        if (!ok) return [];
        const out: { q: bigint; r: bigint }[] = [];
        let [x, y] = [N, A];
        while (y !== B_0) {
            out.push({ q: x / y, r: x % y });
            [x, y] = [y, x % y];
        }
        return out;
    }, [ok, A, N]);
    const inv = ok ? modinv(A, N) : null;
    return (
        <div className="space-y-3">
            <div className="grid grid-cols-2 gap-2">
                <Field label="a" value={a} onChange={setA} />
                <Field label="modulus n" value={n} onChange={setN} />
            </div>
            {ok && (
                <>
                    <Box title="Euclid's algorithm: n = q·a + r, then repeat with (a, r)">
                        <table className="font-mono text-[12px]">
                            <tbody>
                                {rows.map((r, i) => (
                                    <tr key={i}>
                                        <td className="pr-3 text-[#94a3b8]">step {i + 1}</td>
                                        <td>q = {String(r.q)}</td>
                                        <td className="pl-3">r = {String(r.r)}</td>
                                    </tr>
                                ))}
                            </tbody>
                        </table>
                        <Note>gcd(a, n) = {String(egcd(A, N).g)}. The inverse exists only when the gcd is 1.</Note>
                    </Box>
                    <Box title="Inverse of a mod n">
                        <Mono className={inv === null ? "text-[#fca5a5]" : "text-[#86efac]"}>{inv === null ? "none (a and n share a factor)" : `${String(inv)}   check: ${a} · ${String(inv)} mod ${n} = ${String((A * inv) % N)}`}</Mono>
                    </Box>
                </>
            )}
        </div>
    );
}

export function DlogLab() {
    const [g, setG] = useState("5");
    const [p, setP] = useState("23");
    const [bits, setBits] = useState(40);
    const [G, P] = [big(g), big(p)];
    const list = useMemo(() => {
        if (G === null || P === null || P < B_2 || P > B_60) return [];
        return Array.from({ length: Number(P) - 1 }, (_, x) => ({ x, v: modpow(G, BigInt(x), P) }));
    }, [G, P]);
    const t = dlogBrute(B_5, B_8, B_23);
    return (
        <div className="space-y-3">
            <div className="grid grid-cols-2 gap-2">
                <Field label="g" value={g} onChange={setG} />
                <Field label="prime p (up to 60 to see the table)" value={p} onChange={setP} />
            </div>
            {list.length > 0 && (
                <Box title={`x → ${g}^x mod ${p}`}>
                    <div className="grid grid-cols-4 gap-1 font-mono text-[12px] sm:grid-cols-6">
                        {list.map((r) => (
                            <span key={r.x} className="rounded bg-[#0f172a] px-1 py-0.5 text-center">
                                <span className="text-[#64748b]">{r.x}→</span>
                                <span className="text-[#fde68a]">{String(r.v)}</span>
                            </span>
                        ))}
                    </div>
                    <Note>Find the row that gives 8 (for g = 5, p = 23). Brute force found it in {t.tries} tries.</Note>
                </Box>
            )}
            <Box title="How the cost grows">
                <label className="block text-xs text-[#94a3b8]">
                    Size of p: {bits} bits
                    <input type="range" min={8} max={256} value={bits} onChange={(e) => setBits(Number(e.target.value))} className="w-full" aria-label="Size of p in bits" />
                </label>
                <p className="mt-1 text-sm">
                    Brute force: about 2^{bits} tries. At a billion tries per second that is {bits <= 30 ? `${(2 ** bits / 1e9).toFixed(3)} seconds` : bits <= 60 ? `${(2 ** bits / 1e9 / 3.15e7).toFixed(1)} years` : `about 10^${Math.round(bits * 0.301 - 9 - 7.5)} years`}.
                </p>
                <Note>Smarter algorithms (index calculus) beat brute force, which is why real DH groups have at least 2048 bits.</Note>
            </Box>
        </div>
    );
}

const hue = (v: bigint, p: bigint) => Math.round((Number(v) / Number(p)) * 330);

function Bucket({ x, y, v, label }: { x: number; y: number; v: bigint; label: string }) {
    return (
        <g>
            <circle cx={x} cy={y} r={26} fill={`hsl(${hue(v, DH_P)} 75% 55%)`} stroke="#e2e8f0" strokeWidth={2} />
            <text x={x} y={y + 5} textAnchor="middle" fontSize={15} fontWeight={700} fill="#0f172a">
                {String(v)}
            </text>
            <text x={x} y={y + 46} textAnchor="middle" fontSize={11.5} fill="#cbd5e1">
                {label}
            </text>
        </g>
    );
}

export function DhLab() {
    const [a, setA] = useState(6);
    const [b, setB] = useState(15);
    const A = modpow(DH_G, BigInt(a), DH_P);
    const B = modpow(DH_G, BigInt(b), DH_P);
    const sA = modpow(B, BigInt(a), DH_P);
    const sB = modpow(A, BigInt(b), DH_P);
    return (
        <div className="space-y-3">
            <div className="grid grid-cols-2 gap-3">
                <label className="block text-xs text-[#94a3b8]">
                    Alice&apos;s secret a = {a}
                    <input type="range" min={2} max={21} value={a} onChange={(e) => setA(Number(e.target.value))} className="w-full" aria-label="Alice's secret" />
                </label>
                <label className="block text-xs text-[#94a3b8]">
                    Bob&apos;s secret b = {b}
                    <input type="range" min={2} max={21} value={b} onChange={(e) => setB(Number(e.target.value))} className="w-full" aria-label="Bob's secret" />
                </label>
            </div>
            <svg viewBox="0 0 520 250" className="w-full rounded-2xl bg-[#0f172a]" role="img" aria-label="Paint mixing picture of Diffie–Hellman">
                <text x={260} y={20} textAnchor="middle" fontSize={12} fill="#94a3b8">public paint g = {String(DH_G)} (mod {String(DH_P)})</text>
                <Bucket x={60} y={80} v={A} label="Alice sends A = g^a" />
                <Bucket x={460} y={80} v={B} label="Bob sends B = g^b" />
                <path d="M 90 80 L 430 80" stroke="#64748b" strokeWidth={2} strokeDasharray="6 5" />
                <text x={260} y={72} textAnchor="middle" fontSize={11} fill="#fde68a">Eve sees A = {String(A)} and B = {String(B)}</text>
                <Bucket x={60} y={190} v={sA} label="Alice: B^a" />
                <Bucket x={460} y={190} v={sB} label="Bob: A^b" />
                <text x={260} y={195} textAnchor="middle" fontSize={14} fontWeight={700} fill={sA === sB ? "#86efac" : "#fca5a5"}>
                    {sA === sB ? `same secret ${String(sA)}` : "different?"}
                </text>
            </svg>
            <Note>Colour is just a picture of the number mod 23. Mixing paint is easy but un-mixing is hard: that is the one-way step. Eve would need a or b. For A = 8 and B = 19 (the mission), try finding a.</Note>
            <Toy>p = 23 can be brute-forced by hand.</Toy>
        </div>
    );
}

export { DH_P };
