import { KIND_NAMES, treeHeight, type Struct, type Val } from "../../ds-lab/engine";

type Node = { v: number; l: Node | null; r: Node | null };

/** One structure, drawn. `trail` is what the last command touched, shown in yellow. */
export function StructView({ name, s, trail }: { name: string; s: Struct; trail: Set<string> }) {
    return (
        <section className="card-pop p-3" aria-label={`${name}: ${KIND_NAMES[s.kind]}`}>
            <h3 className="mb-2 text-sm font-bold">
                <code className="rounded bg-muted px-1.5 py-0.5">{name}</code> <span className="text-muted-foreground">{KIND_NAMES[s.kind]}</span>
            </h3>
            {s.kind === "array" && <Row items={s.items} trail={trail} index />}
            {s.kind === "stack" && <Stack items={s.items} trail={trail} />}
            {s.kind === "queue" && <Queue items={s.items} trail={trail} />}
            {s.kind === "list" && <List items={s.items} trail={trail} />}
            {s.kind === "hash" && <Hash buckets={s.buckets} trail={trail} />}
            {s.kind === "bst" && <Tree root={s.root} trail={trail} />}
            {s.kind === "heap" && <Heap items={s.items} trail={trail} />}
            {s.kind === "graph" && <Graph adj={s.adj} trail={trail} />}
        </section>
    );
}

const cell = (hit: boolean) => `grid min-w-12 place-items-center rounded-lg border-2 px-2 py-2 text-lg font-bold transition-colors ${hit ? "border-amber-500 bg-amber-200 text-slate-900" : "border-border bg-card"}`;
const Empty = ({ text }: { text: string }) => <p className="py-3 text-sm italic text-muted-foreground">{text}</p>;

function Row({ items, trail, index }: { items: Val[]; trail: Set<string>; index?: boolean }) {
    if (!items.length) return <Empty text="empty: nothing here yet" />;
    return (
        <div className="flex flex-wrap gap-1.5">
            {items.map((v, i) => (
                <div key={i} className="text-center">
                    <div className={cell(trail.has(String(i)))}>{String(v)}</div>
                    {index && <div className="text-xs text-muted-foreground">{i}</div>}
                </div>
            ))}
        </div>
    );
}

function Stack({ items, trail }: { items: Val[]; trail: Set<string> }) {
    if (!items.length) return <Empty text="empty stack" />;
    return (
        <div className="flex flex-col-reverse items-start gap-1">
            {items.map((v, i) => (
                <div key={i} className="flex items-center gap-2">
                    <div className={`${cell(trail.has(String(i)))} w-24`}>{String(v)}</div>
                    {i === items.length - 1 && <span className="text-xs font-bold text-primary">← top</span>}
                </div>
            ))}
        </div>
    );
}

function Queue({ items, trail }: { items: Val[]; trail: Set<string> }) {
    if (!items.length) return <Empty text="empty queue: nobody is waiting" />;
    return (
        <div>
            <div className="flex flex-wrap items-center gap-1.5">
                <span className="text-xs font-bold text-primary">front →</span>
                {items.map((v, i) => (
                    <div key={i} className={cell(trail.has(String(i)))}>
                        {String(v)}
                    </div>
                ))}
                <span className="text-xs font-bold text-primary">← back</span>
            </div>
        </div>
    );
}

function List({ items, trail }: { items: Val[]; trail: Set<string> }) {
    if (!items.length) return <Empty text="empty list: head points to null" />;
    return (
        <div className="flex flex-wrap items-center gap-y-2">
            <span className="mr-1 text-xs font-bold text-primary">head →</span>
            {items.map((v, i) => (
                <div key={i} className="flex items-center">
                    <div className={`flex overflow-hidden rounded-lg border-2 text-lg font-bold ${trail.has(String(i)) ? "border-amber-500 bg-amber-200 text-slate-900" : "border-border bg-card"}`}>
                        <span className="px-3 py-2">{String(v)}</span>
                        <span className="border-l-2 border-inherit px-1.5 py-2 text-xs text-muted-foreground">next</span>
                    </div>
                    <span className="px-1 text-xl text-muted-foreground">→</span>
                </div>
            ))}
            <span className="text-sm italic text-muted-foreground">null</span>
        </div>
    );
}

function Hash({ buckets, trail }: { buckets: [string, Val][][]; trail: Set<string> }) {
    return (
        <div className="space-y-1">
            {buckets.map((chain, i) => (
                <div key={i} className="flex items-center gap-2">
                    <span className={`grid size-8 shrink-0 place-items-center rounded-md border-2 text-sm font-bold ${trail.has(String(i)) ? "border-amber-500 bg-amber-200 text-slate-900" : "border-border bg-muted"}`}>{i}</span>
                    {chain.length === 0 ? (
                        <span className="text-xs italic text-muted-foreground">empty</span>
                    ) : (
                        chain.map(([k, v], j) => (
                            <span key={j} className="flex items-center gap-1">
                                {j > 0 && <span className="text-muted-foreground">→</span>}
                                <span className={`rounded-lg border-2 px-2 py-1 text-sm font-semibold ${chain.length > 1 ? "border-coral bg-coral/20" : "border-border bg-card"}`}>
                                    {k}: {String(v)}
                                </span>
                            </span>
                        ))
                    )}
                </div>
            ))}
            <p className="pt-1 text-xs text-muted-foreground">bucket = (sum of the letter codes) mod {buckets.length}. Red chains are collisions.</p>
        </div>
    );
}

function Circle({ x, y, label, hit }: { x: number; y: number; label: string | number; hit: boolean }) {
    return (
        <g>
            <circle cx={x} cy={y} r="18" fill={hit ? "#fde68a" : "#ffffff"} stroke={hit ? "#f59e0b" : "#1e293b"} strokeWidth="3" />
            <text x={x} y={y + 5} textAnchor="middle" fontSize="15" fontWeight="800" fill="#0f172a">
                {label}
            </text>
        </g>
    );
}

function Tree({ root, trail }: { root: Node | null; trail: Set<string> }) {
    if (!root) return <Empty text="empty tree" />;
    const pos = new Map<Node, [number, number]>();
    let col = 0;
    const place = (n: Node | null, depth: number) => {
        if (!n) return;
        place(n.l, depth + 1);
        pos.set(n, [col++, depth]);
        place(n.r, depth + 1);
    };
    place(root, 0);
    const W = 44;
    const H = 56;
    const px = (n: Node) => 28 + pos.get(n)![0] * W;
    const py = (n: Node) => 28 + pos.get(n)![1] * H;
    const all = [...pos.keys()];
    return (
        <div className="overflow-x-auto">
            <svg width={56 + (col - 1) * W} height={56 + (treeHeight(root) - 1) * H} role="img" aria-label="A binary search tree">
                {all.flatMap((n) => [n.l, n.r].filter((c): c is Node => !!c).map((c) => <line key={`${n.v}-${c.v}`} x1={px(n)} y1={py(n)} x2={px(c)} y2={py(c)} stroke="#64748b" strokeWidth="2.5" />))}
                {all.map((n) => (
                    <Circle key={n.v} x={px(n)} y={py(n)} label={n.v} hit={trail.has(String(n.v))} />
                ))}
            </svg>
        </div>
    );
}

function Heap({ items, trail }: { items: number[]; trail: Set<string> }) {
    if (!items.length) return <Empty text="empty heap" />;
    const levels = Math.floor(Math.log2(items.length)) + 1;
    const W = Math.max(260, 2 ** (levels - 1) * 46);
    const at = (i: number): [number, number] => {
        const L = Math.floor(Math.log2(i + 1));
        const k = i + 1 - 2 ** L;
        return [((k + 0.5) / 2 ** L) * W, 28 + L * 56];
    };
    return (
        <div className="space-y-2">
            <div className="overflow-x-auto">
                <svg width={W} height={56 + (levels - 1) * 56} role="img" aria-label="A min-heap drawn as a tree">
                    {items.map((_, i) => (i > 0 ? <line key={i} x1={at((i - 1) >> 1)[0]} y1={at((i - 1) >> 1)[1]} x2={at(i)[0]} y2={at(i)[1]} stroke="#64748b" strokeWidth="2.5" /> : null))}
                    {items.map((v, i) => (
                        <Circle key={i} x={at(i)[0]} y={at(i)[1]} label={v} hit={trail.has(String(i))} />
                    ))}
                </svg>
            </div>
            <p className="text-xs text-muted-foreground">As an array (what is really stored):</p>
            <Row items={items} trail={trail} index />
        </div>
    );
}

function Graph({ adj, trail }: { adj: Record<string, string[]>; trail: Set<string> }) {
    const names = Object.keys(adj).sort();
    if (!names.length) return <Empty text="no nodes yet" />;
    const R = 80 + names.length * 4;
    const C = R + 30;
    const at = (n: string): [number, number] => {
        const a = (names.indexOf(n) / names.length) * 2 * Math.PI - Math.PI / 2;
        return [C + R * Math.cos(a), C + R * Math.sin(a)];
    };
    return (
        <svg viewBox={`0 0 ${C * 2} ${C * 2}`} className="mx-auto h-auto w-full max-w-sm" role="img" aria-label="A graph">
            {names.flatMap((a) => adj[a].filter((b) => a < b).map((b) => <line key={`${a}${b}`} x1={at(a)[0]} y1={at(a)[1]} x2={at(b)[0]} y2={at(b)[1]} stroke="#64748b" strokeWidth="2.5" />))}
            {names.map((n) => (
                <Circle key={n} x={at(n)[0]} y={at(n)[1]} label={n} hit={trail.has(n)} />
            ))}
        </svg>
    );
}
