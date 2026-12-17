// Doodle Studio: lays out a meme caption (big white letters with a dark edge) so that it fits the picture.
// `measure` gives the width of a piece of text at the font size we are trying, so the tests can use a fake one.

export type MemeLayout = { size: number; top: string[]; bottom: string[] };

function wrap(text: string, width: number, measure: (t: string, size: number) => number, size: number): string[] {
    const words = text.split(/\s+/).filter(Boolean);
    const lines: string[] = [];
    let cur = "";
    for (const w of words) {
        const next = cur ? `${cur} ${w}` : w;
        if (cur && measure(next, size) > width) {
            lines.push(cur);
            cur = w;
        } else cur = next;
    }
    if (cur) lines.push(cur);
    return lines;
}

/** One font size for both lines. Starts big and shrinks until each caption fits on one line; at the smallest size it wraps. */
export function layoutMeme(caption: [string, string], width: number, measure: (t: string, size: number) => number, max = 40, min = 22): MemeLayout {
    const [a, b] = caption.map((t) => t.toUpperCase());
    for (let size = max; size >= min; size -= 2) if (measure(a, size) <= width && measure(b, size) <= width) return { size, top: [a], bottom: [b] };
    return { size: min, top: wrap(a, width, measure, min), bottom: wrap(b, width, measure, min) };
}
