// The React labs: each scene builds a small component tree from the switches, plus the buttons the player can press.
import { defaultsOf, onOff, type Cfg, type Switch } from "./types";
import type { CNode, SimEvent } from "./render-sim";

export type Scene = {
    id: string;
    title: string;
    switches: Switch[];
    /** Starting position of the switches, if it is not the first option of each */
    start?: Cfg;
    build: (cfg: Cfg) => { root: CNode; events: SimEvent[] };
    /** The code the tree stands for, shown beside it */
    code: (cfg: Cfg) => string;
};

const opt = (value: string, label = value) => ({ value, label });

// ---------- 1. state changes make renders ----------
const counter: Scene = {
    id: "counter",
    title: "A counter",
    switches: [],
    build: () => ({
        root: {
            id: "App",
            state: { count: 0 },
            children: [{ id: "Header" }, { id: "Counter", props: { count: { from: "App.count" } } }, { id: "Footer" }],
        },
        events: [{ id: "inc", label: "➕ Add 1", key: "App.count", op: "inc" }],
    }),
    code: () => `function App() {
  const [count, setCount] = useState(0);
  return (
    <>
      <Header />
      <Counter count={count} />
      <Footer />
    </>
  );
}`,
};

// ---------- 2. keep state close to where it is used ----------
const colocate: Scene = {
    id: "colocate",
    title: "A clock on a busy page",
    switches: [{ id: "where", label: "Where does the time state live?", options: [opt("app", "in App"), opt("clock", "inside Clock")] }],
    build: (cfg): { root: CNode; events: SimEvent[] } => {
        const inApp = cfg.where === "app";
        return {
            root: {
                id: "App",
                state: inApp ? { time: 0 } : undefined,
                children: [{ id: "Article" }, { id: "Sidebar", children: [{ id: "Links" }] }, { id: "Clock", state: inApp ? undefined : { time: 0 }, props: inApp ? { time: { from: "App.time" } } : undefined }],
            },
            events: [{ id: "tick", label: "⏱ One second passes", key: inApp ? "App.time" : "Clock.time", op: "inc" }],
        };
    },
    code: (cfg) =>
        cfg.where === "app"
            ? `function App() {
  const [time, setTime] = useState(0);   // every tick re-renders App
  return (<>
    <Article /> <Sidebar />
    <Clock time={time} />
  </>);
}`
            : `function App() {
  return (<>
    <Article /> <Sidebar />
    <Clock />
  </>);
}
function Clock() {
  const [time, setTime] = useState(0);   // only Clock re-renders
  return <p>{time}</p>;
}`,
};

// ---------- 3. memo ----------
const memoCode = (cfg: Cfg, withFn: boolean) => {
    const heavy = cfg.memo === "on" ? "const Heavy = memo(function Heavy(" : "function Heavy(";
    const close = cfg.memo === "on" ? "});" : "}";
    const save = !withFn ? "" : cfg.callback === "on" ? "\n  const save = useCallback(() => {…}, []);" : "\n  const save = () => {…};   // new function every render";
    return `${heavy}{ title${withFn ? ", onSave" : ""} }) { … ${close}

function App() {
  const [count, setCount] = useState(0);${save}
  return (<>
    <Counter count={count} />
    <Heavy title="Report"${withFn ? " onSave={save}" : ""} />
  </>);
}`;
};
const memoTree = (cfg: Cfg, withFn: boolean): { root: CNode; events: SimEvent[] } => ({
    root: {
        id: "App",
        state: { count: 0 },
        children: [
            { id: "Counter", props: { count: { from: "App.count" } } },
            { id: "Heavy", memo: cfg.memo === "on", props: { title: { lit: "Report" }, ...(withFn ? { onSave: { fn: true as const, stable: cfg.callback === "on" } } : {}) }, children: [{ id: "Chart" }] },
        ],
    },
    events: [{ id: "inc", label: "➕ Add 1", key: "App.count", op: "inc" }],
});
const memo1: Scene = { id: "memo1", title: "A heavy component", switches: [onOff("memo", "Wrap Heavy in memo")], build: (c) => memoTree(c, false), code: (c) => memoCode(c, false) };
const memo2: Scene = {
    id: "memo2",
    title: "memo and a function prop",
    switches: [onOff("memo", "Wrap Heavy in memo"), { id: "callback", label: "The onSave function", options: [opt("off", "new on every render"), opt("on", "useCallback")] }],
    start: { memo: "on", callback: "off" },
    build: (c) => memoTree(c, true),
    code: (c) => memoCode(c, true),
};

// ---------- 4. effects ----------
const effectdeps: Scene = {
    id: "effectdeps",
    title: "Load a user",
    switches: [{ id: "deps", label: "The dependency list of the effect", options: [opt("every", "none (no array)"), opt("mount", "[] (empty)"), opt("user", "[userId]")] }],
    build: (cfg) => ({
        root: {
            id: "Profile",
            state: { userId: 1, likes: 0 },
            effects: [{ id: "load", deps: cfg.deps === "every" ? "every" : cfg.deps === "mount" ? "mount" : ["Profile.userId"] }],
        },
        events: [
            { id: "like", label: "👍 Like (changes likes)", key: "Profile.likes", op: "inc" },
            { id: "next", label: "👤 Next user (changes userId)", key: "Profile.userId", op: "inc" },
        ],
    }),
    code: (cfg) => `function Profile() {
  const [userId, setUserId] = useState(1);
  const [likes, setLikes] = useState(0);
  useEffect(() => {
    loadUser(userId);
  }${cfg.deps === "every" ? "" : cfg.deps === "mount" ? ", []" : ", [userId]"});
  …
}`,
};

const effectloop: Scene = {
    id: "effectloop",
    title: "An effect that sets state",
    switches: [{ id: "deps", label: "The dependency list of the effect", options: [opt("every", "none (no array)"), opt("count", "[count]"), opt("mount", "[] (empty)")] }],
    build: (cfg) => ({
        root: {
            id: "Counter",
            state: { count: 0 },
            effects: [{ id: "bump", deps: cfg.deps === "every" ? "every" : cfg.deps === "mount" ? "mount" : ["Counter.count"], sets: { key: "Counter.count", op: "inc" } }],
        },
        events: [],
    }),
    code: (cfg) => `function Counter() {
  const [count, setCount] = useState(0);
  useEffect(() => {
    setCount(count + 1);
  }${cfg.deps === "every" ? "" : cfg.deps === "mount" ? ", []" : ", [count]"});
  return <p>{count}</p>;
}`,
};

const cleanup: Scene = {
    id: "cleanup",
    title: "A chat connection",
    switches: [{ id: "cleanup", label: "Does the effect return a cleanup?", options: [opt("off", "no"), opt("on", "yes: disconnect")] }],
    build: (cfg) => ({
        root: {
            id: "App",
            state: { open: true, room: 1 },
            children: [{ id: "Chat", showIf: "App.open", props: { room: { from: "App.room" } }, effects: [{ id: "connect", deps: ["prop:room"], subscribes: true, cleanup: cfg.cleanup === "on" }] }],
        },
        events: [
            { id: "room", label: "🚪 Change room", key: "App.room", op: "inc" },
            { id: "close", label: "✖ Close the chat", key: "App.open", op: "toggle" },
        ],
    }),
    code: (cfg) => `function Chat({ room }) {
  useEffect(() => {
    const conn = connect(room);
    conn.open();${cfg.cleanup === "on" ? "\n    return () => conn.close();   // cleanup" : ""}
  }, [room]);
  …
}`,
};

// ---------- 5. lifting state up ----------
const lift: Scene = {
    id: "lift",
    title: "Two siblings, one number",
    switches: [{ id: "where", label: "Where does count live?", options: [opt("child", "inside Plus"), opt("parent", "in the parent (Page)")] }],
    build: (cfg): { root: CNode; events: SimEvent[] } => {
        const up = cfg.where === "parent";
        return {
            root: {
                id: "Page",
                state: up ? { count: 0 } : undefined,
                children: [
                    { id: "Plus", state: up ? undefined : { count: 0 }, props: up ? { count: { from: "Page.count" }, onAdd: { fn: true, stable: true } } : undefined },
                    { id: "Badge", props: up ? { count: { from: "Page.count" } } : { count: { lit: "?" } } },
                ],
            },
            events: [{ id: "plus", label: "➕ Press the button in Plus", key: up ? "Page.count" : "Plus.count", op: "inc" }],
        };
    },
    code: (cfg) =>
        cfg.where === "parent"
            ? `function Page() {
  const [count, setCount] = useState(0);
  return (<>
    <Plus count={count} onAdd={() => setCount(c => c + 1)} />
    <Badge count={count} />
  </>);
}`
            : `function Plus() {
  const [count, setCount] = useState(0);   // Badge cannot see this
  …
}
function Page() {
  return (<><Plus /><Badge count="?" /></>);
}`,
};

// ---------- 6. refs ----------
const refs: Scene = {
    id: "refs",
    title: "Count clicks quietly",
    switches: [{ id: "store", label: "Where is the click count kept?", options: [opt("state", "useState"), opt("ref", "useRef")] }],
    build: (cfg): { root: CNode; events: SimEvent[] } => {
        const ref = cfg.store === "ref";
        return {
            root: { id: "Page", children: [{ id: "Tracker", state: ref ? undefined : { clicks: 0 }, refs: ref ? { clicks: 0 } : undefined }, { id: "Chart" }] },
            events: [{ id: "click", label: "🖱 A click happens", key: "Tracker.clicks", op: "inc", ref }],
        };
    },
    code: (cfg) => `function Tracker() {
  ${cfg.store === "ref" ? "const clicks = useRef(0);\n  function onClick() { clicks.current += 1; }   // no render" : "const [clicks, setClicks] = useState(0);\n  function onClick() { setClicks(clicks + 1); }   // renders"}
  …
}`,
};

// ---------- 7. context ----------
const context: Scene = {
    id: "context",
    title: "Pass the theme down",
    switches: [{ id: "share", label: "How does Button get the theme?", options: [opt("props", "props, level by level"), opt("context", "context")] }],
    build: (cfg): { root: CNode; events: SimEvent[] } => {
        const ctx = cfg.share === "context";
        const theme = { from: "App.dark" };
        return {
            root: {
                id: "App",
                state: { dark: false },
                provides: ctx ? "App.dark" : undefined,
                children: [
                    {
                        id: "Layout",
                        memo: true,
                        props: ctx ? { title: { lit: "Shop" } } : { theme },
                        children: [{ id: "Toolbar", memo: true, props: ctx ? { size: { lit: "m" } } : { theme }, children: [{ id: "Button", consumes: ctx ? "App.dark" : undefined, props: ctx ? undefined : { theme } }] }],
                    },
                ],
            },
            events: [{ id: "theme", label: "🌙 Switch theme", key: "App.dark", op: "toggle" }],
        };
    },
    code: (cfg) =>
        cfg.share === "context"
            ? `const ThemeContext = createContext(false);
function App() {
  const [dark, setDark] = useState(false);
  return (
    <ThemeContext value={dark}>
      <Layout />            {/* memo: no props change */}
    </ThemeContext>
  );
}
function Button() {
  const dark = use(ThemeContext);   // reads it directly
  …
}`
            : `function App() {
  const [dark, setDark] = useState(false);
  return <Layout theme={dark} />;      // memo
}
function Layout({ theme }) {
  return <Toolbar theme={theme} />;    // memo
}
function Toolbar({ theme }) {
  return <Button theme={theme} />;
}`,
};

export const SCENES: Scene[] = [counter, colocate, memo1, memo2, effectdeps, effectloop, cleanup, lift, refs, context];
export const sceneById = (id: string): Scene => {
    const s = SCENES.find((x) => x.id === id);
    if (!s) throw new Error(`no scene ${id}`);
    return s;
};
export const sceneDefaults = (s: Scene): Cfg => defaultsOf(s.switches, s.start);
