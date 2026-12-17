// Volume, mute and solo for each row.

export type Channel = { vol: number; mute: boolean; solo: boolean };

export const defaultMix = (rows: number): Channel[] => Array.from({ length: rows }, () => ({ vol: 0.8, mute: false, solo: false }));

/** The loudness (0 to 1) each row really plays at. Solo wins over mute. */
export function rowGains(mix: readonly Channel[]): number[] {
    const anySolo = mix.some((c) => c.solo);
    return mix.map((c) => (anySolo ? (c.solo ? c.vol : 0) : c.mute ? 0 : c.vol));
}
