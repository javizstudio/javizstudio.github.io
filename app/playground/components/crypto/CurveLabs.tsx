"use client";

import { useMemo, useState } from "react";
import { bigFromBytes, bytesFromBig, hex, tryHex, utf8 } from "../../crypto-lab/bytes";
import { P256, TOY17, TOY_BIG, add, allPoints, ecdhShared, ecdsaSign, ecdsaVerify, hashToInt, mul, mulSteps, publicKey, realAdd, recoverKeyFromReusedNonce, showPoint, sigToRaw, x25519, x25519Public, type Point, type RPoint } from "../../crypto-lab/ec";
import { NONCE_MSG1, NONCE_MSG2, NONCE_SIGS, NONCE_D, ECDH_ALICE, ECDH_BOB, REAL_A, REAL_B, SIGNER_NAME, X_ALICE, X_BOB_PUB, p256Keys, toyKey } from "../../crypto-lab/missions";
import { modinv } from "../../crypto-lab/modular";
import { sha256 } from "../../crypto-lab/sha256";
import { Box, Btn, Field, Mono, Note, Toy, type LabProps } from "./ui";

const B_0 = BigInt("0");
const B_2 = BigInt("2");
const B_3 = BigInt("3");
const B_17 = BigInt("17");

const f3 = (n: number) => (Math.abs(n - Math.round(n)) < 1e-9 ? String(Math.round(n)) : n.toFixed(3));

// ---------- real-number curve ----------
function Dot({ p, fill, label, ring, sx, sy }: { p: RPoint; fill: string; label: string; ring?: boolean; sx: (x: number) => number; sy: (y: number) => number }) {
    return p && Math.abs(p.y) <= 7 ? (
        <g>
            <circle cx={sx(p.x)} cy={sy(p.y)} r={6} fill={ring ? "none" : fill} stroke={fill} strokeWidth={2.5} />
            <text x={sx(p.x) + 9} y={sy(p.y) - 8} fontSize={13} fontWeight={700} fill={fill}>
                {label}
            </text>
        </g>
    ) : null;
}

export function RealPlot({ a, b, P, Q, R3, R }: { a: number; b: number; P: RPoint; Q: RPoint; R3: RPoint; R: RPoint }) {
    const X0 = -2.5;
    const X1 = 5;
    const Y = 6;
    const W = 420;
    const H = 300;
    const sx = (x: number) => ((x - X0) / (X1 - X0)) * W;
    const sy = (y: number) => H / 2 - (y / Y) * (H / 2);
    const upper: string[] = [];
    const lower: string[] = [];
    let open = false;
    for (let x = X0; x <= X1 + 1e-9; x += 0.04) {
        const y2 = x * x * x + a * x + b;
        if (y2 < 0) {
            open = false;
            continue;
        }
        const y = Math.sqrt(y2);
        if (!open && x > X0) {
            // close the gap: find where the curve crosses the x axis, just left of x
            let lo = x - 0.04;
            let hi = x;
            for (let i = 0; i < 30; i++) {
                const mid = (lo + hi) / 2;
                if (mid * mid * mid + a * mid + b < 0) lo = mid;
                else hi = mid;
            }
            upper.push(`M${sx(hi).toFixed(1)} ${sy(0).toFixed(1)}`);
            lower.push(`M${sx(hi).toFixed(1)} ${sy(0).toFixed(1)}`);
            open = true;
        }
        upper.push(`${open ? "L" : "M"}${sx(x).toFixed(1)} ${sy(y).toFixed(1)}`);
        lower.push(`${open ? "L" : "M"}${sx(x).toFixed(1)} ${sy(-y).toFixed(1)}`);
        open = true;
    }
    const line = (() => {
        if (!P || !Q) return null;
        const same = Math.abs(P.x - Q.x) < 1e-12;
        if (same && Math.abs(P.y - Q.y) > 1e-9) return { x1: sx(P.x), y1: 0, x2: sx(P.x), y2: H };
        const m = same ? (3 * P.x * P.x + a) / (2 * P.y) : (Q.y - P.y) / (Q.x - P.x);
        return { x1: sx(X0), y1: sy(P.y + m * (X0 - P.x)), x2: sx(X1), y2: sy(P.y + m * (X1 - P.x)) };
    })();
    return (
        <svg viewBox={`0 0 ${W} ${H}`} className="w-full rounded-2xl bg-[#0f172a]" role="img" aria-label={`The curve y squared equals x cubed plus ${a} x plus ${b}`}>
            {Array.from({ length: 8 }, (_, i) => X0 + i + 0.5 + (i === 0 ? -0.5 + 0.5 : 0)).map((x) => Math.round(x)).filter((x, i, arr) => arr.indexOf(x) === i).map((x) => (
                <g key={x}>
                    <line x1={sx(x)} y1={0} x2={sx(x)} y2={H} stroke={x === 0 ? "#94a3b8" : "#1e293b"} strokeWidth={x === 0 ? 1.6 : 1} />
                    <text x={sx(x) + 3} y={H / 2 + 13} fontSize={10} fill="#64748b">{x}</text>
                </g>
            ))}
            <line x1={0} y1={H / 2} x2={W} y2={H / 2} stroke="#94a3b8" strokeWidth={1.6} />
            <path d={upper.join(" ")} fill="none" stroke="#60a5fa" strokeWidth={3} />
            <path d={lower.join(" ")} fill="none" stroke="#60a5fa" strokeWidth={3} />
            {line && <line {...line} stroke="#fde68a" strokeWidth={1.8} strokeDasharray="7 4" />}
            {R3 && R && <line x1={sx(R3.x)} y1={sy(R3.y)} x2={sx(R.x)} y2={sy(R.y)} stroke="#fb7185" strokeWidth={1.6} strokeDasharray="3 3" />}
            <Dot p={P} fill="#a78bfa" label="P" sx={sx} sy={sy} />
            {Q && P && (Math.abs(Q.x - P.x) > 1e-9 || Math.abs(Q.y - P.y) > 1e-9) && <Dot p={Q} fill="#4ade80" label="Q" sx={sx} sy={sy} />}
            <Dot p={R3} fill="#fde68a" label="third crossing" ring sx={sx} sy={sy} />
            <Dot p={R} fill="#fb7185" label="P+Q" sx={sx} sy={sy} />
        </svg>
    );
}

export function RealLab({ mission }: LabProps) {
    const dbl = mission.id === "e-real-dbl";
    const [px, setPx] = useState(-1);
    const [pUp, setPUp] = useState(true);
    const [qx, setQx] = useState(0);
    const [qUp, setQUp] = useState(true);
    const [same, setSame] = useState(dbl);
    const y2 = (x: number) => x * x * x + REAL_A * x + REAL_B;
    const mk = (x: number, up: boolean): RPoint => (y2(x) >= 0 ? { x, y: (up ? 1 : -1) * Math.sqrt(y2(x)) } : null);
    const P = mk(px, pUp);
    const Q = same ? P : mk(qx, qUp);
    const R = realAdd(REAL_A, P, Q);
    const R3 = R ? { x: R.x, y: -R.y } : null;
    return (
        <div className="space-y-3">
            <RealPlot a={REAL_A} b={REAL_B} P={P} Q={Q} R3={R3} R={R} />
            <p className="text-center text-sm text-[#cbd5e1]">y² = x³ {REAL_A < 0 ? "−" : "+"} {Math.abs(REAL_A)}x + {REAL_B}</p>
            <div className="grid gap-3 sm:grid-cols-2">
                <div>
                    <label className="block text-xs text-[#94a3b8]">
                        P: x = {f3(px)}
                        <input type="range" min={-1.3} max={4} step={0.05} value={px} onChange={(e) => setPx(Number(e.target.value))} className="w-full" aria-label="x of P" />
                    </label>
                    <Btn onClick={() => setPx(Math.round(px))}>snap to a whole number</Btn> <Btn onClick={() => setPUp(!pUp)}>{pUp ? "upper branch" : "lower branch"}</Btn>
                </div>
                {!same && (
                    <div>
                        <label className="block text-xs text-[#94a3b8]">
                            Q: x = {f3(qx)}
                            <input type="range" min={-1.3} max={4} step={0.05} value={qx} onChange={(e) => setQx(Number(e.target.value))} className="w-full" aria-label="x of Q" />
                        </label>
                        <Btn onClick={() => setQx(Math.round(qx))}>snap to a whole number</Btn> <Btn onClick={() => setQUp(!qUp)}>{qUp ? "upper branch" : "lower branch"}</Btn>
                    </div>
                )}
            </div>
            <label className="flex items-center gap-2 text-sm">
                <input type="checkbox" checked={same} onChange={(e) => setSame(e.target.checked)} /> Q = P (use the tangent: doubling)
            </label>
            <Box title="Numbers">
                <Mono>P = {P ? `(${f3(P.x)}, ${f3(P.y)})` : "not on the curve at this x"}</Mono>
                {!same && <Mono className="block">Q = {Q ? `(${f3(Q.x)}, ${f3(Q.y)})` : "not on the curve at this x"}</Mono>}
                <Mono className="block text-[#86efac]">{P && Q ? (R ? `${same ? "2P" : "P+Q"} = (${f3(R.x)}, ${f3(R.y)})` : `${same ? "2P" : "P+Q"} = O (the line is vertical: the point at infinity)`) : ""}</Mono>
                <Note>Draw the yellow line through P and Q. It meets the curve a third time (hollow dot). Mirror that dot over the x axis to get P + Q. If P = Q the line is the tangent. If Q is the mirror of P the line is vertical and the answer is O.</Note>
            </Box>
        </div>
    );
}

// ---------- small field ----------
export function FieldPlot({ highlight, selected }: { highlight: Point[]; selected?: Point }) {
    const pts = useMemo(() => allPoints(TOY17).filter((p): p is NonNullable<Point> => p !== null), []);
    const p = Number(TOY17.p);
    const cell = 22;
    const pad = 26;
    const size = pad + p * cell + 6;
    return (
        <svg viewBox={`0 0 ${size} ${size}`} className="mx-auto w-full max-w-[420px] rounded-2xl bg-[#0f172a]" role="img" aria-label="Points of the curve over F17">
            {Array.from({ length: p }, (_, i) => (
                <g key={i}>
                    <text x={pad + i * cell + cell / 2} y={14} textAnchor="middle" fontSize={9} fill="#64748b">{i}</text>
                    <text x={12} y={pad + (p - 1 - i) * cell + cell / 2 + 3} textAnchor="middle" fontSize={9} fill="#64748b">{i}</text>
                    <line x1={pad + i * cell + cell / 2} y1={pad} x2={pad + i * cell + cell / 2} y2={pad + p * cell} stroke="#1e293b" />
                    <line x1={pad} y1={pad + i * cell + cell / 2} x2={pad + p * cell} y2={pad + i * cell + cell / 2} stroke="#1e293b" />
                </g>
            ))}
            {pts.map((q, i) => {
                const k = highlight.findIndex((h) => h && h.x === q.x && h.y === q.y);
                const sel = selected && selected.x === q.x && selected.y === q.y;
                return <circle key={i} cx={pad + Number(q.x) * cell + cell / 2} cy={pad + (p - 1 - Number(q.y)) * cell + cell / 2} r={sel ? 8 : 5.5} fill={sel ? "#fde68a" : k >= 0 ? "#60a5fa" : "#475569"} stroke={sel ? "#fff" : "none"} strokeWidth={2} />;
            })}
        </svg>
    );
}

export function FieldLab() {
    const [k, setK] = useState(1);
    const pts = useMemo(() => allPoints(TOY17).filter((p): p is NonNullable<Point> => p !== null), []);
    const multiples = useMemo(() => Array.from({ length: 19 }, (_, i) => mul(TOY17, BigInt(i + 1), TOY17.G)), []);
    const cur = multiples[k - 1];
    const byX = Array.from({ length: 17 }, (_, x) => pts.filter((q) => q.x === BigInt(x)).map((q) => Number(q.y)));
    return (
        <div className="space-y-3">
            <FieldPlot highlight={multiples} selected={cur} />
            <label className="block text-xs text-[#94a3b8]">
                k = {k}: {k}·G = {showPoint(cur)}
                <input type="range" min={1} max={19} value={k} onChange={(e) => setK(Number(e.target.value))} className="w-full" aria-label="k" />
            </label>
            <Box title="Points by x for y² = x³ + 2x + 2 (mod 17)">
                <div className="grid grid-cols-3 gap-x-4 font-mono text-[12px] sm:grid-cols-4">
                    {byX.map((ys, x) => (
                        <span key={x} className={ys.length ? "text-[#e2e8f0]" : "text-[#475569]"}>
                            x={x}: {ys.length ? ys.join(", ") : "none"}
                        </span>
                    ))}
                </div>
                <Note>Count the dots, then add 1 for the point at infinity O (it has no place on the grid). Starting from G = (5, 1) and adding G again and again visits every point.</Note>
            </Box>
            <Toy>A field of 17 numbers is tiny. P-256 uses a prime near 2^256.</Toy>
        </div>
    );
}

export function ScalarLab({ mission }: LabProps) {
    const [k, setK] = useState(mission.id === "e-ecdh-toy" ? "11" : "13");
    const startPoint = mission.id === "e-ecdh-toy" ? mul(TOY17, ECDH_ALICE, TOY17.G) : TOY17.G;
    const [px, setPx] = useState(String(startPoint?.x ?? 5));
    const [py, setPy] = useState(String(startPoint?.y ?? 1));
    const K = /^\d{1,6}$/.test(k) ? BigInt(k) : null;
    const P: Point = { x: BigInt(/^\d+$/.test(px) ? px : "0"), y: BigInt(/^\d+$/.test(py) ? py : "0") };
    const on = P.y * P.y % B_17 === (P.x ** B_3 + B_2 * P.x + B_2) % B_17;
    const steps = K !== null && on && K > B_0 ? mulSteps(TOY17, K, P) : [];
    return (
        <div className="space-y-3">
            <div className="grid grid-cols-3 gap-2">
                <Field label="k" value={k} onChange={setK} />
                <Field label="point x" value={px} onChange={setPx} />
                <Field label="point y" value={py} onChange={setPy} />
            </div>
            {!on && <Note>That point is not on y² = x³ + 2x + 2 (mod 17).</Note>}
            {steps.length > 0 && K !== null && (
                <Box title={`${k} = ${K.toString(2)} in binary. Double for every bit, add the point when the bit is 1.`}>
                    <table className="w-full font-mono text-[12.5px]">
                        <thead className="text-left text-[#94a3b8]">
                            <tr><th>bit</th><th>double</th><th>add P?</th></tr>
                        </thead>
                        <tbody>
                            {steps.map((s, i) => (
                                <tr key={i}>
                                    <td>{s.bit}</td>
                                    <td>{showPoint(s.doubled)}</td>
                                    <td className={s.bit === "1" ? "text-[#fde68a]" : "text-[#64748b]"}>{showPoint(s.result)}</td>
                                </tr>
                            ))}
                        </tbody>
                    </table>
                    <p className="mt-2 text-sm">
                        {k}·{showPoint(P)} = <strong className="text-[#86efac]">{showPoint(steps[steps.length - 1].result)}</strong> in {steps.length} doublings and {steps.filter((s) => s.bit === "1").length - 1} extra additions.
                    </p>
                </Box>
            )}
        </div>
    );
}

export function EcdhToyLab() {
    const [a, setA] = useState(Number(ECDH_ALICE));
    const [b, setB] = useState(Number(ECDH_BOB));
    const [eve, setEve] = useState<string>("");
    const A = mul(TOY17, BigInt(a), TOY17.G);
    const B = mul(TOY17, BigInt(b), TOY17.G);
    const s1 = mul(TOY17, BigInt(a), B);
    const s2 = mul(TOY17, BigInt(b), A);
    function attack() {
        let R: Point = null;
        for (let k = 1; k <= 19; k++) {
            R = add(TOY17, R, TOY17.G);
            if (R && A && R.x === A.x && R.y === A.y) return setEve(`Eve found a = ${k} after ${k} additions. With 2^256 points that takes forever.`);
        }
    }
    return (
        <div className="space-y-3">
            <div className="grid grid-cols-2 gap-3">
                <label className="block text-xs text-[#94a3b8]">
                    Alice: a = {a}
                    <input type="range" min={1} max={18} value={a} onChange={(e) => setA(Number(e.target.value))} className="w-full" aria-label="a" />
                </label>
                <label className="block text-xs text-[#94a3b8]">
                    Bob: b = {b}
                    <input type="range" min={1} max={18} value={b} onChange={(e) => setB(Number(e.target.value))} className="w-full" aria-label="b" />
                </label>
            </div>
            <Box title="Public keys and the shared point">
                <Mono className="block">A = a·G = {showPoint(A)}</Mono>
                <Mono className="block">B = b·G = {showPoint(B)}</Mono>
                <Mono className="block text-[#86efac]">a·B = {showPoint(s1)} and b·A = {showPoint(s2)} {showPoint(s1) === showPoint(s2) ? "✅ equal" : "❌"}</Mono>
            </Box>
            <div className="flex items-center gap-2">
                <Btn onClick={attack}>🕵 Eve: find a from A</Btn>
                <span className="text-sm">{eve}</span>
            </div>
            <Toy />
        </div>
    );
}

// ---------- P-256 ----------
const b64u = (b: Uint8Array) => btoa(String.fromCharCode(...b)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
const jwkFor = (Q: NonNullable<Point>, d?: bigint) => ({ kty: "EC", crv: "P-256", x: b64u(bytesFromBig(Q.x, 32)), y: b64u(bytesFromBig(Q.y, 32)), ...(d !== undefined ? { d: b64u(bytesFromBig(d, 32)) } : {}) });

export function P256Lab({ setAnswer }: LabProps) {
    const { alice, bobPublic } = useMemo(() => p256Keys(), []);
    const alicePub = useMemo(() => publicKey(P256, alice)!, [alice]);
    const [out, setOut] = useState<{ x: string; ms: number } | null>(null);
    const [web, setWeb] = useState("");
    function compute() {
        const t0 = performance.now();
        const S = ecdhShared(P256, alice, bobPublic)!;
        setOut({ x: S.x.toString(16).padStart(64, "0"), ms: performance.now() - t0 });
    }
    async function check() {
        try {
            const priv = await crypto.subtle.importKey("jwk", jwkFor(alicePub, alice), { name: "ECDH", namedCurve: "P-256" }, false, ["deriveBits"]);
            const pub = await crypto.subtle.importKey("jwk", jwkFor(bobPublic!), { name: "ECDH", namedCurve: "P-256" }, false, []);
            const bits = new Uint8Array(await crypto.subtle.deriveBits({ name: "ECDH", public: pub }, priv, 256));
            const S = ecdhShared(P256, alice, bobPublic)!;
            setWeb(hex(bits) === S.x.toString(16).padStart(64, "0") ? "✅ Web Crypto in your browser gets the same 32 bytes." : "❌ Web Crypto disagrees.");
        } catch (e) {
            setWeb(`Web Crypto could not run here: ${(e as Error).message}`);
        }
    }
    return (
        <div className="space-y-3">
            <Box title="Curve P-256 (secp256r1)">
                <Mono className="block">p = 2²⁵⁶ − 2²²⁴ + 2¹⁹² + 2⁹⁶ − 1</Mono>
                <Mono className="block">y² = x³ − 3x + b</Mono>
                <Mono className="block">G.x = {P256.G!.x.toString(16)}</Mono>
            </Box>
            <Box title="Alice (you)">
                <p className="text-xs text-[#94a3b8]">private key d</p>
                <Mono>{alice.toString(16).padStart(64, "0")}</Mono>
            </Box>
            <Box title="Bob's public key Q">
                <Mono className="block">x = {bobPublic!.x.toString(16).padStart(64, "0")}</Mono>
                <Mono className="block">y = {bobPublic!.y.toString(16).padStart(64, "0")}</Mono>
            </Box>
            <div className="flex flex-wrap gap-2">
                <Btn tone="go" onClick={compute}>Compute d·Q</Btn>
                <Btn onClick={() => void check()}>Check with Web Crypto</Btn>
            </div>
            {out && (
                <Box title="Shared secret (x coordinate)">
                    <Mono className="text-[#86efac]">{out.x}</Mono>
                    <Note>Computed in {out.ms.toFixed(0)} ms with BigInt. </Note>
                    <Btn onClick={() => setAnswer(out.x)}>Use as my answer</Btn>
                </Box>
            )}
            {web && <Note>{web}</Note>}
            <Toy>These keys come from public names. Real private keys are random and never shown.</Toy>
        </div>
    );
}

export function EcdsaLab({ answer, setAnswer }: LabProps) {
    const [msg, setMsg] = useState("");
    const d = useMemo(() => toyKey(), []);
    const Q = useMemo(() => publicKey(P256, d)!, [d]);
    const [web, setWeb] = useState("");
    const parts = /^([0-9a-f]{1,64}):([0-9a-f]{1,64})$/i.exec(answer.trim());
    const sig = parts ? { r: BigInt("0x" + parts[1]), s: BigInt("0x" + parts[2]) } : null;
    const verified = sig ? ecdsaVerify(P256, Q, sha256(utf8(msg)), sig) : null;
    function sign() {
        const s = ecdsaSign(P256, d, sha256(utf8(msg)));
        setAnswer(`${s.r.toString(16)}:${s.s.toString(16)}`);
    }
    async function webVerify() {
        if (!sig) return;
        try {
            const key = await crypto.subtle.importKey("jwk", jwkFor(Q), { name: "ECDSA", namedCurve: "P-256" }, false, ["verify"]);
            const ok = await crypto.subtle.verify({ name: "ECDSA", hash: "SHA-256" }, key, sigToRaw(P256, sig) as BufferSource, utf8(msg) as BufferSource);
            setWeb(ok ? "✅ Web Crypto verifies it too." : "❌ Web Crypto rejects it.");
        } catch (e) {
            setWeb(`Web Crypto could not run here: ${(e as Error).message}`);
        }
    }
    return (
        <div className="space-y-3">
            <Box title={`Public key of "${SIGNER_NAME}" (P-256)`}>
                <Mono className="block">x = {Q.x.toString(16)}</Mono>
                <Mono className="block">y = {Q.y.toString(16)}</Mono>
            </Box>
            <Field label="Message to sign" value={msg} onChange={setMsg} mono={false} />
            <div className="flex flex-wrap gap-2">
                <Btn tone="go" onClick={sign} disabled={!msg}>✍ Sign with the signer&apos;s key</Btn>
                <Btn onClick={() => void webVerify()} disabled={!sig}>Verify with Web Crypto</Btn>
            </div>
            <Box title="Signature r:s">
                <Mono>{answer || "(press Sign)"}</Mono>
                {verified !== null && <p className={`mt-1 text-sm ${verified ? "text-[#86efac]" : "text-[#fca5a5]"}`}>{verified ? "✅ Valid for the message above." : "❌ Does not verify for the message above. Edit the text to see how fragile a signature is."}</p>}
            </Box>
            {web && <Note>{web}</Note>}
            <Note>Sign: r = (k·G).x, s = k⁻¹(z + r·d) mod n, where z is the hash. Verify: u1 = z/s, u2 = r/s, check (u1·G + u2·Q).x = r. Our code derives k from the key and the hash, so the same message gives the same signature.</Note>
            <Toy>The signer&apos;s key is derived from a public name, so anyone can sign as &quot;{SIGNER_NAME}&quot;.</Toy>
        </div>
    );
}

export function NonceLeakLab() {
    const [shown, setShown] = useState(0);
    const [s1, s2] = NONCE_SIGS;
    const n = TOY_BIG.n;
    const z1 = hashToInt(TOY_BIG, sha256(utf8(NONCE_MSG1)));
    const z2 = hashToInt(TOY_BIG, sha256(utf8(NONCE_MSG2)));
    const rec = recoverKeyFromReusedNonce(TOY_BIG, sha256(utf8(NONCE_MSG1)), s1, sha256(utf8(NONCE_MSG2)), s2);
    const Q = publicKey(TOY_BIG, NONCE_D);
    const inv = modinv(s1.s - s2.s, n);
    return (
        <div className="space-y-3">
            <Box title={`Toy curve ${TOY_BIG.name}, order n = ${n}, G = ${showPoint(TOY_BIG.G)}`}>
                <Mono className="block">public key Q = {showPoint(Q)}</Mono>
            </Box>
            <Box title="Two signatures">
                <table className="w-full font-mono text-[12.5px]">
                    <thead className="text-left text-[#94a3b8]">
                        <tr><th>message</th><th>z = hash mod n</th><th>r</th><th>s</th></tr>
                    </thead>
                    <tbody>
                        <tr><td>{NONCE_MSG1}</td><td>{String(z1)}</td><td className="text-[#fde68a]">{String(s1.r)}</td><td>{String(s1.s)}</td></tr>
                        <tr><td>{NONCE_MSG2}</td><td>{String(z2)}</td><td className="text-[#fde68a]">{String(s2.r)}</td><td>{String(s2.s)}</td></tr>
                    </tbody>
                </table>
                <p className={`mt-1 text-sm ${s1.r === s2.r ? "text-[#fca5a5]" : ""}`}>{s1.r === s2.r ? "Both r are equal, so the same nonce k was used." : "The r values differ."}</p>
            </Box>
            <div className="flex gap-2">
                <Btn onClick={() => setShown(Math.min(shown + 1, 3))}>Next step ({shown}/3)</Btn>
                <Btn onClick={() => setShown(0)}>Hide</Btn>
            </div>
            {shown >= 1 && (
                <Box title="1. Subtract the two equations">
                    <Mono className="block">s1 = k⁻¹(z1 + r·d), s2 = k⁻¹(z2 + r·d)</Mono>
                    <Mono className="block">s1 − s2 = k⁻¹(z1 − z2)  ⇒  k = (z1 − z2) / (s1 − s2) mod n</Mono>
                </Box>
            )}
            {shown >= 2 && rec && (
                <Box title="2. Compute k">
                    <Mono className="block">z1 − z2 = {String(((z1 - z2) % n + n) % n)}, s1 − s2 = {String(((s1.s - s2.s) % n + n) % n)}, inverse = {String(inv)}</Mono>
                    <Mono className="block text-[#86efac]">k = {String(rec.k)}</Mono>
                </Box>
            )}
            {shown >= 3 && rec && (
                <Box title="3. Solve s1 = k⁻¹(z1 + r·d) for d">
                    <Mono className="block">d = (s1·k − z1) / r mod n</Mono>
                    <Mono className="block text-[#86efac]">d = {String(rec.d)}</Mono>
                    <Note>Check: d·G = {showPoint(publicKey(TOY_BIG, rec.d))} equals Q.</Note>
                </Box>
            )}
            <Toy>A 14-bit curve. Real attacks on real curves work the same way, with bigger numbers.</Toy>
        </div>
    );
}

export function X25519Lab({ setAnswer }: LabProps) {
    const [out, setOut] = useState("");
    const [web, setWeb] = useState("");
    const pub = hex(x25519Public(X_ALICE));
    function compute() {
        const t0 = performance.now();
        const s = hex(x25519(X_ALICE, X_BOB_PUB));
        setOut(s);
        setWeb(`Computed in ${(performance.now() - t0).toFixed(0)} ms: 255 ladder steps of field arithmetic mod 2²⁵⁵ − 19.`);
    }
    return (
        <div className="space-y-3">
            <Box title="RFC 7748 section 6.1 example keys">
                <p className="text-xs text-[#94a3b8]">Alice&apos;s private key (32 bytes)</p>
                <Mono>{hex(X_ALICE)}</Mono>
                <p className="mt-1 text-xs text-[#94a3b8]">Alice&apos;s public key = X25519(a, 9)</p>
                <Mono>{pub}</Mono>
                <p className="mt-1 text-xs text-[#94a3b8]">Bob&apos;s public key</p>
                <Mono>{hex(X_BOB_PUB)}</Mono>
            </Box>
            <Btn tone="go" onClick={compute}>Compute X25519(a, B)</Btn>
            {out && (
                <Box title="Shared secret">
                    <Mono className="text-[#86efac]">{out}</Mono>
                    <div className="mt-2"><Btn onClick={() => setAnswer(out)}>Use as my answer</Btn></div>
                </Box>
            )}
            {web && <Note>{web}</Note>}
            <Note>The private key is &quot;clamped&quot; first: the lowest 3 bits are cleared, bit 254 is set, bit 255 is cleared. Then the Montgomery ladder works on the x coordinate only, with swaps that do not depend on secret bits when done in constant time.</Note>
            <Toy>This BigInt code is not constant-time. Use libsodium or Web Crypto.</Toy>
        </div>
    );
}

export { bigFromBytes, tryHex };
