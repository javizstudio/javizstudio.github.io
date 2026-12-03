"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { Menu } from "lucide-react";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Sheet, SheetContent, SheetTrigger, SheetTitle } from "@/components/ui/sheet";
import { ThemeToggle } from "@/components/theme-toggle";
import { cn } from "@/lib/utils";

const links = [
    { href: "/", label: "Home", icon: "🏠" },
    { href: "/algorithms", label: "Algorithms", icon: "🧩" },
    { href: "/playground", label: "Playground", icon: "🎮" },
    { href: "/blog", label: "Blog", icon: "📝" },
    { href: "/about", label: "About", icon: "👋" },
];

export default function Navbar() {
    const pathname = usePathname();
    const [open, setOpen] = useState(false);

    return (
        <nav className="sticky top-0 z-50 flex items-center h-14 px-6 bg-background/70 backdrop-blur-lg border-b border-border/30">
            <Link href="/" className="flex items-center gap-2 group">
                <span className="text-xl group-hover:animate-wiggle">⚡</span>
                <span className="font-bold text-transparent bg-clip-text bg-gradient-to-r from-indigo-400 via-purple-400 to-pink-400">
                    Javiz
                </span>
            </Link>

            {/* Desktop */}
            <div className="ml-auto hidden md:flex items-center gap-0.5">
                {links.map((l) => (
                    <Link
                        key={l.href}
                        href={l.href}
                        className={cn(
                            "relative px-3 py-1.5 text-xs rounded-full transition-all text-muted-foreground hover:text-foreground hover:bg-accent",
                            pathname === l.href &&
                                "text-primary font-semibold bg-primary/10"
                        )}
                    >
                        <span className="mr-1">{l.icon}</span>
                        {l.label}
                    </Link>
                ))}
                <div className="ml-3 pl-3 border-l border-border/40">
                    <ThemeToggle />
                </div>
            </div>

            {/* Mobile */}
            <div className="ml-auto flex items-center gap-2 md:hidden">
                <ThemeToggle />
                <Sheet open={open} onOpenChange={setOpen}>
                    <SheetTrigger
                        render={<Button variant="ghost" size="icon-sm" />}
                    >
                        <Menu className="size-4" />
                        <span className="sr-only">Menu</span>
                    </SheetTrigger>
                    <SheetContent side="right" className="w-60">
                        <SheetTitle className="sr-only">Navigation</SheetTitle>
                        <nav className="flex flex-col gap-1 pt-4">
                            {links.map((l) => (
                                <Link
                                    key={l.href}
                                    href={l.href}
                                    onClick={() => setOpen(false)}
                                    className={cn(
                                        "flex items-center gap-2 px-3 py-2.5 text-sm rounded-lg text-muted-foreground transition-colors hover:text-foreground hover:bg-accent",
                                        pathname === l.href && "text-primary font-medium bg-primary/10"
                                    )}
                                >
                                    <span>{l.icon}</span>
                                    {l.label}
                                </Link>
                            ))}
                        </nav>
                    </SheetContent>
                </Sheet>
            </div>
        </nav>
    );
}
