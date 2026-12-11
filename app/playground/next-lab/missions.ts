// Next.js and React missions. Every mission has a lab (a small simulator), a check, a known solution and wrong tries
// that the tests run. Next.js missions name the doc file they are based on (in node_modules/next/dist/docs/).
// The version in this repo is Next.js 16: params and searchParams are Promises, middleware is now proxy,
// "use cache" needs cacheComponents, and updateTag / revalidateTag(tag, profile) are the way to invalidate.

import { rotateQuiz } from "../python-course/kit";
import type { SimMission } from "../components/sim";
import type { Analysis } from "./boundary-sim";
import { outcomes, type LogLine } from "./cache-sim";
import { fsOf, errorBoundaryFor, resolveUrl, routeProblems, type Fs, type Resolved } from "./file-router";
import type { BatchOp, ListStep } from "./reconcile";
import type { RenderResult } from "./render-sim";
import type { Cfg } from "./types";

export const WORLDS = [
    { icon: "⚛️", title: "Components and state", summary: "Props, state, and why a change makes components render again. Watch the tree flash." },
    { icon: "🔁", title: "Lists and effects", summary: "Keys, effect dependencies, effect loops and cleanup, and values you can work out instead of storing." },
    { icon: "🧩", title: "Sharing and skipping", summary: "Lift state up, refs, context and memo: who renders, and who can skip." },
    { icon: "🗂", title: "Next.js file routes", summary: "Build an app folder. Pages, layouts, dynamic segments, groups, loading, error, not-found and route handlers." },
    { icon: "🖥", title: "Server and Client", summary: 'Server Components by default, the "use client" boundary, and what may cross it.' },
    { icon: "💾", title: "Data and caching", summary: 'Async params in Next.js 16, "use cache", cacheLife, tags, updateTag and revalidateTag.' },
    { icon: "🚀", title: "Actions, metadata, proxy, export", summary: "Server Actions, metadata, the proxy file, and what a static export can and cannot do." },
] as const;

export const RANKS = [
    { from: 0, icon: "🐣", title: "Newcomer" },
    { from: 5, icon: "⚛️", title: "React Learner" },
    { from: 14, icon: "🗂", title: "Route Builder" },
    { from: 25, icon: "🖥", title: "Server Explorer" },
    { from: 34, icon: "🚀", title: "App Router Pro" },
] as const;

export function rankFor(completed: number, total: number) {
    if (completed >= total) return { icon: "🏅", title: "Next.js Master" };
    return [...RANKS].reverse().find((r) => completed >= r.from)!;
}

// ---------- the labs ----------

export type Verdict = { ok: boolean; text: string };
export type Attempt = { cfg: Cfg; events: string[] };

export type RenderLab = {
    kind: "render";
    scene: string;
    check: (mount: RenderResult, history: RenderResult[]) => boolean;
    solution: Attempt;
    wrong: Attempt[];
    /** The scene has no switches, so doing the event is the whole task */
    onlyEvents?: boolean;
};
export type ListLab = { kind: "list"; check: (steps: ListStep[]) => boolean; solution: { mode: "index" | "id" | "random"; events: ("remove" | "addtop" | "rerender")[] }; wrong: { mode: "index" | "id" | "random"; events: ("remove" | "addtop" | "rerender")[] }[] };
export type BatchLab = { kind: "batch"; start: number; target: number; choices: { code: string; ops: BatchOp[] }[] };
export type FixLab = { kind: "fix"; code: string; blanks: { options: string[]; answer: number }[] };
export type PickLab = { kind: "pick"; prompt: string; options: string[]; correct: number[] };
export type FilesLab = { kind: "files"; start: Fs; check: (fs: Fs) => Verdict; solution: { files: string[]; folders?: string[] }; wrong: { files: string[]; folders?: string[] }[] };
export type BoundaryLab = { kind: "boundary"; scene: string; check: (a: Analysis) => boolean; solution: Cfg; wrong: Cfg[] };
export type CacheLab = { kind: "cache"; scene: string; check: (log: LogLine[]) => boolean; solution: Cfg; wrong: Cfg[] };

export type Lab = RenderLab | ListLab | BatchLab | FixLab | PickLab | FilesLab | BoundaryLab | CacheLab;

export type Mission = SimMission & {
    hint: string;
    lab: Lab;
    /** The Next.js doc file (inside node_modules/next/dist/docs/) this mission is based on */
    doc?: string;
};

const ran = (h: RenderResult[], id: string) => h.find((x) => x.event === id);
const q = (question: string, right: string, w1: string, w2: string) => ({ question, options: [right, w1, w2], answer: 0 });
const at = (file: string) => `01-app/${file}`;

// ---------- Next.js route checks ----------

/** Resolve one URL and also make sure the tree has no errors */
const route =
    (url: string, extra?: (r: Extract<Resolved, { ok: true }>) => string | null) =>
    (fs: Fs): Verdict => {
        const bad = routeProblems(fs).find((p) => p.level === "error");
        if (bad) return { ok: false, text: bad.text };
        const r = resolveUrl(fs, url);
        if (!r.ok) return { ok: false, text: r.reason };
        const more = extra?.(r);
        return more ? { ok: false, text: more } : { ok: true, text: `${url} works.` };
    };

const base = ["app/layout.tsx", "app/page.tsx"];

const basics: Mission[] = [
    // ===== World 1: components and state =====
    {
        id: "props",
        world: 0,
        icon: "🧱",
        title: "Components and props",
        story: "A component is a function that returns what to show. Props are its inputs, like arguments. Fill in the gaps to make a Greeting.",
        goal: "Choose the right code for every gap.",
        hint: "Component names start with a capital letter. Props arrive as one object, so you take them apart with { name, age }. A number goes in curly braces.",
        learned: "A component is a function with a Capital name. It receives props as one object, and you pass numbers and other values inside { }.",
        quiz: q("What does <Greeting name=\"Ann\" /> pass to Greeting?", "An object { name: \"Ann\" } as the first argument", "Two arguments: name and \"Ann\"", "Nothing: props are only for HTML tags"),
        lab: {
            kind: "fix",
            code: `function ⟦0⟧⟦1⟧ {
  return <p>{name} is {age}</p>;
}

export default function App() {
  return <Greeting name="Ann" ⟦2⟧ />;
}`,
            blanks: [
                { options: ["greeting", "Greeting", "greeting()"], answer: 1 },
                { options: ["({ name, age })", "(name, age)", "{ name, age }"], answer: 0 },
                { options: ["age={9}", "age=9", "age: 9"], answer: 0 },
            ],
        },
    },
    {
        id: "state-renders",
        world: 0,
        icon: "🔄",
        title: "State makes a render",
        story: "When state changes, React calls the component that owns it again. That component's children are called again too. Press the button and watch the boxes flash.",
        goal: "Press ➕ Add 1 and see all four components flash.",
        hint: "App owns the count, so App renders. Its children render because their parent did, even Header and Footer, which do not use the count.",
        learned: "A state change renders the component that owns the state, and by default every component below it.",
        quiz: q("Why does Footer render when only App's count changed?", "Its parent App rendered, and children render with their parent by default", "Footer reads the count", "React always renders every component on the page"),
        lab: { kind: "render", scene: "counter", onlyEvents: true, check: (_m, h) => h.some((x) => x.event === "inc" && ["App", "Header", "Counter", "Footer"].every((c) => x.rendered.includes(c))), solution: { cfg: {}, events: ["inc"] }, wrong: [{ cfg: {}, events: [] }] },
    },
    {
        id: "colocate",
        world: 0,
        icon: "📍",
        title: "Keep state close",
        story: "A clock ticks every second. Right now its state lives in App, so the whole page renders on every tick. Move the state to the one component that needs it.",
        goal: "Make a tick render only Clock.",
        hint: "Switch the state to live inside Clock, then press the tick button.",
        learned: "State belongs in the lowest component that needs it. Then a change renders a small part of the tree, not the page.",
        quiz: q("How do you stop a fast timer from rendering the whole page?", "Move the timer state into the small component that shows it", "Wrap the page in a second div", "Call render() less often"),
        lab: { kind: "render", scene: "colocate", check: (_m, h) => h.some((x) => x.event === "tick" && x.rendered.length === 1 && x.rendered[0] === "Clock"), solution: { cfg: { where: "clock" }, events: ["tick"] }, wrong: [{ cfg: { where: "app" }, events: ["tick"] }, { cfg: { where: "clock" }, events: [] }] },
    },
    {
        id: "batch",
        world: 0,
        icon: "📦",
        title: "Several updates in one click",
        story: "A button should add 3 to the score. The score is 10 and the handler calls the setter three times. Some handlers add 3 and some do not. Run each one and see.",
        goal: "Pick a handler that takes the score from 10 to 13.",
        hint: "setScore(score + 1) uses the score from this render, 10, every time. setScore(s => s + 1) builds on the latest queued value.",
        learned: "Inside one handler, score + 1 always uses the same old score. The updater form s => s + 1 chains the updates.",
        quiz: q("Score is 10. What does setScore(score + 1) three times in one click give?", "11, because each call starts from 10", "13", "10"),
        lab: {
            kind: "batch",
            start: 10,
            target: 13,
            choices: [
                { code: "setScore(score + 1);\nsetScore(score + 1);\nsetScore(score + 1);", ops: [{ kind: "value", delta: 1 }, { kind: "value", delta: 1 }, { kind: "value", delta: 1 }] },
                { code: "setScore(s => s + 1);\nsetScore(s => s + 1);\nsetScore(s => s + 1);", ops: [{ kind: "updater", delta: 1 }, { kind: "updater", delta: 1 }, { kind: "updater", delta: 1 }] },
                { code: "setScore(s => s + 1);\nsetScore(s => s + 1);\nsetScore(score + 1);", ops: [{ kind: "updater", delta: 1 }, { kind: "updater", delta: 1 }, { kind: "value", delta: 1 }] },
                { code: "setScore(score + 3);", ops: [{ kind: "value", delta: 3 }] },
            ],
        },
    },

    // ===== World 2: lists and effects =====
    {
        id: "keys",
        world: 1,
        icon: "🔑",
        title: "Lists need good keys",
        story: "Banana is ticked. Each row keeps its tick as its own state. Remove the first fruit, add one on top, then render again. The tick must stay with Banana, and no row should be rebuilt without a reason.",
        goal: "Choose a key so that Banana stays ticked after all three buttons, with no rebuilt rows on a plain render.",
        hint: "A key says which row is which. The position changes when you add or remove. The value of the item does not. A random key is new every render.",
        learned: "Use a stable id from the data as the key. An index moves state to the wrong row, and Math.random() makes every row new on every render.",
        quiz: q("What makes a good key?", "A stable id that belongs to the item", "The index in the array, always", "A new random number each render"),
        lab: {
            kind: "list",
            check: (s) => ["remove", "addtop", "rerender"].every((e) => s.some((x) => x.event === e)) && s.every((x) => x.state.rows.filter((r) => r.ticked).every((r) => r.item === "Banana") && x.state.rows.some((r) => r.ticked)) && s.filter((x) => x.event === "rerender").every((x) => x.mounted === 0),
            solution: { mode: "id", events: ["remove", "addtop", "rerender"] },
            wrong: [
                { mode: "index", events: ["remove", "addtop", "rerender"] },
                { mode: "random", events: ["remove", "addtop", "rerender"] },
                { mode: "id", events: ["remove"] },
            ],
        },
    },
    {
        id: "effect-deps",
        world: 1,
        icon: "📡",
        title: "When does an effect run?",
        story: "An effect loads a user. It must load again when the user changes, but not when someone just presses Like. The dependency list decides.",
        goal: "Press both buttons so that Like does not run the effect and Next user does.",
        hint: "List the values the effect reads, here [userId]. With no array it runs after every render. With [] it runs only once.",
        learned: "An effect runs after render when a value in its dependency list changed. No array means every render. An empty array means once.",
        quiz: q("What does useEffect(fn, []) do?", "Runs fn once, after the first render", "Runs fn after every render", "Never runs fn"),
        lab: {
            kind: "render",
            scene: "effectdeps",
            check: (m, h) => m.effectsRun.length === 1 && (ran(h, "like")?.effectsRun.length ?? 1) === 0 && (ran(h, "next")?.effectsRun.length ?? 0) > 0,
            solution: { cfg: { deps: "user" }, events: ["like", "next"] },
            wrong: [{ cfg: { deps: "every" }, events: ["like", "next"] }, { cfg: { deps: "mount" }, events: ["like", "next"] }, { cfg: { deps: "user" }, events: ["like"] }],
        },
    },
    {
        id: "effect-loop",
        world: 1,
        icon: "♾",
        title: "The effect that never stops",
        story: "This effect adds 1 to the count after it runs. Setting state renders again. Look at what the dependency list does next. Open the page and see if React gives up.",
        goal: "Fix the dependency list so the effect runs once and the page settles.",
        hint: "Setting state in an effect that runs after every render makes a loop. [count] changes every time the effect runs, so it loops too. Run it once with [].",
        learned: "An effect that sets state needs a dependency list that its own update does not change. [] runs it once.",
        quiz: q("Why does an effect with setCount(count + 1) and [count] loop forever?", "Each run changes count, which triggers the effect again", "React forgets the dependency list", "setCount is asynchronous"),
        lab: { kind: "render", scene: "effectloop", onlyEvents: true, check: (m) => !m.loop && m.effectsRun.length === 1, solution: { cfg: { deps: "mount" }, events: [] }, wrong: [{ cfg: { deps: "every" }, events: [] }, { cfg: { deps: "count" }, events: [] }] },
    },
    {
        id: "cleanup",
        world: 1,
        icon: "🧹",
        title: "Clean up after yourself",
        story: "A chat component opens a connection. When you change room or close the chat, the old connection must close. Without a cleanup, connections pile up.",
        goal: "Change the room (one connection open) and close the chat (zero open).",
        hint: "Return a function from the effect that closes what the effect opened. Then press Change room and Close the chat, in that order.",
        learned: "An effect that starts something should return a cleanup that stops it. React runs it before the next run and when the component goes away.",
        quiz: q("When does an effect's cleanup run?", "Before the effect runs again, and when the component unmounts", "Only when the page is closed", "Before every render, even if nothing changed"),
        lab: {
            kind: "render",
            scene: "cleanup",
            check: (_m, h) => h.some((x) => x.event === "room" && x.activeSubs === 1) && h.some((x) => x.event === "close" && x.activeSubs === 0),
            solution: { cfg: { cleanup: "on" }, events: ["room", "close"] },
            wrong: [{ cfg: { cleanup: "off" }, events: ["room", "close"] }, { cfg: { cleanup: "on" }, events: ["close"] }],
        },
    },
    {
        id: "derived",
        world: 1,
        icon: "🧮",
        title: "Do not store what you can work out",
        story: "A cart shows a total. The total can be worked out from the items. If you copy it into its own state, it goes stale when the items change.",
        goal: "Choose the code that always shows the right total.",
        hint: "Anything you can compute from props or state during render needs no state of its own. Just compute it.",
        learned: "Derived values are plain variables computed during render. Extra state for them gets out of date and needs extra code to sync.",
        quiz: q("The cart has items and a total. Which is better?", "Compute total from items on each render", "Keep total in state and update it with an effect", "Keep total in a ref"),
        lab: {
            kind: "fix",
            code: `function Cart({ items }) {
  ⟦0⟧
  return <p>Total: {total} for {items.length} items</p>;
}`,
            blanks: [
                {
                    options: ["const total = items.reduce((sum, i) => sum + i.price, 0);", "const [total] = useState(items.reduce((sum, i) => sum + i.price, 0));", "let total = 0;\n  useEffect(() => { total = items.length; }, [items]);"],
                    answer: 0,
                },
            ],
        },
    },

    // ===== World 3: sharing and skipping =====
    {
        id: "lift",
        world: 2,
        icon: "🏗",
        title: "Lift state up",
        story: "A button in Plus counts clicks. A Badge next to it should show the number, but sibling components cannot read each other's state. Move the state to their parent.",
        goal: "Press the button so that Badge renders with the new number.",
        hint: "Put the state in Page, the closest parent of both. Pass the number down as a prop, and pass a function down for the button.",
        learned: "When two components need the same state, move it to their closest common parent and pass it down as props.",
        quiz: q("Two siblings need the same value. Where does the state go?", "In their closest common parent", "Inside the first sibling", "In a global variable outside React"),
        lab: { kind: "render", scene: "lift", check: (_m, h) => h.some((x) => x.event === "plus" && x.rendered.includes("Badge")), solution: { cfg: { where: "parent" }, events: ["plus"] }, wrong: [{ cfg: { where: "child" }, events: ["plus"] }, { cfg: { where: "parent" }, events: [] }] },
    },
    {
        id: "refs",
        world: 2,
        icon: "📌",
        title: "Refs do not render",
        story: "You count clicks for analytics. Nothing on screen shows the count, so a render is wasted work. A ref holds a value that React does not watch.",
        goal: "Count a click with no component rendering.",
        hint: "useRef keeps a value in ref.current. Changing it never renders. Do not read ref.current while rendering.",
        learned: "useState is for values the screen shows. useRef is for values React need not watch, such as timers, DOM nodes and counters.",
        quiz: q("What happens when you change ref.current?", "The value changes and nothing renders", "The component renders again", "React throws an error"),
        lab: { kind: "render", scene: "refs", check: (_m, h) => h.some((x) => x.event === "click" && !x.bailed && x.rendered.length === 0 && x.values["Tracker.clicks"] === 1), solution: { cfg: { store: "ref" }, events: ["click"] }, wrong: [{ cfg: { store: "state" }, events: ["click"] }, { cfg: { store: "ref" }, events: [] }] },
    },
    {
        id: "context",
        world: 2,
        icon: "🌐",
        title: "Context skips the middle",
        story: "The theme lives in App and only Button needs it. Passing it through Layout and Toolbar as props makes both of them change when the theme changes. Context lets Button read it directly.",
        goal: "Switch the theme so that Button renders and Layout and Toolbar do not.",
        hint: "Both Layout and Toolbar are wrapped in memo. If they get no theme prop they can skip. Pick context for sharing.",
        learned: "Context hands a value to any component below a provider. Only the components that read it render when it changes.",
        quiz: q("Why can Layout skip when the theme changes with context?", "Its props did not change, and Button reads the theme itself", "Context freezes the whole tree", "memo ignores context and props"),
        lab: { kind: "render", scene: "context", check: (_m, h) => h.some((x) => x.event === "theme" && x.rendered.includes("Button") && !x.rendered.includes("Layout") && !x.rendered.includes("Toolbar")), solution: { cfg: { share: "context" }, events: ["theme"] }, wrong: [{ cfg: { share: "props" }, events: ["theme"] }, { cfg: { share: "context" }, events: [] }] },
    },
    {
        id: "memo",
        world: 2,
        icon: "🧊",
        title: "memo skips a render",
        story: "Heavy draws a big chart. It only needs its title, yet it renders every time the counter changes. memo makes React compare props first and skip when they are equal.",
        goal: "Press Add 1 so that Heavy and its Chart do not render.",
        hint: "Turn memo on for Heavy. Its only prop is the text \"Report\", which never changes.",
        learned: "memo(Component) skips a render when every prop is equal to last time. The skip also saves the whole subtree below.",
        quiz: q("What does memo compare?", "The props, one by one, with the previous props", "The state of the parent", "The rendered HTML"),
        lab: { kind: "render", scene: "memo1", check: (_m, h) => h.some((x) => x.event === "inc" && x.skipped.includes("Heavy") && !x.rendered.includes("Chart")), solution: { cfg: { memo: "on" }, events: ["inc"] }, wrong: [{ cfg: { memo: "off" }, events: ["inc"] }, { cfg: { memo: "on" }, events: [] }] },
    },
    {
        id: "memo-callback",
        world: 2,
        icon: "🪝",
        title: "memo and new functions",
        story: "Heavy is wrapped in memo, but now it also gets an onSave function. A function written inside App is a new function on every render, so the props are never equal.",
        goal: "Press Add 1 so that Heavy skips, while keeping memo on.",
        hint: "Wrap the function in useCallback with an empty list, so React gives the same function each time.",
        learned: "A function made during render is a new value each time. Use useCallback to keep it the same, or memo cannot skip.",
        quiz: q("Why does memo not help when you pass onSave={() => …}?", "The inline function is a new value on every render", "memo only works with strings", "memo is turned off in development"),
        lab: { kind: "render", scene: "memo2", check: (_m, h) => h.some((x) => x.event === "inc" && x.skipped.includes("Heavy")), solution: { cfg: { memo: "on", callback: "on" }, events: ["inc"] }, wrong: [{ cfg: { memo: "on", callback: "off" }, events: ["inc"] }, { cfg: { memo: "off", callback: "on" }, events: ["inc"] }] },
    },

    // ===== World 4: Next.js file routes =====
    {
        id: "first-page",
        world: 3,
        icon: "🏠",
        title: "Your first route",
        story: "A new Next.js app has an empty app folder. The URL / needs a page. The app also needs a root layout with the html and body tags.",
        goal: "Add the files so that the URL / shows a page inside a root layout.",
        hint: "Select the app folder, then add page.tsx and layout.tsx from the palette.",
        learned: "A folder is a URL segment, and a page file makes it public. The app needs a root layout. Both live in the app folder.",
        doc: at("01-getting-started/03-layouts-and-pages.md"),
        quiz: q("What must the root layout contain?", "The html and body tags", "A page file", "A loading file"),
        lab: { kind: "files", start: fsOf([]), check: route("/", (r) => (r.kind === "page" && r.hasRootLayout ? null : "The page has no layout around it.")), solution: { files: ["app/layout.tsx", "app/page.tsx"] }, wrong: [{ files: ["app/page.tsx"] }, { files: ["app/layout.tsx"] }, { files: ["app/layout.tsx", "app/home/page.tsx"] }] },
    },
    {
        id: "nested-route",
        world: 3,
        icon: "📁",
        title: "A nested route",
        story: "You want the URL /blog. A folder named blog makes a URL segment, but the segment is not public until it holds a page.",
        goal: "Make the URL /blog show a page.",
        hint: "Create a folder blog inside app, then add page.tsx inside it. Folder names are lower case here, and URLs are case sensitive.",
        learned: "Folders are URL segments. A route is public only after you add a page (or a route handler) to its folder.",
        doc: at("01-getting-started/03-layouts-and-pages.md"),
        quiz: q("You create app/blog/ with only a layout file in it. What is at /blog?", "A 404, because there is no page", "An empty page", "The layout alone"),
        lab: { kind: "files", start: fsOf(base), check: route("/blog"), solution: { files: ["app/blog/page.tsx"] }, wrong: [{ files: [], folders: ["app/blog"] }, { files: ["app/blog/layout.tsx"] }, { files: ["app/Blog/page.tsx"] }] },
    },
    {
        id: "dynamic",
        world: 3,
        icon: "🎯",
        title: "A dynamic segment",
        story: "Every blog post needs a URL like /blog/hello-world. You will not make a folder for each post. Wrap one folder name in square brackets and name the parameter slug.",
        goal: "Make /blog/hello-world work with the param called slug.",
        hint: "Create the folder [slug] inside blog and put a page in it. In Next.js 16 the page reads params with await params.",
        learned: "[slug] matches any one URL part. The page gets it in params, which is a Promise in Next.js 16, so you await it.",
        doc: at("03-api-reference/03-file-conventions/dynamic-routes.md"),
        quiz: q("What does app/blog/[slug]/page.tsx get for /blog/hello?", "params: Promise<{ slug: \"hello\" }>", "params: { slug: \"[slug]\" }", "A query string ?slug=hello"),
        lab: {
            kind: "files",
            start: fsOf([...base, "app/blog/page.tsx"]),
            check: route("/blog/hello-world", (r) => (r.params.slug === "hello-world" ? null : `The param is not called slug. Params: ${JSON.stringify(r.params)}`)),
            solution: { files: ["app/blog/[slug]/page.tsx"] },
            wrong: [{ files: ["app/blog/slug/page.tsx"] }, { files: ["app/blog/[id]/page.tsx"] }, { files: ["app/blog/(slug)/page.tsx"] }],
        },
    },
    {
        id: "nested-layout",
        world: 3,
        icon: "🪆",
        title: "A layout for one section",
        story: "The blog needs a sidebar that stays on screen when you go from the list to a post. That is a layout inside the blog folder. It wraps /blog and everything below it.",
        goal: "Make both /blog and /blog/hello-world sit inside a blog layout.",
        hint: "Put layout.tsx in the blog folder itself, not in [slug]. A layout in [slug] would not wrap the list page.",
        learned: "A layout wraps its folder and everything below it, and it is kept (not rebuilt) when you move between those pages.",
        doc: at("01-getting-started/03-layouts-and-pages.md"),
        quiz: q("A layout is in app/blog/. Which URLs does it wrap?", "/blog and everything below it", "Only /blog", "Every page in the app"),
        lab: {
            kind: "files",
            start: fsOf([...base, "app/blog/page.tsx", "app/blog/[slug]/page.tsx"]),
            check: (fs) => {
                for (const u of ["/blog", "/blog/hello-world"]) {
                    const r = resolveUrl(fs, u);
                    if (!r.ok) return { ok: false, text: r.reason };
                    if (!r.layers.some((l) => l.role === "layout" && l.file === "app/blog/layout.tsx")) return { ok: false, text: `${u} is not inside app/blog/layout.tsx.` };
                }
                return { ok: true, text: "Both URLs are wrapped by the blog layout." };
            },
            solution: { files: ["app/blog/layout.tsx"] },
            wrong: [{ files: ["app/blog/[slug]/layout.tsx"] }, { files: ["app/blog/template.tsx"] }, { files: [] }],
        },
    },
    {
        id: "group",
        world: 3,
        icon: "🧺",
        title: "Route groups",
        story: "The marketing pages (/about) should share a layout, but the URL must stay /about, not /marketing/about. A folder in parentheses groups files without adding a URL part.",
        goal: "Serve /about from a group folder that has its own layout.",
        hint: "Make a folder (marketing) in app. Put layout.tsx in it, and an about folder with a page inside.",
        learned: "(name) folders organise files and share layouts, and they never appear in the URL.",
        doc: at("03-api-reference/03-file-conventions/route-groups.md"),
        quiz: q("app/(shop)/cart/page.tsx has which URL?", "/cart", "/(shop)/cart", "/shop/cart"),
        lab: {
            kind: "files",
            start: fsOf(base),
            check: route("/about", (r) => {
                if (!/\/\([\w-]+\)\//.test(r.file)) return `The page is in ${r.file}, not in a group folder.`;
                const group = r.file.split("/").slice(0, 2).join("/");
                return r.layers.some((l) => l.role === "layout" && l.dir === group) ? null : `The group folder ${group} has no layout.tsx.`;
            }),
            solution: { files: ["app/(marketing)/layout.tsx", "app/(marketing)/about/page.tsx"] },
            wrong: [{ files: ["app/about/page.tsx"] }, { files: ["app/(marketing)/about/page.tsx"] }, { files: ["app/marketing/layout.tsx", "app/marketing/about/page.tsx"] }],
        },
    },
    {
        id: "loading",
        world: 3,
        icon: "⏳",
        title: "A loading screen",
        story: "The dashboard page fetches slow data. Users stare at a blank screen. A loading file in the same folder shows a skeleton at once and streams the page in when it is ready.",
        goal: "Make /dashboard show a loading UI around its page.",
        hint: "Add loading.tsx to the dashboard folder, next to its page.",
        learned: "loading.tsx wraps the page in a Suspense boundary. The layout stays on screen and stays usable while the page streams in.",
        doc: at("03-api-reference/03-file-conventions/loading.md"),
        quiz: q("What does loading.tsx wrap?", "The page and the folders below it, in a Suspense boundary", "Only the layout", "The whole app, including the root layout"),
        lab: {
            kind: "files",
            start: fsOf([...base, "app/dashboard/page.tsx"]),
            check: route("/dashboard", (r) => (r.layers.some((l) => l.role === "loading") ? null : "Nothing shows while the dashboard loads.")),
            solution: { files: ["app/dashboard/loading.tsx"] },
            wrong: [{ files: ["app/dashboard/stats/loading.tsx"] }, { files: [] }],
        },
    },
    {
        id: "error-file",
        world: 3,
        icon: "💥",
        title: "Catch errors",
        story: "If the dashboard page crashes, users should see a friendly message for that section only. The dashboard layout also loads the user and could crash. An error file does not wrap the layout of its own folder.",
        goal: "Catch a crash in the dashboard page with its own error file, and a crash in the dashboard layout one folder up.",
        hint: "Add error.tsx in dashboard (for the page) and error.tsx in app (for the layout). Both must be Client Components.",
        learned: "error.tsx is an error boundary for what is below it. It does not catch errors from the layout or template of the same folder, so you need one above.",
        doc: at("03-api-reference/03-file-conventions/error.md"),
        quiz: q("app/dashboard/error.tsx can catch errors from which file?", "app/dashboard/page.tsx", "app/dashboard/layout.tsx", "app/layout.tsx"),
        lab: {
            kind: "files",
            start: fsOf([...base, "app/dashboard/layout.tsx", "app/dashboard/page.tsx"]),
            check: (fs) => {
                const page = errorBoundaryFor(fs, "/dashboard", "page");
                if (page !== "app/dashboard/error.tsx") return { ok: false, text: "A crash in the dashboard page is not caught by the dashboard's own error.tsx." };
                if (!errorBoundaryFor(fs, "/dashboard", { layoutIn: "app/dashboard" })) return { ok: false, text: "A crash in app/dashboard/layout.tsx is not caught by any error.tsx." };
                return { ok: true, text: "Both crashes have a safe place to land." };
            },
            solution: { files: ["app/dashboard/error.tsx", "app/error.tsx"] },
            wrong: [{ files: ["app/dashboard/error.tsx"] }, { files: ["app/error.tsx"] }, { files: [] }],
        },
    },
    {
        id: "not-found-file",
        world: 3,
        icon: "🔍",
        title: "Not found",
        story: "A post page calls notFound() when the slug does not exist. Next.js looks for the closest not-found file. Give the blog its own friendly one.",
        goal: "Make notFound() inside /blog/hello show a not-found file that lives in the blog section.",
        hint: "Add not-found.tsx inside the blog folder (or inside [slug]).",
        learned: "notFound() renders the nearest not-found file above the page. A root one is the fallback for the whole app.",
        doc: at("03-api-reference/03-file-conventions/not-found.md"),
        quiz: q("Which function renders a not-found file?", "notFound() from next/navigation", "return 404", "throw new Error(404)"),
        lab: {
            kind: "files",
            start: fsOf([...base, "app/blog/[slug]/page.tsx"]),
            check: route("/blog/hello", (r) => (r.notFoundFile?.startsWith("app/blog/") ? null : r.notFoundFile ? `notFound() would show ${r.notFoundFile}, which is not in the blog.` : "notFound() would show the built-in 404 page.")),
            solution: { files: ["app/blog/not-found.tsx"] },
            wrong: [{ files: ["app/not-found.tsx"] }, { files: ["app/blog/[slug]/error.tsx"] }, { files: [] }],
        },
    },
    {
        id: "route-handler",
        world: 3,
        icon: "🔌",
        title: "A route handler",
        story: "You need a small API: GET /api/hello returns JSON. A route file exports functions named after HTTP methods. A route file and a page file cannot be in the same folder.",
        goal: "Make /api/hello a route handler, with no conflicts.",
        hint: "Make api/hello inside app and add route.ts. Do not add a page there.",
        learned: "route.ts exports GET, POST and the other methods. It cannot share a folder with page.tsx, and it is not cached unless you opt in.",
        doc: at("01-getting-started/15-route-handlers.md"),
        quiz: q("Where can a route.ts file NOT be?", "In the same folder as a page.tsx", "Inside app/api", "In a nested folder"),
        lab: {
            kind: "files",
            start: fsOf(base),
            check: route("/api/hello", (r) => (r.kind === "handler" ? null : "That URL shows a page, not a handler.")),
            solution: { files: ["app/api/hello/route.ts"] },
            wrong: [{ files: ["app/api/hello/page.tsx"] }, { files: ["app/hello/route.ts"] }, { files: ["app/api/hello/route.ts", "app/api/hello/page.tsx"] }],
        },
    },
    {
        id: "catch-all",
        world: 3,
        icon: "🕸",
        title: "Catch-all segments",
        story: "A docs section needs one page for /docs, /docs/intro and /docs/guides/setup. One folder can catch any depth, if you pick the right brackets.",
        goal: "Make all three URLs work with a single page file.",
        hint: "[...slug] needs at least one part. Double brackets, [[...slug]], also match the folder itself.",
        learned: "[...slug] matches one or more parts and [[...slug]] matches zero or more. The param is an array of strings.",
        doc: at("03-api-reference/03-file-conventions/dynamic-routes.md"),
        quiz: q("Which folder also matches /docs itself?", "app/docs/[[...slug]]", "app/docs/[...slug]", "app/docs/[slug]"),
        lab: {
            kind: "files",
            start: fsOf(base),
            check: (fs) => {
                const bad = routeProblems(fs).find((p) => p.level === "error");
                if (bad) return { ok: false, text: bad.text };
                for (const u of ["/docs", "/docs/intro", "/docs/guides/setup"]) {
                    const r = resolveUrl(fs, u);
                    if (!r.ok) return { ok: false, text: r.reason };
                }
                return { ok: true, text: "All three URLs work." };
            },
            solution: { files: ["app/docs/[[...slug]]/page.tsx"] },
            wrong: [{ files: ["app/docs/[...slug]/page.tsx"] }, { files: ["app/docs/[slug]/page.tsx"] }, { files: ["app/docs/page.tsx", "app/docs/[[...slug]]/page.tsx"] }],
        },
    },
    {
        id: "parallel",
        world: 3,
        icon: "🪟",
        title: "Parallel routes",
        story: "The dashboard shows an analytics panel next to the main page, and each part can load alone. A folder that starts with @ is a slot. The layout receives it as a prop, and the URL does not change.",
        goal: "Add an analytics slot to /dashboard, with a fallback so a full reload still works.",
        hint: "Make @analytics inside dashboard, with page.tsx and default.tsx. The layout then renders the analytics prop next to children.",
        learned: "@slot folders become props of the layout. They are not URL segments. A default file covers the case where a slot has no match.",
        doc: at("03-api-reference/03-file-conventions/parallel-routes.md"),
        quiz: q("app/dashboard/@analytics/page.tsx has which URL?", "/dashboard", "/dashboard/@analytics", "/analytics"),
        lab: {
            kind: "files",
            start: fsOf([...base, "app/dashboard/layout.tsx", "app/dashboard/page.tsx"]),
            check: (fs) => {
                const r = resolveUrl(fs, "/dashboard");
                if (!r.ok) return { ok: false, text: r.reason };
                if (!r.slots.analytics) return { ok: false, text: "The dashboard has no analytics slot yet." };
                if (resolveUrl(fs, "/analytics").ok || resolveUrl(fs, "/dashboard/analytics").ok) return { ok: false, text: "A slot must not make a URL of its own." };
                const warn = routeProblems(fs).find((p) => p.level === "warning" && /default/.test(p.text));
                return warn ? { ok: false, text: warn.text } : { ok: true, text: "The slot renders inside /dashboard and has a fallback." };
            },
            solution: { files: ["app/dashboard/@analytics/page.tsx", "app/dashboard/@analytics/default.tsx"] },
            wrong: [{ files: ["app/dashboard/@analytics/page.tsx"] }, { files: ["app/dashboard/analytics/page.tsx"] }, { files: [] }],
        },
    },

    // ===== World 5: server and client =====
    {
        id: "server-default",
        world: 4,
        icon: "🖥",
        title: "Server by default",
        story: "In the App Router every component is a Server Component, so it can read the database. A component that needs state or a click handler must run in the browser, so it needs \"use client\" at the top of its file.",
        goal: "Make the page free of errors by marking only what needs the browser.",
        hint: "LikeButton uses useState and onClick. Turn use client on for it.",
        learned: "Components are Server Components unless the file starts with \"use client\". Hooks and event handlers need a Client Component.",
        doc: at("01-getting-started/05-server-and-client-components.md"),
        quiz: q("Which one needs \"use client\"?", "A component that uses useState", "A component that reads the database", "A component that returns static text"),
        lab: { kind: "boundary", scene: "basics", check: (a) => a.errors.length === 0, solution: { "client:LikeButton": "on" }, wrong: [{}, { "client:Page": "on" }, { "client:Header": "on" }] },
    },
    {
        id: "push-down",
        world: 4,
        icon: "⬇",
        title: "Push the boundary down",
        story: "Someone put \"use client\" on the whole page, and now it imports the database in the browser. Everything the file imports joins the client bundle, including a 120 KB chart that never needed to.",
        goal: "Fix the errors so that only Counter is sent to the browser.",
        hint: "Turn use client off on the page, and on for Counter only. Leave Chart alone.",
        learned: "Put \"use client\" on small leaf components. Everything a Client Component imports is sent to the browser, so keep the boundary low.",
        doc: at("01-getting-started/05-server-and-client-components.md"),
        quiz: q("What happens to files imported by a \"use client\" file?", "They join the client bundle", "They stay on the server", "They are removed"),
        lab: { kind: "boundary", scene: "pushdown", check: (a) => a.errors.length === 0 && a.bundle.length === 1 && a.bundle[0] === "Counter", solution: { "client:Page": "off", "client:Counter": "on" }, wrong: [{ "client:Page": "on", "client:Counter": "on" }, { "client:Page": "off", "client:Counter": "on", "client:Chart": "on" }, { "client:Page": "off" }] },
    },
    {
        id: "serializable",
        world: 4,
        icon: "📬",
        title: "What can cross the boundary",
        story: "The page (a Server Component) renders SaveButton (a Client Component). Props travel from server to browser as data, so they must be serializable. Functions are not.",
        goal: "Pass something that is allowed, and keep the page a Server Component.",
        hint: "A string id is plain data. A Server Action is also allowed, because React turns it into a reference. An inline function is not.",
        learned: "Props from a Server to a Client Component must be serializable: strings, numbers, objects of them, and Server Actions. Plain functions are not.",
        doc: at("03-api-reference/01-directives/use-client.md"),
        quiz: q("Which prop can a Server Component pass to a Client Component?", "A string", "An inline arrow function", "A class instance with methods"),
        lab: { kind: "boundary", scene: "serializable", check: (a) => a.errors.length === 0 && !a.bundle.includes("Page"), solution: { save: "id" }, wrong: [{ save: "function" }, { save: "function", "client:Page": "on" }, { save: "id", "client:Page": "on" }] },
    },
    {
        id: "children-slot",
        world: 4,
        icon: "🎁",
        title: "Server inside Client",
        story: "A Modal needs state to open and close, so it is a Client Component. The content inside it reads the database, so it must stay on the server. If Modal imports the content, the content is pulled into the browser.",
        goal: "Keep Panel on the server while it sits inside Modal.",
        hint: "Let the page import both and pass Panel as children of Modal. The server renders Panel first, and Modal only gets the result.",
        learned: "A Client Component can show Server Components passed in as children or other props. The parent composes them, so they stay out of the bundle.",
        doc: at("01-getting-started/05-server-and-client-components.md"),
        quiz: q("How can a Client Component contain a Server Component?", "The parent passes it in as children", "The Client Component imports it", "It cannot"),
        lab: { kind: "boundary", scene: "children", check: (a) => a.errors.length === 0 && !a.bundle.includes("Panel"), solution: { panel: "children" }, wrong: [{ panel: "import" }] },
    },

    // ===== World 6: data and caching =====
    {
        id: "async-params",
        world: 5,
        icon: "⏱",
        title: "params is a Promise",
        story: "Next.js 16 removed the old synchronous access. The route params and searchParams that a page receives are Promises, so the page is async and awaits them.",
        goal: "Fill the gaps so the page reads slug the Next.js 16 way.",
        hint: "The type is a Promise of the object, and you read it with await.",
        learned: "In Next.js 16, params and searchParams are Promises. Make the page async and write const { slug } = await params.",
        doc: at("02-guides/upgrading/version-16.md"),
        quiz: q("In Next.js 16, how does a page read its params?", "const { slug } = await params", "const { slug } = params", "const slug = useParams.slug"),
        lab: {
            kind: "fix",
            code: `export default async function Page({
  params,
}: {
  params: ⟦0⟧;
}) {
  const { slug } = ⟦1⟧;
  return <h1>Post: {slug}</h1>;
}`,
            blanks: [
                { options: ["Promise<{ slug: string }>", "{ slug: string }", "() => { slug: string }"], answer: 0 },
                { options: ["await params", "params", "params()"], answer: 0 },
            ],
        },
    },
    {
        id: "use-cache",
        world: 5,
        icon: "🗃",
        title: "use cache",
        story: "Reading the database on every request is slow. With Cache Components turned on (cacheComponents: true in next.config.ts), the \"use cache\" directive stores the result of an async function. The arguments become part of the cache key.",
        goal: "Make the second request for ann a HIT, and the first one for bob a MISS.",
        hint: "Turn \"use cache\" on. Then same arguments mean a hit, new arguments mean a miss.",
        learned: "\"use cache\" caches an async function or component. Different arguments are different cache entries. It needs cacheComponents: true.",
        doc: at("03-api-reference/01-directives/use-cache.md"),
        quiz: q("getUser(\"ann\") is cached. What does getUser(\"bob\") do the first time?", "It runs, because the key includes the argument", "It returns ann's data", "It throws an error"),
        lab: { kind: "cache", scene: "basics", check: (log) => outcomes(log).join() === "MISS,HIT,MISS", solution: { cached: "on" }, wrong: [{ cached: "off" }] },
    },
    {
        id: "cache-life",
        world: 5,
        icon: "⌛",
        title: "How long to cache",
        story: "The post list changes about once a day. A request comes in, then another two hours later. cacheLife picks a profile: after the revalidate time the entry is stale, and after the expire time it is gone. (This lab simplifies the profiles, see the table in the docs.)",
        goal: "Make the request two hours later a HIT.",
        hint: "Two hours is longer than the revalidate time of seconds, minutes and hours. Pick a longer profile.",
        learned: "cacheLife(\"days\") says: fresh for a day. A short profile makes a request after the revalidate time get stale or fresh work.",
        doc: at("03-api-reference/04-functions/cacheLife.md"),
        quiz: q("What does the revalidate time of a cacheLife profile mean?", "After it, the entry is stale and gets refreshed", "The server restarts", "The entry is deleted at once"),
        lab: { kind: "cache", scene: "life", check: (log) => outcomes(log).join() === "MISS,HIT", solution: { life: "days" }, wrong: [{ life: "seconds" }, { life: "minutes" }, { life: "hours" }] },
    },
    {
        id: "update-tag",
        world: 5,
        icon: "✍",
        title: "See your own change: updateTag",
        story: "A user saves a post. The page must show the new post at once, not the old cached list. Tag the cached function, then call updateTag in the Server Action. It throws the entry away, so the next request waits for fresh data.",
        goal: "Make the request after the change show the newest data.",
        hint: "Turn cacheTag on, and choose updateTag as the call after the change.",
        learned: "cacheTag labels cached data. updateTag(tag) in a Server Action expires it at once, so the user reads their own write.",
        doc: at("03-api-reference/04-functions/updateTag.md"),
        quiz: q("Where can updateTag be called?", "Only in Server Actions", "In any Client Component", "In a Route Handler"),
        lab: { kind: "cache", scene: "update", check: (log) => log.filter((l) => l.outcome).at(-1)?.fresh === true, solution: { tagged: "on", invalidate: "updateTag" }, wrong: [{ tagged: "off", invalidate: "updateTag" }, { tagged: "on", invalidate: "revalidateTag" }, { tagged: "on", invalidate: "none" }] },
    },
    {
        id: "revalidate-tag",
        world: 5,
        icon: "🔃",
        title: "Stale while revalidate",
        story: "Another page lists posts for readers. After a change it is fine to show the old list once, if the page stays fast and the next visitor sees the new list. That is revalidateTag with the \"max\" profile: serve stale, refresh in the background.",
        goal: "Get MISS, then STALE right after the change, then a HIT with fresh data.",
        hint: "Tag the function and pick revalidateTag. updateTag makes the next request wait (a MISS).",
        learned: "revalidateTag(tag, \"max\") serves stale content at once and refreshes in the background. updateTag waits for fresh data instead.",
        doc: at("01-getting-started/09-revalidating.md"),
        quiz: q("revalidateTag(\"posts\", \"max\") does what on the next request?", "Serves the old data now and refreshes behind the scenes", "Blocks until the new data is ready", "Does nothing until the server restarts"),
        lab: {
            kind: "cache",
            scene: "swr",
            check: (log) => outcomes(log).join() === "MISS,STALE,HIT" && log.filter((l) => l.outcome).at(-1)?.fresh === true,
            solution: { tagged: "on", invalidate: "revalidateTag" },
            wrong: [{ tagged: "on", invalidate: "updateTag" }, { tagged: "off", invalidate: "revalidateTag" }, { tagged: "on", invalidate: "none" }],
        },
    },

    // ===== World 7: actions, metadata, proxy, export =====
    {
        id: "server-action",
        world: 6,
        icon: "📝",
        title: "A Server Action",
        story: "A form posts a new article. A Server Action is an async function marked with \"use server\". Anyone can call it with a direct POST, so it checks who is calling. Afterwards it expires the cache. (A static export, like this site, cannot run Server Actions.)",
        goal: "Complete the action: the directive, the check and the cache call.",
        hint: "\"use server\" goes first in the function. Check the session before changing data. updateTag refreshes the cached list.",
        learned: "A Server Action is an async function with \"use server\". Check authentication inside it, change the data, then expire the cache.",
        doc: at("01-getting-started/07-mutating-data.md"),
        quiz: q("Why must a Server Action check who is calling?", "It can be reached with a direct POST request", "Forms are always secure", "React checks for you"),
        lab: {
            kind: "fix",
            code: `export async function createPost(formData: FormData) {
  ⟦0⟧
  const session = await auth();
  ⟦1⟧
  await db.posts.insert({ title: formData.get("title") });
  ⟦2⟧
}`,
            blanks: [
                { options: ['"use server";', '"use client";', '"use cache";'], answer: 0 },
                { options: ['if (!session) throw new Error("Unauthorized");', "// the form is hidden, so no check is needed", 'if (typeof window === "undefined") return;'], answer: 0 },
                { options: ['updateTag("posts");', "router.refresh();", "return <Posts />;"], answer: 0 },
            ],
        },
    },
    {
        id: "metadata",
        world: 6,
        icon: "🏷",
        title: "Metadata",
        story: "Each post needs its own page title. A Server Component page exports generateMetadata, which can read the params and return the title. It only works in Server Components.",
        goal: "Fill the gaps in a generateMetadata function.",
        hint: "The file must not start with \"use client\". Await params, then build the title from the slug.",
        learned: "Export metadata (fixed) or generateMetadata (computed) from a page or layout. Both need a Server Component.",
        doc: at("03-api-reference/04-functions/generate-metadata.md"),
        quiz: q("Where can you export generateMetadata?", "A page or layout that is a Server Component", "A Client Component", "Any hook"),
        lab: {
            kind: "fix",
            code: `⟦0⟧
import type { Metadata } from "next";

export async function generateMetadata({
  params,
}: {
  params: Promise<{ slug: string }>;
}): Promise<Metadata> {
  const { slug } = ⟦1⟧;
  return { title: ⟦2⟧ };
}`,
            blanks: [
                { options: ["// no directive: a Server Component", '"use client";', '"use server";'], answer: 0 },
                { options: ["await params", "params", "useParams()"], answer: 0 },
                { options: ["`Post: ${slug}`", "document.title = slug", "<title>{slug}</title>"], answer: 0 },
            ],
        },
    },
    {
        id: "proxy",
        world: 6,
        icon: "🚦",
        title: "Proxy replaces middleware",
        story: "You want to send visitors to /login before they reach /dashboard. Code that runs before a request finishes used to live in middleware. In Next.js 16 the file and the function are called proxy.",
        goal: "Name the file, name the function and choose the matcher.",
        hint: "The file sits next to the app folder. The old name middleware is deprecated. The matcher uses :path* for \"everything below\".",
        learned: "proxy.ts at the project root, exporting proxy (or a default function), runs before the request is finished. A matcher limits where it runs.",
        doc: at("01-getting-started/16-proxy.md"),
        quiz: q("In Next.js 16, what is middleware.ts called?", "proxy.ts", "gateway.ts", "edge.ts"),
        lab: {
            kind: "fix",
            code: `// the file is ⟦0⟧
import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";

export function ⟦1⟧(request: NextRequest) {
  return NextResponse.redirect(new URL("/login", request.url));
}

export const config = { matcher: ⟦2⟧ };`,
            blanks: [
                { options: ["proxy.ts, next to the app folder", "middleware.ts, next to the app folder", "app/proxy.ts, inside the app folder"], answer: 0 },
                { options: ["proxy", "middleware", "handler"], answer: 0 },
                { options: ['"/dashboard/:path*"', '"/dashboard/**"', '"dashboard"'], answer: 0 },
            ],
        },
    },
    {
        id: "static-export",
        world: 6,
        icon: "📦",
        title: "Static export",
        story: "This very site uses output: \"export\". Next.js builds plain HTML, CSS and JavaScript files, and any file host can serve them. There is no Node.js server at run time, so some features cannot work.",
        goal: "Choose every feature that still works with a static export.",
        hint: "Anything that needs a live server or a request at run time is out. Work done at build time, and code that runs in the browser, is fine.",
        learned: "A static export runs Server Components at build time and ships Client Components as usual. Server Actions, proxy, cookies, and request-based handlers need a server.",
        doc: at("02-guides/static-exports.md"),
        quiz: q("What runs Server Components in a static export?", "The build, once", "A server on every request", "The browser"),
        lab: {
            kind: "pick",
            prompt: 'With output: "export", which of these still work?',
            options: ["A Server Component that fetches data at build time", "A Client Component that loads data with SWR", "Server Actions", "proxy.ts", "A [slug] page with generateStaticParams", "A Route Handler that reads the Request", "cookies()"],
            correct: [0, 1, 4],
        },
    },
];

export const missions: Mission[] = rotateQuiz(basics);
export const worldStart = (world: number) => missions.findIndex((m) => m.world === world);
