import { staffPosition, isBlack, type Clef } from "../../piano-notes/notes";

const STEP = 7; // pixels per staff step (a line to the next space)
const BOTTOM = 130; // y of the bottom line
const y = (p: number) => BOTTOM - p * STEP;

/**
 * One note on a staff. The clef is drawn as the letter it is named after (G or F), on the line it marks,
 * so it looks right on any device.
 */
export function Staff({ midi, clef }: { midi: number; clef: Clef }) {
    const p = staffPosition(midi, clef);
    const cx = 190;
    const ledgers: number[] = [];
    for (let l = -2; l >= p; l -= 2) ledgers.push(l);
    for (let l = 10; l <= p; l += 2) ledgers.push(l);
    const stemUp = p < 4;
    return (
        <svg viewBox="0 0 300 175" role="img" aria-label={`A note on the ${clef} staff`} className="mx-auto h-auto w-full max-w-md text-foreground">
            {[0, 2, 4, 6, 8].map((l) => (
                <line key={l} x1="24" x2="276" y1={y(l)} y2={y(l)} stroke="currentColor" strokeWidth="1.5" />
            ))}
            <line x1="24" x2="24" y1={y(0)} y2={y(8)} stroke="currentColor" strokeWidth="2" />
            {clef === "treble" ? (
                <text x="48" y={y(2) + 15} fontSize="48" fontFamily="Georgia, serif" fontStyle="italic" fontWeight="700" fill="currentColor">
                    G
                </text>
            ) : (
                <>
                    <text x="46" y={y(6) + 15} fontSize="48" fontFamily="Georgia, serif" fontStyle="italic" fontWeight="700" fill="currentColor">
                        F
                    </text>
                    <circle cx="88" cy={y(7)} r="3" fill="currentColor" />
                    <circle cx="88" cy={y(5)} r="3" fill="currentColor" />
                </>
            )}
            {ledgers.map((l) => (
                <line key={l} x1={cx - 19} x2={cx + 19} y1={y(l)} y2={y(l)} stroke="currentColor" strokeWidth="1.5" />
            ))}
            {isBlack(midi) && (
                <text x={cx - 38} y={y(p) + 12} fontSize="38" fill="currentColor">
                    ♯
                </text>
            )}
            <ellipse cx={cx} cy={y(p)} rx="10" ry="7" transform={`rotate(-20 ${cx} ${y(p)})`} fill="currentColor" />
            <line x1={stemUp ? cx + 9 : cx - 9} x2={stemUp ? cx + 9 : cx - 9} y1={y(p)} y2={stemUp ? y(p) - 46 : y(p) + 46} stroke="currentColor" strokeWidth="2" />
            <text x="150" y="168" textAnchor="middle" fontSize="12" fill="currentColor" opacity="0.6">
                {clef === "treble" ? "Treble clef: curls round the G line" : "Bass clef: two dots around the F line"}
            </text>
        </svg>
    );
}
