"use client";

import { FEELING_BY_ID, type FaceExtra, type FaceShape, type FeelingId, type Scene, type Spot } from "../../feelings-friends/data";

export const BUDDY_COLORS = ["#fde68a", "#bfdbfe", "#fbcfe8", "#bbf7d0", "#ddd6fe", "#fed7aa"];

const SPOT_AT: Record<Spot, [number, number]> = {
    head: [100, 52],
    chest: [100, 168],
    tummy: [100, 205],
    hands: [30, 185],
    legs: [100, 246],
};

const INK = "#1e293b";

/** The drawn face on its own: eyes, eyebrows and mouth. Centre of the face is about (100, 105). */
export function FaceParts({ face, extra }: { face: FaceShape; extra?: FaceExtra }) {
    const openEye = face.eye > 0.12;
    const ry = 4 + 13 * face.eye;
    const pupil = Math.max(2.5, Math.min(6.5, ry - 1));
    const browY = 78 - face.brow * 13;
    const inner = browY - face.tilt * 9;
    const outer = browY + face.tilt * 9;
    // mouth
    const endY = 140 - face.smile * 8;
    const ctrlTop = 140 + face.smile * 24;
    const mouthOpen = face.open > 0.12;
    const ctrlBottom = ctrlTop + face.open * 54;
    const mouthWidth = 26 + face.open * 6;
    const x0 = 100 - mouthWidth;
    const x1 = 100 + mouthWidth;
    return (
        <g transform="translate(0 14)">
            {extra === "blush" && (
                <g fill="#fb7185" opacity="0.55">
                    <ellipse cx="50" cy="122" rx="14" ry="8" />
                    <ellipse cx="150" cy="122" rx="14" ry="8" />
                </g>
            )}
            {[72, 128].map((cx) =>
                openEye ? (
                    <g key={cx}>
                        <ellipse cx={cx} cy="102" rx="14" ry={ry} fill="#fff" stroke={INK} strokeWidth="2.5" />
                        <circle cx={cx} cy="103" r={pupil} fill={INK} />
                        <circle cx={cx + 2} cy={101} r="1.8" fill="#fff" />
                    </g>
                ) : (
                    <path key={cx} d={`M${cx - 14} 102 Q${cx} 112 ${cx + 14} 102`} fill="none" stroke={INK} strokeWidth="4" strokeLinecap="round" />
                ),
            )}
            <path d={`M56 ${outer} L88 ${inner}`} stroke={INK} strokeWidth="5" strokeLinecap="round" />
            <path d={`M144 ${outer} L112 ${inner}`} stroke={INK} strokeWidth="5" strokeLinecap="round" />
            {mouthOpen ? (
                <g>
                    <path d={`M${x0} ${endY} Q100 ${ctrlTop} ${x1} ${endY} Q100 ${ctrlBottom} ${x0} ${endY} Z`} fill="#7f1d1d" stroke={INK} strokeWidth="3" strokeLinejoin="round" />
                    {face.open > 0.3 && face.smile > 0.3 && <path d={`M${x0 + 6} ${endY + 1} Q100 ${ctrlTop - 2} ${x1 - 6} ${endY + 1} L${x1 - 8} ${endY + 5} Q100 ${ctrlTop + 3} ${x0 + 8} ${endY + 5} Z`} fill="#fff" />}
                </g>
            ) : (
                <path d={`M${x0} ${endY} Q100 ${ctrlTop} ${x1} ${endY}`} fill="none" stroke={INK} strokeWidth="4.5" strokeLinecap="round" />
            )}
            {extra === "tear" && <path d="M58 118 Q51 132 58 138 Q65 132 58 118 Z" fill="#60a5fa" stroke="#2563eb" strokeWidth="1.5" />}
            {extra === "sweat" && <path d="M160 62 Q152 78 160 84 Q168 78 160 62 Z" fill="#7dd3fc" stroke="#0284c7" strokeWidth="1.5" />}
        </g>
    );
}

type BuddyProps = {
    face: FaceShape;
    extra?: FaceExtra;
    color?: string;
    /** "face" zooms in on the face. "body" shows the whole friend. */
    view?: "face" | "body";
    /** Glows on one body spot. */
    spot?: Spot;
    label?: string;
    className?: string;
};

type ShapeProps = Pick<BuddyProps, "face" | "extra" | "color" | "view" | "spot">;

/** The drawing itself, in a 200 by 270 box. Used inside an svg. */
export function BuddyShape({ face, extra, color = "#fde68a", view = "face", spot }: ShapeProps) {
    const at = spot ? SPOT_AT[spot] : null;
    return (
        <g>
            {view === "body" && (
                <g>
                    <ellipse cx="24" cy="185" rx="16" ry="24" fill={color} stroke={INK} strokeWidth="3" transform="rotate(12 24 185)" />
                    <ellipse cx="176" cy="185" rx="16" ry="24" fill={color} stroke={INK} strokeWidth="3" transform="rotate(-12 176 185)" />
                    <ellipse cx="72" cy="252" rx="22" ry="12" fill={color} stroke={INK} strokeWidth="3" />
                    <ellipse cx="128" cy="252" rx="22" ry="12" fill={color} stroke={INK} strokeWidth="3" />
                </g>
            )}
            <path d="M100 18 C158 18 184 62 184 118 C184 176 160 236 100 236 C40 236 16 176 16 118 C16 62 42 18 100 18 Z" fill={color} stroke={INK} strokeWidth="3.5" />
            <ellipse cx="70" cy="46" rx="18" ry="9" fill="#fff" opacity="0.45" transform="rotate(-25 70 46)" />
            <FaceParts face={face} extra={extra} />
            {view === "body" && at && (
                <g>
                    <circle cx={at[0]} cy={at[1]} r="24" fill="#f472b6" opacity="0.35" />
                    <circle cx={at[0]} cy={at[1]} r="13" fill="#f472b6" opacity="0.55" />
                </g>
            )}
        </g>
    );
}

/** A friendly blob character. Original drawing. */
export function Buddy({ face, extra, color = "#fde68a", view = "face", spot, label, className }: BuddyProps) {
    const box = view === "face" ? "-4 12 208 228" : "0 0 200 270";
    return (
        <svg viewBox={box} role="img" aria-label={label ?? "A friendly face"} className={className ?? "w-full"}>
            <BuddyShape face={face} extra={extra} color={color} view={view} spot={spot} />
        </svg>
    );
}

export function FeelingBuddy({ id, view = "face", color, spot, className }: { id: FeelingId; view?: "face" | "body"; color?: string; spot?: Spot; className?: string }) {
    const f = FEELING_BY_ID[id];
    return <Buddy face={f.face} extra={f.extra} color={color ?? f.color} view={view} spot={spot} label={`A ${f.word.toLowerCase()} face`} className={className} />;
}

/** Two friends and a prop, for the little stories. */
export function SceneView({ scene, className }: { scene: Scene; className?: string }) {
    const a = FEELING_BY_ID[scene.a];
    const b = scene.b ? FEELING_BY_ID[scene.b] : null;
    return (
        <svg viewBox="0 0 420 200" className={className ?? "w-full"} role="img" aria-label="A little scene with friends">
            <rect x="0" y="0" width="420" height="200" rx="22" fill="#eff6ff" />
            <path d="M0 160 Q105 140 210 160 T420 160 L420 200 L0 200 Z" fill="#bbf7d0" />
            <g transform={b ? "translate(30 14) scale(0.62)" : "translate(130 8) scale(0.66)"}>
                <BuddyShape face={a.face} extra={a.extra} color="#fde68a" view="body" />
            </g>
            {b && (
                <g transform="translate(250 14) scale(0.62)">
                    <BuddyShape face={b.face} extra={b.extra} color="#bfdbfe" view="body" />
                </g>
            )}
            {scene.prop && (
                <text x="210" y="150" textAnchor="middle" fontSize="54">
                    {scene.prop}
                </text>
            )}
        </svg>
    );
}
