// A simulated Next.js App Router file tree and its route resolver.
// Everything is strings in data: "app/blog/page.tsx" is just a text here, not a file on disk.
//
// Rules modelled (simplified), from the Next.js 16 docs shipped in node_modules/next/dist/docs/01-app/:
// - 03-api-reference/03-file-conventions/page.md, layout.md, route.md: a folder is a URL segment. It is public only
//   when it holds a page or a route handler. A route handler cannot sit beside a page.
// - dynamic-routes.md: [slug], [...slug] (one or more), [[...slug]] (zero or more).
// - route-groups.md: (group) folders are left out of the URL. Two groups must not make the same URL.
// - parallel-routes.md: @slot folders are slots, not URL segments. default is the fallback for an unmatched slot.
// - 02-project-structure.md: private folders (_name) are not routes, and the component hierarchy of the special files:
//   layout > template > error > loading > not-found > page.
// - error.md: an error boundary wraps what is below it, but not the layout or template in its own segment.

export type Fs = { folders: string[]; files: string[] };

export const SPECIAL = ["page", "layout", "loading", "error", "not-found", "route", "default", "template"] as const;
export type Special = (typeof SPECIAL)[number];

/** The files the player can add from the palette, with the file name each one gets. */
export const PALETTE: { special: Special; file: string; note: string }[] = [
    { special: "page", file: "page.tsx", note: "The screen for this URL. Makes the folder public." },
    { special: "layout", file: "layout.tsx", note: "Wraps this folder and everything below it. Keeps its state when you move between pages." },
    { special: "loading", file: "loading.tsx", note: "Shown at once while the page below it streams in." },
    { special: "error", file: "error.tsx", note: "Catches errors below it. Must be a Client Component." },
    { special: "not-found", file: "not-found.tsx", note: "Shown when notFound() is called below it." },
    { special: "route", file: "route.ts", note: "A route handler: an API endpoint such as GET." },
    { special: "default", file: "default.tsx", note: "Fallback for a parallel-route slot that has no match." },
    { special: "template", file: "template.tsx", note: "Like a layout, but it is created again on every navigation." },
];

const EXT = /\.(tsx|ts|jsx|js)$/;

export function specialOf(file: string): Special | null {
    const base = file.replace(EXT, "");
    if (base === file) return null;
    if (!(SPECIAL as readonly string[]).includes(base)) return null;
    if (base === "route") return /\.(ts|js)$/.test(file) ? "route" : null;
    return base as Special;
}

// ---------- segments ----------

export type SegKind = "static" | "dynamic" | "catchall" | "optional" | "group" | "slot" | "private" | "intercept";
export type Seg = { kind: SegKind; name: string; param?: string };

export function parseSeg(name: string): Seg {
    let m: RegExpMatchArray | null;
    if ((m = name.match(/^\[\[\.\.\.([\w-]+)\]\]$/))) return { kind: "optional", name, param: m[1] };
    if ((m = name.match(/^\[\.\.\.([\w-]+)\]$/))) return { kind: "catchall", name, param: m[1] };
    if ((m = name.match(/^\[([\w-]+)\]$/))) return { kind: "dynamic", name, param: m[1] };
    if (/^\(\.{1,3}\)/.test(name)) return { kind: "intercept", name };
    if (/^\([\w-]+\)$/.test(name)) return { kind: "group", name };
    if ((m = name.match(/^@([\w-]+)$/))) return { kind: "slot", name, param: m[1] };
    if (name.startsWith("_")) return { kind: "private", name };
    return { kind: "static", name };
}

const SAFE = /^[A-Za-z0-9_()[\]@.-]+$/;

export function validName(name: string): string | null {
    if (!name) return "Type a name first.";
    if (name.length > 40) return "That name is too long.";
    if (/[\\/]/.test(name)) return "A name cannot contain a slash. Make folders one at a time.";
    if (name === "." || name === "..") return "That name is not allowed.";
    if (!SAFE.test(name)) return "Use letters, numbers and - _ ( ) [ ] @ . only.";
    const open = (name.match(/\[/g) ?? []).length;
    const close = (name.match(/\]/g) ?? []).length;
    if (open !== close) return "The square brackets do not match.";
    return null;
}

// ---------- file system operations ----------

export function fsOf(files: string[], extraFolders: string[] = []): Fs {
    const folders = new Set<string>(["app"]);
    const addAncestors = (p: string) => {
        const parts = p.split("/");
        for (let i = 1; i < parts.length; i++) folders.add(parts.slice(0, i).join("/"));
    };
    files.forEach(addAncestors);
    extraFolders.forEach((f) => {
        folders.add(f);
        addAncestors(f);
    });
    return { folders: [...folders].sort(), files: [...new Set(files)].sort() };
}

type Op = { fs: Fs; error?: string };

export function addFolder(fs: Fs, parent: string, name: string): Op {
    const bad = validName(name);
    if (bad) return { fs, error: bad };
    if (!fs.folders.includes(parent)) return { fs, error: "That folder does not exist." };
    const path = `${parent}/${name}`;
    if (fs.folders.includes(path) || fs.files.includes(path)) return { fs, error: `${name} already exists here.` };
    if (EXT.test(name)) return { fs, error: "That looks like a file name. Folders have no extension." };
    return { fs: fsOf(fs.files, [...fs.folders, path]) };
}

export function addFile(fs: Fs, dir: string, name: string): Op {
    const bad = validName(name);
    if (bad) return { fs, error: bad };
    if (!fs.folders.includes(dir)) return { fs, error: "That folder does not exist." };
    const path = `${dir}/${name}`;
    if (fs.files.includes(path) || fs.folders.includes(path)) return { fs, error: `${name} already exists here.` };
    return { fs: fsOf([...fs.files, path], fs.folders) };
}

export function removePath(fs: Fs, path: string): Fs {
    if (path === "app") return fs;
    return fsOf(
        fs.files.filter((f) => f !== path && !f.startsWith(`${path}/`)),
        fs.folders.filter((f) => f !== path && !f.startsWith(`${path}/`)),
    );
}

const dirOf = (p: string) => p.slice(0, p.lastIndexOf("/"));
const nameOf = (p: string) => p.slice(p.lastIndexOf("/") + 1);

// ---------- routes ----------

export type RouteEntry = {
    /** The pattern, such as /blog/[slug] */
    url: string;
    segs: Seg[];
    page?: string;
    handler?: string;
    slots: Record<string, string>;
    /** Only slot files exist for this URL, so nothing fills `children` */
    slotOnly: boolean;
};

export type Problem = { level: "error" | "warning"; text: string };

const URL_KINDS: SegKind[] = ["static", "dynamic", "catchall", "optional"];

function analyse(fs: Fs) {
    const entries = new Map<string, RouteEntry>();
    const problems: Problem[] = [];
    const owners = new Map<string, string[]>();
    for (const file of fs.files) {
        const sp = specialOf(nameOf(file));
        if (sp !== "page" && sp !== "route") continue;
        const dirs = dirOf(file).split("/").slice(1).map(parseSeg);
        if (dirs.some((s) => s.kind === "private" || s.kind === "intercept")) continue;
        const segs = dirs.filter((s) => URL_KINDS.includes(s.kind));
        const slots = dirs.filter((s) => s.kind === "slot");
        const url = "/" + segs.map((s) => s.name).join("/");
        let e = entries.get(url);
        if (!e) entries.set(url, (e = { url, segs, slots: {}, slotOnly: true }));
        if (slots.length) {
            if (sp === "page") e.slots[slots[0].param!] = file;
            continue;
        }
        const list = owners.get(url) ?? [];
        list.push(file);
        owners.set(url, list);
        if (sp === "page") e.page = file;
        else e.handler = file;
        e.slotOnly = false;
    }
    for (const [url, list] of owners) {
        const pages = list.filter((f) => specialOf(nameOf(f)) === "page");
        const routes = list.filter((f) => specialOf(nameOf(f)) === "route");
        if (pages.length > 1) problems.push({ level: "error", text: `Two pages make the same URL ${url}: ${pages.join(" and ")}. Move one.` });
        else if (routes.length > 1) problems.push({ level: "error", text: `Two route handlers make the same URL ${url}.` });
        else if (pages.length && routes.length) problems.push({ level: "error", text: `A route handler and a page cannot share ${url} (${routes[0]} and ${pages[0]}). Give the handler its own folder, such as /api.` });
    }
    // an optional catch-all already matches its own parent path
    for (const e of entries.values()) {
        const last = e.segs[e.segs.length - 1];
        if (last?.kind === "optional") {
            const p = entries.get("/" + e.segs.slice(0, -1).map((s) => s.name).join("/"));
            if (p && !p.slotOnly && !e.slotOnly) problems.push({ level: "error", text: `${e.url} already matches ${p.url}, so ${p.url} cannot have its own page. Use [...slug] or remove one.` });
        }
    }
    // different dynamic names in the same folder
    for (const folder of fs.folders) {
        const kids = fs.folders.filter((f) => dirOf(f) === folder).map((f) => parseSeg(nameOf(f)));
        const dyn = kids.filter((k) => k.kind === "dynamic" || k.kind === "catchall" || k.kind === "optional");
        if (dyn.length > 1) problems.push({ level: "error", text: `${folder} has ${dyn.map((d) => d.name).join(" and ")}. Only one dynamic folder is allowed at the same level.` });
    }
    for (const folder of fs.folders) {
        if (parseSeg(nameOf(folder)).kind === "slot" && !fs.files.includes(`${folder}/default.tsx`)) {
            problems.push({ level: "warning", text: `${folder} has no default.tsx. After a full page reload on a URL the slot does not match, Next.js shows a 404.` });
        }
    }
    return { entries, problems };
}

export function listRoutes(fs: Fs): RouteEntry[] {
    return [...analyse(fs).entries.values()].sort((a, b) => a.url.localeCompare(b.url));
}

const WEIGHT: Record<string, number> = { static: 3, dynamic: 2, catchall: 1, optional: 0 };

function match(segs: Seg[], parts: string[]): Record<string, string | string[]> | null {
    const params: Record<string, string | string[]> = {};
    let i = 0;
    for (const s of segs) {
        if (s.kind === "static") {
            if (parts[i] !== s.name) return null;
            i++;
        } else if (s.kind === "dynamic") {
            if (i >= parts.length) return null;
            params[s.param!] = parts[i++];
        } else if (s.kind === "catchall") {
            if (i >= parts.length) return null;
            params[s.param!] = parts.slice(i);
            i = parts.length;
        } else {
            params[s.param!] = parts.slice(i);
            i = parts.length;
        }
    }
    return i === parts.length ? params : null;
}

const better = (a: Seg[], b: Seg[]) => {
    for (let i = 0; i < Math.max(a.length, b.length); i++) {
        const x = a[i] ? WEIGHT[a[i].kind] : 4;
        const y = b[i] ? WEIGHT[b[i].kind] : 4;
        if (x !== y) return x > y;
    }
    return false;
};

export type Layer = { dir: string; role: "layout" | "template" | "error" | "loading" | "not-found" | "page"; file: string };

export type Resolved =
    | { ok: false; reason: string }
    | {
          ok: true;
          url: string;
          pattern: string;
          kind: "page" | "handler";
          file: string;
          params: Record<string, string | string[]>;
          /** Outside in: layout, template, error, loading, not-found for each folder, then the page */
          layers: Layer[];
          slots: Record<string, string>;
          /** The nearest not-found file, or null for the built-in 404 */
          notFoundFile: string | null;
          hasRootLayout: boolean;
      };

const ORDER: Special[] = ["layout", "template", "error", "loading", "not-found"];

/** Every folder from app down to the folder that holds `file` */
const chainOf = (file: string) => {
    const parts = dirOf(file).split("/");
    return parts.map((_, i) => parts.slice(0, i + 1).join("/"));
};

function layersFor(fs: Fs, pageFile: string): Layer[] {
    const out: Layer[] = [];
    for (const dir of chainOf(pageFile)) {
        for (const role of ORDER) {
            const f = fs.files.find((x) => dirOf(x) === dir && specialOf(nameOf(x)) === role);
            if (f) out.push({ dir, role: role as Layer["role"], file: f });
        }
    }
    out.push({ dir: dirOf(pageFile), role: "page", file: pageFile });
    return out;
}

export function resolveUrl(fs: Fs, url: string): Resolved {
    const clean = url.split(/[?#]/)[0];
    if (!clean.startsWith("/")) return { ok: false, reason: "A URL starts with /." };
    const parts = clean.split("/").filter(Boolean);
    let best: { e: RouteEntry; params: Record<string, string | string[]> } | null = null;
    for (const e of analyse(fs).entries.values()) {
        if (!e.page && !e.handler) continue;
        const params = match(e.segs, parts);
        if (params && (!best || better(e.segs, best.e.segs))) best = { e, params };
    }
    if (!best) return { ok: false, reason: `No folder makes the URL ${clean}. Next.js shows its 404 page.` };
    const { e, params } = best;
    const file = (e.page ?? e.handler)!;
    const isPage = !!e.page;
    const layers = isPage ? layersFor(fs, file) : [];
    const nf = [...layers].reverse().find((l) => l.role === "not-found");
    return {
        ok: true,
        url: clean,
        pattern: e.url,
        kind: isPage ? "page" : "handler",
        file,
        params,
        layers,
        slots: e.slots,
        notFoundFile: nf?.file ?? null,
        hasRootLayout: layers.some((l) => l.role === "layout"),
    };
}

/** Which error file catches an error thrown by the page ("page") or by the layout in a folder? */
export function errorBoundaryFor(fs: Fs, url: string, thrownBy: "page" | { layoutIn: string }): string | null {
    const r = resolveUrl(fs, url);
    if (!r.ok || r.kind !== "page") return null;
    const errs = r.layers.filter((l) => l.role === "error");
    if (thrownBy === "page") return errs.length ? errs[errs.length - 1].file : null;
    // a boundary does not wrap the layout of its own folder: only error files in folders above it count
    const above = errs.filter((l) => l.dir !== thrownBy.layoutIn && thrownBy.layoutIn.startsWith(`${l.dir}/`));
    return above.length ? above[above.length - 1].file : null;
}

export function routeProblems(fs: Fs): Problem[] {
    const { entries, problems } = analyse(fs);
    const out = [...problems];
    for (const e of entries.values()) {
        if (e.slotOnly) out.push({ level: "warning", text: `${e.url} only has slot pages. Add a page for children or a default.tsx.` });
        if (!e.page) continue;
        if (!layersFor(fs, e.page).some((l) => l.role === "layout")) {
            out.push({ level: "error", text: `${e.url} has no layout above it. The app needs a root layout with <html> and <body>.` });
        }
    }
    return out;
}

/** Group the problems so the same text does not appear twice */
export const uniqueProblems = (p: Problem[]) => p.filter((x, i) => p.findIndex((y) => y.text === x.text) === i);

// ---------- showing the tree ----------

export type TreeRow = { path: string; name: string; depth: number; isDir: boolean; note: string };

export function segmentNote(seg: Seg): string {
    switch (seg.kind) {
        case "static":
            return `URL part: /${seg.name}`;
        case "dynamic":
            return `Dynamic: matches one part, param "${seg.param}"`;
        case "catchall":
            return `Catch-all: one or more parts, param "${seg.param}"`;
        case "optional":
            return `Optional catch-all: zero or more parts, param "${seg.param}"`;
        case "group":
            return "Route group: not in the URL";
        case "slot":
            return `Parallel slot "${seg.param}": not in the URL`;
        case "private":
            return "Private folder: never a route";
        default:
            return "Intercepting route (not used in this lab)";
    }
}

const FILE_NOTE: Record<Special, string> = {
    page: "page: public screen",
    layout: "layout: shared wrapper",
    loading: "loading: shown while streaming",
    error: "error: error boundary (client)",
    "not-found": "not-found: 404 UI",
    route: "route handler: an API endpoint",
    default: "default: slot fallback",
    template: "template: new instance on every navigation",
};

export function treeRows(fs: Fs): TreeRow[] {
    const all = [...fs.folders.map((p) => ({ p, d: true })), ...fs.files.map((p) => ({ p, d: false }))];
    const sorted = all.sort((a, b) => {
        const pa = a.p.split("/");
        const pb = b.p.split("/");
        for (let i = 0; i < Math.min(pa.length, pb.length); i++) {
            if (pa[i] !== pb[i]) {
                const aDir = i < pa.length - 1 || a.d;
                const bDir = i < pb.length - 1 || b.d;
                if (aDir !== bDir) return aDir ? -1 : 1;
                return pa[i].localeCompare(pb[i]);
            }
        }
        return pa.length - pb.length;
    });
    return sorted.map(({ p, d }) => {
        const name = nameOf(p);
        const sp = d ? null : specialOf(name);
        return { path: p, name, depth: p.split("/").length - 1, isDir: d, note: d ? (p === "app" ? "The app folder" : segmentNote(parseSeg(name))) : sp ? FILE_NOTE[sp] : "A normal file: never a route" };
    });
}
