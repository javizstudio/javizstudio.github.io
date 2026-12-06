/**
 * Maps from GeoJSON for clanim.
 *
 *     import * as geo from "./plugins/geo.js";
 *
 *     const world = geo.parse(await (await fetch("data/world.geojson")).text());
 *     // or: geo.parse(JSON.parse(fs.readFileSync(...))), or a JS object literal
 *
 *     defscene("map",
 *       geo.show("m", world, { nameKey: "name", fillOpacity: 0.6 }),
 *       play(geo.highlight("m", "France", "yellow")));
 *
 * Every feature becomes a mobject with id featureId("m", name), so all normal animations work
 * on it. Polygons and MultiPolygons (with holes) become filled shapes, LineStrings paths,
 * Points dots. The map is fitted into `width` x `height` (default 12 x 7) around `at`, with
 * projection "equirectangular" (default) or "mercator".
 *
 * Data: the plugin has no data of its own. The Clojure version took GeoJSON text from
 * `shadow.resource/inline` at compile time (or a string literal, as the demo does); here you pass
 * the text or an already parsed object to `parse`, loaded however suits (fetch, readFileSync,
 * an inline literal).
 */
import * as m from "../clanim/index.js";
                                                  

                                
                                                
                                                                                     

/** GeoJSON text (or an object) -> the GeoJSON object. */
export function parse(json               )      {
  return typeof json === "string" ? JSON.parse(json) : json;
}

function features(data     )            {
  switch (data.type) {
    case "FeatureCollection": return data.features;
    case "Feature": return [data];
    default: return [{ type: "Feature", properties: {}, geometry: data }];
  }
}

function rings({ type, coordinates }      )                    {
  switch (type) {
    case "Polygon": return [coordinates];
    case "MultiPolygon": return coordinates;
    default: return undefined;
  }
}

function allPoints(geom      )             {
  const { type, coordinates } = geom;
  switch (type) {
    case "Polygon": case "MultiPolygon": return rings(geom) .flatMap((r              ) => r.flat());
    case "LineString": return coordinates;
    case "MultiLineString": return coordinates.flat();
    case "Point": return [coordinates];
    case "MultiPoint": return coordinates;
    default: return [];
  }
}

function mercatorY(lat        )         {
  const l = (Math.PI / 180) * Math.max(-85, Math.min(85, lat));
  return (180 / Math.PI) * Math.log(Math.tan(Math.PI / 4 + l / 2));
}

/**
 * A function [lon, lat] -> scene [x, y] that fits `data` into the box.
 * Options: width 12, height 7, at [0, 0], projection "equirectangular" | "mercator",
 * bounds (a list of [lon, lat] to fit instead of the data).
 */
export function projection(
  data     ,
  { width = 12, height = 7, at = [0, 0], projection: kind = "equirectangular", bounds }       = {},
)                                         {
  const pj = kind === "mercator" ? ([lon, lat]          ) => [lon, mercatorY(lat)] : ([lon, lat]          ) => [lon, lat];
  const pts = (bounds ?? features(data).flatMap(f => allPoints(f.geometry))).map(pj);
  let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
  for (const [x, y] of pts) {
    if (x < x0) x0 = x;
    if (x > x1) x1 = x;
    if (y < y0) y0 = y;
    if (y > y1) y1 = y;
  }
  const k = Math.min(width / Math.max(1e-9, x1 - x0), height / Math.max(1e-9, y1 - y0));
  const [cx, cy] = [(x0 + x1) / 2, (y0 + y1) / 2];
  const [ax, ay] = at;
  return (lonlat          ) => {
    const [x, y] = pj(lonlat);
    return [ax + k * (x - cx), ay + k * (y - cy)];
  };
}

/** Id of the feature called `name` (or numbered `i`) on map `id`: "m/Norland". */
export function featureId(id        , name                 )         {
  return `${id}/${String(name).replace(/[^\w-]+/g, "_")}`;
}

/** A colour scale: scale([lo, hi], ["blue", "red"])(v) -> a colour between them. */
export function scale([lo, hi]          , [c0, c1]       )                          {
  const a = m.rgb(c0), b = m.rgb(c1);
  return (v        ) => {
    const t = Math.max(0, Math.min(1, (v - lo) / Math.max(1e-9, hi - lo)));
    return a.map((x, i) => (1 - t) * x + t * b[i]);
  };
}

function featureMob({ geometry, properties }         , proj                           , opts      )                      {
  const { color, strokeWidth, fillOpacity, detail, style } = opts;
  const st       = { color, strokeWidth, fillOpacity, ...(style ? style(properties) : undefined) };
  const poly = ([outer, ...holes]              )          => ({
    ...m.polygon(outer.slice(0, -1).map(proj), { ...st, detail }),
    holes: holes.map(h => h.slice(0, -1).map(p => [...proj(p), 0]))       ,
  });
  switch (geometry.type) {
    case "Polygon": case "MultiPolygon": {
      const ps = rings(geometry) .map(poly);
      return ps.length === 1 ? ps[0] : m.group(ps);
    }
    case "LineString": return m.path(geometry.coordinates.map(proj), { ...st, fillOpacity: 0 });
    case "MultiLineString":
      return m.group(geometry.coordinates.map((l            ) => m.path(l.map(proj), { ...st, fillOpacity: 0 })));
    case "Point": return m.dot({ at: proj(geometry.coordinates), color: st.color, radius: 0.08 });
    case "MultiPoint":
      return m.group(geometry.coordinates.map((p          ) => m.dot({ at: proj(p), color: st.color, radius: 0.08 })));
    default: return undefined;
  }
}

/**
 * Steps that add every feature of GeoJSON `data` as its own mobject.
 * Options: nameKey (property used for ids, default "name"), color "teal", strokeWidth 1.5,
 * fillOpacity 0.5, style (properties => opts) for per-feature colours, labels true (names
 * at their centres), detail 128 (points per outline), plus width, height, at, projection.
 */
export function show(id        , data     , opts0       = {})        {
  const { nameKey = "name", labels } = opts0;
  const opts = { color: "teal", strokeWidth: 1.5, fillOpacity: 0.5, detail: 128, ...opts0 };
  const proj = projection(data, opts);
  const out        = [];
  features(data).forEach((f, i) => {
    const nm = f.properties?.[nameKey] ?? i;
    const mb = featureMob(f, proj, opts);
    if (!mb) return;
    const c = m.center(mb);
    out.push([
      m.add(featureId(id, nm), mb),
      labels
        ? m.add(featureId(id, `${nm}-label`), m.text(String(nm), {
            fontSize: 20, z: 5,
            at: f.geometry.type === "Point" ? [c[0] + 0, c[1] + -0.3] : c,   // points: label below the dot
          }))
        : undefined,
    ]);
  });
  return out;
}

/** Recolour the feature called `name`. */
export function highlight(id        , name                 , color      = "yellow") {
  return m.setColor(featureId(id, name), color);
}

m.registerPlugin("clanim.plugin.geo", { parse, projection, featureId, scale, show, highlight });
