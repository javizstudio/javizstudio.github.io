"use client";

import { useTheme } from "next-themes";
import { useEffect, useState } from "react";

export function ThemeToggle() {
    const { resolvedTheme, setTheme } = useTheme();
    const [mounted, setMounted] = useState(false);

    useEffect(() => setMounted(true), []);

    const isDark = mounted ? resolvedTheme === "dark" : true;

    return (
        <div
            role="button"
            tabIndex={0}
            onClick={() => setTheme(isDark ? "light" : "dark")}
            onKeyDown={(e) => {
                if (e.key === "Enter" || e.key === " ") setTheme(isDark ? "light" : "dark");
            }}
            className="inline-flex items-center justify-center w-9 h-9 rounded-lg cursor-pointer select-none text-lg hover:bg-muted transition-colors"
            aria-label={`Switch to ${isDark ? "light" : "dark"} mode`}
        >
            {isDark ? "☀️" : "🌙"}
        </div>
    );
}
