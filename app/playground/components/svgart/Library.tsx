"use client";

import { ASSET_INFO, ASSET_NAMES, dataUrl, sizeOf, withSize, type AssetMap } from "../../svg-art-studio/library";
import { missions } from "../../svg-art-studio/missions";

const CHECKER: React.CSSProperties = { backgroundColor: "#f8fafc", backgroundImage: "conic-gradient(#cbd5e1 25%, transparent 0 50%, #cbd5e1 0 75%, transparent 0)", backgroundSize: "12px 12px" };

/** Every finished asset, with a preview and an edit button. Missing ones show as empty slots. */
export default function Library({ assets, onEdit }: { assets: AssetMap; onEdit: (missionIndex: number) => void }) {
    const done = ASSET_NAMES.filter((n) => assets[n]).length;
    return (
        <div className="mx-auto w-full max-w-4xl">
            <div className="card-pop p-4">
                <h2 className="text-xl font-bold">📚 Your asset library</h2>
                <p className="text-sm text-muted-foreground">
                    {done} of {ASSET_NAMES.length} assets drawn. Each one is saved in this browser under a fixed game name. The platformer uses them, and you can send them to the Game Engine Lab or download them as a kit.
                </p>
            </div>
            <ul className="mt-3 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                {ASSET_NAMES.map((n) => {
                    const info = ASSET_INFO[n];
                    const svg = assets[n];
                    const idx = missions.findIndex((m) => m.id === info.mission);
                    const size = svg ? sizeOf(svg) : null;
                    return (
                        <li key={n} className="card-pop flex flex-col gap-2 p-3">
                            <div className="flex items-center justify-between gap-2">
                                <strong className="text-sm">
                                    {info.icon} {info.label}
                                </strong>
                                <code className="rounded bg-muted px-1.5 text-xs">{n}</code>
                            </div>
                            <div className="flex h-32 items-center justify-center overflow-hidden rounded-xl border-2 border-border" style={CHECKER}>
                                {svg ? (
                                    // eslint-disable-next-line @next/next/no-img-element
                                    <img src={dataUrl(withSize(svg, 1))} alt={`${info.label} preview`} className="max-h-full max-w-full" style={{ imageRendering: "auto", width: size ? Math.min(size.w * (size.w <= 24 ? 4 : size.w <= 100 ? 2 : 1), 220) : undefined }} />
                                ) : (
                                    <span className="px-2 text-center text-xs text-[#64748b]">Not drawn yet</span>
                                )}
                            </div>
                            <p className="text-xs text-muted-foreground">
                                Size {info.w}×{info.h}
                                {info.frames > 1 ? ` · ${info.frames} frames of ${info.fw}×${info.fh}` : ""}
                            </p>
                            <button type="button" onClick={() => onEdit(idx)} className="rounded-full border-2 border-border bg-card px-3 py-1 text-sm font-semibold hover:bg-accent">
                                {svg ? "✏ Edit again" : "🎯 Go draw it"}
                            </button>
                        </li>
                    );
                })}
            </ul>
        </div>
    );
}
