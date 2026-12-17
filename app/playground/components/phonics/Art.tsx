"use client";

import type { GraphemeInfo, Mouth } from "../../phonics-friends/data";
import { MOUTH_TEXT } from "../../phonics-friends/data";

export const PALETTE = ["#ef4444", "#f59e0b", "#22c55e", "#3b82f6", "#a855f7", "#ec4899"];
export const TRICKY_COLOR = "#f97316";

/** A picture of the mouth, so a grown-up and a child can see how the sound is made. Drawn at 120 x 90. */
export function MouthArt({ kind }: { kind: Mouth }) {
    const lip = "#f43f5e";
    const dark = "#7f1d1d";
    const teeth = "#ffffff";
    const tongue = "#fb7185";
    return (
        <g>
            <ellipse cx="60" cy="45" rx="56" ry="42" fill="#fde68a" />
            {kind === "closed" && (
                <>
                    <path d="M26 46 Q44 34 60 41 Q76 34 94 46 Q76 64 60 64 Q44 64 26 46Z" fill={lip} />
                    <path d="M28 48 Q60 56 92 48" stroke={dark} strokeWidth="3" fill="none" strokeLinecap="round" />
                </>
            )}
            {kind === "mid" && (
                <>
                    <ellipse cx="60" cy="46" rx="26" ry="13" fill={dark} stroke={lip} strokeWidth="6" />
                    <rect x="42" y="36" width="36" height="8" rx="3" fill={teeth} />
                </>
            )}
            {kind === "wide" && (
                <>
                    <ellipse cx="60" cy="46" rx="32" ry="24" fill={dark} stroke={lip} strokeWidth="6" />
                    <rect x="40" y="25" width="40" height="9" rx="3" fill={teeth} />
                    <ellipse cx="60" cy="62" rx="18" ry="8" fill={tongue} />
                </>
            )}
            {kind === "round" && (
                <>
                    <ellipse cx="60" cy="46" rx="15" ry="19" fill={dark} stroke={lip} strokeWidth="9" />
                </>
            )}
            {kind === "smile" && (
                <>
                    <path d="M24 40 Q60 74 96 40 Q60 52 24 40Z" fill={lip} />
                    <path d="M32 43 Q60 62 88 43 Q60 51 32 43Z" fill={teeth} />
                </>
            )}
            {kind === "teethLip" && (
                <>
                    <ellipse cx="60" cy="46" rx="28" ry="14" fill={dark} stroke={lip} strokeWidth="6" />
                    <rect x="40" y="35" width="40" height="11" rx="3" fill={teeth} />
                    <path d="M38 52 Q60 66 82 52 Q60 58 38 52Z" fill={lip} />
                </>
            )}
            {kind === "tongueUp" && (
                <>
                    <ellipse cx="60" cy="46" rx="28" ry="18" fill={dark} stroke={lip} strokeWidth="6" />
                    <rect x="40" y="30" width="40" height="8" rx="3" fill={teeth} />
                    <ellipse cx="60" cy="42" rx="14" ry="7" fill={tongue} />
                </>
            )}
            {kind === "tongueOut" && (
                <>
                    <ellipse cx="60" cy="44" rx="26" ry="14" fill={dark} stroke={lip} strokeWidth="6" />
                    <rect x="42" y="33" width="36" height="8" rx="3" fill={teeth} />
                    <rect x="46" y="42" width="28" height="22" rx="11" fill={tongue} />
                </>
            )}
            {kind === "pout" && (
                <>
                    <ellipse cx="60" cy="46" rx="16" ry="12" fill={lip} />
                    <ellipse cx="60" cy="46" rx="7" ry="5" fill={dark} />
                </>
            )}
            {kind === "back" && (
                <>
                    <ellipse cx="60" cy="46" rx="28" ry="18" fill={dark} stroke={lip} strokeWidth="6" />
                    <rect x="40" y="30" width="40" height="8" rx="3" fill={teeth} />
                    <ellipse cx="74" cy="56" rx="13" ry="8" fill={tongue} />
                </>
            )}
            <circle cx="30" cy="22" r="3" fill="#b45309" opacity="0.25" />
            <circle cx="90" cy="22" r="3" fill="#b45309" opacity="0.25" />
        </g>
    );
}

/** The card for a new sound: the big letter, the keyword picture and the mouth. */
export function MeetArt({ info }: { info: GraphemeInfo }) {
    return (
        <svg viewBox="0 0 700 330" xmlns="http://www.w3.org/2000/svg" className="w-full" role="img" aria-label={`${info.g} as in ${info.kw}. ${MOUTH_TEXT[info.mouth]}.`}>
            <rect x="4" y="4" width="692" height="322" rx="36" fill="#ffffff" stroke="#c7d2fe" strokeWidth="6" />
            <text x="170" y="210" textAnchor="middle" fontSize={info.g.length > 2 ? 150 : 200} fontWeight="800" fill="#4f46e5" fontFamily="system-ui, sans-serif">
                {info.g}
            </text>
            <text x="440" y="190" textAnchor="middle" fontSize="150">
                {info.emoji}
            </text>
            <text x="440" y="270" textAnchor="middle" fontSize="44" fontWeight="700" fill="#1e1b4b" fontFamily="system-ui, sans-serif">
                {info.kw}
            </text>
            <svg x="545" y="30" width="130" height="98" viewBox="0 0 120 90">
                <MouthArt kind={info.mouth} />
            </svg>
            <text x="610" y="152" textAnchor="middle" fontSize="19" fontWeight="600" fill="#475569" fontFamily="system-ui, sans-serif">
                {MOUTH_TEXT[info.mouth].length > 22 ? MOUTH_TEXT[info.mouth].slice(0, MOUTH_TEXT[info.mouth].lastIndexOf(" ", 22)) : MOUTH_TEXT[info.mouth]}
            </text>
            {MOUTH_TEXT[info.mouth].length > 22 && (
                <text x="610" y="176" textAnchor="middle" fontSize="19" fontWeight="600" fill="#475569" fontFamily="system-ui, sans-serif">
                    {MOUTH_TEXT[info.mouth].slice(MOUTH_TEXT[info.mouth].lastIndexOf(" ", 22) + 1)}
                </text>
            )}
        </svg>
    );
}
