"use client";

import type { Eq2 } from "../../algebra-quest/engine";
import { fmtEq2 } from "../../algebra-quest/engine";
import { Scale, pieces2 } from "./Balance";

/** A level scale for an equation with x and y. */
export function Pieces({ e, label }: { e: Eq2; label: string }) {
    const p = pieces2(e);
    return <Scale left={p.left} right={p.right} tilt={0} label={`${label}: ${fmtEq2(e)}`} />;
}
