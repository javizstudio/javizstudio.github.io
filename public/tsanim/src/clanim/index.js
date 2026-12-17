/**
 * clanim: Manim-style math animation for TypeScript, in 2D and 3D.
 *
 *     import { defscene, play, create, circle, transform, square, rotate, shift, tau } from "clanim";
 *
 *     defscene("hello",
 *       play(create("c", circle({ color: "blue", fillOpacity: 0.5 }))),
 *       play(transform("c", square())),
 *       play(rotate("c", tau / 4), shift("c", [2, 0])));
 *
 * Scenes register themselves; pick one in the control bar or with show("hello").
 * Generated from the defapi list of src/clanim/core.cljs: every Clojure name, camelCased
 * (remove-mob -> removeMob, use-format! -> useFormat, export! -> exportVideo).
 */
import * as geom_ from "./geom.js";
import * as color_ from "./color.js";
import * as rate_ from "./rate.js";
import * as shapes_ from "./shapes.js";
import * as tex_ from "./tex.js";
import * as annotate_ from "./annotate.js";
import * as boolean_ from "./boolean.js";
import * as zoom_ from "./zoom.js";
import * as views_ from "./views.js";
import * as layout_ from "./layout.js";
import * as solids_ from "./solids.js";
import * as anim_ from "./anim.js";
import * as fx_ from "./fx.js";
import * as voice_ from "./voice.js";
import * as video_ from "./video.js";
import * as charts_ from "./charts.js";
import * as brand_ from "./brand.js";
import * as player_ from "./player.js";
import * as script_ from "./script.js";
import * as layout2_ from "./layout.js";
import * as shapes2_ from "./shapes.js";
                                                        


// --- geom ----------------------------------------------------------------------------
export const pi = geom_.pi;
export const tau = geom_.tau;
export const deg = geom_.deg;
export const lerp = geom_.lerp;

// --- color ---------------------------------------------------------------------------
export const palette = color_.palette;
export const rgb = color_.toRgb;

// --- rate ----------------------------------------------------------------------------
export const rates = rate_.byName;

// --- shapes --------------------------------------------------------------------------
export const circle = shapes_.circle;
export const square = shapes_.square;
export const rectangle = shapes_.rectangle;
export const triangle = shapes_.triangle;
export const regularPolygon = shapes_.regularPolygon;
export const polygon = shapes_.polygon;
export const ellipse = shapes_.ellipse;
export const star = shapes_.star;
export const heart = shapes_.heart;
export const dot = shapes_.dot;
export const line = shapes_.line;
export const dashedLine = shapes_.dashedLine;
export const path = shapes_.path;
export const graph = shapes_.graph;
export const parametricCurve = shapes_.parametricCurve;
export const arc = shapes_.arc;
export const axes = shapes_.axes;
export const plotOn = shapes_.plotOn;
export const c2p = shapes_.c2p;
export const text = shapes_.text;
export const code = shapes_.code;
export const group = shapes_.group;

// --- tex -----------------------------------------------------------------------------
export const texText = tex_.texText;
export const tex = tex_.tex;

// --- annotate ------------------------------------------------------------------------
export const arrow = annotate_.arrow;
export const doubleArrow = annotate_.doubleArrow;
export const vectorArrow = annotate_.vectorArrow;
export const numberPlane = annotate_.numberPlane;
export const surroundingRect = annotate_.surroundingRect;
export const brace = annotate_.brace;
export const braceBetween = annotate_.braceBetween;
export const braceLabel = annotate_.braceLabel;
export const axisLabels = annotate_.axisLabels;
export const verticalLine = annotate_.verticalLine;
export const riemannRects = annotate_.riemannRects;
export const area = annotate_.area;

// --- boolean -------------------------------------------------------------------------
export const union = boolean_.union;
export const intersection = boolean_.intersection;
export const difference = boolean_.difference;
export const exclusion = boolean_.exclusion;

// --- zoom ----------------------------------------------------------------------------
export const zoomedView = zoom_.zoomedView;
export const popOutFrom = zoom_.popOutFrom;

// --- views ---------------------------------------------------------------------------
export const cameraView = views_.cameraView;
export const screenRect = views_.screenRect;
export const follow = views_.follow;
export const moveView = views_.moveView;

// --- layout --------------------------------------------------------------------------
export const nextTo = layout_.nextTo;
export const arrange = layout_.arrange;
export const toEdge = layout_.toEdge;
export const toCorner = layout_.toCorner;
export const alignTo = layout_.alignTo;
export const centeredAt = layout_.centeredAt;
export const shifted = layout_.shifted;
export const bbox = layout_.bbox;
export const part = layout_.part;
export const edgePoint = layout_.edgePoint;
export const center = layout_.center;
export const width = layout_.width;
export const height = layout_.height;
export const useFormat = layout_.useFormat;
export const frameSize = layout_.frameSize;

// --- solids --------------------------------------------------------------------------
export const surface = solids_.surface;
export const sphere = solids_.sphere;
export const torus = solids_.torus;
export const cube = solids_.cube;
export const image = solids_.image;

// --- anim ----------------------------------------------------------------------------
export const create = anim_.create;
export const write = anim_.write;
export const uncreate = anim_.uncreate;
export const fadeIn = anim_.fadeIn;
export const fadeOut = anim_.fadeOut;
export const growFromCenter = anim_.growFromCenter;
export const transform = anim_.transform;
export const replacementTransform = anim_.replacementTransform;
export const transformMatching = anim_.transformMatching;
export const shift = anim_.shift;
export const moveTo = anim_.moveTo;
export const rotate = anim_.rotate;
export const scale = anim_.scale;
export const setColor = anim_.setColor;
export const setFill = anim_.setFill;
export const indicate = anim_.indicate;
export const moveCamera = anim_.moveCamera;
export const orbitCamera = anim_.orbitCamera;
export const animation = anim_.anim;
export const withRate = anim_.withRate;
export const applyFunction = anim_.applyFunction;
export const laggedStart = anim_.laggedStart;
export const inPart = anim_.inPart;
export const cameraId = anim_.cameraId;
export const moveAlongPath = anim_.moveAlongPath;
export const pointAt = anim_.pointAt;
export const tracker = anim_.tracker;
export const setValue = anim_.setValue;
export const value = anim_.value;
export const scene = anim_.scene;
export const play = anim_.play;
export const wait = anim_.wait;
export const add = anim_.add;
export const removeMob = anim_.removeMob;
export const setCamera = anim_.setCamera;
export const setLight = anim_.setLight;
export const moveLight = anim_.moveLight;
export const setBackground = anim_.setBackground;
export const setFormat = anim_.setFormat;
export const trace = anim_.trace;
export const always = anim_.always;
export const stopAlways = anim_.stopAlways;
export const stateAt = anim_.stateAt;

// --- fx ------------------------------------------------------------------------------
export const circumscribe = fx_.circumscribe;
export const flash = fx_.flash;
export const wiggle = fx_.wiggle;
export const focusOn = fx_.focusOn;
export const showPassingFlash = fx_.showPassingFlash;
export const applyWave = fx_.applyWave;
export const spinIn = fx_.spinIn;
export const succession = fx_.succession;

// --- voice ---------------------------------------------------------------------------
export const say = voice_.say;
export const voiceover = voice_.voiceover;
export const waitUntilBookmark = voice_.waitUntilBookmark;
export const sound = voice_.sound;
export const addSound = voice_.addSound;

// --- video ---------------------------------------------------------------------------
export const edit = video_.edit;
export const timeline = video_.timeline;
export const clip = video_.clip;
export const textAt = video_.textAt;
export const assetAt = video_.assetAt;
export const showAt = video_.showAt;
export const audioAt = video_.audioAt;
export const probeMedia = video_.probe;
export const registerMedia = video_.registerMedia;

// --- charts --------------------------------------------------------------------------
export const numberLine = charts_.numberLine;
export const fraction = charts_.fraction;
export const barChart = charts_.barChart;

// --- brand ---------------------------------------------------------------------------
export const brand = brand_.brand;
export const join = brand_.join;

// --- player --------------------------------------------------------------------------
export const register = player_.register;
export const show = player_.show;
export const seek = player_.seek;
export const restart = player_.restart;
export const toggle = player_.toggle;
export const exportVideo = player_.exportVideo;
export const bench = player_.bench;

/** A heading pinned to the top of the screen (stays put when the camera moves). */
export function title(s        , opts                      = {})          {
  return shapes2_.text(s, { fontSize: 52, at: [0, layout2_.frameSize()[1] / 2 - 0.7], fixed: true, ...opts });
}

/**
 * Turn a clanim script (plain text, see docs/script.md) into a scene:
 * register("area", script("axes\nplot f(x) = x^2\narea under f from 0 to 2")).
 */
export const script = script_.compile;

/** Define and register a scene: defscene("hello", play(create("c", circle())), wait(1)). */
export function defscene(name        , ...steps         )        {
  const sc = anim_.scene(...steps);
  player_.register(name, sc);
  return sc;
}

/**
 * Define and register a scene from a clanim script (plain text, see docs/script.md):
 * defscript("derivative", text). Errors say the line: "derivative, line 3: ...".
 */
export function defscript(name        , text        , opts                      = {})        {
  let sc       ;
  try {
    sc = script_.compile(text, opts);
  } catch (e     ) {
    const data = e?.data ?? {};
    const err      = new Error(`${name}, line ${data.line}: ${e?.message}`);
    err.data = { ...data, file: name };
    throw err;
  }
  player_.register(name, sc);
  return sc;
}

// --- plugins -------------------------------------------------------------------
export { plugins, pluginAliases, registerPlugin } from "./plugins.js";

// traced paths are built with `path`; scripts find scenes for `intro` / `outro` in the player's registry
anim_.pathMob.fn = shapes2_.path;
script_.findScene.reset((n        ) => player_.registry.deref().find(([k]                 ) => k === n)?.[1]);
