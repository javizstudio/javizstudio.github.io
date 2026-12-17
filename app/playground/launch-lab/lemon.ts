// The Lemon Squeezy side: a test-mode store, its HTTP API, checkouts, and signed webhook deliveries.
// Payload fields and the signing rule follow docs.lemonsqueezy.com (see the list at the top of missions.ts).

import { analyzeCheckout } from "./analyze";
import { KNOWN_USERS, STORE_SLUG, UID, WEBHOOK_PATH } from "./consts";
import { hmacHex } from "./hmac";
import { hash8, workerUrlOf, type Delivery, type LaunchHost, type LsWebhook, type Order, type Product, type Variant } from "./host";
import { userByEmail } from "./supabase";
import { workerFetch, type WorkerRes } from "./worker";

export const EVENTS = ["order_created", "order_refunded", "subscription_created", "subscription_updated", "subscription_cancelled", "subscription_expired", "subscription_payment_success"] as const;
const CUSTOMER_NAMES: Record<string, string> = { "alice@example.com": "Alice Müller", "bob@example.com": "Bob Ångström", "carol@example.com": "Carol Núñez" };

const uuidish = (n: number) => `${hash8(n)}-${hash8(n + 1).slice(0, 4)}-4${hash8(n + 2).slice(0, 3)}-8${hash8(n + 3).slice(0, 3)}-${hash8(n + 4)}${hash8(n + 5).slice(0, 4)}`;

/** Lemon Squeezy writes JSON like PHP does: "/" becomes "\/" and non-ASCII letters become \uXXXX. Parsing and re-writing it changes the bytes. */
export const toLsJson = (v: unknown) =>
    JSON.stringify(v)
        .replace(/\//g, "\\/")
        .replace(/[\u0080-\uffff]/g, (c) => `\\u${c.charCodeAt(0).toString(16).padStart(4, "0")}`);

// ---------- the dashboard ----------
export function lsSetTestMode(h: LaunchHost, on: boolean) {
    h.ls.testMode = on;
    h.bump();
}

export function lsCreateProduct(h: LaunchHost, o: { name: string; variantName: string; kind: "one_time" | "subscription"; price: number; interval?: "month" | "year" }): { ok: boolean; message: string } {
    if (!o.name.trim() || !o.variantName.trim()) return { ok: false, message: "Give the product and the variant a name." };
    if (!(o.price > 0)) return { ok: false, message: "The price must be more than 0. (Check the pricing page for what Lemon Squeezy charges you.)" };
    const n = ++h.ls.seq;
    const product: Product = { id: String(100 + n), name: o.name.trim(), status: "draft", testMode: h.ls.testMode };
    const variant: Variant = { id: String(1000 + n), productId: product.id, name: o.variantName.trim(), kind: o.kind, price: Math.round(o.price * 100), interval: o.kind === "subscription" ? (o.interval ?? "month") : undefined, slug: uuidish(n * 11), testMode: h.ls.testMode };
    h.ls.products.push(product);
    h.ls.variants.push(variant);
    h.bump();
    return { ok: true, message: `Created "${product.name}" as a draft. Publish it so the checkout link works.` };
}

export function lsPublish(h: LaunchHost, productId: string) {
    const p = h.ls.products.find((x) => x.id === productId);
    if (p) p.status = "published";
    h.bump();
}

export function lsCreateApiKey(h: LaunchHost): string {
    const key = `ls-${h.ls.testMode ? "test" : "live"}-key-${hash8(h.ls.apiKeys.length + 5)}${hash8(h.ls.apiKeys.length + 6)}`;
    h.ls.apiKeys.push(key);
    h.bump();
    return key;
}

export function validateWebhook(url: string, secret: string, events: string[]): string | null {
    if (!/^https:\/\/[^\s/]+\/\S*$/.test(url) && !/^https:\/\/[^\s/]+$/.test(url)) return "The callback URL must start with https:// and name a host.";
    if (secret.length < 6 || secret.length > 40) return "The signing secret must be between 6 and 40 characters.";
    if (events.length === 0) return "Pick at least one event.";
    return null;
}

export function lsCreateWebhook(h: LaunchHost, o: { url: string; secret: string; events: string[] }): { ok: boolean; message: string } {
    const bad = validateWebhook(o.url.trim(), o.secret, o.events);
    if (bad) return { ok: false, message: bad };
    const wh: LsWebhook = { id: String(h.ls.webhooks.length + 1), url: o.url.trim(), secret: o.secret, events: [...o.events], testMode: h.ls.testMode };
    h.ls.webhooks.push(wh);
    h.bump();
    return { ok: true, message: `Webhook ${wh.id} created for ${wh.url}.` };
}

// ---------- orders and deliveries ----------
function payload(h: LaunchHost, event: string, o: Order) {
    const meta: Record<string, unknown> = { event_name: event };
    if (Object.keys(o.customData).length) meta.custom_data = o.customData;
    return {
        meta,
        data: {
            type: "orders",
            id: o.id,
            attributes: {
                store_id: 1,
                customer_id: 1,
                identifier: o.identifier,
                order_number: Number(o.id) - 1000,
                user_name: o.name,
                user_email: o.email,
                currency: "USD",
                total: o.total,
                status: o.status,
                refunded: o.refunded,
                refunded_amount: o.refunded ? o.total : 0,
                first_order_item: { id: Number(o.id), order_id: Number(o.id), product_id: Number(o.productId), variant_id: Number(o.variantId), product_name: o.productName, variant_name: o.variantName, price: o.total, test_mode: o.testMode },
                urls: { receipt: `https://app.lemonsqueezy.com/my-orders/${o.identifier}` },
                created_at: h.stamp(),
                updated_at: h.stamp(),
                test_mode: o.testMode,
            },
        },
    };
}

/** Where does a webhook URL lead? Only our own Worker can answer. */
export function sendTo(h: LaunchHost, url: string, body: string, signature: string): { status: number; note: string; res?: WorkerRes } {
    let u: URL;
    try {
        u = new URL(url);
    } catch {
        return { status: 0, note: "invalid URL" };
    }
    if (u.protocol !== "https:") return { status: 0, note: "not https" };
    if (!h.cf.worker || `${u.protocol}//${u.host}` !== workerUrlOf(h)) return { status: 0, note: `could not connect to ${u.host}` };
    const res = workerFetch(h, { method: "POST", path: u.pathname, headers: { "content-type": "application/json", "x-signature": signature }, body });
    return { status: res.status, note: res.body.slice(0, 40), res };
}

function deliver(h: LaunchHost, wh: LsWebhook, event: string, orderId: string, body: string, signature: string, kind: Delivery["kind"]): Delivery {
    const d: Delivery = { id: ++h.ls.deliverySeq, webhookId: wh.id, event, orderId, body, signature, attempts: [], kind };
    // "any other response code will tell Lemon Squeezy that the webhook failed and the event will be sent again up to two more times, after 5 seconds and then 25 seconds"
    for (const wait of [0, 5, 25]) {
        h.pass(wait || 1);
        const r = sendTo(h, wh.url, body, signature);
        d.attempts.push({ n: d.attempts.length + 1, status: r.status, at: h.stamp(), note: r.note });
        if (r.status === 200) break;
    }
    h.ls.deliveries.push(d);
    h.bump();
    return d;
}

export function emit(h: LaunchHost, event: string, o: Order): Delivery[] {
    const body = toLsJson(payload(h, event, o));
    return h.ls.webhooks.filter((w) => w.events.includes(event)).map((w) => deliver(h, w, event, o.id, body, hmacHex(w.secret, body), "event"));
}

/** A customer pays through the checkout link built by app/lib/checkout.ts. Returns the order, or why it did not work. */
export function lsCheckout(h: LaunchHost, email: string, variantId?: string): { ok: boolean; message: string; order?: Order; deliveries?: Delivery[] } {
    const variant = variantId ? h.ls.variants.find((v) => v.id === variantId) : h.ls.variants.find((v) => h.ls.products.find((p) => p.id === v.productId)?.status === "published");
    const product = variant && h.ls.products.find((p) => p.id === variant.productId);
    if (!variant || !product) return { ok: false, message: "There is no variant to buy yet." };
    if (product.status !== "published") return { ok: false, message: "That product is still a draft. Publish it first." };
    const code = analyzeCheckout(h.files["app/lib/checkout.ts"] ?? "");
    if (!code.buyUrl) return { ok: false, message: "app/lib/checkout.ts does not build a /checkout/buy/ link yet." };
    const user = userByEmail(h, email);
    const customData: Record<string, string> = {};
    if (code.customUserId) customData.user_id = code.hardcodedUser ? "123" : (user?.id ?? "");
    if (!customData.user_id) delete customData.user_id;
    const n = ++h.ls.seq;
    const order: Order = {
        id: String(1000 + n),
        identifier: uuidish(n * 17),
        email,
        name: CUSTOMER_NAMES[email] ?? email.split("@")[0],
        status: "paid",
        refunded: false,
        testMode: variant.testMode,
        variantId: variant.id,
        productId: product.id,
        productName: product.name,
        variantName: variant.name,
        total: variant.price,
        customData,
    };
    h.ls.orders.push(order);
    const deliveries = emit(h, "order_created", order);
    return { ok: true, message: `${order.name} paid ${(order.total / 100).toFixed(2)} USD${order.testMode ? " with the test card 4242 4242 4242 4242" : ""}. Order ${order.id} created.${Object.keys(customData).length ? "" : " (No custom user_id was sent, so the webhook cannot tell who paid.)"}`, order, deliveries };
}

export function lsRefund(h: LaunchHost, orderId: string): { ok: boolean; message: string; deliveries?: Delivery[] } {
    const o = h.ls.orders.find((x) => x.id === orderId);
    if (!o) return { ok: false, message: "No such order." };
    if (o.refunded) return { ok: false, message: "Already refunded." };
    o.refunded = true;
    o.status = "refunded";
    return { ok: true, message: `Order ${o.id} refunded.`, deliveries: emit(h, "order_refunded", o) };
}

export function lsResend(h: LaunchHost, deliveryId: number): Delivery | null {
    const d = h.ls.deliveries.find((x) => x.id === deliveryId);
    const wh = d && h.ls.webhooks.find((w) => w.id === d.webhookId);
    if (!d || !wh) return null;
    return deliver(h, wh, d.event, d.orderId, d.body, hmacHex(wh.secret, d.body), "resend");
}

/** Attack 1: an attacker changes the body (a different user_id) but cannot re-sign it. */
export function attackTampered(h: LaunchHost): { ok: boolean; status: number; message: string } {
    const d = [...h.ls.deliveries].reverse().find((x) => x.event === "order_created");
    const wh = d && h.ls.webhooks.find((w) => w.id === d.webhookId);
    if (!d || !wh) return { ok: false, status: 0, message: "Make a test purchase first, so there is a real delivery to tamper with." };
    const body = d.body.replace(/"user_id":"[^"]+"/, `"user_id":"${UID.carol}"`);
    const r = sendTo(h, wh.url, body, d.signature);
    if (r.status === 401) h.inc("tamperedRejected");
    if (r.status === 200) h.inc("forgedAccepted");
    return { ok: true, status: r.status, message: `The body now says user_id ${UID.carol}, but the signature is the old one. Your Worker answered ${r.status}.` };
}

/** Attack 2: someone who does not know the signing secret posts a made-up purchase. */
export function attackForged(h: LaunchHost, withSignature: boolean): { status: number; message: string } {
    const fake: Order = { id: "9999", identifier: "forged", email: "mallory@example.com", name: "Mallory", status: "paid", refunded: false, testMode: false, variantId: h.ls.variants[0]?.id ?? "1", productId: "1", productName: "Paid World", variantName: "Default", total: 0, customData: { user_id: UID.carol } };
    const body = toLsJson(payload(h, "order_created", fake));
    const sig = withSignature ? hmacHex("a-wrong-guess", body) : "";
    const before = (h.sb.db.tables.entitlements?.rows ?? []).length;
    const r = sendTo(h, `${workerUrlOf(h)}${WEBHOOK_PATH}`, body, sig);
    if (r.status === 401) h.inc("forgedRejected");
    if (r.status === 200 && (h.sb.db.tables.entitlements?.rows ?? []).length > before) h.inc("forgedAccepted");
    return { status: r.status, message: `Your Worker answered ${r.status}${r.status === 401 ? ": the forged purchase was rejected." : r.status === 200 ? ": it accepted a purchase nobody paid for!" : "."}` };
}

// ---------- the HTTP API (curl) ----------
export type ApiReq = { method: string; path: string; headers: Record<string, string>; body: string };
const errors = (status: number, title: string, detail: string) => ({ status, body: { jsonapi: { version: "1.0" }, errors: [{ detail, status: String(status), title }] } });

const productJson = (p: Product) => ({ type: "products", id: p.id, attributes: { store_id: 1, name: p.name, status: p.status, test_mode: p.testMode } });
const variantJson = (v: Variant) => ({ type: "variants", id: v.id, attributes: { product_id: Number(v.productId), name: v.name, price: v.price, is_subscription: v.kind === "subscription", interval: v.interval ?? null, status: "published", test_mode: v.testMode } });
const orderJson = (o: Order) => payload({ stamp: () => "2026-01-05T12:00:00Z" } as LaunchHost, "order_created", o).data;
const webhookJson = (w: LsWebhook) => ({ type: "webhooks", id: w.id, attributes: { store_id: 1, url: w.url, events: w.events, last_sent_at: null, test_mode: w.testMode } });

export function lsApi(h: LaunchHost, req: ApiReq): { status: number; body: unknown } | { refused: string } {
    if (!(req.headers["accept"] ?? "").includes("application/vnd.api+json")) return { refused: "Lemon Squeezy needs the header  Accept: application/vnd.api+json  on every request. Add -H 'Accept: application/vnd.api+json'." };
    if (req.method !== "GET" && !(req.headers["content-type"] ?? "").includes("application/vnd.api+json")) return { refused: "A POST also needs  Content-Type: application/vnd.api+json." };
    const m = (req.headers["authorization"] ?? "").match(/^Bearer\s+(\S+)$/);
    if (!m || !h.ls.apiKeys.includes(m[1])) return errors(401, "Unauthorized", "Unauthenticated.");
    const doc = (data: unknown) => ({ status: 200, body: { jsonapi: { version: "1.0" }, data } });
    const path = req.path.replace(/\/$/, "");
    if (req.method === "GET") {
        if (path === "/v1/users/me") return doc({ type: "users", id: "1", attributes: { name: "You", email: "you@example.com" } });
        if (path === "/v1/stores") return doc([{ type: "stores", id: "1", attributes: { name: "Javiz Games", slug: STORE_SLUG, test_mode: h.ls.testMode } }]);
        if (path === "/v1/products") {
            h.flags.lsApiOk = true;
            return doc(h.ls.products.map(productJson));
        }
        if (path === "/v1/variants") return doc(h.ls.variants.map(variantJson));
        if (path === "/v1/orders") return doc(h.ls.orders.map(orderJson));
        if (path === "/v1/webhooks") return doc(h.ls.webhooks.map(webhookJson));
    }
    if (req.method === "POST" && path === "/v1/webhooks") {
        try {
            const a = (JSON.parse(req.body) as { data: { attributes: { url: string; events: string[]; secret: string } } }).data.attributes;
            const bad = validateWebhook(a.url, a.secret, a.events);
            if (bad) return errors(422, "Unprocessable Entity", bad);
            const r = lsCreateWebhook(h, a);
            return { status: 201, body: { jsonapi: { version: "1.0" }, data: webhookJson(h.ls.webhooks[h.ls.webhooks.length - 1]), meta: { note: r.message } } };
        } catch {
            return errors(400, "Bad Request", "The request body is not valid JSON:API.");
        }
    }
    if (req.method === "POST" && path === "/v1/checkouts") {
        try {
            const d = (JSON.parse(req.body) as { data: { attributes?: { checkout_data?: { custom?: Record<string, unknown> } }; relationships?: { variant?: { data?: { id?: string } } } } }).data;
            const v = h.ls.variants.find((x) => x.id === d.relationships?.variant?.data?.id);
            if (!v) return errors(422, "Unprocessable Entity", "The selected variant is invalid.");
            h.flags.apiCheckout = true;
            return { status: 201, body: { jsonapi: { version: "1.0" }, data: { type: "checkouts", id: hash8(h.ls.seq), attributes: { store_id: 1, variant_id: Number(v.id), url: `https://${STORE_SLUG}.lemonsqueezy.com/checkout/custom/${hash8(h.ls.seq + 3)}?signature=sim`, checkout_data: { custom: d.attributes?.checkout_data?.custom ?? [] }, test_mode: v.testMode } } } };
        } catch {
            return errors(400, "Bad Request", "The request body is not valid JSON:API.");
        }
    }
    return errors(404, "Not Found", "The resource you requested could not be found (or is not simulated here).");
}

export const knownEmails = Object.keys(KNOWN_USERS);
