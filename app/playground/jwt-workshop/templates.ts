// The starter files, the solutions and the mistakes. src/api.js and src/auth.js are built from small named choices,
// so the same generator makes the secure code you read in the cheat sheet AND every wrong version the tests try.
// What you read here is what runs in the sandbox.

export type Files = Record<string, string>;

export type AuthOpts = {
    /** Where the access token is kept */
    store: "memory" | "local" | "session" | "window" | "cookie";
    /** withCredentials: true on the auth requests, so the browser keeps and sends the refresh cookie */
    credentials: boolean;
    login: "stub" | "ok" | "no-await" | "no-save";
    refresh: "stub" | "ok" | "no-await" | "no-save" | "no-credentials";
    restore: "none" | "ok" | "no-await";
    logout: "clear-only" | "server-only" | "ok";
    /** Logout on all tabs */
    tabs: "none" | "ok" | "post-only" | "listen-only";
};

export type ApiOpts = {
    bearer: "none" | "all" | "own" | "includes" | "wrong-scheme" | "from-localstorage";
    trace: false | "wrong-order" | "right-order" | "hardcoded";
    /** What the response interceptor does on a 401 */
    refresh: "none" | "no-retry" | "loop" | "per-request" | "shared" | "shared-never-reset";
    logoutOnFail: boolean;
    /** Do not try to refresh for /auth/ URLs */
    guard: boolean;
};

export const AUTH_FINAL: AuthOpts = { store: "memory", credentials: true, login: "ok", refresh: "ok", restore: "ok", logout: "ok", tabs: "ok" };
export const API_FINAL: ApiOpts = { bearer: "own", trace: false, refresh: "shared", logoutOnFail: true, guard: true };

// ---------- src/auth.js ----------

function storageBlock(store: AuthOpts["store"]): string {
    switch (store) {
        case "memory":
            return `// The access token lives in memory only. A page reload clears it.
let accessToken = null;

export const getAccessToken = () => accessToken;
export const setAccessToken = (token) => {
    accessToken = token;
};`;
        case "local":
            return `const KEY = "accessToken";

export const getAccessToken = () => localStorage.getItem(KEY);
export const setAccessToken = (token) => {
    if (token) localStorage.setItem(KEY, token);
    else localStorage.removeItem(KEY);
};`;
        case "session":
            return `const KEY = "accessToken";

export const getAccessToken = () => sessionStorage.getItem(KEY);
export const setAccessToken = (token) => {
    if (token) sessionStorage.setItem(KEY, token);
    else sessionStorage.removeItem(KEY);
};`;
        case "window":
            return `export const getAccessToken = () => window.accessToken ?? null;
export const setAccessToken = (token) => {
    window.accessToken = token;
};`;
        case "cookie":
            return `export const getAccessToken = () => {
    const match = document.cookie.match(/(?:^|; )accessToken=([^;]*)/);
    return match ? match[1] : null;
};
export const setAccessToken = (token) => {
    document.cookie = token ? \`accessToken=\${token}; path=/\` : "accessToken=; path=/; max-age=0";
};`;
    }
}

export function authJs(o: AuthOpts): string {
    const parts: string[] = [];
    parts.push(`import axios from "axios";

const API = "https://api.example.com";
${o.credentials ? "// withCredentials lets the browser send and keep the refresh cookie, because the API is on another origin.\n" : ""}const http = axios.create({ baseURL: API${o.credentials ? ", withCredentials: true" : ""} });`);
    parts.push(storageBlock(o.store));
    parts.push(`export const isLoggedIn = () => !!getAccessToken();`);

    if (o.tabs !== "none") {
        const listen = o.tabs === "ok" || o.tabs === "listen-only";
        parts.push(`// Tell the other tabs when this one logs out.
const channel = new BroadcastChannel("auth");${
            listen
                ? `
channel.onmessage = (event) => {
    if (event.data === "logout") setAccessToken(null);
};`
                : ""
        }`);
    }

    switch (o.login) {
        case "stub":
            parts.push(`export async function login(email, password) {
    // TODO: POST /auth/login with { email, password } and keep data.accessToken.
}`);
            break;
        case "ok":
            parts.push(`export async function login(email, password) {
    const { data } = await http.post("/auth/login", { email, password });
    setAccessToken(data.accessToken);
    return data.user;
}`);
            break;
        case "no-await":
            parts.push(`export async function login(email, password) {
    const res = http.post("/auth/login", { email, password });
    setAccessToken(res.data.accessToken);
    return res.data.user;
}`);
            break;
        case "no-save":
            parts.push(`export async function login(email, password) {
    const { data } = await http.post("/auth/login", { email, password });
    return data.user;
}`);
            break;
    }

    switch (o.refresh) {
        case "stub":
            parts.push(`export async function refresh() {
    // TODO: POST /auth/refresh. The browser adds the cookie. Keep the new access token.
}`);
            break;
        case "ok":
            parts.push(`export async function refresh() {
    const { data } = await http.post("/auth/refresh");
    setAccessToken(data.accessToken);
    return data.accessToken;
}`);
            break;
        case "no-await":
            parts.push(`export async function refresh() {
    const res = http.post("/auth/refresh");
    setAccessToken(res.data.accessToken);
    return res.data.accessToken;
}`);
            break;
        case "no-save":
            parts.push(`export async function refresh() {
    const { data } = await http.post("/auth/refresh");
    return data.accessToken;
}`);
            break;
        case "no-credentials":
            parts.push(`export async function refresh() {
    const { data } = await axios.post(API + "/auth/refresh");
    setAccessToken(data.accessToken);
    return data.accessToken;
}`);
            break;
    }

    if (o.restore === "ok")
        parts.push(`// Call this once when the page loads. The httpOnly cookie can give you a new access token.
export async function restoreSession() {
    try {
        await refresh();
    } catch {
        setAccessToken(null);
    }
}`);
    else if (o.restore === "no-await")
        parts.push(`export async function restoreSession() {
    refresh().catch(() => setAccessToken(null));
}`);

    const post = o.tabs === "ok" || o.tabs === "post-only" ? `\n    channel.postMessage("logout");` : "";
    if (o.logout === "clear-only")
        parts.push(`export async function logout() {
    setAccessToken(null);${post}
}`);
    else if (o.logout === "server-only")
        parts.push(`export async function logout() {
    await http.post("/auth/logout");${post}
}`);
    else
        parts.push(`export async function logout() {
    setAccessToken(null);
    try {
        await http.post("/auth/logout"); // the server revokes the refresh token and clears the cookie
    } catch {
        // the session was already gone on the server: fine
    }${post}
}`);
    return parts.join("\n\n") + "\n";
}

// ---------- src/api.js ----------

const TRACE = `api.interceptors.request.use((config) => {
    config.headers["X-Auth-Scheme"] = config.headers.Authorization ? "Bearer" : "none";
    return config;
});`;
const TRACE_HARDCODED = `api.interceptors.request.use((config) => {
    config.headers["X-Auth-Scheme"] = "Bearer";
    return config;
});`;

function bearerBlock(b: ApiOpts["bearer"]): string {
    const set = (cond: string, tokenExpr = "getAccessToken()", value = "`Bearer ${token}`") => `api.interceptors.request.use((config) => {
    const token = ${tokenExpr};
    if (${cond}) {
        config.headers.Authorization = ${value};
    }
    return config;
});`;
    switch (b) {
        case "none":
            return "";
        case "all":
            return set("token");
        case "own":
            return `// Only send the token to our own API, never to other sites.
${set("token && api.getUri(config).startsWith(API + \"/\")")}`;
        case "includes":
            return set('token && api.getUri(config).includes("example")');
        case "wrong-scheme":
            return set("token", "getAccessToken()", "token");
        case "from-localstorage":
            return set("token", 'localStorage.getItem("token")');
    }
}

function responseBlock(o: ApiOpts): string {
    if (o.refresh === "none")
        return `api.interceptors.response.use(
    (response) => response,
    (error) => Promise.reject(error)
);`;
    if (o.refresh === "no-retry")
        return `api.interceptors.response.use(
    (response) => response,
    async (error) => {
        if (error.response?.status === 401) {
            await refresh();
        }
        return Promise.reject(error);
    }
);`;
    if (o.refresh === "loop")
        return `async function refreshViaApi() {
    const { data } = await api.post("/auth/refresh", null, { withCredentials: true });
    setAccessToken(data.accessToken);
}

api.interceptors.response.use(
    (response) => response,
    async (error) => {
        if (error.response?.status === 401) {
            await refreshViaApi();
            return api(error.config);
        }
        return Promise.reject(error);
    }
);`;
    const shared = o.refresh === "shared" || o.refresh === "shared-never-reset";
    const call = shared ? "refreshOnce()" : "refresh()";
    const sharedBlock = shared
        ? `let refreshing = null; // one shared refresh for all requests that fail at the same time

function refreshOnce() {
    if (!refreshing) {
        refreshing = refresh()${o.refresh === "shared" ? `.finally(() => {
            refreshing = null;
        })` : ""};
    }
    return refreshing;
}

`
        : "";
    const failure = o.logoutOnFail
        ? `        try {
            await ${call};
        } catch {
            await logout(); // the refresh failed: the session is over
            return Promise.reject(error);
        }`
        : `        await ${call};`;
    const guard = o.guard ? `\n        const isAuthCall = original?.url?.startsWith("/auth/");` : "";
    return `${sharedBlock}api.interceptors.response.use(
    (response) => response,
    async (error) => {
        const original = error.config;${guard}
        if (error.response?.status !== 401 || !original || original._retry${o.guard ? " || isAuthCall" : ""}) {
            return Promise.reject(error);
        }
        original._retry = true; // retry each request only once
${failure}
        return api(original); // send it again with the new token
    }
);`;
}

export function apiJs(o: ApiOpts): string {
    const usesRefresh = o.refresh !== "none" && o.refresh !== "loop";
    const imports = ["getAccessToken", ...(usesRefresh ? ["refresh"] : []), ...(o.refresh === "loop" ? ["setAccessToken"] : []), ...(o.logoutOnFail && usesRefresh && o.refresh !== "no-retry" ? ["logout"] : [])];
    const bearer = bearerBlock(o.bearer);
    const trace = o.trace === "hardcoded" ? TRACE_HARDCODED : o.trace ? TRACE : "";
    // Request interceptors run in reverse order: the last one added runs first.
    const requestPart = o.trace === "right-order" ? [trace, bearer] : [bearer, trace];
    const blocks = [
        `import axios from "axios";
import { ${imports.join(", ")} } from "./auth";

const API = "https://api.example.com";

export const api = axios.create({ baseURL: API });`,
        ...requestPart.filter(Boolean),
        responseBlock(o),
    ];
    return blocks.join("\n\n") + "\n";
}

// ---------- src/App.jsx (read only: the preview runs the same steps with your functions) ----------

export const APP_JSX = `import { useEffect, useState } from "react";
import { api } from "./api";
import { login, logout, restoreSession, isLoggedIn } from "./auth";

// This file is here so you can see where your code is used. The preview on the left
// runs the same steps by calling your login(), logout() and api.get().
export default function App() {
    const [user, setUser] = useState(null);
    const [orders, setOrders] = useState([]);
    const [expired, setExpired] = useState(false);

    // On page load the httpOnly refresh cookie may give us a new access token.
    useEffect(() => {
        restoreSession().then(async () => {
            if (isLoggedIn()) setUser((await api.get("/me")).data);
        });
    }, []);

    async function onLogin() {
        await login("ada@example.com", "correct-horse");
        setUser((await api.get("/me")).data);
        setExpired(false);
    }

    async function loadOrders() {
        try {
            setOrders((await api.get("/orders")).data);
        } catch (error) {
            // A 401 that reaches here means the refresh did not help.
            if (error.response?.status === 401) setExpired(true);
        }
    }

    async function onLogout() {
        await logout();
        setUser(null);
        setOrders([]);
    }

    if (expired) return <p role="alert">Session expired. Please log in again.</p>;
    if (!user) return <button onClick={onLogin}>Log in</button>;
    return (
        <main>
            <p>Logged in as {user.name}</p>
            <button onClick={loadOrders}>Load orders</button>
            <button onClick={onLogout}>Log out</button>
            <ul>{orders.map((o) => <li key={o.id}>{o.item}: {o.total}</li>)}</ul>
        </main>
    );
}
`;

export function projectFiles(auth: AuthOpts, api: ApiOpts): Files {
    return { "src/api.js": apiJs(api), "src/auth.js": authJs(auth), "src/App.jsx": APP_JSX };
}
