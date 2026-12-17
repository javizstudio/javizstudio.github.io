"use client";

import { ATTACK_MINUTES, judgeAlert, LOGIN_LOG } from "../../security-lab/network";

const W = 640;
const H = 240;
const PAD = { l: 38, r: 10, t: 14, b: 34 };
const MAX = 80;

export function AlertChart({ threshold }: { threshold: number }) {
    const iw = W - PAD.l - PAD.r;
    const ih = H - PAD.t - PAD.b;
    const bw = iw / LOGIN_LOG.length;
    const y = (n: number) => PAD.t + ih - (Math.min(n, MAX) / MAX) * ih;
    return (
        <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label={`Bar chart of failed logins per minute for 30 minutes. The alert line is at ${threshold}.`} className="h-auto w-full rounded-2xl border-2 border-border bg-card">
            {[0, 20, 40, 60, 80].map((g) => (
                <g key={g}>
                    <line x1={PAD.l} x2={W - PAD.r} y1={y(g)} y2={y(g)} stroke="#e2e8f0" />
                    <text x={PAD.l - 6} y={y(g) + 4} textAnchor="end" fontSize="11" fill="#64748b">
                        {g}
                    </text>
                </g>
            ))}
            {LOGIN_LOG.map((n, i) => (
                <rect key={i} x={PAD.l + i * bw + 2} y={y(n)} width={bw - 4} height={Math.max(1, PAD.t + ih - y(n))} rx="2" fill={n >= threshold ? "#ef4444" : "#94a3b8"} />
            ))}
            <line x1={PAD.l} x2={W - PAD.r} y1={y(threshold)} y2={y(threshold)} stroke="#f59e0b" strokeWidth="3" strokeDasharray="7 4" />
            <text x={W - PAD.r - 2} y={Math.max(PAD.t + 10, y(threshold) - 5)} textAnchor="end" fontSize="12" fontWeight="700" fill="#b45309">
                alert at {threshold}
            </text>
            {[0, 5, 10, 15, 20, 25].map((i) => (
                <text key={i} x={PAD.l + i * bw + bw / 2} y={H - 16} textAnchor="middle" fontSize="11" fill="#64748b">
                    {i + 1}
                </text>
            ))}
            <text x={PAD.l + iw / 2} y={H - 2} textAnchor="middle" fontSize="11" fill="#64748b">
                minute (failed logins per minute)
            </text>
        </svg>
    );
}

export function AlertPanel({ threshold, onChange }: { threshold: number; onChange: (n: number) => void }) {
    const r = judgeAlert(threshold);
    const fired = LOGIN_LOG.filter((n) => n >= threshold).length;
    return (
        <div className="flex flex-col gap-3">
            <p className="font-semibold">Move the line. Red bars are minutes where your alert would fire.</p>
            <AlertChart threshold={threshold} />
            <label className="block text-sm font-semibold">
                Alert when failed logins in a minute reach: <span className="font-mono text-base">{threshold}</span>
                <input type="range" min={1} max={MAX} value={threshold} onChange={(e) => onChange(Number(e.target.value))} className="mt-1 block w-full" />
            </label>
            <ul className="grid gap-2 text-sm sm:grid-cols-3">
                <li className="rounded-xl border-2 border-border bg-background p-2">🔔 Alerts fired: <strong>{fired}</strong></li>
                <li className={`rounded-xl border-2 p-2 ${r.falseAlarms ? "border-coral bg-coral/15" : "border-border bg-background"}`}>😴 False alarms: <strong>{r.falseAlarms}</strong></li>
                <li className={`rounded-xl border-2 p-2 ${r.missed ? "border-coral bg-coral/15" : "border-border bg-background"}`}>🙈 Missed attack minutes: <strong>{r.missed}</strong></li>
            </ul>
            <p className="text-xs text-muted-foreground">Made-up data: {ATTACK_MINUTES.length} minutes of a password-guessing run among 30 normal-looking minutes.</p>
        </div>
    );
}
