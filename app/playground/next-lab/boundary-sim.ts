// Server and Client Components: which files end up in the browser bundle, and what breaks.
//
// Based on 01-app/01-getting-started/05-server-and-client-components.md and
// 01-app/03-api-reference/01-directives/use-client.md in the Next.js 16 docs:
// - Components are Server Components by default.
// - "use client" marks the boundary. Everything the file imports joins the client bundle. Server Components passed as
//   children (or other props) do not, because the parent composes them.
// - Props that cross from a Server to a Client Component must be serializable. A function is not.
import type { Cfg, Switch } from "./types";
import { onOff } from "./types";

export type Use = "useState" | "useEffect" | "onClick" | "context" | "window" | "db" | "cookies";
export const CLIENT_ONLY: Use[] = ["useState", "useEffect", "onClick", "context", "window"];
export const SERVER_ONLY: Use[] = ["db", "cookies"];

export type PropType = "string" | "number" | "function" | "element" | "action";
export type Prop = { name: string; type: PropType };

export type Mod = {
    id: string;
    file: string;
    /** Marked "use client" at the top of the file */
    client: boolean;
    uses: Use[];
    kb: number;
};

/** `from` imports and renders `to`. When asChildOf is set, `from` passes `to` as children of that module. */
export type Edge = { from: string; to: string; props?: Prop[]; asChildOf?: string };

export type Graph = { mods: Mod[]; edges: Edge[] };

export type Analysis = {
    /** Modules that are sent to the browser */
    bundle: string[];
    server: string[];
    kb: number;
    errors: string[];
};

export const FUNCTION_LIKE: PropType[] = ["function"];

export function analyse(g: Graph): Analysis {
    const byId = new Map(g.mods.map((m) => [m.id, m]));
    const bundle = new Set<string>();
    const visit = (id: string) => {
        if (bundle.has(id)) return;
        bundle.add(id);
        for (const e of g.edges) if (e.from === id) visit(e.to);
    };
    for (const m of g.mods) if (m.client) visit(m.id);
    const errors: string[] = [];
    for (const m of g.mods) {
        const inBrowser = bundle.has(m.id);
        for (const u of m.uses) {
            if (inBrowser && SERVER_ONLY.includes(u)) {
                errors.push(`${m.file} uses ${u}, which only works on the server, but it is sent to the browser.${m.client ? "" : " A Client Component imports it."}`);
            }
            if (!inBrowser && CLIENT_ONLY.includes(u)) {
                errors.push(`${m.file} uses ${u}, which needs the browser, but it is a Server Component. Add "use client" to it.`);
            }
        }
    }
    for (const e of g.edges) {
        const from = byId.get(e.from);
        const to = byId.get(e.to);
        if (!from || !to || bundle.has(from.id) || !to.client) continue;
        for (const p of e.props ?? []) {
            if (FUNCTION_LIKE.includes(p.type)) errors.push(`${from.file} passes the function "${p.name}" to ${to.file}. A function cannot go from a Server to a Client Component.`);
        }
    }
    const order = g.mods.map((m) => m.id);
    return {
        bundle: order.filter((id) => bundle.has(id)),
        server: order.filter((id) => !bundle.has(id)),
        kb: g.mods.filter((m) => bundle.has(m.id)).reduce((s, m) => s + m.kb, 0),
        errors,
    };
}

// ---------- scenes ----------

export type BoundaryScene = {
    id: string;
    title: string;
    switches: Switch[];
    start?: Cfg;
    build: (cfg: Cfg) => Graph;
};

const clientSwitch = (id: string, file: string) => onOff(`client:${id}`, `"use client" in ${file}`);
const on = (cfg: Cfg, id: string) => cfg[`client:${id}`] === "on";

const basics: BoundaryScene = {
    id: "basics",
    title: "A product page",
    switches: [clientSwitch("Page", "page.tsx"), clientSwitch("Header", "Header.tsx"), clientSwitch("LikeButton", "LikeButton.tsx")],
    build: (c) => ({
        mods: [
            { id: "Page", file: "page.tsx", client: on(c, "Page"), uses: ["db"], kb: 2 },
            { id: "Header", file: "Header.tsx", client: on(c, "Header"), uses: [], kb: 4 },
            { id: "LikeButton", file: "LikeButton.tsx", client: on(c, "LikeButton"), uses: ["useState", "onClick"], kb: 3 },
        ],
        edges: [
            { from: "Page", to: "Header" },
            { from: "Page", to: "LikeButton" },
        ],
    }),
};

const pushdown: BoundaryScene = {
    id: "pushdown",
    title: "Where to put the boundary",
    switches: [clientSwitch("Page", "page.tsx"), clientSwitch("Chart", "Chart.tsx"), clientSwitch("Counter", "Counter.tsx")],
    start: { "client:Page": "on" },
    build: (c) => ({
        mods: [
            { id: "Page", file: "page.tsx", client: on(c, "Page"), uses: ["db"], kb: 2 },
            { id: "Chart", file: "Chart.tsx", client: on(c, "Chart"), uses: [], kb: 120 },
            { id: "Counter", file: "Counter.tsx", client: on(c, "Counter"), uses: ["useState", "onClick"], kb: 3 },
        ],
        edges: [
            { from: "Page", to: "Chart" },
            { from: "Page", to: "Counter" },
        ],
    }),
};

const serializable: BoundaryScene = {
    id: "serializable",
    title: "Passing a save handler",
    switches: [
        clientSwitch("Page", "page.tsx"),
        { id: "save", label: "What does Page give to SaveButton?", options: [{ value: "function", label: "onSave={() => …} (a function)" }, { value: "id", label: 'postId="42" (a string)' }, { value: "action", label: "onSave={saveAction} (a Server Action)" }] },
    ],
    build: (c) => ({
        mods: [
            { id: "Page", file: "page.tsx", client: on(c, "Page"), uses: ["db"], kb: 2 },
            { id: "SaveButton", file: "SaveButton.tsx", client: true, uses: ["onClick"], kb: 3 },
        ],
        edges: [{ from: "Page", to: "SaveButton", props: [c.save === "function" ? { name: "onSave", type: "function" } : c.save === "id" ? { name: "postId", type: "string" } : { name: "onSave", type: "action" }] }],
    }),
};

const children: BoundaryScene = {
    id: "children",
    title: "A modal around server content",
    switches: [{ id: "panel", label: "How does Panel get inside Modal?", options: [{ value: "import", label: "Modal imports Panel" }, { value: "children", label: "Page passes <Panel /> as children" }] }],
    build: (c) => ({
        mods: [
            { id: "Page", file: "page.tsx", client: false, uses: [], kb: 2 },
            { id: "Modal", file: "Modal.tsx", client: true, uses: ["useState", "onClick"], kb: 3 },
            { id: "Panel", file: "Panel.tsx", client: false, uses: ["db"], kb: 15 },
        ],
        edges:
            c.panel === "import"
                ? [
                      { from: "Page", to: "Modal" },
                      { from: "Modal", to: "Panel" },
                  ]
                : [
                      { from: "Page", to: "Modal" },
                      { from: "Page", to: "Panel", asChildOf: "Modal" },
                  ],
    }),
};

export const BOUNDARY_SCENES: BoundaryScene[] = [basics, pushdown, serializable, children];
export const boundaryScene = (id: string): BoundaryScene => {
    const s = BOUNDARY_SCENES.find((x) => x.id === id);
    if (!s) throw new Error(`no boundary scene ${id}`);
    return s;
};
