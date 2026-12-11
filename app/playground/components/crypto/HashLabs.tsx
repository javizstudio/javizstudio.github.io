"use client";

import { useMemo, useState } from "react";
import { APP_MESSAGE, APP_SECRET, MAC_SCHEMES, avalancheStats, badMac, findCollision, findPreimage, flipBit, mine, truncHash, type MacScheme } from "../../crypto-lab/hashing";
import { AVALANCHE_BASE, COLLISION_BITS, PREIMAGE_BITS, PREIMAGE_TARGET, ROUNDS_MESSAGE } from "../../crypto-lab/missions";
import { hex, utf8, tryHex } from "../../crypto-lab/bytes";
import { lengthExtend, padding, sha256, smallSigma0, traceSha256, type RoundInfo } from "../../crypto-lab/sha256";
import { Box, Btn, Field, HexView, Mono, Note, randomHex, type LabProps } from "./ui";

const h8 = (n: number) => n.toString(16).padStart(8, "0");

// ---------- mine ----------
export function MineLab({ answer, setAnswer }: LabProps) {
    const [tries, setTries] = useState<number | null>(null);
    const digest = hex(sha256(utf8(answer)));
    return (
        <div className="space-y-3">
            <Field label="Text to hash" value={answer} onChange={setAnswer} placeholder="type anything" />
            <Box title="SHA-256">
                <HexView hex={digest} mark={answer ? 2 : 0} />
                <Note>The first two hex digits are highlighted. You need 00.</Note>
            </Box>
            <div className="flex flex-wrap items-center gap-2">
                <Btn
                    tone="go"
                    onClick={() => {
                        const r = mine(answer.split("#")[0] || "hello", 2);
                        setAnswer(r.text);
                        setTries(r.tries);
                    }}
                >
                    ⛏ Mine
                </Btn>
                {tries !== null && <span className="text-sm text-[#86efac]">Found after {tries} tries. Expected about 256.</span>}
            </div>
        </div>
    );
}

// ---------- SHA-256 rounds ----------
const REG = ["a", "b", "c", "d", "e", "f", "g", "h"];

export function RoundsSvg({ regs, prev, t, round }: { regs: number[]; prev: number[]; t: number; round?: RoundInfo }) {
    const W = 92;
    return (
        <svg viewBox="0 0 800 190" className="w-full" role="img" aria-label={`SHA-256 registers after round ${t}`}>
            {regs.map((v, i) => {
                const x = 10 + i * (W + 4);
                const changed = v !== prev[i];
                return (
                    <g key={i}>
                        <rect x={x} y={60} width={W} height={54} rx={8} fill={changed ? "#1e3a5f" : "#0f172a"} stroke={i === 0 || i === 4 ? "#fde68a" : "#475569"} strokeWidth={i === 0 || i === 4 ? 2.5 : 1.5} />
                        <text x={x + W / 2} y={80} textAnchor="middle" fontSize={15} fontWeight={700} fill="#93c5fd">
                            {REG[i]}
                        </text>
                        <text x={x + W / 2} y={103} textAnchor="middle" fontSize={14.5} fontFamily="monospace" fill="#e2e8f0">
                            {h8(v)}
                        </text>
                        {i < 7 && (
                            <path d={`M ${x + W - 2} 36 L ${x + W + 10} 36`} stroke="#64748b" strokeWidth={0} />
                        )}
                    </g>
                );
            })}
            {/* shift arrows: each register moves one place to the right */}
            {regs.slice(0, 7).map((_, i) => {
                const x = 10 + i * (W + 4) + W / 2;
                return <path key={i} d={`M ${x + 8} 56 Q ${x + (W + 4) / 2} 30 ${x + W + 4 - 8} 56`} fill="none" stroke="#64748b" strokeWidth={1.6} markerEnd="url(#arrow)" />;
            })}
            <defs>
                <marker id="arrow" viewBox="0 0 8 8" refX="6" refY="4" markerWidth="7" markerHeight="7" orient="auto">
                    <path d="M0 0 L8 4 L0 8 z" fill="#64748b" />
                </marker>
            </defs>
            <text x={10} y={18} fontSize={14} fill="#94a3b8">
                After round t = {t}. Every register moves one place right. Gold boxes are the two new values.
            </text>
            <text x={10 + 0 * (W + 4) + W / 2} y={140} textAnchor="middle" fontSize={11.5} fill="#fde68a">
                a = T1 + T2
            </text>
            <text x={10 + 4 * (W + 4) + W / 2} y={140} textAnchor="middle" fontSize={11.5} fill="#fde68a">
                e = d + T1
            </text>
            {round && (
                <text x={10} y={172} fontSize={13} fontFamily="monospace" fill="#cbd5e1">
                    W[{t}]={h8(round.w)} K[{t}]={h8(round.k)} T1={h8(round.t1)} T2={h8(round.t2)}
                </text>
            )}
        </svg>
    );
}

export function RoundsLab({ mission }: LabProps) {
    const [msg, setMsg] = useState(ROUNDS_MESSAGE);
    const [t, setT] = useState(0);
    const trace = useMemo(() => traceSha256(utf8(msg)), [msg]);
    const blk = trace.blocks[0];
    const round = blk.rounds[t];
    const prev = t === 0 ? blk.before : blk.rounds[t - 1].state;
    const padLen = trace.padded.length - utf8(msg).length;
    return (
        <div className="space-y-3">
            <Field label="Message (up to 55 bytes, so it fits in one block)" value={msg} onChange={setMsg} max={55} mono={false} />
            <Box title={`Padded block: ${utf8(msg).length} message bytes + ${padLen} padding bytes = 64`}>
                <div className="grid grid-cols-4 gap-x-3 gap-y-0.5 font-mono text-[12.5px] sm:grid-cols-8">
                    {Array.from({ length: 16 }, (_, i) => (
                        <span key={i} className={i * 4 < utf8(msg).length ? "text-[#86efac]" : i === 15 || i === 14 ? "text-[#fda4af]" : "text-[#fde68a]"}>
                            {h8(blk.w[i])}
                        </span>
                    ))}
                </div>
                <Note>Green: your message. Gold: the 0x80 byte and zeros. Pink: the length in bits.</Note>
            </Box>
            <Box title="Message schedule W[0..63]">
                <svg viewBox="0 0 640 100" className="w-full" role="img" aria-label="The 64 schedule words">
                    {blk.w.map((v, i) => (
                        <g key={i}>
                            <rect x={(i % 32) * 20} y={Math.floor(i / 32) * 48 + 4} width={18} height={40} rx={3} fill={i === t ? "#fde68a" : i < 16 ? "#1d4ed8" : "#7c3aed"} opacity={i === t ? 1 : 0.5 + (v % 100) / 220} />
                            <text x={(i % 32) * 20 + 9} y={Math.floor(i / 32) * 48 + 28} textAnchor="middle" fontSize={8} fill={i === t ? "#0f172a" : "#e2e8f0"}>
                                {i}
                            </text>
                        </g>
                    ))}
                </svg>
                <Note>Blue: W[0..15] come straight from the block. Purple: W[16..63] are mixed from earlier words (σ0 of W[1] for abc is {h8(smallSigma0(blk.w[1]))}).</Note>
            </Box>
            <Box title="Compression rounds">
                <label className="block text-xs text-[#94a3b8]">
                    Round t = {t}
                    <input type="range" min={0} max={63} value={t} onChange={(e) => setT(Number(e.target.value))} className="w-full" aria-label="Round" />
                </label>
                <RoundsSvg regs={round.state} prev={prev} t={t} round={round} />
                <Note>Start values are the first 32 bits of the square roots of 2, 3, 5 … (6a09e667 …).</Note>
            </Box>
            <Box title="Digest = start values + final registers">
                <Mono>{hex(trace.digest)}</Mono>
                {mission.id === "h-padding" && <Note>Tip: type a 100-byte message in your head. It needs 28 padding bytes.</Note>}
            </Box>
        </div>
    );
}

export function PaddingLab() {
    const [n, setN] = useState(100);
    const pad = padding(n);
    return (
        <div className="space-y-3">
            <label className="block text-xs text-[#94a3b8]">
                Message length: {n} bytes
                <input type="range" min={0} max={200} value={n} onChange={(e) => setN(Number(e.target.value))} className="w-full" aria-label="Message length" />
            </label>
            <Box title="Where the bytes go">
                <div className="flex h-8 overflow-hidden rounded-lg text-center text-[11px] leading-8 font-semibold text-[#0f172a]">
                    <span style={{ flex: n || 0.2 }} className="bg-[#86efac]">msg</span>
                    <span style={{ flex: 1 }} className="bg-[#fde68a]">80</span>
                    <span style={{ flex: Math.max(pad.length - 9, 0.2) }} className="bg-[#cbd5e1]">00…</span>
                    <span style={{ flex: 8 }} className="bg-[#fda4af]">len</span>
                </div>
                <p className="mt-2 text-sm">
                    {n} message bytes + <strong>{pad.length}</strong> padding bytes = {n + pad.length} bytes = {(n + pad.length) / 64} block{(n + pad.length) / 64 === 1 ? "" : "s"}.
                </p>
                <Mono className="text-[#94a3b8]">{hex(pad.slice(-8))} is the length in bits ({n * 8})</Mono>
            </Box>
        </div>
    );
}

// ---------- avalanche ----------
export function AvalancheLab({ answer, setAnswer }: LabProps) {
    const base = useMemo(() => utf8(AVALANCHE_BASE), []);
    const [flipped, setFlipped] = useState<number[]>([]);
    const [scan, setScan] = useState<ReturnType<typeof avalancheStats> | null>(null);
    const cur = useMemo(() => flipped.reduce((m, b) => flipBit(m, b), base), [flipped, base]);
    const d0 = sha256(base);
    const d1 = sha256(cur);
    const diff = Array.from({ length: 256 }, (_, i) => ((d0[i >> 3] ^ d1[i >> 3]) >> (7 - (i & 7))) & 1);
    const changed = diff.reduce((a, b) => a + b, 0);
    function toggle(bit: number) {
        const next = flipped.includes(bit) ? flipped.filter((b) => b !== bit) : [...flipped, bit];
        setFlipped(next);
        setAnswer(next.length ? hex(next.reduce((m, b) => flipBit(m, b), base)) : "");
    }
    return (
        <div className="space-y-3">
            <Box title={`Message bits (${base.length * 8}). Tap a bit to flip it.`}>
                <div className="grid gap-px" style={{ gridTemplateColumns: "repeat(24, minmax(0, 1fr))" }}>
                    {Array.from({ length: base.length * 8 }, (_, i) => {
                        const bit = ((cur[i >> 3] >> (7 - (i & 7))) & 1) === 1;
                        const on = flipped.includes(i);
                        return (
                            <button key={i} type="button" onClick={() => toggle(i)} aria-label={`bit ${i}`} aria-pressed={on} className={`aspect-square rounded-sm text-[9px] leading-none ${on ? "bg-[#fb7185] text-[#0f172a]" : bit ? "bg-[#334155] text-[#e2e8f0]" : "bg-[#1e293b] text-[#64748b]"}`}>
                                {bit ? 1 : 0}
                            </button>
                        );
                    })}
                </div>
                <Mono className="mt-2 block text-[#94a3b8]">{new TextDecoder().decode(cur).replace(/[^\x20-\x7e]/g, "·")}</Mono>
            </Box>
            <Box title="256 output bits. Red ones changed.">
                <div className="grid gap-px" style={{ gridTemplateColumns: "repeat(32, minmax(0, 1fr))" }}>
                    {diff.map((d, i) => (
                        <span key={i} className={`aspect-square rounded-sm ${d ? "bg-[#fb7185]" : "bg-[#1e293b]"}`} />
                    ))}
                </div>
                <p className="mt-2 text-sm">
                    <strong className={changed >= 140 ? "text-[#86efac]" : ""}>{changed}</strong> of 256 bits changed ({flipped.length} input bit{flipped.length === 1 ? "" : "s"} flipped). Goal: exactly one flipped bit and 140 or more changed.
                </p>
            </Box>
            <div className="flex flex-wrap items-center gap-2">
                <Btn onClick={() => setScan(avalancheStats(base))}>📊 Scan all {base.length * 8} single flips</Btn>
                <Btn
                    onClick={() => {
                        setFlipped([]);
                        setAnswer("");
                    }}
                >
                    ↺ Reset
                </Btn>
                {scan && (
                    <span className="text-sm text-[#cbd5e1]">
                        average {scan.mean.toFixed(1)}, min {scan.min}, max {scan.max}
                    </span>
                )}
            </div>
            {answer && <Note>Your answer box now holds the hex of the changed message.</Note>}
            {scan && <Note>Best bits: {scan.counts.map((c, i) => [c, i] as const).filter(([c]) => c >= 140).map(([c, i]) => `#${i} (${c})`).join(", ") || "none"}. Peeking costs nothing, but try to see the pattern yourself first.</Note>}
        </div>
    );
}

// ---------- collisions ----------
export function CollisionLab({ setAnswer }: LabProps) {
    const [bits, setBits] = useState(COLLISION_BITS);
    const [runs, setRuns] = useState<{ bits: number; tries: number }[]>([]);
    const [last, setLast] = useState<{ a: string; b: string; tries: number; bits: number } | null>(null);
    function search() {
        const c = findCollision(bits, `msg-`);
        setLast({ ...c, bits });
        setRuns((r) => [...r, { bits, tries: c.tries }].slice(-12));
        if (bits === COLLISION_BITS) setAnswer(`${c.a}|${c.b}`);
    }
    function many() {
        const out: { bits: number; tries: number }[] = [];
        for (let i = 0; i < 10; i++) out.push({ bits, tries: findCollision(bits, `try${i}-`).tries });
        setRuns(out);
    }
    const avg = runs.length ? runs.reduce((a, r) => a + r.tries, 0) / runs.length : 0;
    return (
        <div className="space-y-3">
            <label className="block text-xs text-[#94a3b8]">
                Hash size: {bits} bits (the mission uses {COLLISION_BITS})
                <input type="range" min={8} max={24} value={bits} onChange={(e) => setBits(Number(e.target.value))} className="w-full" aria-label="Hash bits" />
            </label>
            <div className="flex flex-wrap gap-2">
                <Btn tone="go" onClick={search}>🔎 Search</Btn>
                <Btn onClick={many}>Run 10 times</Btn>
            </div>
            {last && (
                <Box title="Found a collision">
                    <p className="text-sm">
                        <Mono>{last.a}</Mono> and <Mono>{last.b}</Mono> both start with <Mono className="text-[#fde68a]">{truncHash(utf8(last.a), last.bits).toString(16).padStart(Math.ceil(last.bits / 4), "0")}</Mono> ({last.bits} bits).
                    </p>
                    <p className="text-sm">
                        It took <strong>{last.tries.toLocaleString("en-US")}</strong> tries. 2^({last.bits}/2) = {(2 ** (last.bits / 2)).toLocaleString("en-US")}. A brute-force preimage would need about {(2 ** last.bits).toLocaleString("en-US")}.
                    </p>
                    {last.bits === COLLISION_BITS && <Note>Your answer box is filled in.</Note>}
                </Box>
            )}
            {runs.length > 0 && (
                <Box title="Tries per run">
                    <div className="flex items-end gap-1" style={{ height: 70 }}>
                        {runs.map((r, i) => (
                            <div key={i} title={`${r.tries} tries at ${r.bits} bits`} className="flex-1 rounded-t bg-[#60a5fa]" style={{ height: `${Math.min(100, (r.tries / (2 ** (r.bits / 2) * 3)) * 100)}%` }} />
                        ))}
                    </div>
                    <Note>Average {avg.toFixed(0)} tries, about {(avg / 2 ** (bits / 2)).toFixed(2)} × 2^(n/2). The theory says about 1.25.</Note>
                </Box>
            )}
        </div>
    );
}

export function PreimageLab({ answer, setAnswer }: LabProps) {
    const [r, setR] = useState<{ tries: number; ms: number } | null>(null);
    const [busy, setBusy] = useState(false);
    function search() {
        setBusy(true);
        setTimeout(() => {
            const t0 = performance.now();
            const p = findPreimage(PREIMAGE_BITS, PREIMAGE_TARGET);
            setR({ tries: p.tries, ms: performance.now() - t0 });
            setAnswer(p.msg);
            setBusy(false);
        }, 30);
    }
    const mine = truncHash(utf8(answer), PREIMAGE_BITS);
    return (
        <div className="space-y-3">
            <Box title="Target">
                <p className="text-sm">
                    First {PREIMAGE_BITS} bits of the hash must be <Mono className="text-[#fde68a]">{PREIMAGE_TARGET.toString(16).padStart(4, "0")}</Mono>.
                </p>
            </Box>
            <Field label="Your text" value={answer} onChange={setAnswer} mono={false} />
            <p className="text-sm">
                Its {PREIMAGE_BITS}-bit hash: <Mono className={mine === PREIMAGE_TARGET && answer !== "hello" ? "text-[#86efac]" : ""}>{mine.toString(16).padStart(4, "0")}</Mono>
            </p>
            <Btn tone="go" disabled={busy} onClick={search}>
                {busy ? "Searching…" : "🔎 Search"}
            </Btn>
            {r && (
                <Note>
                    Found after {r.tries.toLocaleString("en-US")} tries in {Math.round(r.ms)} ms. 2^16 = 65,536. Compare with the collision search: about 2^10 tries for the same size.
                </Note>
            )}
        </div>
    );
}

// ---------- password storage ----------
export function KdfLab({ answer, setAnswer }: LabProps) {
    const [password, setPassword] = useState("hunter2");
    const [iterations, setIterations] = useState(600000);
    const [salt, setSalt] = useState("");
    const [timing, setTiming] = useState<string>("");
    const record = `pbkdf2$${iterations}$${salt}`;
    const common = ["123456", "password", "qwerty", "hunter2", "letmein"];
    function update(it: number, s: string) {
        setIterations(it);
        setSalt(s);
        setAnswer(`pbkdf2$${it}$${s}`);
    }
    async function time() {
        setTiming("Working…");
        const key = await crypto.subtle.importKey("raw", utf8(password) as BufferSource, "PBKDF2", false, ["deriveBits"]);
        const saltBytes = tryHex(salt) ?? utf8("salt");
        const t0 = performance.now();
        const bits = await crypto.subtle.deriveBits({ name: "PBKDF2", hash: "SHA-256", salt: saltBytes as BufferSource, iterations }, key, 256);
        const ms = performance.now() - t0;
        setTiming(`${iterations.toLocaleString("en-US")} iterations took ${ms.toFixed(0)} ms in Web Crypto. Hash: ${hex(new Uint8Array(bits)).slice(0, 24)}…  Plain SHA-256 is about 0.001 ms. An attacker pays the same ${ms.toFixed(0)} ms for every guess.`);
    }
    return (
        <div className="space-y-3">
            <Box title="Leaked table of plain SHA-256 hashes">
                <table className="w-full text-left font-mono text-[12px]">
                    <tbody>
                        {common.map((p) => (
                            <tr key={p}>
                                <td className="pr-3 text-[#fde68a]">{p}</td>
                                <td className="break-all text-[#94a3b8]">{hex(sha256(utf8(p))).slice(0, 32)}…</td>
                            </tr>
                        ))}
                    </tbody>
                </table>
                <Note>One precomputed table like this cracks every user who chose a common password. Equal passwords give equal hashes, so a salt must differ per user.</Note>
            </Box>
            <Field label="Password to test" value={password} onChange={setPassword} mono={false} />
            <label className="block text-xs text-[#94a3b8]">
                Iterations: {iterations.toLocaleString("en-US")}
                <input type="range" min={0} max={20} value={Math.round(Math.log2(iterations))} onChange={(e) => update(2 ** Number(e.target.value), salt)} className="w-full" aria-label="Iterations" />
            </label>
            <div className="flex flex-wrap gap-2">
                <Btn onClick={() => update(600000, salt)}>OWASP: 600,000</Btn>
                <Btn tone="go" onClick={() => update(iterations, randomHex(16))}>🎲 New random salt (16 bytes)</Btn>
                <Btn onClick={() => void time()}>⏱ Time it</Btn>
            </div>
            <Box title="Record to store">
                <Mono>{record}</Mono>
                {answer !== record && <Btn onClick={() => setAnswer(record)}>Use this record</Btn>}
            </Box>
            {timing && <Note>{timing}</Note>}
            <Note>
                PBKDF2 only costs time. bcrypt, scrypt and Argon2id also cost memory, which hurts GPUs and ASICs much more. Use a vetted library. Never roll your own.
            </Note>
        </div>
    );
}

// ---------- length extension ----------
export function ExtendLab({ setAnswer }: LabProps) {
    const [extra, setExtra] = useState("&admin=true");
    const [keyLen, setKeyLen] = useState(12);
    const orig = utf8(APP_MESSAGE);
    const mac = badMac(APP_SECRET, orig);
    const f = useMemo(() => lengthExtend(mac, keyLen + orig.length, utf8(extra)), [mac, keyLen, orig.length, extra]);
    const forged = new Uint8Array([...orig, ...f.appended]);
    const accepted = hex(badMac(APP_SECRET, forged)) === hex(f.forgedMac);
    const show = (b: Uint8Array) => Array.from(b, (c) => (c >= 32 && c < 127 ? String.fromCharCode(c) : `\\x${c.toString(16).padStart(2, "0")}`)).join("");
    return (
        <div className="space-y-3">
            <Box title="What the server signed">
                <p className="text-sm">
                    message <Mono>{APP_MESSAGE}</Mono>
                </p>
                <p className="text-sm">
                    MAC = SHA-256(secret ‖ message) = <Mono>{hex(mac)}</Mono>
                </p>
                <Note>You know the message, the MAC and the secret&apos;s length. You do not know the secret.</Note>
            </Box>
            <div className="grid gap-3 sm:grid-cols-2">
                <Field label="Text to append" value={extra} onChange={setExtra} />
                <label className="block text-xs text-[#94a3b8]">
                    Secret length (bytes): {keyLen}
                    <input type="range" min={0} max={40} value={keyLen} onChange={(e) => setKeyLen(Number(e.target.value))} className="w-full" aria-label="Secret length" />
                </label>
            </div>
            <Box title="Forged message = original ‖ padding ‖ appended text">
                <p className="font-mono text-[12.5px] break-all">
                    <span className="text-[#86efac]">{APP_MESSAGE}</span>
                    <span className="text-[#fda4af]">{show(f.glue)}</span>
                    <span className="text-[#fde68a]">{extra}</span>
                </p>
                <p className="mt-2 text-sm">
                    Forged MAC (continue hashing from the old digest): <Mono>{hex(f.forgedMac)}</Mono>
                </p>
                <p className={`mt-1 text-sm ${accepted ? "text-[#86efac]" : "text-[#fca5a5]"}`}>{accepted ? "✅ The server accepts it. You never saw the secret." : "❌ The server rejects it. Is the secret length right?"}</p>
            </Box>
            <Btn tone="go" onClick={() => setAnswer(`${hex(forged)}:${hex(f.forgedMac)}`)}>
                Use this as my answer
            </Btn>
        </div>
    );
}

export function MacPickLab({ answer, setAnswer }: LabProps) {
    const orig = utf8(APP_MESSAGE);
    const rows = (Object.keys(MAC_SCHEMES) as MacScheme[]).map((k) => {
        const mac = MAC_SCHEMES[k].mac(APP_SECRET, orig);
        const f = lengthExtend(mac, APP_SECRET.length + orig.length, utf8("&admin=true"));
        const forged = new Uint8Array([...orig, ...f.appended]);
        return { k, label: MAC_SCHEMES[k].label, broken: hex(MAC_SCHEMES[k].mac(APP_SECRET, forged)) === hex(f.forgedMac) };
    });
    return (
        <div className="space-y-2">
            {rows.map((r) => (
                <button key={r.k} type="button" onClick={() => setAnswer(r.k)} aria-pressed={answer === r.k} className={`w-full rounded-2xl border-2 p-3 text-left ${answer === r.k ? "border-[#60a5fa] bg-[#1e3a5f]" : "border-[#334155] bg-[#111c33] hover:bg-[#1e293b]"}`}>
                    <Mono className="text-[#fde68a]">{r.label}</Mono>
                    <p className={`text-sm ${r.broken ? "text-[#fca5a5]" : "text-[#86efac]"}`}>{r.broken ? "❌ Length extension forged a valid MAC." : "✅ The extension attack did not work."}</p>
                </button>
            ))}
            <Note>The attack appends &admin=true using only the old MAC. &quot;key‖msg&quot; falls. &quot;msg‖key&quot; resists this particular attack but turns every hash collision into a forgery. HMAC is the standard.</Note>
        </div>
    );
}
