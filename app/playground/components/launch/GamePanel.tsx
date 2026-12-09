"use client";

import { useState } from "react";
import { tryOpen, type OpenResult } from "../../launch-lab/supabase";
import { Btn, Card, type PanelProps } from "./ui";

export function GamePanel({ h, act }: PanelProps) {
    const [result, setResult] = useState<(OpenResult & { who: string }) | null>(null);
    const open = (who: string | null, paid: boolean, label: string) =>
        act((x) => {
            const r = tryOpen(x, who, paid);
            setResult({ ...r, who: label });
        });
    return (
        <div className="flex flex-col gap-3">
            <Card title="🎮 Your game, in the browser" accent="#6366f1">
                <p>
                    The paid world button runs <code className="font-mono text-xs">app/lib/entitlement.ts</code>, the file you edit. Try different visitors.
                </p>
                <div className="mt-2 flex flex-wrap gap-2">
                    {h.sb.users.map((u) => (
                        <Btn key={u.id} onClick={() => open(u.email, false, u.name)}>
                            Open as {u.name}
                        </Btn>
                    ))}
                    <Btn onClick={() => open(null, false, "a visitor")}>Open as a visitor</Btn>
                    <Btn tone="warn" onClick={() => open(null, true, "a visitor with ?paid=true")} title="A visitor who is not signed in types ?paid=true after the address">
                        🕵 Visitor adds ?paid=true
                    </Btn>
                </div>
                {h.sb.users.length === 0 && <p className="mt-2 text-xs text-muted-foreground">Sign in some players first (Supabase tab, Auth). Then they show up here.</p>}
            </Card>
            {result && (
                <section className={`rounded-2xl border-2 p-3 text-sm ${result.unlocked ? (result.insecure ? "border-[#dc2626] bg-[#fee2e2]" : "border-[#16a34a] bg-[#dcfce7]") : "border-border bg-card"}`}>
                    <p className="font-bold">
                        {result.unlocked ? "🔓 Paid world open" : "🔒 Paid world locked"} for {result.who}
                    </p>
                    <p className="mt-1">{result.note}</p>
                    {result.levels.length > 0 && <p className="mt-1 text-xs">Levels: {result.levels.join(", ")}</p>}
                </section>
            )}
        </div>
    );
}
