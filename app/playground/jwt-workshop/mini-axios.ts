/* eslint-disable @typescript-eslint/no-explicit-any */
// A small axios with the same public API the course teaches, so the code you write in src/api.js is the code you would ship.
// Written against the official axios docs and lib/core/Axios.js (see "Checked against" in missions.ts).
//
// What is the same as axios 1.x:
//   axios.create(config), instance.get/delete/head/options(url, config), instance.post/put/patch(url, data, config), instance.request(config),
//   instance(config) and instance(url, config), instance.getUri(config), instance.defaults,
//   instance.interceptors.request.use(onFulfilled, onRejected, { runWhen }) / .response.use(...) / .eject(id) / .clear(),
//   request interceptors run in REVERSE order of adding (the last one added runs first), response interceptors in the order added,
//   error.response.status, error.config, error.code, axios.isAxiosError(error), validateStatus (default 2xx),
//   config headers as an AxiosHeaders object (config.headers.Authorization = "..." and config.headers.set("Authorization", "...") both work),
//   mergeConfig keeps custom keys (so original._retry = true survives instance(original)).
// What is left out: transformRequest/transformResponse customisation, cancel tokens, progress events, form data, proxies, XSRF cookies.

export type Cfg = { [key: string]: any };

export class AxiosHeaders {
    [name: string]: any;
    constructor(init?: Record<string, any>) {
        if (init) for (const k of Object.keys(init)) if (init[k] !== undefined && init[k] !== null) this.set(k, init[k]);
    }
    private keyOf(name: string): string | undefined {
        const lower = name.toLowerCase();
        return Object.keys(this).find((k) => k.toLowerCase() === lower);
    }
    set(name: string, value: any): this {
        const old = this.keyOf(name);
        if (old && old !== name) delete (this as any)[old];
        (this as any)[name] = value;
        return this;
    }
    get(name: string): any {
        const k = this.keyOf(name);
        return k === undefined ? undefined : (this as any)[k];
    }
    has(name: string): boolean {
        const k = this.keyOf(name);
        return k !== undefined && (this as any)[k] !== undefined;
    }
    delete(name: string): boolean {
        const k = this.keyOf(name);
        if (k === undefined) return false;
        delete (this as any)[k];
        return true;
    }
    toJSON(): Record<string, string> {
        const out: Record<string, string> = {};
        for (const k of Object.keys(this)) {
            const v = (this as any)[k];
            if (v !== undefined && v !== null && v !== false) out[k] = String(v);
        }
        return out;
    }
}
// the helper methods must not show up as headers
for (const m of ["keyOf", "set", "get", "has", "delete", "toJSON"]) Object.defineProperty(AxiosHeaders.prototype, m, { enumerable: false });

export class AxiosError extends Error {
    isAxiosError = true;
    code?: string;
    config?: Cfg;
    request?: any;
    response?: any;
    status?: number;
    constructor(message: string, code?: string, config?: Cfg, request?: any, response?: any) {
        super(message);
        this.name = "AxiosError";
        this.code = code;
        this.config = config;
        this.request = request;
        this.response = response;
        this.status = response?.status;
    }
    toJSON() {
        return { message: this.message, name: this.name, code: this.code, status: this.status, config: this.config };
    }
}

export type RawResponse = { status: number; statusText: string; headers: Record<string, string>; data: any };
export type Adapter = (config: Cfg) => Promise<RawResponse>;

const isAbsoluteURL = (url: string) => /^([a-z][a-z\d+\-.]*:)?\/\//i.test(url);
const combineURLs = (base: string, rel: string) => (rel ? base.replace(/\/+$/, "") + "/" + rel.replace(/^\/+/, "") : base);
const isPlain = (v: unknown): v is Record<string, any> => !!v && typeof v === "object" && Object.getPrototypeOf(v) === Object.prototype;

function buildFullPath(baseURL: string | undefined, url: string | undefined): string {
    const u = url ?? "";
    return baseURL && !isAbsoluteURL(u) ? combineURLs(baseURL, u) : u;
}

function serializeParams(params: Record<string, any> | undefined): string {
    if (!params) return "";
    const parts: string[] = [];
    for (const k of Object.keys(params)) if (params[k] !== undefined && params[k] !== null) parts.push(`${encodeURIComponent(k)}=${encodeURIComponent(String(params[k]))}`);
    return parts.join("&");
}

function getUri(config: Cfg): string {
    const full = buildFullPath(config.baseURL, config.url);
    const q = serializeParams(config.params);
    return q ? full + (full.includes("?") ? "&" : "?") + q : full;
}

/** Like axios mergeConfig: url, method and data come only from the request; every other key (custom ones too) is merged. */
function mergeConfig(c1: Cfg, c2: Cfg = {}): Cfg {
    const out: Cfg = {};
    const keys = new Set([...Object.keys(c1), ...Object.keys(c2)]);
    for (const k of keys) {
        const a = c1[k];
        const b = c2[k];
        if (k === "url" || k === "method" || k === "data") out[k] = b;
        else if (k === "headers") out[k] = mergeHeaders(a, b);
        else if (isPlain(a) && isPlain(b)) out[k] = { ...a, ...b };
        else out[k] = b !== undefined ? b : a;
    }
    return out;
}

function mergeHeaders(a: any, b: any): any {
    // plain objects with method buckets (common/get/post...) are kept as they are, instances keep their identity rules
    const out: Record<string, any> = {};
    const add = (src: any) => {
        if (!src) return;
        const obj = src instanceof AxiosHeaders ? src.toJSON() : src;
        for (const k of Object.keys(obj)) {
            const lower = k.toLowerCase();
            const old = Object.keys(out).find((x) => x.toLowerCase() === lower);
            if (old && old !== k) delete out[old];
            out[k] = isPlain(obj[k]) && isPlain(out[k]) ? { ...out[k], ...obj[k] } : obj[k];
        }
    };
    add(a);
    add(b);
    return out;
}

type Handler = { fulfilled?: (v: any) => any; rejected?: (e: any) => any; synchronous: boolean; runWhen?: (c: Cfg) => boolean } | null;

class InterceptorManager {
    handlers: Handler[] = [];
    use(fulfilled?: ((v: any) => any) | null, rejected?: ((e: any) => any) | null, options?: { synchronous?: boolean; runWhen?: (c: Cfg) => boolean }): number {
        this.handlers.push({ fulfilled: fulfilled ?? undefined, rejected: rejected ?? undefined, synchronous: options?.synchronous ?? false, runWhen: options?.runWhen });
        return this.handlers.length - 1;
    }
    eject(id: number) {
        if (this.handlers[id]) this.handlers[id] = null;
    }
    clear() {
        this.handlers = [];
    }
    forEach(fn: (h: NonNullable<Handler>) => void) {
        for (const h of this.handlers) if (h) fn(h);
    }
}

const METHODS_NO_DATA = ["delete", "get", "head", "options"] as const;
const METHODS_DATA = ["post", "put", "patch"] as const;

export type AxiosInstance = {
    (config: Cfg): Promise<any>;
    (url: string, config?: Cfg): Promise<any>;
    defaults: Cfg;
    interceptors: { request: InterceptorManager; response: InterceptorManager };
    request(config: Cfg): Promise<any>;
    getUri(config?: Cfg): string;
    get(url: string, config?: Cfg): Promise<any>;
    delete(url: string, config?: Cfg): Promise<any>;
    head(url: string, config?: Cfg): Promise<any>;
    options(url: string, config?: Cfg): Promise<any>;
    post(url: string, data?: any, config?: Cfg): Promise<any>;
    put(url: string, data?: any, config?: Cfg): Promise<any>;
    patch(url: string, data?: any, config?: Cfg): Promise<any>;
};
export type AxiosStatic = AxiosInstance & { create(config?: Cfg): AxiosInstance; isAxiosError(e: unknown): boolean; AxiosError: typeof AxiosError; AxiosHeaders: typeof AxiosHeaders };

const DEFAULT_TRANSITIONAL = { legacyInterceptorReqResOrdering: true };

function makeInstance(adapter: Adapter, defaults: Cfg): AxiosInstance {
    const interceptors = { request: new InterceptorManager(), response: new InterceptorManager() };
    const inst: Partial<AxiosInstance> & { defaults: Cfg } = { defaults };

    async function dispatchRequest(config: Cfg): Promise<any> {
        // transformRequest: a plain object body becomes JSON text and gets a Content-Type
        const headers: AxiosHeaders = config.headers;
        if (config.data !== undefined && config.data !== null && typeof config.data === "object") {
            config.data = JSON.stringify(config.data);
            if (!headers.has("Content-Type")) headers.set("Content-Type", "application/json");
        }
        if (config.data === undefined || config.data === null) headers.delete("Content-Type");
        let raw: RawResponse;
        try {
            raw = await (config.adapter ?? adapter)(config);
        } catch (e) {
            if (e instanceof AxiosError) throw e;
            throw new AxiosError("Network Error", "ERR_NETWORK", config, {});
        }
        const response = { data: raw.data, status: raw.status, statusText: raw.statusText, headers: raw.headers, config, request: {} };
        const validate = config.validateStatus === undefined || config.validateStatus === null ? (s: number) => s >= 200 && s < 300 : config.validateStatus;
        if (validate(raw.status)) return response;
        throw new AxiosError(`Request failed with status code ${raw.status}`, raw.status >= 500 ? "ERR_BAD_RESPONSE" : "ERR_BAD_REQUEST", config, {}, response);
    }

    function request(configOrUrl: any, maybeConfig?: Cfg): Promise<any> {
        let cfg: Cfg = typeof configOrUrl === "string" ? { ...(maybeConfig ?? {}), url: configOrUrl } : { ...(configOrUrl ?? {}) };
        cfg = mergeConfig(inst.defaults, cfg);
        cfg.method = String(cfg.method ?? "get").toLowerCase();
        // flatten the header defaults: common + the one for this method, then the request's own headers win
        const all = cfg.headers ?? {};
        const own: Record<string, any> = {};
        const buckets: string[] = ["common", ...METHODS_NO_DATA, ...METHODS_DATA];
        for (const k of Object.keys(all)) if (!buckets.includes(k) || !isPlain(all[k])) own[k] = all[k];
        cfg.headers = new AxiosHeaders({ ...(all.common ?? {}), ...(all[cfg.method] ?? {}), ...own });

        const legacy = (cfg.transitional ?? DEFAULT_TRANSITIONAL).legacyInterceptorReqResOrdering !== false;
        const requestChain: any[] = [];
        interceptors.request.forEach((h) => {
            if (typeof h.runWhen === "function" && h.runWhen(cfg) === false) return;
            if (legacy) requestChain.unshift(h.fulfilled, h.rejected);
            else requestChain.push(h.fulfilled, h.rejected);
        });
        const responseChain: any[] = [];
        interceptors.response.forEach((h) => responseChain.push(h.fulfilled, h.rejected));

        const chain = [...requestChain, dispatchRequest, undefined, ...responseChain];
        let promise: Promise<any> = Promise.resolve(cfg);
        for (let i = 0; i < chain.length; i += 2) promise = promise.then(chain[i], chain[i + 1]);
        return promise;
    }

    const fn = ((a: any, b?: Cfg) => request(a, b)) as AxiosInstance;
    Object.assign(fn, inst, {
        defaults,
        interceptors,
        request: (c: Cfg) => request(c),
        getUri: (c?: Cfg) => getUri(mergeConfig(defaults, c ?? {})),
    });
    for (const m of METHODS_NO_DATA) (fn as any)[m] = (url: string, config?: Cfg) => request({ ...(config ?? {}), method: m, url });
    for (const m of METHODS_DATA) (fn as any)[m] = (url: string, data?: any, config?: Cfg) => request({ ...(config ?? {}), method: m, url, data });
    return fn;
}

/** The default export of the "axios" package, wired to a fake network (the adapter). */
export function createAxios(adapter: Adapter): AxiosStatic {
    const baseDefaults: Cfg = { headers: { common: { Accept: "application/json, text/plain, */*" } }, validateStatus: (s: number) => s >= 200 && s < 300, transitional: { ...DEFAULT_TRANSITIONAL } };
    const root = makeInstance(adapter, baseDefaults) as AxiosStatic;
    root.create = (config?: Cfg) => makeInstance(adapter, mergeConfig(baseDefaults, config ?? {}));
    root.isAxiosError = (e: unknown) => !!e && typeof e === "object" && (e as any).isAxiosError === true;
    root.AxiosError = AxiosError;
    root.AxiosHeaders = AxiosHeaders;
    return root;
}
