"use client";

import { FINGER_NAMES } from "../../gesture-lab/hand-model";
import type { EditKey } from "../../gesture-lab/levels";
import { describeRule, type Dir, type Method, type Rule, type Want } from "../../gesture-lab/rules";

function Seg<T extends string | number | null>({ label, value, options, onChange }: { label: string; value: T; options: { v: T; text: string }[]; onChange: (v: T) => void }) {
    return (
        <div role="group" aria-label={label} className="flex flex-wrap items-center gap-1">
            {options.map((o) => (
                <button
                    key={String(o.v)}
                    type="button"
                    aria-pressed={o.v === value}
                    onClick={() => onChange(o.v)}
                    className={`rounded-full border-2 px-3 py-1 text-sm font-bold ${o.v === value ? "border-[#1e293b] bg-[#fde68a]" : "border-border bg-card hover:bg-accent"}`}
                >
                    {o.text}
                </button>
            ))}
        </div>
    );
}

function Slide({ label, value, min, max, step, unit = "", onChange }: { label: string; value: number; min: number; max: number; step: number; unit?: string; onChange: (v: number) => void }) {
    return (
        <label className="block text-sm font-bold">
            <span className="flex justify-between">
                <span>{label}</span>
                <span className="font-mono">
                    {Number(value.toFixed(3))}
                    {unit}
                </span>
            </span>
            <input type="range" min={min} max={max} step={step} value={value} onChange={(e) => onChange(Number(e.target.value))} className="mt-1 w-full accent-[#f97316]" />
        </label>
    );
}

const METHODS: { v: Method; text: string }[] = [
    { v: "height", text: "tip higher than joint" },
    { v: "distance", text: "tip far from wrist" },
    { v: "angle", text: "joint angle" },
];
const WANTS: { v: Want; text: string }[] = [
    { v: "any", text: "any" },
    { v: "out", text: "out" },
    { v: "curled", text: "curled" },
];
const DIRS: { v: Dir; text: string }[] = [
    { v: "any", text: "any" },
    { v: "up", text: "⬆ up" },
    { v: "down", text: "⬇ down" },
    { v: "left", text: "⬅ left" },
    { v: "right", text: "➡ right" },
];

/** The controls of the rule builder. Only the parts a level lets you change are shown as controls. */
export default function RuleEditor({ rule, editable, onChange }: { rule: Rule; editable: EditKey[]; onChange: (r: Rule) => void }) {
    const set = (p: Partial<Rule>) => onChange({ ...rule, ...p });
    const can = (k: EditKey) => editable.includes(k);
    return (
        <div className="flex flex-col gap-3">
            <p className="rounded-xl bg-[#f1f5f9] p-2 text-sm dark:bg-[#1e293b]" aria-live="polite">
                <span className="font-bold">The rule says yes when: </span>
                {describeRule(rule).join(", ")}
            </p>
            {can("method") && (
                <div className="flex flex-col gap-1">
                    <p className="text-sm font-bold">How do we know a finger is out?</p>
                    <Seg label="method" value={rule.method} options={METHODS} onChange={(method) => set({ method, threshold: method === "angle" ? 146 : method === "distance" ? 1.08 : rule.threshold })} />
                </div>
            )}
            {can("threshold") && rule.method === "angle" && <Slide label="Straight if the joint angle is at least" value={rule.threshold} min={60} max={180} step={1} unit="°" onChange={(threshold) => set({ threshold })} />}
            {can("threshold") && rule.method === "distance" && <Slide label="Out if the tip is this many times as far as the joint" value={rule.threshold} min={0.8} max={1.5} step={0.01} unit="×" onChange={(threshold) => set({ threshold })} />}
            {can("want") && (
                <div className="flex flex-col gap-1">
                    <p className="text-sm font-bold">Each finger</p>
                    {FINGER_NAMES.map((f, i) => (
                        <div key={f} className="flex items-center gap-2">
                            <span className="w-16 text-sm font-semibold capitalize">{f}</span>
                            <Seg label={f} value={rule.want[i]} options={WANTS} onChange={(w) => set({ want: rule.want.map((x, k) => (k === i ? w : x)) as Rule["want"] })} />
                        </div>
                    ))}
                </div>
            )}
            {can("count") && (
                <div className="flex flex-col gap-1">
                    <p className="text-sm font-bold">Exactly how many fingers are out?</p>
                    <Seg<number | null> label="count" value={rule.count} options={[{ v: null, text: "any" }, ...[0, 1, 2, 3, 4, 5].map((n) => ({ v: n as number | null, text: String(n) }))]} onChange={(count) => set({ count })} />
                </div>
            )}
            {can("pinch") && (
                <div className="flex flex-col gap-1">
                    <p className="text-sm font-bold">Thumb tip and index tip</p>
                    <Seg label="pinch" value={rule.pinch} options={[{ v: "any", text: "any" }, { v: "yes", text: "touching" }, { v: "no", text: "apart" }]} onChange={(pinch) => set({ pinch })} />
                </div>
            )}
            {can("pinchUnit") && (
                <div className="flex flex-col gap-1">
                    <p className="text-sm font-bold">Measure the gap in</p>
                    <Seg label="unit" value={rule.pinchUnit} options={[{ v: "image", text: "the picture (0 to 1)" }, { v: "hand", text: "hand sizes" }]} onChange={(pinchUnit) => set({ pinchUnit })} />
                </div>
            )}
            {can("pinchMax") && (rule.pinchUnit === "hand" ? <Slide label="Touching if the gap is at most" value={rule.pinchMax} min={0} max={1.2} step={0.01} unit=" hands" onChange={(pinchMax) => set({ pinchMax })} /> : <Slide label="Touching if the gap is at most" value={rule.pinchMax} min={0} max={0.3} step={0.005} unit=" of the picture" onChange={(pinchMax) => set({ pinchMax })} />)}
            {can("thumbDir") && (
                <div className="flex flex-col gap-1">
                    <p className="text-sm font-bold">The thumb points</p>
                    <Seg label="direction" value={rule.thumbDir} options={DIRS} onChange={(thumbDir) => set({ thumbDir })} />
                </div>
            )}
            {can("thumbTol") && <Slide label="It may turn away by up to" value={rule.thumbTol} min={5} max={180} step={1} unit="°" onChange={(thumbTol) => set({ thumbTol })} />}
            {can("minScore") && <Slide label="Ignore frames when the tracker's score is below" value={rule.minScore} min={0} max={1} step={0.01} onChange={(minScore) => set({ minScore })} />}
            {can("hold") && <Slide label="Switch on after this many true frames in a row" value={rule.holdFrames} min={1} max={12} step={1} onChange={(holdFrames) => set({ holdFrames })} />}
            {can("release") && <Slide label="Switch off after this many false frames in a row" value={rule.releaseFrames} min={1} max={12} step={1} onChange={(releaseFrames) => set({ releaseFrames })} />}
        </div>
    );
}
