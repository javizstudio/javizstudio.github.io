"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { buildFrameHtml, PHASER_VERSION } from "../../game-engine-lab/phaser-frame";

type Status = "loading" | "ready" | "failed";

/** The real Phaser library, loaded from a CDN inside a sandboxed iframe. */
export default function RealFrame({ js, runId, overrides, onError }: { js: string; runId: number; overrides: Record<string, string>; onError: (message: string) => void }) {
    const frame = useRef<HTMLIFrameElement>(null);
    const [status, setStatus] = useState<{ id: string; value: Status }>({ id: "", value: "loading" });
    const html = useMemo(() => buildFrameHtml(js, overrides), [js, overrides]);
    const id = `${runId}:${html.length}`;

    useEffect(() => {
        const on = (e: MessageEvent) => {
            if (e.source !== frame.current?.contentWindow || !e.data || typeof e.data !== "object" || !("lab" in e.data)) return;
            const { lab, message } = e.data as { lab: string; message: string };
            if (lab === "ready") setStatus({ id, value: "ready" });
            else if (lab === "cdn-failed") setStatus({ id, value: "failed" });
            else if (lab === "error") onError(`Real Phaser says: ${message}`);
        };
        window.addEventListener("message", on);
        const t = setTimeout(() => setStatus((s) => (s.id === id && s.value === "ready" ? s : { id, value: "failed" })), 12000);
        return () => {
            window.removeEventListener("message", on);
            clearTimeout(t);
        };
    }, [id, onError]);

    const value = status.id === id ? status.value : "loading";
    return (
        <div>
            <iframe key={id} ref={frame} title="Your game running on real Phaser" sandbox="allow-scripts" srcDoc={html} className="aspect-[3/2] w-full rounded-2xl border-4 border-[#1e293b] bg-[#0f172a]" />
            <p className="mt-2 text-xs text-muted-foreground" aria-live="polite">
                {value === "loading" && `⏳ Loading real Phaser ${PHASER_VERSION} from a CDN…`}
                {value === "ready" && `✅ This is real Phaser ${PHASER_VERSION}. Click the game, then use the keyboard. Missions are still checked with the teaching copy.`}
                {value === "failed" && "⚠ Real Phaser did not load. It needs an internet connection. Use the teaching copy instead."}
            </p>
        </div>
    );
}
