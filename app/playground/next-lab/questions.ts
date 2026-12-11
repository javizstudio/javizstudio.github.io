// The practice quiz and the cheat sheet. Plain facts about React 19 and Next.js 16 (App Router).
import type { SimQuestion } from "../components/sim";

export const QUIZ: SimQuestion[] = [
    { id: "q-render-parent", question: "A parent component renders because its state changed. What happens to its child components by default?", options: ["They render too", "They are skipped", "They unmount", "They keep their old output without running"], answer: 0, why: "Children render with their parent unless they are wrapped in memo and their props are equal." },
    { id: "q-same-state", question: "You call setCount(5) when count is already 5. What does React do?", options: ["Skips the render, because the value is the same", "Renders the component again", "Throws an error", "Renders all children but not the parent"], answer: 0, why: "React compares the new state with the old using Object.is. The same value means no render." },
    { id: "q-mutate-state", question: "items is state. Why is items.push(x) followed by setItems(items) a bug?", options: ["It is the same array, so React sees no change", "push is not allowed in React", "setItems only takes numbers", "It renders twice"], answer: 0, why: "State must be replaced with a new array, such as [...items, x], so the new value differs from the old one." },
    { id: "q-key-index", question: "When is an array index a safe key?", options: ["When the list never reorders, inserts or removes items", "Always", "Never, it is a syntax error", "Only for lists under ten items"], answer: 0, why: "An index identifies a position. It is only the same item if the list never changes order or length." },
    { id: "q-effect-sync", question: "What is useEffect for?", options: ["Syncing with something outside React, such as a connection or a timer", "Computing values for the screen", "Handling a button click", "Storing state"], answer: 0, why: "Compute values during render and handle clicks in event handlers. Use effects for external systems." },
    { id: "q-effect-two", question: "Which TWO statements about effect cleanup are true?", options: ["It runs before the effect runs again", "It runs when the component unmounts", "It runs before every render of every component", "It runs once when the page loads"], answer: [0, 1], why: "React runs the previous cleanup before re-running an effect, and when the component leaves the screen." },
    { id: "q-ref", question: "Which value belongs in useRef?", options: ["A timer id you never show on screen", "The text of an input you display", "A list the user edits", "The logged-in user's name on the page"], answer: 0, why: "A ref does not trigger a render. Use it for values the screen does not show." },
    { id: "q-lift", question: "Two sibling components need the same state. What is the usual fix?", options: ["Lift the state up to their parent", "Copy the state into both", "Use a global variable", "Mark both as memo"], answer: 0, why: "One owner keeps the state in sync, and passes it down as props." },
    { id: "q-context", question: "A context value changes. Which components render?", options: ["The ones that read that context, and the usual children of components that render", "Only the provider", "Every component on the page, always", "None, context never renders"], answer: 0, why: "Consumers render when the value changes, even if a memo parent in between skipped." },
    { id: "q-folder-url", question: "app/blog/page.tsx and app/shop/page.tsx exist. How many public URLs does that make?", options: ["Two: /blog and /shop", "One", "Three, with /", "None until you add layouts"], answer: 0, why: "Each folder with a page is a URL segment. There is no page at the root, so / is not public." },
    { id: "q-no-page", question: "app/team/ has only layout.tsx. What does /team show?", options: ["A 404, because there is no page", "The layout with no content", "An error page", "The layout and a loading screen"], answer: 0, why: "A segment is public only when it has a page or a route handler." },
    { id: "q-params-16", question: "In Next.js 16, which page code reads a dynamic segment?", options: ["const { id } = await params", "const { id } = params", "const id = params.get(\"id\")", "const { id } = useRouter()"], answer: 0, why: "Synchronous access was removed in Next.js 16. params and searchParams are Promises." },
    { id: "q-search-dynamic", question: "A page reads searchParams. What does that mean for rendering?", options: ["It needs a request, so it is rendered dynamically", "It is always built at build time", "It is cached for a year", "It becomes a Client Component"], answer: 0, why: "Search params exist only when a request arrives, so reading them opts the page into dynamic rendering." },
    { id: "q-group-url", question: "Which folder is NOT part of the URL?", options: ["(marketing)", "[slug]", "marketing", "[...slug]"], answer: 0, why: "Parentheses make a route group. Square brackets are dynamic segments, and plain names are static segments." },
    { id: "q-route-page", question: "Which TWO files can NOT live in the same folder?", options: ["route.ts", "page.tsx", "layout.tsx", "loading.tsx"], answer: [0, 1], why: "A route handler and a page would both claim the same URL, so Next.js reports a conflict." },
    { id: "q-error-client", question: "What kind of component must error.tsx be?", options: ["A Client Component", "A Server Component", "An async Server Component", "It can be either"], answer: 0, why: "Error boundaries are a client feature, so the file starts with \"use client\"." },
    { id: "q-error-layout", question: "app/shop/error.tsx exists. An error is thrown in app/shop/layout.tsx. Who catches it?", options: ["An error file above it, such as app/error.tsx", "app/shop/error.tsx", "loading.tsx", "Nobody can catch layout errors"], answer: 0, why: "An error boundary wraps what is below it, but not the layout or template of its own folder." },
    { id: "q-use-client", question: "Where does the client boundary start?", options: ["At the file with \"use client\" and everything it imports", "At the page, always", "At each component that uses JSX", "Only at files with a .client.tsx name"], answer: 0, why: "The directive marks the boundary. The file and its imports are sent to the browser." },
    { id: "q-serial", question: "Which TWO props can a Server Component pass to a Client Component?", options: ["A string", "A plain object of numbers", "An inline arrow function", "A class instance with methods"], answer: [0, 1], why: "Props cross the boundary as serialized data. Plain functions and class instances cannot be sent." },
    { id: "q-fetch-default", question: "With Cache Components, what happens to a fetch in a Server Component that has no \"use cache\"?", options: ["It runs at request time. Wrap it in Suspense", "It is cached forever", "It is blocked by Next.js", "It runs in the browser"], answer: 0, why: "Uncached async work is dynamic. Wrap it in Suspense so the rest of the page can be sent first." },
    { id: "q-use-cache-flag", question: "What do you need to turn on before \"use cache\" works?", options: ["cacheComponents: true in next.config.ts", "output: \"export\"", "A proxy.ts file", "The pages directory"], answer: 0, why: "use cache is a Cache Components feature, enabled with the cacheComponents option." },
    { id: "q-cache-key", question: "A cached function getUser(id) is called with 1 and then 2. How many cache entries exist?", options: ["Two, one per argument", "One", "None", "Three"], answer: 0, why: "Arguments and captured values are part of the cache key." },
    { id: "q-updatetag", question: "Which function gives read-your-own-writes after a mutation?", options: ["updateTag", "revalidateTag with the max profile", "cacheLife", "redirect"], answer: 0, why: "updateTag expires the entry at once so the next request waits for fresh data. It only works in Server Actions." },
    { id: "q-revalidatetag", question: "What does revalidateTag(tag, \"max\") do?", options: ["Marks it stale: old data is served now and refreshed in the background", "Deletes it and blocks until new data is ready", "Changes the tag name", "Reloads the browser"], answer: 0, why: "It uses stale-while-revalidate: fast now, fresh soon." },
    { id: "q-proxy", question: "Where does the Next.js 16 proxy file go?", options: ["proxy.ts at the project root, next to app", "app/proxy.ts", "app/api/proxy/route.ts", "next.config.ts"], answer: 0, why: "Middleware was renamed proxy. It lives at the root (or in src) and exports a proxy function." },
    { id: "q-action-post", question: "How are Server Actions invoked, and what does that mean for security?", options: ["With POST, so check the user inside every action", "With GET, so they are safe to cache", "Only from forms, so no checks are needed", "Through WebSockets, so they are private"], answer: 0, why: "Anyone can send a POST to an action, so check authentication and permission inside it." },
    { id: "q-metadata", question: "Where is generateMetadata allowed?", options: ["In a Server Component page or layout", "In a Client Component", "In a route handler", "In any hook"], answer: 0, why: "The metadata exports are only supported in Server Components." },
    { id: "q-export-no", question: "Which TWO features do NOT work with output: \"export\"?", options: ["Server Actions", "proxy.ts", "Server Components", "Client Components"], answer: [0, 1], why: "They need a running server. Server Components run at build time, and Client Components run in the browser." },
    { id: "q-static-params", question: "A [slug] page in a static export needs what?", options: ["generateStaticParams, so every slug is built", "Nothing, it works anywhere", "A route handler", "A cookie"], answer: 0, why: "Without a list of params at build time, the export cannot make the files." },
    { id: "q-loading", question: "What does loading.tsx give you?", options: ["An instant fallback while the page below streams in", "A faster database", "A cache for the page", "A way to cancel a request"], answer: 0, why: "It wraps the page in a Suspense boundary, and the layout stays on screen." },
];

export type SheetItem = { code: string; text: string };
export type SheetSection = { title: string; icon: string; items: SheetItem[] };

export const CHEAT_SHEET: SheetSection[] = [
    {
        title: "React core",
        icon: "⚛️",
        items: [
            { code: "function Card({ title }) { … }", text: "A component is a function with a Capital name. Props arrive as one object." },
            { code: "const [n, setN] = useState(0)", text: "State. Changing it renders the component and its children again." },
            { code: "setN(n => n + 1)", text: "Use the updater form when the new value depends on the old one." },
            { code: "{items.map(i => <Row key={i.id} … />)}", text: "Keys must be stable ids from the data, not indexes or random numbers." },
            { code: "useEffect(() => { … return cleanup }, [dep])", text: "Sync with the outside. The list decides when it re-runs. Return a cleanup." },
            { code: "const total = items.reduce(…)", text: "If you can compute it from props or state, do not store it." },
            { code: "const r = useRef(0); r.current++", text: "A value React does not watch. Changing it never renders." },
            { code: "memo(Heavy), useCallback(fn, [])", text: "Skip a render when props are equal. A new inline function breaks the equality." },
            { code: "<Ctx value={v}> … use(Ctx)", text: "Context passes a value deep down. Only readers render when it changes." },
        ],
    },
    {
        title: "Files and routes",
        icon: "🗂",
        items: [
            { code: "app/blog/page.tsx", text: "/blog. A folder is public only with a page or a route.ts." },
            { code: "app/blog/[slug]/page.tsx", text: "/blog/anything. params is a Promise in Next.js 16: await params." },
            { code: "[...slug]   [[...slug]]", text: "One or more parts / zero or more parts. The param is an array." },
            { code: "app/(shop)/cart/page.tsx", text: "/cart. A (group) is never in the URL. Groups can have their own layout." },
            { code: "app/dashboard/@stats/page.tsx", text: "A parallel slot. A prop of the layout. Add default.tsx as a fallback." },
            { code: "app/_components/Button.tsx", text: "A private folder: never a route." },
            { code: "layout.tsx → template → error → loading → not-found → page", text: "The order the special files wrap each other." },
            { code: "error.tsx", text: "Client Component. Catches errors below it, not the layout in its own folder." },
            { code: "loading.tsx", text: "An instant Suspense fallback for the page below." },
            { code: "route.ts   export async function GET()", text: "A route handler. Never beside a page.tsx in the same folder." },
        ],
    },
    {
        title: "Server and Client",
        icon: "🖥",
        items: [
            { code: "(no directive)", text: "A Server Component. Can read the database, secrets and cookies. Sends no JavaScript for itself." },
            { code: '"use client"', text: "Marks the boundary. The file and everything it imports go to the browser." },
            { code: "Hooks, onClick, window", text: "Need a Client Component." },
            { code: "<Modal><ServerPanel /></Modal>", text: "A Server Component can be passed into a Client Component as children." },
            { code: "<Client onSave={() => …} />", text: "Not allowed from a Server Component. Props must be serializable (strings, numbers, plain objects, Server Actions)." },
            { code: "const { id } = await params", text: "params and searchParams are Promises. searchParams makes a page dynamic." },
        ],
    },
    {
        title: "Caching and mutations",
        icon: "💾",
        items: [
            { code: "cacheComponents: true", text: 'In next.config.ts. Needed for "use cache".' },
            { code: '"use cache"; cacheLife("days"); cacheTag("posts")', text: "Cache an async function or component. Arguments are part of the key." },
            { code: "<Suspense fallback={…}>", text: "Wrap uncached or request-time work so the rest of the page can be sent." },
            { code: 'updateTag("posts")', text: "Server Action only. Expires at once: the user sees their own change." },
            { code: 'revalidateTag("posts", "max")', text: "Stale-while-revalidate: old data now, fresh data in the background." },
            { code: '"use server"', text: "Marks a Server Action. It is a POST endpoint, so check the user inside." },
        ],
    },
    {
        title: "Metadata, proxy, export",
        icon: "🚀",
        items: [
            { code: "export const metadata = { title: … }", text: "Fixed metadata. Server Components only." },
            { code: "export async function generateMetadata({ params })", text: "Computed metadata. await params first." },
            { code: "proxy.ts → export function proxy(req)", text: "Was middleware. At the project root. Use config.matcher to limit paths." },
            { code: 'output: "export"', text: "Static files only. No Server Actions, proxy, cookies, or request-based handlers. [slug] needs generateStaticParams." },
        ],
    },
];

/** In the source the right answer is first. Rotate the options so the right answer moves around. */
export const QUESTIONS: SimQuestion[] = QUIZ.map((q, i) => {
    const n = q.options.length;
    const k = i % n;
    const options = q.options.map((_, j) => q.options[(j - k + n) % n]);
    const move = (a: number) => (a + k) % n;
    return { ...q, options, answer: Array.isArray(q.answer) ? q.answer.map(move) : move(q.answer) };
});
