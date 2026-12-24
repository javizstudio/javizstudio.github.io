import Link from "next/link";
import { Logo } from "@/components/logo";
import { ThemeToggle } from "@/components/theme-toggle";

const links = [
    { href: "/#tsanim", label: "tsanim" },
    { href: "/#quest-school", label: "Quest School" },
    { href: "https://github.com/javizstudio", label: "GitHub", external: true },
];

export default function Navbar() {
    return (
        <header className="font-[family-name:var(--font-system)] sticky top-0 z-50 flex items-center h-14 bg-background/90 backdrop-blur border-b border-border">
            <div className="w-full max-w-5xl mx-auto px-5 sm:px-8 flex items-center">
            <Link href="/" className="flex items-center gap-2.5 text-base font-bold tracking-tight">
                <Logo className="size-7" />
                Javiz Studio
            </Link>
            <nav aria-label="Main" className="ml-auto flex items-center gap-1 sm:gap-2">
                {links.map((l) => (
                    <Link
                        key={l.href}
                        href={l.href}
                        {...(l.external ? { target: "_blank", rel: "noopener noreferrer" } : {})}
                        className="px-3 py-1.5 text-sm font-semibold rounded-md text-muted-foreground hover:text-foreground hover:bg-accent transition-colors"
                    >
                        {l.label}
                    </Link>
                ))}
                <div className="ml-1 pl-2 sm:pl-3 border-l border-border">
                    <ThemeToggle />
                </div>
            </nav>
            </div>
        </header>
    );
}
