/**
 * AWS and Kubernetes diagrams for teaching: regions, VPCs, availability zones, EKS clusters,
 * nodes, pods, containers and services, with animations for scheduling pods, scaling,
 * failures and requests flowing through.
 *
 *     import * as cloud from "./plugins/cloud.js";
 *
 *     defscene("eks",
 *       play(create("cluster", cloud.frame("cluster", { size: [8, 4], label: "EKS cluster" }))),
 *       play(create("n1", cloud.frame("node", { at: [-2, 0], size: [3.4, 2.4], label: "node-1" }))),
 *       play(fadeIn("p1", cloud.component("pod", { label: "web", at: [0, 3] }))),
 *       play(cloud.schedule("p1", "n1")));
 *
 * The shapes are drawn by clanim in AWS-like colours (not AWS's official icons).
 * Frames: region, vpc, az, subnet, cluster, node, namespace.
 * Components: pod, container, lb, db, s3, user, ec2, lambda, registry, service.
 */
import * as m from "../clanim/index.js";
import * as g from "../clanim/geom.js";
                                                         
import { mod } from "../clanim/util.js";

                                

export const colors                         = {
  region: "#8C9BB5", vpc: "#7AA116", az: "#5A8EB5", subnet: "#3F8624", cluster: "#ED7100",
  node: "#ED7100", namespace: "#326CE5", pod: "#326CE5", container: "#1D63ED", lb: "#8C4FFF",
  db: "#C925D1", s3: "#7AA116", user: "#D7DBE0", ec2: "#ED7100", lambda: "#ED7100",
  registry: "#1D63ED", service: "#326CE5",
};

function rounded(w        , h        , r0        )             {
  const r = Math.min(r0, w / 2, h / 2), hw = w / 2, hh = h / 2;
  const corner = (cx        , cy        , a0        ) =>
    Array.from({ length: 7 }, (_, i) => {
      const a = a0 + (Math.PI / 2) * (i / 6);
      return [cx + r * Math.cos(a), cy + r * Math.sin(a)];
    });
  return [
    ...corner(hw - r, hh - r, 0), ...corner(r - hw, hh - r, Math.PI / 2),
    ...corner(r - hw, r - hh, Math.PI), ...corner(hw - r, r - hh, 1.5 * Math.PI),
  ];
}

function dashedRect(w        , h        , color        )          {
  const hw = w / 2, hh = h / 2;
  const c = [[-hw, hh], [hw, hh], [hw, -hh], [-hw, -hh]];
  return m.group(c.map((a, i) => m.dashedLine(a, c[(i + 1) % 4], { color, strokeWidth: 2, dash: 0.18, gap: 0.12 })));
}

/**
 * A container box with a label in its top-left corner: region, vpc, az, subnet, cluster, node,
 * namespace. Options: at [x, y], size [w, h], label.
 */
export function frame(kind        , { at = [0, 0], size = [6, 4], label }       = {})          {
  const [w, h] = size;
  const c = colors[kind];
  const dashed = ["region", "az", "namespace"].includes(kind);
  const border = dashed
    ? dashedRect(w, h, c)
    : m.polygon(rounded(w, h, 0.15), { color: c, fill: c, fillOpacity: 0.07, strokeWidth: 3 });
  const badge = m.rectangle({ width: 0.32, height: 0.32, at: [w / -2 + 0.3, h / 2 - 0.3], color: c, fillOpacity: 1, strokeWidth: 0 });
  const shown         = label ?? kind;
  const text = m.text(shown, { fontSize: 24, color: c, z: 1, at: [w / -2 + 0.6 + 0.0075 * 24 * shown.length, h / 2 - 0.3] });
  return { ...m.group([border, badge, text], { at }), cloud: { kind, size } };
}

/** A small symbol inside a component, drawn with basic shapes. */
function glyph(kind        )          {
  const w = { color: "white", strokeWidth: 2 };
  switch (kind) {
    case "pod": return m.regularPolygon(7, { radius: 0.22, color: "white", fillOpacity: 0.15, strokeWidth: 2 });
    case "container": return m.group([
      m.rectangle({ width: 0.45, height: 0.3, ...w }),
      m.line([-0.075, -0.15], [-0.075, 0.15], { color: "white", strokeWidth: 1.5 }),
      m.line([0.075, -0.15], [0.075, 0.15], { color: "white", strokeWidth: 1.5 })]);
    case "lb": return m.group([
      m.circle({ radius: 0.22, ...w }), m.line([-0.22, 0], [0.22, 0], w), m.line([0, -0.22], [0, 0.22], w)]);
    case "db": return m.group([
      m.ellipse({ width: 0.44, height: 0.14, at: [0, 0.16], ...w }),
      m.line([-0.22, 0.16], [-0.22, -0.16], w), m.line([0.22, 0.16], [0.22, -0.16], w),
      m.ellipse({ width: 0.44, height: 0.14, at: [0, -0.16], ...w })]);
    case "s3": return m.polygon([[-0.22, 0.18], [0.22, 0.18], [0.16, -0.2], [-0.16, -0.2]], w);
    case "user": return m.group([
      m.circle({ radius: 0.11, at: [0, 0.12], ...w }),
      m.path([[-0.22, -0.22], [-0.14, -0.04], [0.14, -0.04], [0.22, -0.22]], w)]);
    case "lambda": return m.path([[-0.18, 0.22], [-0.08, 0.22], [0.2, -0.22], [0.06, -0.22], [-0.02, -0.02], [-0.18, -0.22]], w);
    default: return m.rectangle({ width: 0.4, height: 0.3, ...w });
  }
}

/**
 * A component card: pod, container, lb, db, s3, user, ec2, lambda, registry, service.
 * Options: at [x, y], label, size [w, h] (default 1.1 x 0.75).
 */
export function component(kind        , { at = [0, 0], label, size = [1.1, 0.75] }       = {})          {
  const [w, h] = size;
  const c = colors[kind];
  return {
    ...m.group([
      m.polygon(rounded(w, h, 0.12), { color: c, fill: c, fillOpacity: 0.85, strokeWidth: 2 }),
      { ...glyph(kind), pos: [0, 0.08, 0] },
      m.text(label ?? kind, { fontSize: 17, color: "white", at: [0, h / -2 - -0.14], z: 1 }),
    ], { at }),
    cloud: { kind },
  };
}

// --- animations ----------------------------------------------------------------------
/** Where the k-th pod sits inside a node frame. */
function slotPos(node         , k        )           {
  const [w, h] = node.cloud.size;
  const [nx, ny] = node.pos;
  const cols = Math.max(1, Math.floor((w - 0.3) / 1.25));
  const col = mod(k, cols), row = Math.trunc(k / cols);
  return [nx + w / -2 + 0.2 + 0.6 + col * 1.25, (ny + h / 2) - 0.95 - row * 0.95];
}

const podsOn = (s       , nodeId        )         =>
  Object.values(s.mobs).filter(mb => mb.cloud?.node === nodeId).length;

/** Move a pod (or container) into the next free slot of a node. */
export function schedule(podId        , nodeId        ) {
  return m.animation((s, a) => {
    const pod = s.mobs[podId], node = s.mobs[nodeId];
    if (!(pod && node)) return s;
    const same = nodeId === pod.cloud?.node;
    const k = same ? pod.cloud.slot : podsOn(s, nodeId);
    const to = slotPos(node, k);
    // the slot is reserved as soon as the move starts, so another pod scheduled in the same
    // play takes the next one
    return {
      ...s,
      mobs: {
        ...s.mobs,
        [podId]: { ...pod, pos: g.v3(g.lerpVec(pod.pos.slice(0, 2), to, a)), cloud: { ...pod.cloud, node: nodeId, slot: k } },
      },
    };
  });
}

/** Mark a component as failed: it turns red and gets a cross. */
export function fail(id        ) {
  return m.animation((s, a) => {
    const mb = s.mobs[id];
    if (!mb) return s;
    const [[x0, y0], [x1, y1]] = m.bbox(mb);
    const xid = `${id}/failed`;
    const red = m.rgb("red");
    const c0 = mb.children [0];
    const children = mb.children .slice();
    children[0] = { ...c0, strokeColor: g.lerpVec(c0.strokeColor , red, a), fillColor: g.lerpVec(c0.fillColor , red, 0.5 * a) };
    return {
      ...s,
      mobs: {
        ...s.mobs,
        [id]: { ...mb, children },
        [xid]: {
          ...m.group([m.line([x0, y0], [x1, y1], { color: "red", strokeWidth: 6 }), m.line([x0, y1], [x1, y0], { color: "red", strokeWidth: 6 })], { z: 20 }),
          opacity: a,
        },
      },
    };
  });
}

/** Steps that keep an arrow between two components (it follows them when they move). */
export function link(id        , from        , to        , { color = "grey" }       = {})        {
  return [m.always(id, (s, _) => {
    const a = s.mobs[from], b = s.mobs[to];
    if (!(a && b)) return undefined;
    const ca = m.center(a), cb = m.center(b);
    const d = [cb[0] - ca[0], cb[1] - ca[1]];
    const l = Math.max(1e-6, Math.hypot(d[0], d[1]));
    const u = d.map(x => x / l);
    const ra = 0.1 + Math.min(m.width(a), m.height(a)) / 2, rb = 0.1 + Math.min(m.width(b), m.height(b)) / 2;
    return m.arrow([ca[0] + ra * u[0], ca[1] + ra * u[1]], [cb[0] - rb * u[0], cb[1] - rb * u[1]],
      { color, strokeWidth: 3, tip: 0.2, z: -1 });
  })];
}

/**
 * A request travelling through components, in order: request(["user", "lb", "p1"]).
 * Each component pulses as the request reaches it.
 */
export function request(ids          , { color = "yellow" }       = {}) {
  const tid = `clanim.cloud/req-${ids.join("|")}`;
  return m.animation((s, a) => {
    const pts = ids.filter(i => s.mobs[i]).map(i => m.center(s.mobs[i]));
    const n = pts.length - 1;
    const mobs = { ...s.mobs };
    if (n < 1 || a >= 1) { delete mobs[tid]; return { ...s, mobs }; }
    const f = a * n, k = Math.min(n - 1, Math.floor(f));
    const p = g.lerpVec(pts[k], pts[k + 1], f - k);
    const near = ids[Math.round(f)];
    mobs[tid] = m.dot({ radius: 0.12, color, at: p, z: 30 });
    if (mobs[near]) {
      mobs[near] = { ...mobs[near], scale: mobs[near].scale * (1 + 0.08 * Math.max(0, 1 - 4 * Math.abs(f - Math.round(f)))) };
    }
    return { ...s, mobs };
  }, { rate: "linear" });
}

/**
 * A terminal panel showing commands (use `write` to type them):
 * write("term", cloud.terminal(["kubectl apply -f web.yaml"], { at: [0, -3] })).
 */
export function terminal(lines          , { at = [0, 0], fontSize = 22 }       = {})          {
  return m.code(lines.map(l => `$ ${l}`).join("\n"), { language: "shell", fontSize, at });
}

m.registerPlugin("clanim.plugin.cloud", { frame, component, schedule, fail, link, request, terminal, colors });
