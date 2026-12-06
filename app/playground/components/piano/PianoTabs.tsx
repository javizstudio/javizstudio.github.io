import Link from "next/link";

/** Switch between reading notes and playing songs. */
export function PianoTabs({ current }: { current: "notes" | "songs" }) {
    const tab = (id: "notes" | "songs", href: string, label: string) => (
        <Link href={href} aria-current={current === id ? "page" : undefined} className={`rounded-full border-2 px-4 py-1.5 font-semibold ${current === id ? "border-primary bg-primary/15" : "border-border bg-card hover:bg-accent"}`}>
            {label}
        </Link>
    );
    return (
        <nav className="mt-4 flex flex-wrap gap-2" aria-label="Piano Notes sections">
            {tab("notes", "/playground/piano-notes", "🎼 Read notes")}
            {tab("songs", "/playground/piano-notes/songs", "🎵 Play songs")}
        </nav>
    );
}
