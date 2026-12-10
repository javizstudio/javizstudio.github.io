// Shared shapes for the React and Next.js lab. Plain data, no React.

export type Val = number | string | boolean;

/** One switch the player can flip in a lab, such as "Wrap Heavy in memo: off / on". */
export type Switch = { id: string; label: string; options: { value: string; label: string }[] };

/** The current position of every switch in a lab. */
export type Cfg = Record<string, string>;

export const defaultsOf = (switches: readonly Switch[], overrides: Cfg = {}): Cfg => {
    const out: Cfg = {};
    for (const s of switches) out[s.id] = overrides[s.id] ?? s.options[0].value;
    return out;
};

export const onOff = (id: string, label: string): Switch => ({
    id,
    label,
    options: [
        { value: "off", label: "off" },
        { value: "on", label: "on" },
    ],
});
