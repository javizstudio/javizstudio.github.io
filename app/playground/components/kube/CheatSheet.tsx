"use client";

import { CHEAT, PRACTICE_IMAGES, STATUSES, YAML_SNIPPETS } from "../../kube-core/cheatsheet";

/** Commands, pod statuses, YAML snippets and how the practice images behave. Tap a command to put it in the terminal. */
export function CheatSheet({ onUse }: { onUse: (cmd: string) => void }) {
    return (
        <section aria-label="Cheat sheet" className="flex min-h-80 flex-1 flex-col overflow-y-auto rounded-3xl border-4 border-[#1e293b] bg-[#0f172a] p-4 text-sm text-[#e2e8f0]">
            <p className="mb-3 text-[#94a3b8]">Tap a command to copy it into the terminal. Names in &lt;angle brackets&gt; are for you to fill in.</p>
            {CHEAT.map((s) => (
                <div key={s.title} className="mb-4">
                    <h3 className="mb-1 font-bold text-white">
                        <span aria-hidden="true">{s.icon}</span> {s.title}
                    </h3>
                    <ul className="space-y-1">
                        {s.rows.map((r) => (
                            <li key={r.code} className="grid gap-x-3 sm:grid-cols-[minmax(0,1fr)_minmax(0,14rem)]">
                                <button type="button" onClick={() => onUse(r.code)} className="break-all rounded-lg bg-[#1e293b] px-2 py-1 text-left font-mono text-[12.5px] text-[#7dd3fc] hover:bg-[#334155]">
                                    {r.code}
                                </button>
                                <span className="px-1 py-0.5 text-[#cbd5e1]">{r.text}</span>
                            </li>
                        ))}
                    </ul>
                </div>
            ))}
            <h3 className="mb-1 font-bold text-white">🩺 What a pod status means</h3>
            <ul className="mb-4 space-y-1">
                {STATUSES.map((s) => (
                    <li key={s.name}>
                        <code className="font-mono text-[#fde68a]">{s.name}</code> <span className="text-[#cbd5e1]">{s.text}</span>
                    </li>
                ))}
            </ul>
            <h3 className="mb-1 font-bold text-white">📄 YAML to copy</h3>
            {YAML_SNIPPETS.map((y) => (
                <details key={y.title} className="mb-2 rounded-xl bg-[#1e293b] p-2">
                    <summary className="cursor-pointer font-semibold">{y.title}</summary>
                    <pre className="mt-2 overflow-x-auto whitespace-pre font-mono text-[12px] leading-relaxed text-[#e2e8f0]">{y.code}</pre>
                </details>
            ))}
            <h3 className="mb-1 mt-4 font-bold text-white">🧪 How the practice images behave</h3>
            <ul className="list-disc space-y-1 pl-5 text-[#cbd5e1]">
                {PRACTICE_IMAGES.map((t) => (
                    <li key={t}>{t}</li>
                ))}
            </ul>
            <p className="mt-4 text-xs text-[#94a3b8]">
                This is a simplified model. One tick is 5 seconds of cluster time. The pretend cluster has one control-plane node and three workers with 2 CPUs and 4 GiB each, a metrics server, an nginx ingress controller and a cloud that hands out LoadBalancer addresses. Real clusters add many more details.
            </p>
        </section>
    );
}
