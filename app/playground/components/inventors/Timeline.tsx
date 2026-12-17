import { formatYear, timeline } from "../../inventors/stories";
import type { StoryId } from "../../inventors/types";

/** Stickers sit along history, oldest at the top. Tap a row to read that story. */
export default function Timeline({ earned, onOpen }: { earned: StoryId[]; onOpen: (id: StoryId) => void }) {
    const rows = timeline();
    return (
        <ol className="relative mt-4 space-y-3 border-l-4 border-dashed border-border pl-6">
            {rows.map((s) => {
                const got = earned.includes(s.id);
                return (
                    <li key={s.id} className="relative">
                        <span aria-hidden="true" className={`absolute -left-[2.35rem] top-3 flex h-8 w-8 items-center justify-center rounded-full border-2 border-border text-lg ${got ? "" : "grayscale"}`} style={{ background: got ? `hsl(${s.hue} 85% 80%)` : undefined }}>
                            {got ? s.icon : "?"}
                        </span>
                        <button type="button" onClick={() => onOpen(s.id)} className="card-pop w-full p-3 text-left" style={got ? { borderColor: `hsl(${s.hue} 70% 55%)` } : undefined}>
                            <span className="block text-sm font-bold text-muted-foreground">{formatYear(s.year)}</span>
                            <span className="block text-lg font-extrabold">{s.title}</span>
                            <span className="block text-sm text-muted-foreground">{got ? "⭐ Sticker earned!" : "Read the story to win this sticker"}</span>
                        </button>
                    </li>
                );
            })}
        </ol>
    );
}
