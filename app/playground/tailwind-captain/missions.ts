// Missions for Tailwind Captain. The player edits HTML and adds Tailwind classes.
// A mission is solved when every rule passes: the element with that id has a class matching the rule.
// The preview (a real Tailwind build, in an iframe) and a target picture show what the result should look like.

import type { SimMission } from "../components/sim";

export const WORLDS = [
    { icon: "🎨", title: "Text, space & surfaces", summary: "Font size, weight and colour, the spacing scale, borders, rounded corners and shadows." },
    { icon: "📐", title: "Flexbox & grid", summary: "flex, gap, align and justify, flex-1, and grids with grid-cols." },
    { icon: "📏", title: "Size & position", summary: "max-w and mx-auto, size, rounded-full, relative and absolute, truncate and line-clamp." },
    { icon: "📱", title: "States & responsive", summary: "hover:, focus:, transitions and mobile-first breakpoints like md:." },
    { icon: "🚀", title: "Pro moves", summary: "Arbitrary values, group-hover, divide, and your own theme colour with @theme." },
] as const;

export const RANKS = [
    { from: 0, icon: "🌱", title: "Newcomer" },
    { from: 4, icon: "🎨", title: "Stylist" },
    { from: 8, icon: "📐", title: "Layout Maker" },
    { from: 12, icon: "📱", title: "Responsive Designer" },
    { from: 16, icon: "🚀", title: "Utility Master" },
] as const;

export function rankFor(completed: number, total: number) {
    if (completed >= total) return { icon: "🏅", title: "Tailwind Hero" };
    return [...RANKS].reverse().find((r) => completed >= r.from)!;
}

/** One thing the player's HTML must have. `id` is an element id, or "" to test the whole HTML. */
export type Rule = { id: string; label: string; match: RegExp };

export type Mission = SimMission & {
    hint: string;
    starter: string;
    rules: Rule[];
    solution: string;
};

// ---------- checking ----------
const attr = (attrs: string, name: string) => new RegExp(`(?:^|\\s)${name}\\s*=\\s*(?:"([^"]*)"|'([^']*)')`).exec(attrs);

/** The classes of the element with this id, or null if there is no such element. */
export function classesOf(html: string, id: string): string[] | null {
    for (const tag of html.matchAll(/<([a-zA-Z][\w-]*)\b([^>]*)>/g)) {
        const idm = attr(tag[2], "id");
        if ((idm?.[1] ?? idm?.[2]) !== id) continue;
        const cm = attr(tag[2], "class");
        return (cm?.[1] ?? cm?.[2] ?? "").split(/\s+/).filter(Boolean);
    }
    return null;
}

export type RuleResult = { rule: Rule; ok: boolean; missing?: boolean };

export function evaluate(m: { rules: Rule[] }, html: string): RuleResult[] {
    return m.rules.map((rule) => {
        if (!rule.id) return { rule, ok: rule.match.test(html) };
        const classes = classesOf(html, rule.id);
        if (!classes) return { rule, ok: false, missing: true };
        return { rule, ok: classes.some((c) => rule.match.test(c)) };
    });
}

/** The page shown in the preview iframes: a real Tailwind v4 build that runs in the browser. */
export function previewDoc(html: string): string {
    return `<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><script src="https://cdn.jsdelivr.net/npm/@tailwindcss/browser@4"></script><style>body{margin:0;padding:12px;background:#f1f5f9}</style></head><body>${html}</body></html>`;
}

// ---------- helpers for the data below ----------
const boxes = (n: number, cls: string) =>
    Array.from({ length: n }, (_, i) => `  <div class="${cls}">${i + 1}</div>`).join("\n");

const basics: Mission[] = [
    // ---------- World 1: Text, space & surfaces ----------
    {
        id: "text",
        world: 0,
        icon: "🔤",
        title: "Size, weight, colour",
        story: "Tailwind has no CSS files to write. You add small utility classes straight to the element, and each one does one job.",
        goal: "Make the title big, bold and blue. Add classes to the h1 (inside class=\"\").",
        hint: 'class="text-3xl font-bold text-blue-600". Sizes run text-sm, text-base, text-xl, text-2xl… and colours look like text-blue-600.',
        learned: "text-3xl sets size, font-bold sets weight, text-blue-600 sets colour. One class, one job.",
        quiz: { question: "Which class makes text red?", options: ["text-red-500", "color-red", "red-text"], answer: 0 },
        starter: `<h1 id="title" class="">Hello, Tailwind!</h1>`,
        rules: [
            { id: "title", label: "A big text size (text-2xl up to text-5xl)", match: /^text-(2xl|3xl|4xl|5xl)$/ },
            { id: "title", label: "A bold font weight", match: /^font-(bold|extrabold|black)$/ },
            { id: "title", label: "A blue text colour (text-blue-…)", match: /^text-blue-\d+$/ },
        ],
        solution: `<h1 id="title" class="text-3xl font-bold text-blue-600">Hello, Tailwind!</h1>`,
    },
    {
        id: "spacing",
        world: 0,
        icon: "📦",
        title: "Padding and margin",
        story: "Spacing uses a scale: the number times 0.25rem. So 4 means 1rem (16px) and 6 means 1.5rem (24px).",
        goal: "Give the box padding of 1rem on every side (p-4) and a margin of 1.5rem below it (mb-6).",
        hint: "p is padding, m is margin. Add a side letter for one side: mb is margin-bottom. Then the number: p-4 and mb-6.",
        learned: "p-4 pads all sides, mb-6 adds margin at the bottom. The number is a step on the spacing scale (×0.25rem).",
        quiz: { question: "How big is p-8?", options: ["2rem (32px)", "8px", "0.8rem"], answer: 0 },
        starter: `<div id="box" class="bg-blue-100 rounded-lg">\n  <p>Padding is space inside. Margin is space outside.</p>\n</div>\n<p>I am the next paragraph.</p>`,
        rules: [
            { id: "box", label: "Padding of 1rem on all sides (p-4)", match: /^p-4$/ },
            { id: "box", label: "Margin of 1.5rem on the bottom (mb-6)", match: /^mb-6$/ },
        ],
        solution: `<div id="box" class="bg-blue-100 rounded-lg p-4 mb-6">\n  <p>Padding is space inside. Margin is space outside.</p>\n</div>\n<p>I am the next paragraph.</p>`,
    },
    {
        id: "card-surface",
        world: 0,
        icon: "🪪",
        title: "A card",
        story: "Cards are everywhere on the web: a white surface with a thin border, round corners and a soft shadow.",
        goal: "Style the card: white background, a border with a grey colour, rounded corners (rounded-lg or bigger) and a shadow.",
        hint: "bg-white border border-gray-200 rounded-xl shadow-md. border sets the width, border-gray-200 the colour.",
        learned: "bg-* paints, border + border-colour draws an outline, rounded-* rounds corners, shadow-* lifts the element.",
        quiz: { question: "What does shadow-lg do?", options: ["Adds a larger drop shadow", "Makes text grey", "Adds a large gap"], answer: 0 },
        starter: `<div id="card" class="p-6 max-w-xs">\n  <h2 class="font-bold">Card title</h2>\n  <p>A card needs a surface.</p>\n</div>`,
        rules: [
            { id: "card", label: "A white background", match: /^bg-white$/ },
            { id: "card", label: "A border (width)", match: /^border$/ },
            { id: "card", label: "A grey border colour (border-gray-…)", match: /^border-(gray|slate|zinc|neutral)-\d+$/ },
            { id: "card", label: "Rounded corners (rounded-lg or bigger)", match: /^rounded-(lg|xl|2xl|3xl)$/ },
            { id: "card", label: "A shadow", match: /^shadow(-sm|-md|-lg|-xl)?$/ },
        ],
        solution: `<div id="card" class="p-6 max-w-xs bg-white border border-gray-200 rounded-xl shadow-md">\n  <h2 class="font-bold">Card title</h2>\n  <p>A card needs a surface.</p>\n</div>`,
    },
    {
        id: "text-style",
        world: 0,
        icon: "🔠",
        title: "Text style",
        story: "Banners and labels often use small, spaced-out capital letters.",
        goal: "Centre the note, show it in UPPERCASE, and give it wide letter spacing.",
        hint: "text-center, uppercase, tracking-wide. tracking is letter-spacing.",
        learned: "text-center aligns, uppercase changes case, tracking-wide opens up letter spacing.",
        quiz: { question: "Which class aligns text to the centre?", options: ["text-center", "center-text", "align-middle"], answer: 0 },
        starter: `<p id="note" class="text-sm text-gray-600">Sale ends Friday</p>`,
        rules: [
            { id: "note", label: "Centred text", match: /^text-center$/ },
            { id: "note", label: "Uppercase letters", match: /^uppercase$/ },
            { id: "note", label: "Wide letter spacing (tracking-wide or wider)", match: /^tracking-(wide|wider|widest)$/ },
        ],
        solution: `<p id="note" class="text-sm text-gray-600 text-center uppercase tracking-wide">Sale ends Friday</p>`,
    },

    // ---------- World 2: Flexbox & grid ----------
    {
        id: "flex-row",
        world: 1,
        icon: "↔",
        title: "Flex row",
        story: "Boxes stack vertically by default. Add flex to the parent and its children line up in a row.",
        goal: "Put the three boxes in a row with a 1rem gap between them.",
        hint: "On the nav add flex gap-4. The gap-4 class sets the space between children.",
        learned: "flex turns the parent into a flex container. gap-* spaces the children without margins.",
        quiz: { question: "Which class puts children side by side?", options: ["flex", "row-all", "inline-all"], answer: 0 },
        starter: `<nav id="nav" class="bg-white p-4 rounded-lg">\n  <div class="bg-blue-100 px-3 py-2 rounded">Home</div>\n  <div class="bg-blue-100 px-3 py-2 rounded">Docs</div>\n  <div class="bg-blue-100 px-3 py-2 rounded">Blog</div>\n</nav>`,
        rules: [
            { id: "nav", label: "A flex container (flex)", match: /^flex$/ },
            { id: "nav", label: "A gap of 1rem (gap-4)", match: /^gap-4$/ },
        ],
        solution: `<nav id="nav" class="bg-white p-4 rounded-lg flex gap-4">\n  <div class="bg-blue-100 px-3 py-2 rounded">Home</div>\n  <div class="bg-blue-100 px-3 py-2 rounded">Docs</div>\n  <div class="bg-blue-100 px-3 py-2 rounded">Blog</div>\n</nav>`,
    },
    {
        id: "align-justify",
        world: 1,
        icon: "🎯",
        title: "Align and justify",
        story: "justify-* moves flex children along the row. items-* moves them across it. Every navbar uses both.",
        goal: "The bar is already flex. Push the logo to the left and the menu to the right, and centre both vertically.",
        hint: "justify-between pushes the first and last child to the edges. items-center centres across.",
        learned: "justify-between spreads items along the main axis. items-center centres them on the cross axis.",
        quiz: { question: "Which class centres flex children vertically (in a row)?", options: ["items-center", "justify-center", "text-center"], answer: 0 },
        starter: `<div id="bar" class="flex h-24 bg-white p-4 rounded-lg">\n  <div class="bg-blue-200 px-3 py-1 rounded">Logo</div>\n  <div class="bg-blue-100 px-3 py-1 rounded">Menu</div>\n</div>`,
        rules: [
            { id: "bar", label: "Space between the items (justify-between)", match: /^justify-between$/ },
            { id: "bar", label: "Vertically centred items (items-center)", match: /^items-center$/ },
        ],
        solution: `<div id="bar" class="flex h-24 bg-white p-4 rounded-lg justify-between items-center">\n  <div class="bg-blue-200 px-3 py-1 rounded">Logo</div>\n  <div class="bg-blue-100 px-3 py-1 rounded">Menu</div>\n</div>`,
    },
    {
        id: "sidebar",
        world: 1,
        icon: "🧱",
        title: "Sidebar layout",
        story: "A fixed-width sidebar next to content that fills the rest is the classic app layout.",
        goal: "Make the layout a flex row. The sidebar is 12rem wide (w-48) and the main area takes all the remaining space (flex-1).",
        hint: "layout: flex. side: w-48. main: flex-1 (it grows to fill the free space).",
        learned: "flex-1 lets an item grow to fill the free space. Combine it with a fixed w-* sibling.",
        quiz: { question: "What does flex-1 do?", options: ["Item grows and shrinks to fill free space", "Makes the item 1px wide", "Gives the item order 1"], answer: 0 },
        starter: `<div id="layout" class="gap-4 h-40">\n  <aside id="side" class="bg-blue-100 p-4 rounded-lg">Sidebar</aside>\n  <main id="main" class="bg-green-100 p-4 rounded-lg">Main content</main>\n</div>`,
        rules: [
            { id: "layout", label: "The layout is a flex container", match: /^flex$/ },
            { id: "side", label: "The sidebar is 12rem wide (w-48)", match: /^w-48$/ },
            { id: "main", label: "The main area fills the rest (flex-1)", match: /^flex-1$/ },
        ],
        solution: `<div id="layout" class="gap-4 h-40 flex">\n  <aside id="side" class="bg-blue-100 p-4 rounded-lg w-48">Sidebar</aside>\n  <main id="main" class="bg-green-100 p-4 rounded-lg flex-1">Main content</main>\n</div>`,
    },
    {
        id: "grid",
        world: 1,
        icon: "▦",
        title: "Grid",
        story: "For rows AND columns, use grid. You say how many columns and Tailwind does the rest.",
        goal: "Lay out the six boxes in 3 equal columns with a 1rem gap.",
        hint: "grid grid-cols-3 gap-4 on the container.",
        learned: "grid makes a grid container, grid-cols-N sets N equal columns, gap-* spaces cells.",
        quiz: { question: "What does grid-cols-4 give you?", options: ["Four equal columns", "A 4px gap", "Four rows"], answer: 0 },
        starter: `<div id="grid" class="">\n${boxes(6, "bg-blue-200 p-4 rounded text-center")}\n</div>`,
        rules: [
            { id: "grid", label: "A grid container", match: /^grid$/ },
            { id: "grid", label: "3 equal columns (grid-cols-3)", match: /^grid-cols-3$/ },
            { id: "grid", label: "A gap of 1rem (gap-4)", match: /^gap-4$/ },
        ],
        solution: `<div id="grid" class="grid grid-cols-3 gap-4">\n${boxes(6, "bg-blue-200 p-4 rounded text-center")}\n</div>`,
    },

    // ---------- World 3: Size & position ----------
    {
        id: "container",
        world: 2,
        icon: "🧘",
        title: "A centred container",
        story: "Wide screens make long lines hard to read. Cap the width, then centre the box with auto margins.",
        goal: "The panel should be at most 28rem wide (max-w-md) and sit in the horizontal middle (mx-auto).",
        hint: "max-w-md mx-auto. mx is horizontal margin and auto splits the leftover space on both sides.",
        learned: "max-w-* caps the width. mx-auto centres a block element, because auto margins share the free space.",
        quiz: { question: "How do you centre a block-level box horizontally?", options: ["mx-auto", "text-center", "items-center"], answer: 0 },
        starter: `<div id="panel" class="bg-white p-6 rounded-lg shadow">\n  <p>I should be at most 28rem wide and sit in the middle of the page.</p>\n</div>`,
        rules: [
            { id: "panel", label: "A maximum width of 28rem (max-w-md)", match: /^max-w-md$/ },
            { id: "panel", label: "Centred with auto side margins (mx-auto)", match: /^mx-auto$/ },
        ],
        solution: `<div id="panel" class="bg-white p-6 rounded-lg shadow max-w-md mx-auto">\n  <p>I should be at most 28rem wide and sit in the middle of the page.</p>\n</div>`,
    },
    {
        id: "avatar",
        world: 2,
        icon: "🧑",
        title: "A round avatar",
        story: "An avatar is a square with fully rounded corners. In Tailwind 4, size-16 sets width and height together.",
        goal: "Make the avatar 4rem by 4rem (64px) and fully round.",
        hint: "size-16 rounded-full. (w-16 h-16 works too.)",
        learned: "size-* sets width and height at once. rounded-full turns a square into a circle.",
        quiz: { question: "What does size-16 set?", options: ["Width and height to 4rem", "Font size", "Only the width"], answer: 0 },
        starter: `<div id="avatar" class="bg-blue-500 text-white flex items-center justify-center font-bold">AB</div>`,
        rules: [
            { id: "avatar", label: "A width of 4rem (size-16 or w-16)", match: /^(size-16|w-16)$/ },
            { id: "avatar", label: "A height of 4rem (size-16 or h-16)", match: /^(size-16|h-16)$/ },
            { id: "avatar", label: "Fully rounded (rounded-full)", match: /^rounded-full$/ },
        ],
        solution: `<div id="avatar" class="bg-blue-500 text-white flex items-center justify-center font-bold size-16 rounded-full">AB</div>`,
    },
    {
        id: "absolute",
        world: 2,
        icon: "📌",
        title: "Pin a badge",
        story: "To pin one element to the corner of another, make the parent relative and the child absolute.",
        goal: "Pin the NEW badge to the top-right corner of the card, 0.5rem from the edges.",
        hint: "card: relative. badge: absolute top-2 right-2.",
        learned: "relative on the parent is the anchor. absolute + top-*/right-* places the child inside it.",
        quiz: { question: "An absolute child is positioned against...", options: ["The nearest positioned (relative) ancestor", "The browser window always", "Its previous sibling"], answer: 0 },
        starter: `<div id="card" class="bg-white p-6 rounded-lg shadow h-32 max-w-xs">\n  <span id="badge" class="bg-red-500 text-white text-xs px-2 py-1 rounded-full">NEW</span>\n  <p class="mt-6">Product card</p>\n</div>`,
        rules: [
            { id: "card", label: "The card is the anchor (relative)", match: /^relative$/ },
            { id: "badge", label: "The badge is absolutely positioned", match: /^absolute$/ },
            { id: "badge", label: "0.5rem from the top (top-2)", match: /^top-2$/ },
            { id: "badge", label: "0.5rem from the right (right-2)", match: /^right-2$/ },
        ],
        solution: `<div id="card" class="bg-white p-6 rounded-lg shadow h-32 max-w-xs relative">\n  <span id="badge" class="bg-red-500 text-white text-xs px-2 py-1 rounded-full absolute top-2 right-2">NEW</span>\n  <p class="mt-6">Product card</p>\n</div>`,
    },
    {
        id: "truncate",
        world: 2,
        icon: "✂",
        title: "Truncate text",
        story: "Long text breaks layouts. Tailwind can cut it with an ellipsis (…), on one line or on several.",
        goal: "Cut the title to one line with an ellipsis, and the description to at most 2 lines.",
        hint: "title: truncate. description: line-clamp-2.",
        learned: "truncate = one line with an ellipsis. line-clamp-N = at most N lines.",
        quiz: { question: "What does line-clamp-3 do?", options: ["Shows at most 3 lines, then an ellipsis", "Adds 3 line breaks", "Sets a 3px border"], answer: 0 },
        starter: `<h2 id="title" class="w-48 font-bold bg-white p-2">A very long title that will not fit on one line</h2>\n<p id="desc" class="w-48 bg-white p-2 mt-2">A long description that keeps going and going and going, line after line, until the card becomes far too tall for the page.</p>`,
        rules: [
            { id: "title", label: "One line with an ellipsis (truncate)", match: /^truncate$/ },
            { id: "desc", label: "At most 2 lines (line-clamp-2)", match: /^line-clamp-2$/ },
        ],
        solution: `<h2 id="title" class="w-48 font-bold bg-white p-2 truncate">A very long title that will not fit on one line</h2>\n<p id="desc" class="w-48 bg-white p-2 mt-2 line-clamp-2">A long description that keeps going and going and going, line after line, until the card becomes far too tall for the page.</p>`,
    },

    // ---------- World 4: States & responsive ----------
    {
        id: "hover",
        world: 3,
        icon: "👆",
        title: "Hover",
        story: "Put a state in front of any utility with a colon. hover:bg-blue-700 applies only while the mouse is over the element.",
        goal: "Make the button turn a darker blue (700 or darker) on hover, and show the pointer cursor.",
        hint: "hover:bg-blue-700 cursor-pointer. Try hovering the preview.",
        learned: "state:utility, for example hover:bg-blue-700. cursor-pointer shows the hand cursor.",
        quiz: { question: "What does hover:underline do?", options: ["Underlines only while hovered", "Underlines always", "Underlines on click"], answer: 0 },
        starter: `<button id="btn" class="bg-blue-600 text-white px-4 py-2 rounded-lg">Hover me</button>`,
        rules: [
            { id: "btn", label: "A darker blue on hover (hover:bg-blue-700 or darker)", match: /^hover:bg-blue-(700|800|900)$/ },
            { id: "btn", label: "The pointer cursor (cursor-pointer)", match: /^cursor-pointer$/ },
        ],
        solution: `<button id="btn" class="bg-blue-600 text-white px-4 py-2 rounded-lg hover:bg-blue-700 cursor-pointer">Hover me</button>`,
    },
    {
        id: "focus",
        world: 3,
        icon: "🔆",
        title: "Focus ring",
        story: "Keyboard users need to see which field is active. A focus ring is the classic way.",
        goal: "When the input has focus, show a 2px ring in blue.",
        hint: "focus:ring-2 focus:ring-blue-500. Click into the preview to try it.",
        learned: "focus: styles the focused element. ring-* draws an outline-like ring that does not shift the layout.",
        quiz: { question: "Which prefix styles an element while it has keyboard focus?", options: ["focus:", "active:", "select:"], answer: 0 },
        starter: `<input id="email" class="border border-gray-300 rounded-lg px-3 py-2 outline-none" placeholder="you@example.com">`,
        rules: [
            { id: "email", label: "A 2px ring on focus (focus:ring-2)", match: /^focus:ring-2$/ },
            { id: "email", label: "A blue ring colour on focus (focus:ring-blue-…)", match: /^focus:ring-blue-\d+$/ },
        ],
        solution: `<input id="email" class="border border-gray-300 rounded-lg px-3 py-2 outline-none focus:ring-2 focus:ring-blue-500" placeholder="you@example.com">`,
    },
    {
        id: "transition",
        world: 3,
        icon: "🎞",
        title: "Transitions",
        story: "The hover effects already work, but they snap. A transition makes the change smooth.",
        goal: "Add a transition to the button, lasting 200ms.",
        hint: "transition duration-200. Then hover the preview.",
        learned: "transition animates changes. duration-200 sets the time, ease-* sets the curve.",
        quiz: { question: "What does duration-300 set?", options: ["A 300ms transition time", "A 300px width", "300 opacity"], answer: 0 },
        starter: `<button id="btn" class="bg-blue-600 hover:bg-blue-700 hover:scale-110 text-white px-4 py-2 rounded-lg">Hover me</button>`,
        rules: [
            { id: "btn", label: "A transition (transition)", match: /^transition(-all|-colors|-transform)?$/ },
            { id: "btn", label: "A duration of 200ms (duration-200)", match: /^duration-200$/ },
        ],
        solution: `<button id="btn" class="bg-blue-600 hover:bg-blue-700 hover:scale-110 text-white px-4 py-2 rounded-lg transition duration-200">Hover me</button>`,
    },
    {
        id: "responsive",
        world: 3,
        icon: "📱",
        title: "Mobile first",
        story: "Tailwind is mobile first. A plain class applies everywhere, and md: applies from 768px and up. Design the phone, then add the exceptions.",
        goal: "One column on phones and three columns from the md breakpoint up. Use the 📱 / 💻 buttons to resize the previews.",
        hint: "grid-cols-1 md:grid-cols-3. The unprefixed class is the phone layout.",
        learned: "Unprefixed utilities are the base (mobile). sm:, md:, lg: add changes from that width up.",
        quiz: { question: "What does md:grid-cols-3 mean?", options: ["Three columns at 768px and wider", "Three columns below 768px", "A 3 column grid on every size"], answer: 0 },
        starter: `<div id="grid" class="grid gap-4">\n${boxes(6, "bg-blue-200 p-4 rounded text-center")}\n</div>`,
        rules: [
            { id: "grid", label: "A single column on phones (grid-cols-1)", match: /^grid-cols-1$/ },
            { id: "grid", label: "Three columns from md up (md:grid-cols-3)", match: /^md:grid-cols-3$/ },
        ],
        solution: `<div id="grid" class="grid gap-4 grid-cols-1 md:grid-cols-3">\n${boxes(6, "bg-blue-200 p-4 rounded text-center")}\n</div>`,
    },

    // ---------- World 5: Pro moves ----------
    {
        id: "arbitrary",
        world: 4,
        icon: "🎛",
        title: "Arbitrary values",
        story: "When the scale has no value you need, put any value in square brackets and Tailwind makes the class for you.",
        goal: "Make the box exactly 320px wide, with the background colour #ff6b6b and 18px text. Use square brackets.",
        hint: "w-[320px] bg-[#ff6b6b] text-[18px]",
        learned: "utility-[value] accepts any CSS value: w-[320px], bg-[#ff6b6b], mt-[13px]. Use it sparingly, the scale is better.",
        quiz: { question: "What does w-[250px] do?", options: ["Sets the width to exactly 250px", "Sets w to 250 in a list", "Is not valid Tailwind"], answer: 0 },
        starter: `<div id="hero" class="text-white p-4 rounded-lg">Pixel perfect</div>`,
        rules: [
            { id: "hero", label: "A width of exactly 320px (w-[320px])", match: /^w-\[320px\]$/ },
            { id: "hero", label: "The background #ff6b6b (bg-[#ff6b6b])", match: /^bg-\[#ff6b6b\]$/i },
            { id: "hero", label: "A text size of 18px (text-[18px])", match: /^text-\[18px\]$/ },
        ],
        solution: `<div id="hero" class="text-white p-4 rounded-lg w-[320px] bg-[#ff6b6b] text-[18px]">Pixel perfect</div>`,
    },
    {
        id: "group-hover",
        world: 4,
        icon: "🫥",
        title: "group-hover",
        story: "Sometimes hovering a parent should change a child. Mark the parent with group, then style the child with group-hover:.",
        goal: "Hide the message until the card is hovered. The message is already invisible. Make the CARD a group, and show the message when the card is hovered.",
        hint: "card: add group. message: add group-hover:opacity-100.",
        learned: "group on the parent + group-hover:utility on a child styles the child when the parent is hovered.",
        quiz: { question: "What does the group class do by itself?", options: ["Nothing visible, it just marks the parent", "Makes children a grid", "Adds a border"], answer: 0 },
        starter: `<div id="card" class="bg-white p-6 rounded-lg shadow max-w-xs">\n  <h3 class="font-bold">Hover this card</h3>\n  <p id="msg" class="text-blue-600 opacity-0">Surprise! You found me.</p>\n</div>`,
        rules: [
            { id: "card", label: "The card marks a group (group)", match: /^group$/ },
            { id: "msg", label: "The message shows when the card is hovered (group-hover:opacity-100)", match: /^group-hover:opacity-100$/ },
        ],
        solution: `<div id="card" class="bg-white p-6 rounded-lg shadow max-w-xs group">\n  <h3 class="font-bold">Hover this card</h3>\n  <p id="msg" class="text-blue-600 opacity-0 group-hover:opacity-100">Surprise! You found me.</p>\n</div>`,
    },
    {
        id: "divide",
        world: 4,
        icon: "➖",
        title: "Divide",
        story: "Instead of a border on every list item, put one divide class on the parent.",
        goal: "Draw a thin grey line between the list items with a single set of classes on the ul.",
        hint: "divide-y divide-gray-200 on the ul.",
        learned: "divide-y adds a border between children, divide-gray-200 colours it. Also see space-y-* for gaps.",
        quiz: { question: "What does divide-y do?", options: ["A line between stacked children", "Divides the width by y", "Adds a y-axis shadow"], answer: 0 },
        starter: `<ul id="list" class="bg-white rounded-lg shadow max-w-xs">\n  <li class="p-3">Inbox</li>\n  <li class="p-3">Sent</li>\n  <li class="p-3">Drafts</li>\n</ul>`,
        rules: [
            { id: "list", label: "A line between items (divide-y)", match: /^divide-y$/ },
            { id: "list", label: "A grey line colour (divide-gray-…)", match: /^divide-(gray|slate|zinc|neutral)-\d+$/ },
        ],
        solution: `<ul id="list" class="bg-white rounded-lg shadow max-w-xs divide-y divide-gray-200">\n  <li class="p-3">Inbox</li>\n  <li class="p-3">Sent</li>\n  <li class="p-3">Drafts</li>\n</ul>`,
    },
    {
        id: "theme",
        world: 4,
        icon: "🎨",
        title: "Your own theme",
        story: "In Tailwind 4 your design tokens live in CSS. Define --color-brand inside @theme and Tailwind creates bg-brand, text-brand, border-brand and more.",
        goal: "Define --color-brand as a hex colour inside @theme (for example #f43f5e), then use the new bg-brand class on the button.",
        hint: "Inside @theme { … } write --color-brand: #f43f5e; and give the button class bg-brand.",
        learned: "@theme { --color-brand: … } adds your colour to every colour utility. That is how you make a design system.",
        quiz: { question: "After --color-brand is in @theme, which class works?", options: ["bg-brand", "brand-bg", "color-brand"], answer: 0 },
        starter: `<style type="text/tailwindcss">\n  @theme {\n    /* define your brand colour here */\n  }\n</style>\n<button id="btn" class="text-white px-4 py-2 rounded-lg">Brand button</button>`,
        rules: [
            { id: "", label: "--color-brand is defined as a hex colour inside @theme", match: /@theme\s*\{[^}]*--color-brand\s*:\s*#[0-9a-fA-F]{3,8}\s*;?[^}]*\}/ },
            { id: "btn", label: "The button uses bg-brand", match: /^bg-brand$/ },
        ],
        solution: `<style type="text/tailwindcss">\n  @theme {\n    --color-brand: #f43f5e;\n  }\n</style>\n<button id="btn" class="text-white px-4 py-2 rounded-lg bg-brand">Brand button</button>`,
    },
];

// In the source the right answer is always the first option. Rotate the options so it moves around.
export const missions: Mission[] = basics.map((m, i) => {
    const n = m.quiz.options.length;
    const k = i % n;
    const options = m.quiz.options.map((_, j) => m.quiz.options[(j - k + n) % n]);
    return { ...m, quiz: { ...m.quiz, options, answer: (m.quiz.answer + k) % n } };
});

export const worldStart = (world: number) => missions.findIndex((m) => m.world === world);
