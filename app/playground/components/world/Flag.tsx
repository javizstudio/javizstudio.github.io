"use client";

import { FLAGS, flagSvgInner, type FlagSpec } from "../../world-explorer/flags";

/** A flag from its spec. The picture comes from our own flag data, never from user text. */
export function FlagView({ spec, className = "", label }: { spec: FlagSpec; className?: string; label: string }) {
    return <svg viewBox="0 0 60 40" role="img" aria-label={label} className={`block rounded-md border border-[#94a3b8] shadow-sm ${className}`} dangerouslySetInnerHTML={{ __html: flagSvgInner(spec) }} />;
}

export default function Flag({ iso2, className = "w-20", label }: { iso2: string; className?: string; label?: string }) {
    const spec = FLAGS[iso2];
    if (!spec) return null;
    return <FlagView spec={spec} className={className} label={label ?? `Flag ${iso2}`} />;
}
