"use client";

import { useState } from "react";
import { addDomain, confirmDns, latestProduction, setAnalytics, workerUrlOf } from "../../launch-lab/host";
import { attackForged, attackTampered } from "../../launch-lab/lemon";
import { Badge, Btn, Card, Field, Mono, shorten, type PanelProps } from "./ui";

const ORANGE = "#f6821f";

export function CloudflarePanel({ h, act }: PanelProps) {
    const [domain, setDomain] = useState("");
    const [attack, setAttack] = useState("");
    const p = h.cf.project;
    const w = h.cf.worker;
    const prod = latestProduction(h);
    return (
        <div className="flex flex-col gap-3">
            <Card title="☁ Cloudflare Pages" accent={ORANGE} right={h.cf.loggedIn ? <Badge color="#16a34a">logged in</Badge> : <Badge color="#94a3b8">run npx wrangler login</Badge>}>
                {!p ? (
                    <p className="text-muted-foreground">No project yet. In the terminal: npx wrangler pages project create NAME --production-branch main</p>
                ) : (
                    <>
                        <p>
                            Project <strong>{p.name}</strong>. Production branch: <Mono>{p.productionBranch}</Mono>. Live at <Mono>https://{p.name}.pages.dev</Mono>
                            {prod ? ` (deployment ${prod.id}, folder ${prod.dir})` : " (nothing deployed yet)"}.
                        </p>
                        <ul className="mt-2 flex flex-col gap-1">
                            {[...p.deployments].reverse().map((d) => (
                                <li key={d.id} className="flex flex-wrap items-center gap-2 rounded-lg bg-muted/60 px-2 py-1">
                                    <Badge color={d.env === "production" ? "#16a34a" : "#6366f1"}>{d.env}</Badge>
                                    <span className="font-mono text-xs">{d.branch}</span>
                                    <Mono>{d.url.replace("https://", "")}</Mono>
                                    <span className="text-xs text-muted-foreground">
                                        from <Mono>{d.dir}</Mono> · {Object.keys(d.bundle).length} files{d.bundle["index.html"] === undefined ? " · no index.html!" : ""}
                                        {d.bundle[".env"] !== undefined || d.bundle[".dev.vars"] !== undefined ? " · contains private files!" : ""}
                                        {d.analytics ? " · analytics" : ""}
                                    </span>
                                </li>
                            ))}
                            {p.deployments.length === 0 && <li className="text-muted-foreground">No deployments yet.</li>}
                        </ul>
                        <div className="mt-3 flex flex-wrap items-center gap-2">
                            <Btn onClick={() => act((x) => setAnalytics(x, !p.analytics))} title="Metrics > Enable under Web Analytics. The snippet appears on the next deployment.">
                                {p.analytics ? "✅ Web Analytics is on" : "📈 Enable Web Analytics"}
                            </Btn>
                            <span className="text-xs text-muted-foreground">Cookieless. The snippet is added on the next deployment.</span>
                        </div>
                        <div className="mt-3 flex flex-wrap items-end gap-2">
                            <Field label="Custom domain" value={domain} onChange={setDomain} placeholder="play.example.com" wide />
                            <Btn
                                onClick={() =>
                                    act((x) => {
                                        const r = addDomain(x, domain);
                                        if (r.ok) setDomain("");
                                        return r.message;
                                    })
                                }
                            >
                                Set up a custom domain
                            </Btn>
                        </div>
                        <ul className="mt-2 flex flex-col gap-1">
                            {p.domains.map((d) => (
                                <li key={d.name} className="flex flex-wrap items-center gap-2 rounded-lg bg-muted/60 px-2 py-1">
                                    <strong>{d.name}</strong>
                                    <Badge color={d.status === "active" ? "#16a34a" : "#f59e0b"}>{d.status}</Badge>
                                    <span className="text-xs">{d.note}</span>
                                    {d.status === "pending" && (
                                        <Btn onClick={() => act((x) => confirmDns(x, d.name).message)} title="Pretend you added the DNS record at your provider">
                                            I added the CNAME
                                        </Btn>
                                    )}
                                </li>
                            ))}
                        </ul>
                    </>
                )}
            </Card>

            <Card title="⚡ Cloudflare Worker" accent={ORANGE} right={w ? <Badge color="#16a34a">deployed v{w.version}</Badge> : <Badge color="#94a3b8">not deployed</Badge>}>
                {!w ? (
                    <p className="text-muted-foreground">Nothing deployed. Fix wrangler.jsonc, then npx wrangler deploy.</p>
                ) : (
                    <>
                        <p>
                            <Mono>{workerUrlOf(h)}</Mono>
                        </p>
                        <div className="mt-2 grid gap-2 sm:grid-cols-2">
                            <div>
                                <p className="text-xs font-bold">Variables (plain text)</p>
                                {Object.keys(w.vars).length === 0 ? <p className="text-xs text-muted-foreground">none</p> : Object.entries(w.vars).map(([k, v]) => <p key={k} className="font-mono text-xs">{k} = {shorten(v, 34)}</p>)}
                            </div>
                            <div>
                                <p className="text-xs font-bold">Secrets (values hidden)</p>
                                {Object.keys(h.cf.secrets).length === 0 ? <p className="text-xs text-muted-foreground">none</p> : Object.keys(h.cf.secrets).map((k) => <p key={k} className="font-mono text-xs">{k} = ••••••</p>)}
                            </div>
                        </div>
                        <p className="mt-2 text-xs font-bold">Recent logs (npx wrangler tail shows these)</p>
                        <pre className="max-h-32 overflow-auto rounded-lg bg-[#0f172a] p-2 font-mono text-[11px] text-[#e2e8f0]">{h.cf.logs.slice(-10).join("\n") || "no requests yet"}</pre>
                    </>
                )}
            </Card>

            <Card title="🕵 Attack your own endpoint" accent="#dc2626">
                <p className="text-xs">Anyone can find your webhook URL. These requests are NOT signed by Lemon Squeezy. A safe Worker answers 401.</p>
                <div className="mt-2 flex flex-wrap gap-2">
                    <Btn tone="warn" disabled={!w} onClick={() => act((x) => { const r = attackForged(x, false); setAttack(r.message); return r.message; })}>
                        Forged: no signature
                    </Btn>
                    <Btn tone="warn" disabled={!w} onClick={() => act((x) => { const r = attackForged(x, true); setAttack(r.message); return r.message; })}>
                        Forged: wrong signature
                    </Btn>
                    <Btn tone="warn" disabled={!w} onClick={() => act((x) => { const r = attackTampered(x); setAttack(r.message); return r.message; })} title="Takes a real delivery, changes the user_id, keeps the old signature">
                        Tampered body
                    </Btn>
                </div>
                {attack && <p className="mt-2 rounded-lg bg-muted/60 p-2 text-xs">{attack}</p>}
            </Card>
        </div>
    );
}
