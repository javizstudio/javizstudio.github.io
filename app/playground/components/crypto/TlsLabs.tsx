"use client";

import { useMemo, useState } from "react";
import { bytesFromBig, concat, fromHex, hex, tryHex, utf8 } from "../../crypto-lab/bytes";
import { TODAY, TRUST_STORE, validateChain } from "../../crypto-lab/certs";
import { hkdfExpand, hkdfExtract, keySchedule } from "../../crypto-lab/hkdf";
import { HKDF_IKM, HKDF_INFO, HKDF_SALT, PFS_SESSIONS, RFC8448, RSA, eveReads } from "../../crypto-lab/missions";
import { rsaDecrypt, rsaEncrypt } from "../../crypto-lab/rsa";
import { DOWNGRADE_TLS11, DOWNGRADE_TLS12, EXTENSIONS, REQUIRED_EXTENSIONS, clientChecks, clientHello, downgradeDetected, handshake, type ExtName } from "../../crypto-lab/tls";
import { x25519Public } from "../../crypto-lab/ec";
import { sha256 } from "../../crypto-lab/sha256";
import { Box, Btn, Field, HexView, Mono, Note, Toy, type LabProps } from "./ui";

const B_0 = BigInt("0");
const B_1234 = BigInt("1234");
const B_2345 = BigInt("2345");

export function HkdfLab() {
    const [ikm, setIkm] = useState(hex(HKDF_IKM));
    const [salt, setSalt] = useState(hex(HKDF_SALT));
    const [info, setInfo] = useState(hex(HKDF_INFO));
    const [len, setLen] = useState("42");
    const [ran, setRan] = useState(false);
    const [I, S, F] = [tryHex(ikm), tryHex(salt), tryHex(info)];
    const L = Number(len);
    const ok = I && S && F && Number.isInteger(L) && L > 0 && L <= 255 * 32;
    const prk = ok ? hkdfExtract(S, I) : null;
    const okm = ok && prk ? hkdfExpand(prk, F, L) : null;
    return (
        <div className="space-y-3">
            <Note>RFC 5869 test case 1 is filled in. Edit any field and press Run.</Note>
            <Field label="IKM (input key material, hex)" value={ikm} onChange={setIkm} />
            <Field label="salt (hex)" value={salt} onChange={setSalt} />
            <Field label="info (hex)" value={info} onChange={setInfo} />
            <Field label="L (output length in bytes)" value={len} onChange={setLen} />
            <Btn tone="go" disabled={!ok} onClick={() => setRan(true)}>▶ Run</Btn>
            {ran && ok && prk && okm && (
                <>
                    <Box title="Extract: PRK = HMAC-SHA256(salt, IKM)">
                        <Mono>{hex(prk)}</Mono>
                    </Box>
                    <Box title="Expand: T(i) = HMAC(PRK, T(i−1) ‖ info ‖ i), OKM = T(1) ‖ T(2) ‖ …, cut to L bytes">
                        <HexView hex={hex(okm)} mark={32} className="text-[#86efac]" />
                        <Note>The first 16 bytes (32 hex digits) are highlighted.</Note>
                    </Box>
                </>
            )}
        </div>
    );
}

const EXT_INFO: Record<ExtName, string> = {
    server_name: "SNI: which site you want (shop.example)",
    supported_groups: "key exchange groups you can do (x25519)",
    signature_algorithms: "signature types you accept (ecdsa_secp256r1_sha256)",
    supported_versions: "says TLS 1.3 is supported",
    key_share: "your X25519 public key, sent right away",
    psk_key_exchange_modes: "how a resumed session may be keyed",
    early_data: "0-RTT: send data in the first flight (needs a PSK)",
};

export function HelloLab({ answer, setAnswer }: LabProps) {
    const chosen = answer.split(",").map((s) => s.trim()).filter(Boolean);
    const exts = chosen.filter((c): c is ExtName => c in EXTENSIONS);
    const pub = useMemo(() => x25519Public(fromHex("49af42ba7f7994852d713ef2784bcbcaa7911de26adc5642cb634540e7ea5005")), []);
    const msg = clientHello("shop.example", pub, exts);
    function toggle(e: ExtName) {
        const next = chosen.includes(e) ? chosen.filter((c) => c !== e) : [...chosen, e];
        setAnswer(next.join(","));
    }
    return (
        <div className="space-y-3">
            <div className="space-y-1">
                {(Object.keys(EXTENSIONS) as ExtName[]).map((e) => (
                    <label key={e} className="flex items-start gap-2 rounded-lg bg-[#111c33] px-2 py-1 text-sm">
                        <input type="checkbox" checked={chosen.includes(e)} onChange={() => toggle(e)} className="mt-1" />
                        <span>
                            <Mono className="text-[#fde68a]">{e}</Mono> <span className="text-[#94a3b8]">{EXT_INFO[e]}</span>
                        </span>
                    </label>
                ))}
            </div>
            <Box title={`Your ClientHello: ${msg.length} bytes`}>
                <Mono className="text-[#94a3b8]">{hex(msg.slice(0, 4))} (type 01, length)</Mono>
                <Mono className="mt-1 block">{hex(msg.slice(4))}</Mono>
                <Note>Starts with 0303 (legacy version), 32 random bytes, an empty session id, the cipher suite 1301 (TLS_AES_128_GCM_SHA256), then the extensions you ticked.</Note>
            </Box>
            <Note>A normal first visit needs: {REQUIRED_EXTENSIONS.join(", ")}.</Note>
        </div>
    );
}

export function ScheduleLab() {
    const ks = useMemo(() => keySchedule(RFC8448.shared, RFC8448.helloHash), []);
    const rows: [string, string, string][] = [
        ["early secret", hex(ks.early), "HKDF-Extract(salt = 0, IKM = 0)"],
        ["derived", hex(ks.derivedEarly), 'Derive-Secret(early, "derived", "")'],
        ["handshake secret", hex(ks.handshake), "HKDF-Extract(salt = derived, IKM = ECDHE shared secret)"],
        ["client handshake traffic", hex(ks.clientHs), 'Derive-Secret(handshake, "c hs traffic", hash(ClientHello‖ServerHello))'],
        ["server handshake traffic", hex(ks.serverHs), 'Derive-Secret(handshake, "s hs traffic", same hash)'],
        ["server write key (16 bytes)", hex(ks.serverHsKeys.key), 'HKDF-Expand-Label(server traffic, "key", "", 16)'],
        ["server write IV (12 bytes)", hex(ks.serverHsKeys.iv), 'HKDF-Expand-Label(server traffic, "iv", "", 12)'],
        ["master secret", hex(ks.master), "HKDF-Extract(salt = derived(handshake), IKM = 0)"],
    ];
    return (
        <div className="space-y-2">
            <Box title="Inputs from RFC 8448 (simple 1-RTT trace)">
                <p className="text-xs text-[#94a3b8]">ECDHE shared secret (X25519)</p>
                <Mono>{hex(RFC8448.shared)}</Mono>
                <p className="mt-1 text-xs text-[#94a3b8]">Transcript hash of ClientHello ‖ ServerHello</p>
                <Mono>{hex(RFC8448.helloHash)}</Mono>
            </Box>
            {rows.map(([name, v, how], i) => (
                <div key={name} className="relative rounded-xl border border-[#334155] bg-[#111c33] p-2">
                    <p className="text-sm font-bold text-[#93c5fd]">{i + 1}. {name}</p>
                    <p className="text-[11px] text-[#94a3b8]">{how}</p>
                    <Mono className={name.includes("IV") ? "text-[#86efac]" : ""}>{v}</Mono>
                </div>
            ))}
            <Note>Each line comes from the lines before it. The values equal the ones printed in RFC 8448 (our tests check every one).</Note>
        </div>
    );
}

export function HandshakeSvg({ steps, at }: { steps: { name: string; from: "client" | "server"; secure: boolean }[]; at: number }) {
    const rowH = 38;
    const H = 40 + steps.length * rowH;
    return (
        <svg viewBox={`0 0 520 ${H}`} className="w-full rounded-2xl bg-[#0f172a]" role="img" aria-label="TLS 1.3 handshake sequence">
            <text x={70} y={22} textAnchor="middle" fontSize={14} fontWeight={700} fill="#93c5fd">Client</text>
            <text x={450} y={22} textAnchor="middle" fontSize={14} fontWeight={700} fill="#93c5fd">Server</text>
            <line x1={70} y1={30} x2={70} y2={H - 6} stroke="#475569" strokeWidth={2} />
            <line x1={450} y1={30} x2={450} y2={H - 6} stroke="#475569" strokeWidth={2} />
            {steps.map((s, i) => {
                const y = 56 + i * rowH;
                const [x1, x2] = s.from === "client" ? [70, 450] : [450, 70];
                const c = i === at ? "#fde68a" : i < at ? "#60a5fa" : "#475569";
                const mid = 260;
                return (
                    <g key={i} opacity={i <= at ? 1 : 0.55}>
                        <line x1={x1} y1={y} x2={x2 + (x2 > x1 ? -8 : 8)} y2={y} stroke={c} strokeWidth={i === at ? 3.5 : 2.5} />
                        <path d={`M ${x2} ${y} l ${x2 > x1 ? -9 : 9} -5 l 0 10 z`} fill={c} />
                        <rect x={mid - 92} y={y - 21} width={184} height={17} rx={8} fill="#0f172a" />
                        <text x={mid} y={y - 8} textAnchor="middle" fontSize={12.5} fontWeight={i === at ? 700 : 500} fill={i === at ? "#fde68a" : "#e2e8f0"}>
                            {s.secure ? "🔒 " : ""}{s.name}
                        </text>
                    </g>
                );
            })}
        </svg>
    );
}

export function HandshakeLab() {
    const h = useMemo(() => handshake(), []);
    const [at, setAt] = useState(0);
    const [plain, setPlain] = useState(false);
    const st = h.steps[at];
    const rec = st.secure;
    return (
        <div className="space-y-3">
            <HandshakeSvg steps={h.steps} at={at} />
            <div className="flex flex-wrap items-center gap-2">
                <Btn onClick={() => setAt(Math.max(0, at - 1))} disabled={at === 0}>← Back</Btn>
                <Btn tone="go" onClick={() => setAt(Math.min(h.steps.length - 1, at + 1))} disabled={at === h.steps.length - 1}>Next →</Btn>
                <span className="text-sm text-[#94a3b8]">Step {at + 1} of {h.steps.length}</span>
            </div>
            <Box title={`${st.from === "client" ? "Client → Server" : "Server → Client"}: ${st.name}`}>
                <p className="text-sm">{st.what}</p>
                {st.fields?.map(([k, v]) => (
                    <p key={k} className="mt-1 text-xs">
                        <span className="text-[#93c5fd]">{k}:</span> <Mono>{v}</Mono>
                    </p>
                ))}
                {st.secrets?.map(([k, v]) => (
                    <p key={k} className="mt-1 text-xs">
                        <span className="text-[#fda4af]">🔑 {k}:</span> <Mono>{v}</Mono>
                    </p>
                ))}
            </Box>
            <Box title={`Packet view (${st.bytes.length} bytes on the wire)`}>
                {rec && st.plain && (
                    <label className="mb-1 flex items-center gap-2 text-xs text-[#94a3b8]">
                        <input type="checkbox" checked={plain} onChange={(e) => setPlain(e.target.checked)} /> Show what the receiver sees after decrypting (an eavesdropper cannot)
                    </label>
                )}
                {plain && st.plain ? (
                    <Mono className="text-[#86efac]">{hex(st.plain).slice(0, 600)}{st.plain.length * 2 > 600 ? "…" : ""}</Mono>
                ) : (
                    <p className="font-mono text-[12.5px] break-all">
                        <span className="text-[#fde68a]">{hex(st.bytes.slice(0, 5))}</span>
                        <span className="text-[#e2e8f0]">{hex(st.bytes.slice(5, rec ? st.bytes.length - 16 : st.bytes.length)).slice(0, 560)}{st.bytes.length * 2 > 600 ? "…" : ""}</span>
                        {rec && <span className="text-[#fda4af]">{hex(st.bytes.slice(-16))}</span>}
                    </p>
                )}
                <Note>
                    Yellow: the 5-byte record header ({rec ? "17 03 03 = application_data, TLS 1.2 on the wire for compatibility, then the length" : "16 = handshake, then version and length"}). {rec ? "Pink: the 16-byte AES-GCM tag." : "These bytes are plain, anyone can read them."}
                </Note>
            </Box>
            <Note>1-RTT: the client can send its request right after its Finished, one round trip after the first message. With a pre-shared key from an earlier visit (PSK), 0-RTT data can ride along with the ClientHello, but it can be replayed, so use it only for requests that are safe to repeat.</Note>
        </div>
    );
}

export function MitmLab() {
    const [who, setWho] = useState<"honest" | "mallory" | null>(null);
    const result = useMemo(() => {
        if (!who) return null;
        const h = handshake(who === "mallory" ? { leafKeyName: "mallory key" } : {});
        return { h, r: clientChecks(h, "shop.example", (c) => validateChain(c, "shop.example", TODAY, TRUST_STORE)) };
    }, [who]);
    const order = ["ServerHello", "EncryptedExtensions", "Certificate", "CertificateVerify", "Finished"];
    return (
        <div className="space-y-3">
            <Box title="Two servers">
                <p className="text-sm">The honest server owns the private key of its certificate. Mallory forwards the same certificate chain but signs with her own key.</p>
            </Box>
            <div className="flex flex-wrap gap-2">
                <Btn onClick={() => setWho("honest")}>Connect to the honest server</Btn>
                <Btn tone="warn" onClick={() => setWho("mallory")}>Connect through Mallory</Btn>
            </div>
            {result && (
                <Box title="What the client does">
                    <ol className="space-y-1 text-sm">
                        {order.map((n) => {
                            const failIndex = result.r.ok ? order.length : order.indexOf(result.r.failedAt ?? "");
                            const i = order.indexOf(n);
                            return (
                                <li key={n} className={i < failIndex ? "text-[#86efac]" : i === failIndex ? "font-bold text-[#fca5a5]" : "text-[#64748b]"}>
                                    {i < failIndex ? "✅" : i === failIndex ? "❌" : "·"} {n}
                                </li>
                            );
                        })}
                    </ol>
                    <p className={`mt-2 text-sm ${result.r.ok ? "text-[#86efac]" : "text-[#fca5a5]"}`}>{result.r.ok ? "The handshake completes. The client trusts the server." : `Alert. Connection aborted at ${result.r.failedAt}: ${result.r.reason}`}</p>
                </Box>
            )}
            <Note>The chain is public, so Mallory can copy it. The signature in CertificateVerify covers the whole transcript, including the key shares, so she cannot reuse an old one either.</Note>
        </div>
    );
}

export function DowngradeLab() {
    const [word, setWord] = useState("DOWNGRD");
    const [ver, setVer] = useState<"1.3" | "1.2" | "1.1">("1.2");
    const tail = ver === "1.3" ? sha256(utf8("x")).slice(0, 8) : ver === "1.2" ? DOWNGRADE_TLS12 : DOWNGRADE_TLS11;
    const random = concat(sha256(utf8("server random")).slice(0, 24), tail);
    const caught = downgradeDetected(random, true);
    return (
        <div className="space-y-3">
            <Box title="ASCII to hex">
                <Field label="Text" value={word} onChange={setWord} mono={false} max={16} />
                <Mono className="mt-1 block text-[#fde68a]">{hex(utf8(word))}</Mono>
                <Note>Add the byte 01 at the end for TLS 1.2, or 00 for TLS 1.1 and older.</Note>
            </Box>
            <div className="flex flex-wrap gap-2">
                {(["1.3", "1.2", "1.1"] as const).map((v) => (
                    <Btn key={v} tone={ver === v ? "go" : "plain"} onClick={() => setVer(v)}>
                        Server negotiates TLS {v}
                    </Btn>
                ))}
            </div>
            <Box title="ServerHello.random (32 bytes)">
                <p className="font-mono text-[12.5px] break-all">
                    <span className="text-[#94a3b8]">{hex(random.slice(0, 24))}</span>
                    <span className="text-[#fde68a]">{hex(random.slice(24))}</span>
                </p>
                <p className={`mt-2 text-sm ${caught ? "text-[#fca5a5]" : "text-[#86efac]"}`}>{caught ? "🚨 A TLS 1.3 client sees the marker and aborts: someone forced a downgrade." : ver === "1.3" ? "✅ A normal TLS 1.3 connection: random bytes, no marker." : ""}</p>
            </Box>
        </div>
    );
}

export function PfsLab() {
    const [leaked, setLeaked] = useState(false);
    const [tried, setTried] = useState<Record<number, string>>({});
    const secrets = useMemo(() => [B_1234, B_2345, B_0], []);
    function attempt(id: number, kind: "rsa" | "ecdhe") {
        if (!eveReads(kind)) {
            setTried((t) => ({ ...t, [id]: "❌ The session key came from ephemeral keys that were deleted after the handshake. The long-term key only signed. Nothing to decrypt with." }));
            return;
        }
        const c = rsaEncrypt(secrets[id - 1], RSA);
        const got = rsaDecrypt(c, RSA);
        setTried((t) => ({ ...t, [id]: `✅ The pre-master secret was encrypted to the server's RSA key. c = ${String(c)}, c^d mod n = ${String(got)}. Eve rebuilds the session keys and reads everything.` }));
    }
    return (
        <div className="space-y-3">
            <Btn tone="warn" onClick={() => setLeaked(true)} disabled={leaked}>{leaked ? "🔓 The server key has leaked" : "Leak the server's long-term key"}</Btn>
            {PFS_SESSIONS.map((s) => (
                <Box key={s.id} title={`Recorded session ${s.id}: ${s.kind === "rsa" ? "RSA key transport (old TLS 1.2 suites)" : "ephemeral ECDHE (TLS 1.3)"}`}>
                    <p className="text-sm">{s.kind === "rsa" ? "The client picked a random secret and encrypted it with the server's RSA public key." : "Both sides made throw-away X25519 keys. The certificate key only signed the handshake."}</p>
                    <Btn onClick={() => attempt(s.id, s.kind)} disabled={!leaked}>Try to decrypt</Btn>
                    {tried[s.id] && <p className={`mt-2 text-sm ${tried[s.id].startsWith("✅") ? "text-[#fca5a5]" : "text-[#86efac]"}`}>{tried[s.id]}</p>}
                </Box>
            ))}
            <Toy>The RSA part uses the toy key n = 3233.</Toy>
        </div>
    );
}

export { bytesFromBig };
