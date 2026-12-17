"use client";

import { useRef, useState } from "react";
import { H, W, type Pt } from "../../doodle-studio/geometry";
import { POSES, POSE_GROUPS, poseById } from "../../doodle-studio/pose-data";
import { DRAGGABLE, LOOK, SKELETON, dragJoint, faceExtras, flipRig, rigJoints, rigOf, type JointName, type Rig } from "../../doodle-studio/poses";

const LABEL: Record<JointName, string> = {
    hip: "hips (moves the whole figure)",
    neck: "shoulders",
    head: "head",
    elbowFar: "far elbow",
    handFar: "far hand",
    elbowNear: "near elbow",
    handNear: "near hand",
    kneeFar: "far knee",
    ankleFar: "far foot",
    kneeNear: "near knee",
    ankleNear: "near foot",
};
const START = rigOf(poseById("stand")!);

/** A stick figure with handles on its joints. Dragging a joint turns a bone, so the bones never stretch. */
export default function PoseMaker({ onExit }: { onExit: () => void }) {
    const svg = useRef<SVGSVGElement>(null);
    const [rig, setRig] = useState<Rig>(START);
    const [active, setActive] = useState<JointName | null>(null);
    const [poseId, setPoseId] = useState("stand");
    const j = rigJoints(rig);
    const facing = rig.facing ?? 1;

    const point = (e: React.PointerEvent): Pt => {
        const r = svg.current!.getBoundingClientRect();
        return [((e.clientX - r.left) * W) / r.width, ((e.clientY - r.top) * H) / r.height];
    };
    const choose = (id: string) => {
        setPoseId(id);
        setRig(rigOf(poseById(id)!));
    };
    const nudge = (joint: JointName, e: React.KeyboardEvent) => {
        const d: Record<string, Pt> = { ArrowLeft: [-8, 0], ArrowRight: [8, 0], ArrowUp: [0, -8], ArrowDown: [0, 8] };
        const m = d[e.key];
        if (!m) return;
        e.preventDefault();
        setRig((r) => {
            const now = rigJoints(r)[joint];
            return dragJoint(r, joint, [now[0] + m[0], now[1] + m[1]]);
        });
    };
    function download() {
        const el = svg.current;
        if (!el) return;
        const clone = el.cloneNode(true) as SVGSVGElement;
        clone.querySelectorAll("[data-handle]").forEach((n) => n.remove());
        clone.setAttribute("xmlns", "http://www.w3.org/2000/svg");
        clone.setAttribute("width", String(W * 2));
        clone.setAttribute("height", String(H * 2));
        const url = URL.createObjectURL(new Blob([new XMLSerializer().serializeToString(clone)], { type: "image/svg+xml" }));
        const img = new Image();
        img.onload = () => {
            const cv = document.createElement("canvas");
            cv.width = W * 2;
            cv.height = H * 2;
            cv.getContext("2d")!.drawImage(img, 0, 0);
            URL.revokeObjectURL(url);
            cv.toBlob((b) => {
                if (!b) return;
                const a = document.createElement("a");
                a.href = URL.createObjectURL(b);
                a.download = "my-pose.png";
                a.click();
                setTimeout(() => URL.revokeObjectURL(a.href), 1000);
            });
        };
        img.src = url;
    }

    const bone = (a: Pt, b: Pt, c: string, w = 6) => <line x1={a[0]} y1={a[1]} x2={b[0]} y2={b[1]} stroke={c} strokeWidth={w} strokeLinecap="round" />;
    const limb = (a: Pt, b: Pt, c: Pt, colour: string) => (
        <>
            {bone(a, b, colour)}
            {bone(b, c, colour)}
        </>
    );
    const face = faceExtras(j.head, rig.angles.head, facing, "smile", 0);
    return (
        <div className="mx-auto flex w-full max-w-5xl flex-1 flex-col gap-3 px-3 py-4">
            <div className="flex flex-wrap items-center gap-3">
                <button type="button" onClick={onExit} className="rounded-full border-2 border-border bg-card px-3 py-1 text-sm font-semibold hover:bg-accent">
                    ← All lessons
                </button>
                <p className="font-bold">🕹 Pose maker</p>
            </div>
            <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_18rem]">
                <svg
                    ref={svg}
                    viewBox={`0 0 ${W} ${H}`}
                    className="w-full touch-none select-none rounded-3xl border-4 border-[#1e293b] bg-[#fffbeb] shadow-lg"
                    style={{ aspectRatio: `${W} / ${H}` }}
                    onPointerMove={(e) => active && setRig((r) => dragJoint(r, active, point(e)))}
                    onPointerUp={() => setActive(null)}
                    onPointerCancel={() => setActive(null)}
                    role="group"
                    aria-label="A stick figure. Drag the round handles to change the pose."
                >
                    <rect width={W} height={H} fill="#fffbeb" />
                    <line x1={24} y1={404} x2={576} y2={404} stroke="#65a30d" strokeWidth={5} strokeLinecap="round" />
                    {limb(j.hip, j.kneeFar, j.ankleFar, LOOK.far)}
                    {limb(j.neck, j.elbowFar, j.handFar, LOOK.far)}
                    {bone(j.hip, j.neck, LOOK.spine, 6.5)}
                    {limb(j.hip, j.kneeNear, j.ankleNear, LOOK.near)}
                    {limb(j.neck, j.elbowNear, j.handNear, LOOK.near)}
                    {bone(j.ankleFar, j.toeFar, LOOK.far)}
                    {bone(j.ankleNear, j.toeNear, LOOK.near)}
                    {bone(j.neck, [j.neck[0] + ((j.head[0] - j.neck[0]) / SKELETON.neck) * (SKELETON.neck - SKELETON.headR), j.neck[1] + ((j.head[1] - j.neck[1]) / SKELETON.neck) * (SKELETON.neck - SKELETON.headR)], LOOK.spine, 5)}
                    <circle cx={j.head[0]} cy={j.head[1]} r={SKELETON.headR} fill={LOOK.headFill} stroke={LOOK.spine} strokeWidth={5} />
                    {face.map((f, i) =>
                        f.shape.k === "ellipse" ? (
                            <ellipse key={i} cx={f.shape.cx} cy={f.shape.cy} rx={f.shape.w / 2} ry={f.shape.h / 2} fill={f.style.fill ?? "none"} stroke={f.style.stroke} strokeWidth={1.4} />
                        ) : f.shape.k === "curve" ? (
                            <path key={i} d={`M${f.shape.pts[0]} Q${f.shape.pts[1]} ${f.shape.pts[2]}`} fill="none" stroke={f.style.stroke} strokeWidth={2.6} strokeLinecap="round" />
                        ) : null,
                    )}
                    {DRAGGABLE.map((name) => (
                        <g key={name} data-handle="1">
                            <circle
                                cx={j[name][0]}
                                cy={j[name][1]}
                                r={name === "head" ? 14 : 11}
                                fill={active === name ? "#f97316" : "#38bdf8"}
                                fillOpacity={0.85}
                                stroke="#fff"
                                strokeWidth={2.5}
                                className="cursor-grab"
                                tabIndex={0}
                                role="button"
                                aria-label={`Move the ${LABEL[name]}. Drag it, or use the arrow keys.`}
                                onKeyDown={(e) => nudge(name, e)}
                                onPointerDown={(e) => {
                                    e.preventDefault();
                                    svg.current?.setPointerCapture(e.pointerId);
                                    setActive(name);
                                }}
                            />
                            <circle cx={j[name][0]} cy={j[name][1]} r={24} fill="transparent" onPointerDown={(e) => { e.preventDefault(); svg.current?.setPointerCapture(e.pointerId); setActive(name); }} />
                        </g>
                    ))}
                </svg>
                <aside className="flex flex-col gap-3">
                    <section className="card-pop flex flex-col gap-2 p-4">
                        <p className="text-lg font-bold">Make your own pose</p>
                        <p className="text-sm text-muted-foreground">Drag the blue dots. The bones turn but never get longer or shorter. The dot at the hips moves the whole figure.</p>
                        <label className="text-sm font-semibold" htmlFor="pose-start">
                            Start from a pose
                        </label>
                        <select id="pose-start" value={poseId} onChange={(e) => choose(e.target.value)} className="rounded-xl border-2 border-border bg-card px-2 py-1 text-sm">
                            {POSE_GROUPS.map((g) => (
                                <optgroup key={g.id} label={g.title}>
                                    {POSES.filter((p) => p.group === g.id).map((p) => (
                                        <option key={p.id} value={p.id}>
                                            {p.name}
                                        </option>
                                    ))}
                                </optgroup>
                            ))}
                        </select>
                        <div className="flex flex-wrap gap-2">
                            <button type="button" onClick={() => setRig((r) => flipRig(r))} className="rounded-full border-2 border-border bg-card px-3 py-1 text-sm font-semibold hover:bg-accent">
                                ↔ Turn around
                            </button>
                            <button type="button" onClick={() => choose(poseId)} className="rounded-full border-2 border-border bg-card px-3 py-1 text-sm font-semibold hover:bg-accent">
                                ↶ Reset
                            </button>
                            <button type="button" onClick={download} className="btn-chunky btn-chunky-primary">
                                ⬇ Save picture
                            </button>
                        </div>
                    </section>
                    <p className="text-xs text-muted-foreground">Tip: with the keyboard, press Tab to pick a dot and the arrow keys to move it.</p>
                </aside>
            </div>
        </div>
    );
}
