"use client";

import { useTheme } from "next-themes";
import { useEffect, useState } from "react";

/** The themes, in the order the button goes through them */
export const THEMES = [
    { id: "light", label: "Light", icon: "☀" },
    { id: "dark", label: "Dark", icon: "🌙" },
    { id: "terminal", label: "Terminal", icon: "⌨" },
] as const;

export function ThemeToggle() {
    const { theme, setTheme } = useTheme();
    const [mounted, setMounted] = useState(false);

    useEffect(() => {
        const t = setTimeout(() => setMounted(true), 0);
        return () => clearTimeout(t);
    }, []);

    const index = Math.max(0, THEMES.findIndex((t) => t.id === theme));
    const current = THEMES[mounted ? index : 0];
    const next = THEMES[(index + 1) % THEMES.length];
    const go = () => setTheme(next.id);

    return (
        <div
            role="button"
            tabIndex={0}
            onClick={go}
            onKeyDown={(e) => {
                if (e.key === "Enter" || e.key === " ") {
                    e.preventDefault();
                    go();
                }
            }}
            className="inline-flex items-center justify-center w-9 h-9 rounded-lg cursor-pointer select-none text-lg hover:bg-muted transition-colors"
            aria-label={`Theme: ${current.label}. Switch to ${next.label}`}
            title={`Theme: ${current.label}. Click for ${next.label}`}
        >
            {current.icon}
        </div>
    );
}
