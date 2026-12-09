"use client";

import { useState } from "react";
import type { AppMission, ConfigKey } from "../../jwt-workshop/missions";
import type { Action, Snapshot } from "../../jwt-workshop/sandbox";
import type { ServerConfig } from "../../jwt-workshop/server";
import { Btn, Card, Mono, Pill } from "./ui";
import { FilesPanel } from "../sim";

const ACTION_LABEL: Record<Action["name"], string> = {
    login: "🔑 Log in",
    orders: "📦 Load orders",
    ordersX5: "📦×5 Load orders (5 at once)",
    logout: "🚪 Log out",
    reload: "🔄 Reload page",
    thirdParty: "🖼 Load avatar (third party)",
    adminPage: "👑 Open admin page",
    wait: "⏳ Wait 2 minutes",
    refreshNow: "🔁 Refresh now",
    forgeAdmin: "🛠 Forge an admin token",
    xss: "💉 Run injected script",
    stealAccess: "🕵 Thief: copy the access token",
    replayAccess: "🕵 Thief: use the stolen access token",
    stealCookie: "🕵 Thief: copy the refresh cookie",
    thiefReplay: "🕵 Thief: use the stolen refresh cookie",
    evilCsrf: "🧨 Evil site: forge a refresh request",
    revokeSession: "🛑 Revoke this session (server-side)",
};

const CONFIG_FIELD: Record<ConfigKey, { label: string; kind: "number" | "bool" | "samesite" }> = {
    accessTtl: { label: "Access token lifetime (seconds)", kind: "number" },
    refreshTtl: { label: "Refresh token lifetime (seconds)", kind: "number" },
    rotate: { label: "Rotate refresh tokens on use", kind: "bool" },
    reuseDetect: { label: "Detect refresh token reuse", kind: "bool" },
    sameSite: { label: "Refresh cookie SameSite", kind: "samesite" },
    checkOrigin: { label: "Check Origin header on /auth/refresh", kind: "bool" },
};

function StatusDot({ status }: { status: number }) {
    const color = status === 0 ? "#64748b" : status < 300 ? "#4ade80" : status < 400 ? "#60a5fa" : status < 500 ? "#f59e0b" : "#f87171";
    return <span className="inline-block h-2 w-2 rounded-full" style={{ background: color }} aria-hidden="true" />;
}

/** The network log: method, URL, status, request headers, timing. Like the browser's Network tab. */
function NetworkLog({ snap }: { snap: Snapshot }) {
    const [open, setOpen] = useState<number | null>(null);
    return (
        <div className="flex flex-1 flex-col overflow-y-auto rounded-2xl border-2 border-border bg-background">
            <table className="w-full text-left text-xs">
                <thead className="sticky top-0 bg-muted">
                    <tr>
                        <th className="px-2 py-1">●</th>
                        <th className="px-2 py-1">who</th>
                        <th className="px-2 py-1">method</th>
                        <th className="px-2 py-1">path</th>
                        <th className="px-2 py-1">status</th>
                        <th className="px-2 py-1">ms</th>
                    </tr>
                </thead>
                <tbody>
                    {snap.net.length === 0 && (
                        <tr>
                            <td colSpan={6} className="px-2 py-3 text-center text-muted-foreground">
                                No requests yet. Try an action on the left.
                            </td>
                        </tr>
                    )}
                    {snap.net
                        .slice()
                        .reverse()
                        .map((e) => (
                            <>
                                <tr key={e.id} className={`cursor-pointer border-t border-border hover:bg-accent ${e.actor !== "app" ? "italic opacity-80" : ""}`} onClick={() => setOpen(open === e.id ? null : e.id)}>
                                    <td className="px-2 py-1">
                                        <StatusDot status={e.status} />
                                    </td>
                                    <td className="px-2 py-1">{e.actor === "app" ? (e.tab ?? "") : e.actor}</td>
                                    <td className="px-2 py-1 font-mono">{e.method}</td>
                                    <td className="max-w-40 truncate px-2 py-1 font-mono" title={e.url}>
                                        {e.host}
                                        {e.path}
                                    </td>
                                    <td className="px-2 py-1 font-mono">{e.status || "—"}</td>
                                    <td className="px-2 py-1 font-mono">{e.ms}</td>
                                </tr>
                                {open === e.id && (
                                    <tr key={`${e.id}-d`} className="border-t border-border bg-muted/50">
                                        <td colSpan={6} className="px-3 py-2">
                                            <p className="font-bold">Request headers</p>
                                            <pre className="overflow-x-auto font-mono text-[11px]">{JSON.stringify(e.reqHeaders, null, 2)}</pre>
                                            {e.reqBody && (
                                                <>
                                                    <p className="mt-1 font-bold">Body</p>
                                                    <pre className="overflow-x-auto font-mono text-[11px]">{e.reqBody}</pre>
                                                </>
                                            )}
                                            <p className="mt-1 font-bold">
                                                Response {e.status} {e.statusText}
                                            </p>
                                            <pre className="overflow-x-auto font-mono text-[11px]">{JSON.stringify(e.resBody, null, 2)}</pre>
                                            {e.setCookie.map((c, i) => (
                                                <p key={i} className="mt-1 font-mono text-[11px]">
                                                    Set-Cookie: {c.text} {c.stored ? "✅ stored" : `🚫 ${c.why ?? "not stored"}`}
                                                </p>
                                            ))}
                                            {e.note && <p className="mt-1 text-[11px] text-[#b45309]">ℹ {e.note}</p>}
                                        </td>
                                    </tr>
                                )}
                            </>
                        ))}
                </tbody>
            </table>
        </div>
    );
}

function Preview({ snap }: { snap: Snapshot }) {
    return (
        <div className="grid gap-2 sm:grid-cols-2">
            {snap.tabs.map((t) => (
                <Card key={t.id} title={`🪟 Tab ${t.id}`} accent={t.id === "A" ? "#6366f1" : "#ec4899"}>
                    {!t.loaded ? (
                        <p className="text-xs text-muted-foreground">Closed.</p>
                    ) : (
                        <>
                            {t.ui.banner && <p className="mb-1 rounded-lg bg-[#fee2e2] px-2 py-1 text-xs font-semibold text-[#991b1b]">⚠ {t.ui.banner}</p>}
                            {t.ui.user ? <p className="font-semibold">👤 Logged in as {t.ui.user}</p> : <p className="text-muted-foreground">Not logged in</p>}
                            {t.ui.orders && (
                                <ul className="mt-1 list-disc pl-4 text-xs">
                                    {t.ui.orders.map((o) => (
                                        <li key={o.id}>
                                            {o.item} — ${o.total}
                                        </li>
                                    ))}
                                </ul>
                            )}
                            {t.ui.avatar && <p className="text-xs">Avatar: {t.ui.avatar}</p>}
                            {t.ui.admin && <p className="text-xs">Admin: {t.ui.admin}</p>}
                            {t.ui.xss && <p className="mt-1 text-xs font-semibold text-[#991b1b]">{t.ui.xss.length > 0 ? `💥 Stole: ${t.ui.xss.join(", ")}` : "💥 Found nothing to steal"}</p>}
                            {t.ui.message && <p className="mt-1 text-xs text-muted-foreground">{t.ui.message}</p>}
                            <p className="mt-1 text-[11px] text-muted-foreground">
                                memory token: {t.memToken === undefined ? "(no getAccessToken)" : t.memToken ? <Mono>{t.memToken.slice(0, 16)}…</Mono> : "null"}
                            </p>
                            {t.errors.length > 0 && <p className="mt-1 text-[11px] text-[#dc2626]">{t.errors[t.errors.length - 1]}</p>}
                        </>
                    )}
                </Card>
            ))}
        </div>
    );
}

function Settings({ cfg, editable, onChange }: { cfg: ServerConfig; editable: ConfigKey[]; onChange: (patch: Partial<ServerConfig>) => void }) {
    if (editable.length === 0) return null;
    return (
        <Card title="⚙ Server settings" accent="#0ea5e9">
            <div className="flex flex-col gap-2">
                {editable.map((key) => {
                    const f = CONFIG_FIELD[key];
                    if (f.kind === "bool")
                        return (
                            <label key={key} className="flex items-center gap-2 text-sm">
                                <input type="checkbox" checked={cfg[key] as boolean} onChange={(e) => onChange({ [key]: e.target.checked })} />
                                {f.label}
                            </label>
                        );
                    if (f.kind === "samesite")
                        return (
                            <label key={key} className="flex items-center gap-2 text-sm">
                                {f.label}
                                <select value={cfg.sameSite} onChange={(e) => onChange({ sameSite: e.target.value as ServerConfig["sameSite"] })} className="rounded-lg border-2 border-border bg-background px-2 py-0.5 font-mono text-sm">
                                    {["Strict", "Lax", "None"].map((s) => (
                                        <option key={s} value={s}>
                                            {s}
                                        </option>
                                    ))}
                                </select>
                            </label>
                        );
                    return (
                        <label key={key} className="flex items-center gap-2 text-sm">
                            {f.label}
                            <input type="number" value={cfg[key] as number} onChange={(e) => onChange({ [key]: Number(e.target.value) || 0 })} className="w-28 rounded-lg border-2 border-border bg-background px-2 py-0.5 font-mono text-sm" />
                        </label>
                    );
                })}
            </div>
        </Card>
    );
}

export function AppLab({
    mission,
    snap,
    tab,
    setTab,
    files,
    openFile,
    setOpenFile,
    draft,
    setDraft,
    onSaveFile,
    onAction,
    onConfigChange,
    disabled,
}: {
    mission: AppMission;
    snap: Snapshot;
    tab: "preview" | "net" | "files" | "settings";
    setTab: (t: "preview" | "net" | "files" | "settings") => void;
    files: Record<string, string>;
    openFile: string | null;
    setOpenFile: (f: string | null) => void;
    draft: string;
    setDraft: (t: string) => void;
    onSaveFile: (name: string, text: string) => void;
    onAction: (a: Action) => void;
    onConfigChange: (patch: Partial<ServerConfig>) => void;
    disabled: boolean;
}) {
    const tabs: { id: typeof tab; label: string }[] = [
        { id: "preview", label: "🖥 Preview" },
        { id: "net", label: `🌐 Network (${snap.net.length})` },
        { id: "files", label: "📄 Files" },
        { id: "settings", label: "⚙ Settings" },
    ];
    return (
        <div className="flex min-h-0 flex-1 flex-col gap-2">
            <div className="flex flex-wrap gap-2">
                {mission.actions.map((a) => (
                    <Btn key={a} small disabled={disabled} onClick={() => onAction({ name: a })}>
                        {ACTION_LABEL[a]}
                    </Btn>
                ))}
                {mission.actions.includes("reload") && (
                    <Btn small disabled={disabled} onClick={() => onAction({ name: "reload", tab: "B" })}>
                        🔄 Reload tab B
                    </Btn>
                )}
                {snap.stalled && <Pill color="#dc2626">stopped: possible infinite loop</Pill>}
            </div>
            <div role="tablist" className="flex flex-wrap gap-2">
                {tabs.map((t) => (
                    <button key={t.id} type="button" role="tab" aria-selected={tab === t.id} onClick={() => setTab(t.id)} className={`rounded-full border-2 px-3 py-0.5 text-sm font-semibold ${tab === t.id ? "border-primary bg-primary text-primary-foreground" : "border-border bg-card"}`}>
                        {t.label}
                    </button>
                ))}
            </div>
            {tab === "preview" && <Preview snap={snap} />}
            {tab === "net" && <NetworkLog snap={snap} />}
            {tab === "files" && (
                <FilesPanel
                    files={files}
                    openFile={openFile}
                    setOpenFile={setOpenFile}
                    draft={draft}
                    setDraft={setDraft}
                    onSave={onSaveFile}
                    onDelete={() => undefined}
                    onCreate={() => undefined}
                    newPlaceholder=""
                    empty={<p>Pick a file. src/api.js and src/auth.js really run against the simulated server. src/App.jsx is shown for context only.</p>}
                />
            )}
            {tab === "settings" && <Settings cfg={snap.server.cfg} editable={mission.editable} onChange={onConfigChange} />}
        </div>
    );
}
