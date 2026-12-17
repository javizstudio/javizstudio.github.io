"use client";

import { useState } from "react";
import { STORE_SLUG } from "../../launch-lab/consts";
import { EVENTS, lsCheckout, lsCreateApiKey, lsCreateProduct, lsCreateWebhook, lsPublish, lsRefund, lsResend, lsSetTestMode } from "../../launch-lab/lemon";
import { Badge, Btn, Card, Field, Mono, shorten, type PanelProps } from "./ui";

const YELLOW = "#f5b800";

export function LemonPanel({ h, act }: PanelProps) {
    const [name, setName] = useState("Galaxy Pack");
    const [variant, setVariant] = useState("Default");
    const [kind, setKind] = useState<"one_time" | "subscription">("one_time");
    const [price, setPrice] = useState("9");
    const [url, setUrl] = useState("");
    const [secret, setSecret] = useState("");
    const [events, setEvents] = useState<string[]>(["order_created"]);
    const [customer, setCustomer] = useState("alice@example.com");
    const [msg, setMsg] = useState("");
    const say = (m: string | void) => {
        if (m) setMsg(m);
        return m;
    };
    return (
        <div className="flex flex-col gap-3">
            <div className="rounded-2xl border-2 border-[#f59e0b] bg-[#fffbeb] p-3 text-sm text-[#78350f]">
                <strong>Heads up.</strong> Lemon Squeezy has closed new sign-ups and stops processing payments on 31 March 2027, so you cannot open a new store there. Signed webhooks, custom data and entitlements work the same with other providers.{" "}
                <a className="font-semibold underline" href="https://www.lemonsqueezy.com/blog/saying-goodbye-to-lemon-squeezy" target="_blank" rel="noreferrer">
                    Read the announcement
                </a>
                .
            </div>

            <Card title="🍋 Store" accent={YELLOW} right={<Badge color={h.ls.testMode ? "#f59e0b" : "#16a34a"}>{h.ls.testMode ? "TEST MODE" : "LIVE MODE"}</Badge>}>
                <div className="flex flex-wrap items-center gap-2">
                    <Btn onClick={() => act((x) => lsSetTestMode(x, !x.ls.testMode))}>{h.ls.testMode ? "Switch to live mode" : "Switch to test mode"}</Btn>
                    <span className="text-xs">Test mode uses fake cards. Check the Lemon Squeezy pricing page for what live sales cost.</span>
                </div>
                <div className="mt-3 flex flex-wrap items-end gap-2">
                    <Field label="Product" value={name} onChange={setName} />
                    <Field label="Variant" value={variant} onChange={setVariant} />
                    <label className="flex flex-col gap-0.5 text-xs font-semibold">
                        Type
                        <select value={kind} onChange={(e) => setKind(e.target.value as "one_time" | "subscription")} className="rounded-lg border-2 border-border bg-background px-2 py-1 text-sm font-normal">
                            <option value="one_time">One-time</option>
                            <option value="subscription">Subscription (monthly)</option>
                        </select>
                    </label>
                    <Field label="Price (USD)" value={price} onChange={setPrice} />
                    <Btn tone="go" onClick={() => act((x) => say(lsCreateProduct(x, { name, variantName: variant, kind, price: Number(price) }).message))}>
                        Create
                    </Btn>
                </div>
                <ul className="mt-2 flex flex-col gap-1">
                    {h.ls.products.map((p) => (
                        <li key={p.id} className="rounded-lg bg-muted/60 px-2 py-1">
                            <div className="flex flex-wrap items-center gap-2">
                                <strong>{p.name}</strong>
                                <Badge color={p.status === "published" ? "#16a34a" : "#94a3b8"}>{p.status}</Badge>
                                {p.testMode && <Badge color="#f59e0b">test</Badge>}
                                {p.status === "draft" && <Btn onClick={() => act((x) => lsPublish(x, p.id))}>Publish</Btn>}
                            </div>
                            {h.ls.variants
                                .filter((v) => v.productId === p.id)
                                .map((v) => (
                                    <p key={v.id} className="mt-1 text-xs">
                                        Variant {v.id}: {v.name} · {v.kind === "one_time" ? "one-time" : `subscription (${v.interval})`} · ${(v.price / 100).toFixed(2)}
                                        <br />
                                        Share link: <Mono>{`https://${STORE_SLUG}.lemonsqueezy.com/checkout/buy/${v.slug}`}</Mono>
                                    </p>
                                ))}
                        </li>
                    ))}
                    {h.ls.products.length === 0 && <li className="text-muted-foreground">No products yet.</li>}
                </ul>
            </Card>

            <Card title="🔑 API keys" accent={YELLOW}>
                <Btn onClick={() => act((x) => { lsCreateApiKey(x); })}>Create API key ({h.ls.testMode ? "test" : "live"} mode)</Btn>
                <ul className="mt-2 flex flex-col gap-1">
                    {h.ls.apiKeys.map((k) => (
                        <li key={k}>
                            <Mono>{k}</Mono>
                        </li>
                    ))}
                </ul>
                <p className="mt-1 text-xs text-muted-foreground">Never put an API key in code that runs in the browser.</p>
            </Card>

            <Card title="📨 Webhooks (Settings > Webhooks)" accent={YELLOW}>
                <div className="flex flex-wrap items-end gap-2">
                    <Field label="Callback URL" value={url} onChange={setUrl} placeholder="https://your-worker.workers.dev/webhooks/..." wide />
                    <Field label="Signing secret (6 to 40 characters)" value={secret} onChange={setSecret} wide />
                </div>
                <div className="mt-2 flex flex-wrap gap-x-3 gap-y-1">
                    {EVENTS.map((e) => (
                        <label key={e} className="flex items-center gap-1 font-mono text-xs">
                            <input type="checkbox" checked={events.includes(e)} onChange={() => setEvents(events.includes(e) ? events.filter((x) => x !== e) : [...events, e])} />
                            {e}
                        </label>
                    ))}
                </div>
                <div className="mt-2">
                    <Btn tone="go" onClick={() => act((x) => say(lsCreateWebhook(x, { url, secret, events }).message))}>
                        Save webhook
                    </Btn>
                </div>
                <ul className="mt-2 flex flex-col gap-1">
                    {h.ls.webhooks.map((w) => (
                        <li key={w.id} className="rounded-lg bg-muted/60 px-2 py-1 text-xs">
                            #{w.id} <Mono>{w.url}</Mono>
                            <br />
                            events: {w.events.join(", ")} · secret: {"•".repeat(Math.min(12, w.secret.length))} ({w.secret.length} characters)
                        </li>
                    ))}
                </ul>
            </Card>

            <Card title="🛒 Test checkout" accent={YELLOW}>
                <p className="text-xs">Uses your app/lib/checkout.ts link, then pays with the test card 4242 4242 4242 4242.</p>
                <div className="mt-2 flex flex-wrap items-end gap-2">
                    <label className="flex flex-col gap-0.5 text-xs font-semibold">
                        Customer
                        <select value={customer} onChange={(e) => setCustomer(e.target.value)} className="rounded-lg border-2 border-border bg-background px-2 py-1 text-sm font-normal">
                            {["alice@example.com", "bob@example.com", "carol@example.com"].map((e) => (
                                <option key={e} value={e}>
                                    {e}
                                </option>
                            ))}
                        </select>
                    </label>
                    <Btn tone="go" onClick={() => act((x) => say(lsCheckout(x, customer).message))}>
                        💳 Pay
                    </Btn>
                </div>
                {msg && <p className="mt-2 rounded-lg bg-muted/60 p-2 text-xs">{msg}</p>}
            </Card>

            <Card title="🧾 Orders and webhook deliveries" accent={YELLOW}>
                <ul className="flex flex-col gap-1">
                    {h.ls.orders.map((o) => (
                        <li key={o.id} className="flex flex-wrap items-center gap-2 rounded-lg bg-muted/60 px-2 py-1 text-xs">
                            <strong>Order {o.id}</strong> {o.email} · ${(o.total / 100).toFixed(2)} · <Badge color={o.refunded ? "#dc2626" : "#16a34a"}>{o.status}</Badge>
                            {o.testMode && <Badge color="#f59e0b">test</Badge>}
                            <span>custom_data: {JSON.stringify(o.customData)}</span>
                            {!o.refunded && <Btn onClick={() => act((x) => say(lsRefund(x, o.id).message))}>Refund</Btn>}
                        </li>
                    ))}
                    {h.ls.orders.length === 0 && <li className="text-muted-foreground">No orders yet.</li>}
                </ul>
                <ul className="mt-2 flex flex-col gap-1">
                    {[...h.ls.deliveries].reverse().map((d) => (
                        <li key={d.id} className="rounded-lg border-2 border-border px-2 py-1 text-xs">
                            <div className="flex flex-wrap items-center gap-2">
                                <strong>
                                    #{d.id} {d.event}
                                </strong>
                                <span>order {d.orderId}</span>
                                {d.kind === "resend" && <Badge color="#6366f1">resend</Badge>}
                                {d.attempts.map((a) => (
                                    <span key={a.n} className={`rounded px-1.5 font-mono font-bold ${a.status === 200 ? "bg-[#bbf7d0]" : "bg-[#fecaca]"}`} title={a.note}>
                                        {a.status || "no reply"}
                                    </span>
                                ))}
                                <Btn onClick={() => act((x) => { lsResend(x, d.id); })}>↻ Resend</Btn>
                            </div>
                            <p className="mt-0.5 text-muted-foreground">
                                last note: {d.attempts[d.attempts.length - 1]?.note} · X-Signature <Mono>{shorten(d.signature, 22)}</Mono>
                            </p>
                        </li>
                    ))}
                </ul>
            </Card>
        </div>
    );
}
