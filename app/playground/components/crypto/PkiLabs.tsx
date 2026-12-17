"use client";

import { useMemo, useState } from "react";
import { INTERMEDIATE, ROOT, TODAY, TRUST_STORE, makeLeaf, scenarios, validateChain, type Cert } from "../../crypto-lab/certs";
import { egcd } from "../../crypto-lab/modular";
import { rsaDecrypt, rsaDouble, rsaEncrypt, rsaGuessPlaintext, rsaKeygen } from "../../crypto-lab/rsa";
import { RSA, RSA_CIPHER } from "../../crypto-lab/missions";
import { Box, Btn, Field, Mono, Note, Toy, type LabProps } from "./ui";

const B_0 = BigInt("0");
const B_2 = BigInt("2");
const B_100 = BigInt("100");

const int = (s: string): bigint | null => (/^\d{1,12}$/.test(s.trim()) ? BigInt(s.trim()) : null);

export function RsaKeyLab() {
    const [p, setP] = useState("61");
    const [q, setQ] = useState("53");
    const [e, setE] = useState("17");
    const [m, setM] = useState("65");
    const [P, Q, E, M] = [int(p), int(q), int(e), int(m)];
    const key = P && Q && E ? rsaKeygen(P, Q, E) : null;
    const steps = useMemo(() => {
        if (!key) return [];
        const out: string[] = [];
        let [r0, r1] = [key.phi, key.e];
        while (r1 !== B_0) {
            out.push(`${r0} = ${r0 / r1} · ${r1} + ${r0 % r1}`);
            [r0, r1] = [r1, r0 % r1];
        }
        return out;
    }, [key]);
    const c = key && M !== null && M < key.n ? rsaEncrypt(M, key) : null;
    return (
        <div className="space-y-3">
            <div className="grid grid-cols-3 gap-2">
                <Field label="prime p" value={p} onChange={setP} />
                <Field label="prime q" value={q} onChange={setQ} />
                <Field label="public e" value={e} onChange={setE} />
            </div>
            {!key && <Note>Pick two different primes and an e that has no common factor with (p−1)(q−1).</Note>}
            {key && (
                <>
                    <Box title="Key">
                        <Mono className="block">n = p·q = {String(key.n)}</Mono>
                        <Mono className="block">φ = (p−1)(q−1) = {String(key.phi)}</Mono>
                        <Mono className="block">gcd(e, φ) = {String(egcd(key.e, key.phi).g)}</Mono>
                        <Note>The private exponent d is the inverse of e mod φ. Euclid on (φ, e):</Note>
                        <Mono className="block text-[#94a3b8]">{steps.join("   |   ")}</Mono>
                        <Note>Work the steps backwards to find d, or try values. Then check e·d mod φ = 1.</Note>
                    </Box>
                    <Field label="Message m (a number below n)" value={m} onChange={setM} />
                    {c !== null && M !== null && (
                        <Box title="Encrypt, sign">
                            <Mono className="block">c = m^e mod n = {String(c)}</Mono>
                            <Mono className="block text-[#86efac]">decrypt: c^d mod n = {String(rsaDecrypt(c, key))}</Mono>
                            <Note>Signing is the same with d first: sig = m^d mod n, and anyone checks sig^e mod n = m.</Note>
                        </Box>
                    )}
                </>
            )}
            <Toy>3233 is easy to factor by hand. Real RSA moduli have 2048 bits or more.</Toy>
        </div>
    );
}

export function RsaPadLab() {
    const [r, setR] = useState<{ m: bigint | null; ms: number } | null>(null);
    const demo = rsaEncrypt(B_100, RSA);
    return (
        <div className="space-y-3">
            <Box title="Public key and the intercepted ballot">
                <Mono className="block">n = {String(RSA.n)}, e = {String(RSA.e)}</Mono>
                <Mono className="block text-[#fde68a]">c = {String(RSA_CIPHER)}</Mono>
            </Box>
            <Btn
                tone="go"
                onClick={() => {
                    const t0 = performance.now();
                    setR({ m: rsaGuessPlaintext(RSA_CIPHER, RSA), ms: performance.now() - t0 });
                }}
            >
                🔎 Try every m
            </Btn>
            {r && (
                <Box title="Result">
                    <Mono className="text-[#86efac]">{r.m === null ? "no match" : `m^17 mod 3233 = ${String(RSA_CIPHER)} for m = ${String(r.m)}`}</Mono>
                    <Note>Found in {r.ms.toFixed(1)} ms. The cipher is deterministic, so any guessable message falls. Padding (OAEP) mixes in fresh randomness so equal messages give different ciphertexts.</Note>
                </Box>
            )}
            <Box title="Another textbook-RSA flaw: malleability">
                <Mono className="block">c(100) = {String(demo)}. Multiply by 2^e = {String(rsaEncrypt(B_2, RSA))}:</Mono>
                <Mono className="block">c′ = {String(rsaDouble(demo, RSA))} decrypts to {String(rsaDecrypt(rsaDouble(demo, RSA), RSA))} = 2 · 100</Mono>
                <Note>An attacker can change the hidden number without knowing it. Use OAEP for encryption and PSS for signatures, from a vetted library.</Note>
            </Box>
        </div>
    );
}

function CertCard({ c, bad }: { c: Cert; bad?: boolean }) {
    return (
        <div className={`rounded-xl border-2 p-2 text-xs ${bad ? "border-[#fb7185]" : "border-[#334155]"} bg-[#0f172a]`}>
            <p className="font-bold text-[#fde68a]">{c.isCA ? "CA" : "Leaf"}: {c.subject}</p>
            <p className="text-[#94a3b8]">issuer: {c.issuer}</p>
            {c.san.length > 0 && <p className="text-[#cbd5e1]">names: {c.san.join(", ")}</p>}
            <p className="text-[#94a3b8]">days {c.notBefore} to {c.notAfter} · serial {c.serial}</p>
            <p className="font-mono text-[10.5px] break-all text-[#64748b]">key {c.publicKey.slice(2, 22)}… sig {c.signature.slice(0, 20)}…</p>
        </div>
    );
}

export function IssueLab({ answer, setAnswer }: LabProps) {
    const [names, setNames] = useState("");
    const [from, setFrom] = useState("900");
    const [to, setTo] = useState("1200");
    const san = names.split(",").map((s) => s.trim()).filter(Boolean);
    const nb = Number(from);
    const na = Number(to);
    const valid = Number.isFinite(nb) && Number.isFinite(na) && from.trim() !== "" && to.trim() !== "";
    const leaf = useMemo(() => (valid ? makeLeaf({ san, notBefore: nb, notAfter: na }) : null), [valid, names, nb, na]); // eslint-disable-line react-hooks/exhaustive-deps
    const problems = leaf ? validateChain([leaf, INTERMEDIATE, ROOT], "shop.example", TODAY, TRUST_STORE) : ["Enter numbers for the dates."];
    function set(n: string, f: string, t: string) {
        setNames(n);
        setFrom(f);
        setTo(t);
        setAnswer(JSON.stringify({ san: n.split(",").map((s) => s.trim()).filter(Boolean), notBefore: Number(f), notAfter: Number(t) }));
    }
    return (
        <div className="space-y-3">
            <Box title="Chain the client will check (today = day 1000)">
                <div className="grid gap-2">
                    <CertCard c={ROOT} />
                    <CertCard c={INTERMEDIATE} />
                    {leaf ? <CertCard c={leaf} bad={problems.length > 0} /> : null}
                </div>
            </Box>
            <Field label="Names (SAN), separated by commas" value={names} onChange={(s) => set(s, from, to)} mono={false} placeholder="shop.example, www.shop.example" />
            <div className="grid grid-cols-2 gap-2">
                <Field label="Valid from (day)" value={from} onChange={(s) => set(names, s, to)} />
                <Field label="Valid until (day)" value={to} onChange={(s) => set(names, from, s)} />
            </div>
            <Box title="Client says">
                {problems.length === 0 ? <p className="text-sm text-[#86efac]">✅ The chain is accepted for shop.example.</p> : problems.map((p) => <p key={p} className="text-sm text-[#fca5a5]">❌ {p}</p>)}
            </Box>
            {answer && <Note>Your answer box holds the JSON for these fields.</Note>}
            <Toy>The keys in this chain come from public names, so anyone can forge it.</Toy>
        </div>
    );
}

export function PickLab({ setAnswer }: LabProps) {
    const [results, setResults] = useState<Record<string, string[]>>({});
    const sc = useMemo(() => scenarios(), []);
    return (
        <div className="space-y-3">
            {sc.map((s) => (
                <Box key={s.name} title={`Chain ${s.name}`}>
                    <div className="grid gap-2 sm:grid-cols-3">
                        {s.chain.map((c, i) => (
                            <CertCard key={i} c={c} bad={results[s.name]?.length > 0} />
                        ))}
                    </div>
                    <div className="mt-2 flex flex-wrap items-center gap-2">
                        <Btn onClick={() => setResults((r) => ({ ...r, [s.name]: validateChain(s.chain, "shop.example", TODAY, TRUST_STORE) }))}>Validate chain {s.name}</Btn>
                        <Btn tone="go" onClick={() => setAnswer(s.name)}>This one is fine ({s.name})</Btn>
                    </div>
                    {results[s.name] && (results[s.name].length === 0 ? <p className="mt-1 text-sm text-[#86efac]">✅ No problems.</p> : results[s.name].map((p) => <p key={p} className="mt-1 text-sm text-[#fca5a5]">❌ {p}</p>))}
                </Box>
            ))}
            <Note>The client is visiting shop.example on day 1000. Its trust store holds one root: &quot;Toy Root CA&quot;, with a specific public key.</Note>
        </div>
    );
}
