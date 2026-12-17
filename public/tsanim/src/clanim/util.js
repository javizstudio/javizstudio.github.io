/** Small helpers the Clojure version got from clojure.core. */

/** An error with data, like ex-info. `data.line` is a script line number. */
export class ClanimError extends Error {
  data                     ;
  constructor(message        , data                      = {}) {
    super(message);
    this.name = "ClanimError";
    this.data = data;
  }
}

export const exInfo = (message        , data                      = {}) => new ClanimError(message, data);
export const exData = (e         )                      => (e instanceof ClanimError ? e.data : (e       )?.data ?? {});
export const exMessage = (e         )         => (e instanceof Error ? e.message : String(e));

export function fail(message        , data                      = {})        {
  throw new ClanimError(message, data);
}

export const isMap = (x         )                           =>
  x !== null && typeof x === "object" && !Array.isArray(x) && !(x instanceof Set) && !(x instanceof Map);

export const range = (a        , b         , step = 1)           => {
  const [lo, hi] = b === undefined ? [0, a] : [a, b];
  const out           = [];
  if (step > 0) for (let i = lo; i < hi; i += step) out.push(i);
  else for (let i = lo; i > hi; i += step) out.push(i);
  return out;
};

export const last =    (xs              )    => xs[xs.length - 1];
export const sum = (xs                   ) => xs.reduce((a, b) => a + b, 0);

/** Like tree-seq + filter map?: flatten nested arrays, keep objects, drop null/false. */
export function flattenMaps         (xs         )      {
  const out      = [];
  const walk = (x         ) => {
    if (Array.isArray(x)) x.forEach(walk);
    else if (isMap(x)) out.push(x     );
  };
  walk(xs);
  return out;
}

/** Deep value equality for plain data (Clojure's =). Functions compare by identity. */
export function equal(a     , b     )          {
  if (a === b) return true;
  if (typeof a === "number" && typeof b === "number") return a === b || (Number.isNaN(a) && Number.isNaN(b));
  if (typeof a !== "object" || typeof b !== "object" || a === null || b === null) return false;
  if (Array.isArray(a)) {
    if (!Array.isArray(b) || a.length !== b.length) return false;
    for (let i = 0; i < a.length; i++) if (!equal(a[i], b[i])) return false;
    return true;
  }
  if (Array.isArray(b)) return false;
  if (a instanceof Set) return b instanceof Set && a.size === b.size && [...a].every(x => [...b].some(y => equal(x, y)));
  const ka = Object.keys(a).filter(k => a[k] !== undefined), kb = Object.keys(b).filter(k => b[k] !== undefined);
  if (ka.length !== kb.length) return false;
  for (const k of ka) if (!equal(a[k], b[k])) return false;
  return true;
}

/** A stable string key for plain data (cache keys for value-equal specs). Functions get an id. */
const fnIds = new WeakMap                  ();
let nextFnId = 1;
export function keyOf(x     )         {
  return JSON.stringify(x, (_k, v) => {
    if (typeof v === "function") {
      if (!fnIds.has(v)) fnIds.set(v, nextFnId++);
      return `#fn${fnIds.get(v)}`;
    }
    if (v instanceof Set) return { "#set": [...v].map(keyOf).sort() };
    if (isMap(v)) return Object.fromEntries(Object.keys(v).sort().filter(k => v[k] !== undefined).map(k => [k, v[k]]));
    return v;
  });
}

// --- immutable updates on plain objects --------------------------------------------------
export function assoc                               (m   , k        , v     )    {
  return { ...m, [k]: v };
}

export function dissoc                               (m   , ...ks          )    {
  const out      = { ...m };
  for (const k of ks) delete out[k];
  return out;
}

export function getIn(m     , path                     , dflt      )      {
  let x = m;
  for (const k of path) {
    if (x === null || x === undefined) return dflt;
    x = x[k];
  }
  return x === undefined ? dflt : x;
}

/** assoc-in: arrays stay arrays when the key is a number. */
export function assocIn(m     , path                     , v     )      {
  if (path.length === 0) return v;
  const [k, ...rest] = path;
  const base = m ?? (typeof k === "number" ? [] : {});
  const child = assocIn(base[k], rest, v);
  if (Array.isArray(base)) {
    const out = base.slice();
    out[k          ] = child;
    return out;
  }
  return { ...base, [k]: child };
}

export function updateIn(m     , path                     , f                 )      {
  return assocIn(m, path, f(getIn(m, path)));
}

export function selectKeys                               (m   , ks          )             {
  const out      = {};
  for (const k of ks) if (m && m[k] !== undefined) out[k] = m[k];
  return out;
}

/** merge that ignores undefined values on the right (Clojure maps have no undefined). */
export function merge                               (...ms                                            )    {
  const out      = {};
  for (const m of ms) if (m) for (const k of Object.keys(m)) if (m[k] !== undefined) out[k] = m[k];
  return out;
}

/** min-key / max-key: the first element with the smallest key. */
export function minBy   (xs              , f                  )    {
  let best = xs[0], bv = f(best);
  for (let i = 1; i < xs.length; i++) {
    const v = f(xs[i]);
    if (v <= bv) { best = xs[i]; bv = v; }       // Clojure's min-key keeps the last of equals
  }
  return best;
}

export function maxBy   (xs              , f                  )    {
  let best = xs[0], bv = f(best);
  for (let i = 1; i < xs.length; i++) {
    const v = f(xs[i]);
    if (v >= bv) { best = xs[i]; bv = v; }
  }
  return best;
}

/** Clojure's mod: the result has the sign of the divisor. */
export const mod = (a        , n        ) => ((a % n) + n) % n;

/** A mutable cell (Clojure's atom), for the few places that keep state. */
export class Atom    {
          watchers = new Map                                  ();
          value   ;
  constructor(value   ) { this.value = value; }
  deref()    { return this.value; }
  reset(v   )    {
    const old = this.value;
    this.value = v;
    this.watchers.forEach(w => w(old, v));
    return v;
  }
  swap(f             )    { return this.reset(f(this.value)); }
  watch(key        , f                          ) { this.watchers.set(key, f); }
  unwatch(key        ) { this.watchers.delete(key); }
}
export const atom =    (v   ) => new Atom(v);
