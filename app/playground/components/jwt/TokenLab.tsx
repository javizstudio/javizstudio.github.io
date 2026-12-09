"use client";

import { useState } from "react";
import type { Control, Lab } from "../../jwt-workshop/lab";
import { KID_CURRENT, KID_OLD } from "../../jwt-workshop/keys";
import { Btn, Card, Mono } from "./ui";

/** The token inspector: split, decode, edit, sign, verify, clock, crack. Each mission turns on only the controls it needs. */
export function TokenLab({ lab, onChange, onVerify }: { lab: Lab; onChange: () => void; onVerify: (keyChoice: string | null) => void }) {
    const [keyChoice, setKeyChoice] = useState<string | null>(null);
    const has = (c: Control) => lab.has(c);
    const parts = lab.token.split(".");
    const last = lab.last;

    return (
        <div className="flex flex-col gap-3">
            <Card title="🔍 The token" accent="#6366f1">
                <div className="overflow-x-auto rounded-xl bg-[#0f172a] p-3 font-mono text-[12px] leading-relaxed break-all text-[#e2e8f0]">
                    <span className="text-[#f472b6]">{parts[0] ?? ""}</span>
                    <span className="text-[#94a3b8]">.</span>
                    <span className="text-[#7dd3fc]">{parts[1] ?? ""}</span>
                    <span className="text-[#94a3b8]">.</span>
                    <span className="text-[#4ade80]">{parts[2] ?? ""}</span>
                </div>
                <p className="mt-2 text-xs text-muted-foreground">
                    <span className="text-[#f472b6]">pink = header</span> · <span className="text-[#7dd3fc]">blue = payload</span> · <span className="text-[#4ade80]">green = signature</span>
                </p>
                {!lab.decoded && (
                    <Btn
                        tone="go"
                        onClick={() => {
                            lab.markDecoded();
                            onChange();
                        }}
                    >
                        🔍 Decode
                    </Btn>
                )}
            </Card>

            {(lab.decoded || has("claims")) && (
                <div className="grid gap-3 sm:grid-cols-2">
                    <Card title="Header">
                        {has("algEdit") ? (
                            <textarea
                                value={lab.headerText}
                                onChange={(e) => {
                                    lab.setHeaderText(e.target.value);
                                    onChange();
                                }}
                                spellCheck={false}
                                rows={6}
                                aria-label="Header JSON"
                                className="w-full resize-none rounded-lg border-2 border-border bg-background p-2 font-mono text-xs"
                            />
                        ) : (
                            <pre className="overflow-x-auto rounded-lg bg-muted p-2 font-mono text-xs">{lab.headerText}</pre>
                        )}
                    </Card>
                    <Card title="Payload">
                        {has("claims") ? (
                            <textarea
                                value={lab.payloadText}
                                onChange={(e) => {
                                    lab.setPayloadText(e.target.value);
                                    onChange();
                                }}
                                spellCheck={false}
                                rows={6}
                                aria-label="Payload JSON"
                                className="w-full resize-none rounded-lg border-2 border-border bg-background p-2 font-mono text-xs"
                            />
                        ) : (
                            <pre className="overflow-x-auto rounded-lg bg-muted p-2 font-mono text-xs">{lab.payloadText}</pre>
                        )}
                    </Card>
                </div>
            )}
            {lab.jsonError && <p className="rounded-xl border-2 border-[#f59e0b] bg-[#fffbeb] p-2 text-xs text-[#78350f]">⚠ {lab.jsonError}</p>}

            {has("algEdit") && (
                <Card title="Algorithm" accent="#f59e0b">
                    <div className="flex flex-wrap gap-2">
                        {["HS256", "RS256", "none"].map((a) => (
                            <Btn
                                key={a}
                                small
                                tone={lab.header?.alg === a ? "warn" : "plain"}
                                onClick={() => {
                                    lab.setAlg(a);
                                    onChange();
                                }}
                            >
                                {a}
                            </Btn>
                        ))}
                    </div>
                </Card>
            )}

            {has("sign") && (
                <Card title="✍ Sign" accent="#4ade80">
                    {lab.seed.serverKeys === "hmac" ? (
                        <div className="flex flex-wrap items-end gap-2">
                            <label className="flex flex-1 flex-col gap-0.5 text-xs font-semibold">
                                Sign with (HS256 secret)
                                <input
                                    value={lab.signWith}
                                    onChange={(e) => {
                                        lab.setSignWith(e.target.value);
                                        onChange();
                                    }}
                                    spellCheck={false}
                                    autoComplete="off"
                                    className="min-w-40 rounded-lg border-2 border-border bg-background px-2 py-1 font-mono text-sm"
                                />
                            </label>
                            {has("secret") && (
                                <Btn
                                    small
                                    onClick={() => {
                                        lab.setSignWith(lab.serverSecret);
                                        onChange();
                                    }}
                                >
                                    Use the server secret
                                </Btn>
                            )}
                            <Btn
                                small
                                onClick={() => {
                                    lab.setSignWith(lab.publicKeyText, true);
                                    onChange();
                                }}
                                title="For the algorithm-confusion mission: sign HS256 using the server's own public key TEXT as the secret"
                            >
                                Use the server&apos;s public key text
                            </Btn>
                        </div>
                    ) : (
                        <p className="text-xs text-muted-foreground">This token&apos;s alg needs a private key. Switch alg to HS256 above to sign it yourself.</p>
                    )}
                    <Btn
                        tone="go"
                        onClick={async () => {
                            await lab.sign();
                            onChange();
                        }}
                    >
                        ✍ Sign
                    </Btn>
                    {lab.notes.length > 0 && <p className="mt-2 text-xs text-muted-foreground">{lab.notes[lab.notes.length - 1]}</p>}
                </Card>
            )}

            {has("jwks") && (
                <Card title="🔑 Public keys (JWKS)" accent="#a855f7">
                    <p className="text-xs text-muted-foreground">The header&apos;s kid says which key signed it. Pick the matching one to verify.</p>
                    <div className="mt-2 flex flex-wrap gap-2">
                        {[KID_OLD, KID_CURRENT].map((kid) => (
                            <Btn key={kid} small tone={keyChoice === kid ? "go" : "plain"} onClick={() => setKeyChoice(kid)}>
                                🔑 {kid}
                            </Btn>
                        ))}
                    </div>
                    <p className="mt-1 text-xs">
                        Token&apos;s kid: <Mono>{String(lab.header?.kid ?? "(none)")}</Mono>
                    </p>
                </Card>
            )}

            <Card title="🖥 The server" accent="#0ea5e9">
                {has("policy") && (
                    <div className="mb-2 flex flex-col gap-2">
                        <div className="flex flex-wrap items-center gap-2">
                            <span className="text-xs font-semibold">Allowed algorithms:</span>
                            {["HS256", "RS256", "none"].map((a) => (
                                <label key={a} className="flex items-center gap-1 text-xs">
                                    <input
                                        type="checkbox"
                                        checked={lab.policy.algorithms.includes(a)}
                                        onChange={(e) => {
                                            const set = new Set(lab.policy.algorithms);
                                            if (e.target.checked) set.add(a);
                                            else set.delete(a);
                                            lab.setPolicy({ algorithms: [...set] });
                                            onChange();
                                        }}
                                    />
                                    {a}
                                </label>
                            ))}
                        </div>
                        <label className="flex items-center gap-2 text-xs">
                            <input
                                type="checkbox"
                                checked={lab.policy.careless}
                                onChange={(e) => {
                                    lab.setPolicy({ careless: e.target.checked });
                                    onChange();
                                }}
                            />
                            Careless mode: trust the token&apos;s own alg field (never do this)
                        </label>
                    </div>
                )}
                {has("leeway") && (
                    <label className="mb-2 flex items-center gap-2 text-xs font-semibold">
                        Leeway (clock skew), seconds
                        <input
                            type="number"
                            min={0}
                            value={lab.policy.leeway}
                            onChange={(e) => {
                                lab.setPolicy({ leeway: Math.max(0, Number(e.target.value) || 0) });
                                onChange();
                            }}
                            className="w-24 rounded-lg border-2 border-border bg-background px-2 py-1 font-mono text-sm"
                        />
                    </label>
                )}
                {has("secret") && lab.seed.serverKeys === "hmac" && (
                    <div className="mb-2 flex flex-wrap items-end gap-2">
                        <label className="flex flex-1 flex-col gap-0.5 text-xs font-semibold">
                            Server&apos;s HS256 secret
                            <input
                                value={lab.serverSecret}
                                onChange={(e) => {
                                    lab.setServerSecret(e.target.value);
                                    onChange();
                                }}
                                spellCheck={false}
                                className="min-w-40 rounded-lg border-2 border-border bg-background px-2 py-1 font-mono text-sm"
                            />
                        </label>
                        <Btn
                            small
                            tone="go"
                            onClick={() => {
                                lab.setServerSecret(crypto.getRandomValues(new Uint8Array(32)).reduce((s, b) => s + b.toString(36), ""));
                                onChange();
                            }}
                            title="A strong random secret"
                        >
                            🎲 Generate
                        </Btn>
                        {lab.notes.includes("The server signed the token with its secret.") || true ? (
                            <Btn
                                small
                                onClick={async () => {
                                    await lab.reissue();
                                    onChange();
                                }}
                                title="Make a fresh token signed with the current server secret"
                            >
                                Issue a new token
                            </Btn>
                        ) : null}
                        <span className={`text-xs font-bold ${lab.secretIsStrong ? "text-[#16a34a]" : "text-[#dc2626]"}`}>{lab.secretIsStrong ? "✓ strong" : "✗ weak"}</span>
                    </div>
                )}
                {has("clock") && (
                    <div className="flex flex-wrap items-center gap-2">
                        <span className="text-xs font-semibold">Server clock: {new Date(lab.now * 1000).toISOString().replace("T", " ").slice(0, 19)} UTC</span>
                        {[-60, -10, 10, 60, 600].map((d) => (
                            <Btn
                                key={d}
                                small
                                onClick={() => {
                                    lab.moveClock(d);
                                    onChange();
                                }}
                            >
                                {d > 0 ? "+" : ""}
                                {d}s
                            </Btn>
                        ))}
                        <Btn
                            small
                            onClick={() => {
                                lab.resetClock();
                                onChange();
                            }}
                        >
                            Reset
                        </Btn>
                    </div>
                )}
                {has("crack") && (
                    <Btn
                        tone="warn"
                        onClick={async () => {
                            await lab.crackNow();
                            onChange();
                        }}
                    >
                        🔨 Crack with the word list
                    </Btn>
                )}
                {lab.crack && (
                    <p className="mt-2 text-xs">
                        {lab.crack.found ? (
                            <>
                                Found the secret after {lab.crack.tries} tries: <Mono>{lab.crack.found}</Mono>
                            </>
                        ) : (
                            `Tried ${lab.crack.tries} words. No luck.`
                        )}
                    </p>
                )}
                <div className="mt-2">
                    <Btn tone="go" onClick={() => onVerify(has("jwks") ? keyChoice : null)}>
                        ✅ Verify
                    </Btn>
                </div>
            </Card>

            {last && (
                <section className={`rounded-2xl border-2 p-3 text-sm ${last.ok ? "border-[#16a34a] bg-[#dcfce7]" : "border-[#dc2626] bg-[#fee2e2]"}`} aria-live="polite">
                    <p className="font-bold">{last.ok ? "✅ Accepted" : `❌ Rejected: ${last.reason}`}</p>
                    <p className="mt-1">{last.message}</p>
                    {last.role !== undefined && (
                        <p className="mt-1 text-xs">
                            role claim: <Mono>{JSON.stringify(last.role)}</Mono>
                        </p>
                    )}
                </section>
            )}
        </div>
    );
}
