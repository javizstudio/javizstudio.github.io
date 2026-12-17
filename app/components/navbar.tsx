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
    { href: "/algorithms", label: "Puzzles", icon: "🧩" },
    { href: "/playground", label: "Playground", icon: "🎮" },
    { href: "/blog", label: "Blog", icon: "📝" },
    { href: "/about", label: "About", icon: "👋" },
];

export default function Navbar() {
    const pathname = usePathname();
    const [open, setOpen] = useState(false);

    return (
        <header className="sticky top-0 z-50 flex items-center h-16 px-4 sm:px-6 bg-background/90 backdrop-blur-lg border-b-4 border-sunny">
            <Link href="/" className="flex items-center gap-2 group">
                <span aria-hidden="true" className="text-3xl group-hover:animate-wiggle">⚡</span>
                <span className="font-heading text-2xl font-bold text-transparent bg-clip-text bg-gradient-to-r from-primary via-grape to-coral">
                    Javiz
                </span>
            </Link>

            {/* Desktop */}
            <nav aria-label="Main" className="ml-auto hidden md:flex items-center gap-1">
                {links.map((l) => (
                    <Link
                        key={l.href}
                        href={l.href}
                        aria-current={pathname === l.href ? "page" : undefined}
                        className={cn(
                            "px-4 py-2 text-base font-semibold rounded-full transition-all text-muted-foreground hover:text-foreground hover:bg-accent",
                            pathname === l.href && "text-primary-foreground bg-primary hover:bg-primary hover:text-primary-foreground"
                        )}
                    >
                        <span aria-hidden="true" className="mr-1.5">{l.icon}</span>
                        {l.label}
                    </Link>
                ))}
                <div className="ml-3 pl-3 border-l-2 border-border">
                    <ThemeToggle />
                </div>
            </nav>

            {/* Mobile */}
            <div className="ml-auto flex items-center gap-2 md:hidden">
                <ThemeToggle />
                <Sheet open={open} onOpenChange={setOpen}>
                    <SheetTrigger
                        render={<Button variant="ghost" size="icon" className="size-11" />}
                    >
                        <Menu className="size-6" />
                        <span className="sr-only">Menu</span>
                    </SheetTrigger>
                    <SheetContent side="right" className="w-72">
                        <SheetTitle className="sr-only">Navigation</SheetTitle>
                        <nav aria-label="Mobile" className="flex flex-col gap-2 pt-6">
                            {links.map((l) => (
                                <Link
                                    key={l.href}
                                    href={l.href}
                                    onClick={() => setOpen(false)}
                                    aria-current={pathname === l.href ? "page" : undefined}
                                    className={cn(
                                        "flex items-center gap-3 px-4 py-3 text-lg font-semibold rounded-2xl text-muted-foreground transition-colors hover:text-foreground hover:bg-accent",
                                        pathname === l.href && "text-primary-foreground bg-primary hover:bg-primary hover:text-primary-foreground"
                                    )}
                                >
                                    <span aria-hidden="true" className="text-2xl">{l.icon}</span>
                                    {l.label}
                                </Link>
                            ))}
                        </nav>
                    </SheetContent>
                </Sheet>
            </div>
        </header>
    );
}
