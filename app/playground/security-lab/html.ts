// A tiny HTML reader, enough to answer one question for the sandbox: "which elements and attributes does the browser
// create from this page?" Text that was encoded stays text. Text that was not encoded can become new elements.
// It follows the main rules of the HTML tokenizer (tags, quoted and unquoted attributes, comments) and skips the rest.

export type HtmlNode = { type: "text"; text: string } | { type: "tag"; name: string; attrs: { name: string; value: string }[]; closing: boolean };

const isLetter = (c: string | undefined) => !!c && /[A-Za-z]/.test(c);
const isSpace = (c: string) => /\s/.test(c);

export function parseHtml(html: string): HtmlNode[] {
    const out: HtmlNode[] = [];
    let text = "";
    const flush = () => {
        if (text) out.push({ type: "text", text });
        text = "";
    };
    let i = 0;
    while (i < html.length) {
        const c = html[i];
        if (c === "<" && html.startsWith("<!--", i)) {
            const end = html.indexOf("-->", i + 4);
            i = end === -1 ? html.length : end + 3;
            continue;
        }
        if (c === "<" && html[i + 1] === "/" && isLetter(html[i + 2])) {
            flush();
            const end = html.indexOf(">", i);
            const body = html.slice(i + 2, end === -1 ? html.length : end);
            out.push({ type: "tag", name: /^[A-Za-z0-9-]*/.exec(body)![0].toLowerCase(), attrs: [], closing: true });
            i = end === -1 ? html.length : end + 1;
            continue;
        }
        if (c === "<" && isLetter(html[i + 1])) {
            flush();
            i++;
            let name = "";
            while (i < html.length && !isSpace(html[i]) && html[i] !== ">" && html[i] !== "/") name += html[i++];
            const attrs: { name: string; value: string }[] = [];
            while (i < html.length && html[i] !== ">") {
                if (isSpace(html[i]) || html[i] === "/") {
                    i++;
                    continue;
                }
                let an = "";
                while (i < html.length && !isSpace(html[i]) && html[i] !== "=" && html[i] !== ">" && html[i] !== "/") an += html[i++];
                while (i < html.length && isSpace(html[i])) i++;
                let value = "";
                if (html[i] === "=") {
                    i++;
                    while (i < html.length && isSpace(html[i])) i++;
                    const q = html[i];
                    if (q === '"' || q === "'") {
                        const end = html.indexOf(q, i + 1);
                        value = html.slice(i + 1, end === -1 ? html.length : end);
                        i = end === -1 ? html.length : end + 1;
                    } else {
                        while (i < html.length && !isSpace(html[i]) && html[i] !== ">") value += html[i++];
                    }
                }
                if (an) attrs.push({ name: an.toLowerCase(), value });
            }
            i++;
            out.push({ type: "tag", name: name.toLowerCase(), attrs, closing: false });
            continue;
        }
        text += c;
        i++;
    }
    flush();
    return out;
}

export function decodeEntities(s: string): string {
    return s.replace(/&(lt|gt|amp|quot|#39);/g, (_, e: string) => ({ lt: "<", gt: ">", amp: "&", quot: '"', "#39": "'" })[e]!);
}

/** What a person would read on the page. */
export const textOf = (html: string) =>
    parseHtml(html)
        .filter((n) => n.type === "text")
        .map((n) => decodeEntities((n as { text: string }).text))
        .join("");

/** The elements and attributes the browser builds: ["h2", "input", "input@value", ...]. */
export function inventory(html: string): string[] {
    const out = new Set<string>();
    for (const n of parseHtml(html)) {
        if (n.type !== "tag" || n.closing) continue;
        out.add(n.name);
        for (const a of n.attrs) out.add(`${n.name}@${a.name}`);
    }
    return [...out];
}

/** Things in `html` that the page does not have when it shows harmless text. */
export function extras(html: string, baseline: string): string[] {
    const base = new Set(inventory(baseline));
    return inventory(html).filter((x) => !base.has(x));
}

/** The correct output encoding for HTML text and quoted attribute values. */
export const encodeHtml = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#39;");
