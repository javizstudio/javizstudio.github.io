"use client";

import { useState, type ReactNode } from "react";
import { chordEvents, intervalEvents, progressionEvents, rhythmEvents, scaleEvents, tuneEvents, type Ev } from "../../ear-trainer/events";
import { TUNES, tuneNotes } from "../../ear-trainer/tunes";
import {
    CHORD_QUALITIES, DYNAMICS, FIGURES_SEVENTH, FIGURES_TRIAD, INVERSION_NAMES, MAJOR_TONICS, MINOR_TONICS, NOTE_VALUES, PROGRESSIONS, SCALE_TITLE, SEVENTHS, TEMPO_WORDS, TIME_SIGS,
    buildChord, buildScale, chordFromNumeral, chordName, clefOf, enharmonicName, intervalBetween, invertNotes, keyCount, keySignatureLetters, letterName, midiName, midiOf, noteAbove, noteName,
    parseNote, relativeMajor, relativeMinor, romanNumeral, slotsPerBar, spellMidi, staffPosition, stepPattern, type ChordQuality, type Clef, type Mode, type ScaleType,
} from "../../ear-trainer/theory";
import { ChordDiagram } from "./ChordDiagram";
import { CircleOfFifths } from "./CircleOfFifths";
import { EarKeyboard, type KeyMark } from "./EarKeyboard";
import { RhythmGrid } from "./RhythmGrid";
import { StaffView } from "./StaffView";
import type { Sound } from "./useEar";

const SECTIONS = [
    { id: "keys", title: "Notes and keys", icon: "🎹" },
    { id: "staff", title: "The staff", icon: "🎼" },
    { id: "accidentals", title: "Sharps and flats", icon: "♯" },
    { id: "scales", title: "Scales", icon: "🪜" },
    { id: "circle", title: "Key signatures", icon: "🔑" },
    { id: "intervals", title: "Intervals", icon: "📏" },
    { id: "chords", title: "Chords", icon: "🎶" },
    { id: "progressions", title: "Progressions", icon: "🛤️" },
    { id: "rhythm", title: "Rhythm", icon: "🥁" },
    { id: "words", title: "Loud, soft, fast, slow", icon: "🔊" },
    { id: "tunes", title: "Tunes to hear", icon: "🎵" },
];

const ROOTS = ["C", "D♭", "D", "E♭", "E", "F", "F♯", "G", "A♭", "A", "B♭", "B"];
const N = (s: string) => parseNote(s)!;

function Pills<T extends string | number>({ value, options, onChange, label }: { value: T; options: { id: T; label: string }[]; onChange: (v: T) => void; label: string }) {
    return (
        <div className="flex flex-wrap gap-1.5" role="group" aria-label={label}>
            {options.map((o) => (
                <button key={String(o.id)} type="button" onClick={() => onChange(o.id)} aria-pressed={o.id === value} className={`min-h-9 rounded-full border-2 px-3 py-1 text-sm font-semibold ${o.id === value ? "border-primary bg-primary text-primary-foreground" : "border-border bg-card hover:bg-accent"}`}>
                    {o.label}
                </button>
            ))}
        </div>
    );
}
const PlayBtn = ({ onClick, children }: { onClick: () => void; children: ReactNode }) => (
    <button type="button" onClick={onClick} className="rounded-full border-2 border-border bg-card px-4 py-1.5 text-sm font-semibold hover:bg-accent">
        {children}
    </button>
);
const Box = ({ children }: { children: ReactNode }) => <div className="mt-3 rounded-2xl border-2 border-border bg-background p-3">{children}</div>;
const P = ({ children }: { children: ReactNode }) => <p className="mt-2 text-base leading-relaxed">{children}</p>;

export function LearnPanel({ sound }: { sound: Sound }) {
    const [section, setSection] = useState("keys");
    return (
        <div>
            <nav className="mb-4 flex flex-wrap gap-1.5" aria-label="Lessons">
                {SECTIONS.map((s) => (
                    <button key={s.id} type="button" onClick={() => setSection(s.id)} aria-current={s.id === section ? "page" : undefined} className={`min-h-10 rounded-full border-2 px-3 py-1 text-sm font-semibold ${s.id === section ? "border-primary bg-primary text-primary-foreground" : "border-border bg-card hover:bg-accent"}`}>
                        <span aria-hidden="true">{s.icon}</span> {s.title}
                    </button>
                ))}
            </nav>
            <section className="rounded-3xl border-2 border-border bg-card p-4 sm:p-6">
                {section === "keys" && <KeysLesson sound={sound} />}
                {section === "staff" && <StaffLesson sound={sound} />}
                {section === "accidentals" && <AccidentalsLesson sound={sound} />}
                {section === "scales" && <ScalesLesson sound={sound} />}
                {section === "circle" && <CircleLesson sound={sound} />}
                {section === "intervals" && <IntervalsLesson sound={sound} />}
                {section === "chords" && <ChordsLesson sound={sound} />}
                {section === "progressions" && <ProgressionsLesson sound={sound} />}
                {section === "rhythm" && <RhythmLesson sound={sound} />}
                {section === "words" && <WordsLesson sound={sound} />}
                {section === "tunes" && <TunesLesson sound={sound} />}
            </section>
        </div>
    );
}

function Title({ icon, children }: { icon: string; children: ReactNode }) {
    return (
        <h2 className="text-2xl font-bold">
            <span aria-hidden="true">{icon}</span> {children}
        </h2>
    );
}

// ---------- notes and keys ----------
function KeysLesson({ sound }: { sound: Sound }) {
    const [m, setM] = useState<number | null>(60);
    const marks: Record<number, KeyMark> = m === null ? {} : { [m]: "sel" };
    return (
        <div>
            <Title icon="🎹">Notes and the keyboard</Title>
            <P>Music uses seven letter names: A B C D E F G. After G, the letters start again at A, one octave higher. On a piano the white keys are these letters. The black keys sit in groups of two and three. The white key just left of the group of two is always C.</P>
            <P>Each C has a number, so we can tell them apart. The C near the middle of the piano is middle C, called C4. The A above it, A4, vibrates 440 times a second (440 Hz). Every octave up doubles the frequency.</P>
            <Box>
                <EarKeyboard lo={48} hi={71} marks={marks} labels="all" onPress={(k) => { setM(k); sound.note(k); }} label="Two octaves of keys" />
                <p className="mt-2 text-center text-lg font-bold">{m === null ? "Tap a key" : `${enharmonicName(m)}${Math.floor(m / 12) - 1}`}{m !== null && <span className="ml-2 text-sm font-normal text-muted-foreground">MIDI {m} · {Math.round(440 * 2 ** ((m - 69) / 12) * 100) / 100} Hz</span>}</p>
            </Box>
        </div>
    );
}

// ---------- the staff ----------
function StaffLesson({ sound }: { sound: Sound }) {
    const [m, setM] = useState(67);
    const [flats, setFlats] = useState(false);
    const note = spellMidi(m, flats);
    const first: Clef = m < 60 ? "bass" : "treble";
    const second: Clef = first === "bass" ? "treble" : "bass";
    const p2 = staffPosition(note, second);
    return (
        <div>
            <Title icon="🎼">Reading the staff</Title>
            <P>Notes sit on five lines and the spaces between them. Higher on the staff means a higher sound. The clef tells you which notes the lines mean. The treble clef (for high notes) curls around the G line. The bass clef (for low notes) has two dots around the F line.</P>
            <ul className="mt-2 list-disc space-y-1 pl-6 text-base">
                <li>Treble lines (bottom to top): E G B D F. Every Good Boy Does Fine.</li>
                <li>Treble spaces: F A C E.</li>
                <li>Bass lines: G B D F A. Good Boys Do Fine Always.</li>
                <li>Bass spaces: A C E G. All Cows Eat Grass.</li>
                <li>Middle C sits on a short ledger line below the treble staff and above the bass staff.</li>
            </ul>
            <Box>
                <p className="mb-2 text-sm text-muted-foreground">Tap a key to see its note. Keys below middle C appear in bass clef.</p>
                <EarKeyboard lo={43} hi={79} marks={{ [m]: "sel" }} onPress={(k) => { setM(k); sound.note(k); }} labels="c" label="Keyboard" />
                <div className="mt-2 flex flex-wrap items-center gap-2">
                    <Pills value={flats ? "flat" : "sharp"} onChange={(v) => setFlats(v === "flat")} label="Spelling" options={[{ id: "sharp", label: "Show ♯" }, { id: "flat", label: "Show ♭" }]} />
                    <span className="font-bold">{noteName(note)}</span>
                </div>
                <StaffView clef={first} notes={[{ note }]} caption={first === "treble" ? "Treble clef" : "Bass clef"} />
                {p2 >= -7 && p2 <= 15 && <StaffView clef={second} notes={[{ note }]} caption={`The same note in ${second} clef`} />}
            </Box>
        </div>
    );
}

// ---------- sharps and flats ----------
function AccidentalsLesson({ sound }: { sound: Sound }) {
    const [m, setM] = useState(61);
    return (
        <div>
            <Title icon="♯">Sharps, flats and enharmonics</Title>
            <P>A sharp (♯) raises a note one half step. A flat (♭) lowers it one half step. A natural (♮) cancels a sharp or flat. A half step is the distance to the very next key, black or white.</P>
            <P>Each black key has two names. The key between C and D is C♯ or D♭. Names for the same key are called enharmonic. Which name is right depends on the key you are in. In F major we write B♭, not A♯, because every letter should be used once.</P>
            <Box>
                <EarKeyboard lo={60} hi={71} marks={{ [m]: "sel" }} labels="all" onPress={(k) => { setM(k); sound.note(k); }} label="One octave" />
                <p className="mt-2 text-center text-lg font-bold">{enharmonicName(m)}</p>
                <div className="mt-2 grid gap-2 sm:grid-cols-2">
                    <StaffView clef="treble" notes={[{ note: spellMidi(m, false) }]} caption={`Written as ${midiName(m)}`} />
                    <StaffView clef="treble" notes={[{ note: spellMidi(m, true) }]} caption={`Written as ${midiName(m, true)}`} />
                </div>
            </Box>
            <P>Only a few white-key neighbours have no black key between them: E and F, and B and C. They are half steps apart. That is why E♯ is the same key as F, and C♭ is the same key as B.</P>
        </div>
    );
}

// ---------- scales ----------
function ScalesLesson({ sound }: { sound: Sound }) {
    const [tonic, setTonic] = useState("C");
    const [type, setType] = useState<ScaleType>("major");
    const [clef, setClef] = useState<Clef>("treble");
    const root = N(`${tonic}${clef === "treble" ? 4 : 3}`);
    const scale = buildScale(root, type);
    const midis = scale.map(midiOf);
    const marks: Record<number, KeyMark> = {};
    midis.forEach((k) => (marks[k] = "sel"));
    marks[midis[0]] = "root";
    marks[midis[7]] = "root";
    const down = type === "melodic-minor" ? [...buildScale(root, "natural-minor").map(midiOf)].reverse().slice(1) : [];
    const play = () => sound.play(scaleEvents([...midis, ...down]));
    const lo = Math.floor(midis[0] / 12) * 12;
    return (
        <div>
            <Title icon="🪜">Scales</Title>
            <P>A scale is a set of notes in order, going up. Most songs are built from major or minor scales. A major scale has the pattern whole, whole, half, whole, whole, whole, half (W W H W W W H). The natural minor scale is W H W W H W W. Harmonic minor raises the 7th note of natural minor. Melodic minor raises the 6th and 7th going up and plays natural minor coming down.</P>
            <Box>
                <div className="space-y-2">
                    <Pills value={tonic} onChange={setTonic} label="Starting note" options={ROOTS.map((r) => ({ id: r, label: r }))} />
                    <Pills value={type} onChange={setType} label="Scale type" options={(Object.keys(SCALE_TITLE) as ScaleType[]).map((t) => ({ id: t, label: SCALE_TITLE[t].replace(" (going up)", "") }))} />
                    <Pills value={clef} onChange={setClef} label="Clef" options={[{ id: "treble", label: "Treble clef" }, { id: "bass", label: "Bass clef" }]} />
                </div>
                <p className="mt-3 text-lg font-bold">
                    {tonic} {SCALE_TITLE[type].replace(" (going up)", "").toLowerCase()}: {scale.map(letterName).join(" ")}
                </p>
                <p className="text-sm text-muted-foreground">Steps: {stepPattern(type).join(" ")} (W = whole step, H = half step{type === "harmonic-minor" || type === "melodic-minor" ? ", W+H = three half steps" : ""})</p>
                <StaffView clef={clef} notes={scale.map((n) => ({ note: n }))} caption={`${tonic} ${type.replace("-", " ")}`} />
                <EarKeyboard lo={lo} hi={lo + 23} marks={marks} labels="c" onPress={(k) => sound.note(k)} label="Scale on the keyboard" />
                <div className="mt-2">
                    <PlayBtn onClick={play}>▶ Play the scale</PlayBtn>
                </div>
            </Box>
        </div>
    );
}

// ---------- key signatures and the circle of fifths ----------
function CircleLesson({ sound }: { sound: Sound }) {
    const [i, setI] = useState(0);
    const [mode, setMode] = useState<Mode>("major");
    const tonic = mode === "major" ? MAJOR_TONICS[i] : MINOR_TONICS[i];
    const count = keyCount(tonic, mode);
    const letters = keySignatureLetters(count);
    const scale = buildScale(N(`${tonic}4`), mode === "major" ? "major" : "natural-minor");
    return (
        <div>
            <Title icon="🔑">Key signatures and the circle of fifths</Title>
            <P>A key signature sits at the start of the staff and tells you which notes are sharp or flat all the way through. The circle of fifths shows how the keys connect. Moving clockwise goes up a perfect 5th and adds one sharp. Moving counter-clockwise goes down a 5th and adds one flat.</P>
            <P>Sharps always come in this order: F C G D A E B (Father Charles Goes Down And Ends Battle). Flats come in the reverse order: B E A D G C F. Each major key shares its signature with a relative minor, which starts on the 6th note.</P>
            <Box>
                <div className="grid gap-3 sm:grid-cols-2 sm:items-center">
                    <CircleOfFifths selected={i} onPick={(k) => { setI(k); sound.play(scaleEvents(buildScale(N(`${(mode === "major" ? MAJOR_TONICS : MINOR_TONICS)[k]}4`), mode === "major" ? "major" : "natural-minor").map(midiOf), 0.25)); }} />
                    <div>
                        <Pills value={mode} onChange={setMode} label="Mode" options={[{ id: "major", label: "Major" }, { id: "minor", label: "Minor" }]} />
                        <p className="mt-2 text-xl font-bold">
                            {tonic} {mode}
                        </p>
                        <p className="text-base">
                            {count === 0 ? "No sharps or flats." : `${Math.abs(count)} ${count > 0 ? "sharp" : "flat"}${Math.abs(count) > 1 ? "s" : ""}: ${letters.map((l) => l + (count > 0 ? "♯" : "♭")).join(" ")}`}
                        </p>
                        <p className="text-sm text-muted-foreground">Relative {mode === "major" ? "minor" : "major"}: {mode === "major" ? relativeMinor(tonic) : relativeMajor(tonic)}</p>
                        <p className="mt-1 text-sm">Scale: {scale.map(letterName).join(" ")}</p>
                    </div>
                </div>
                <div className="mt-3 grid gap-2 sm:grid-cols-2">
                    <StaffView clef="treble" keySig={count} caption="Treble clef" />
                    <StaffView clef="bass" keySig={count} caption="Bass clef" />
                </div>
            </Box>
        </div>
    );
}

// ---------- intervals ----------
const INTERVAL_CHOICES: [string, number][] = [["m", 2], ["M", 2], ["m", 3], ["M", 3], ["P", 4], ["A", 4], ["d", 5], ["P", 5], ["m", 6], ["M", 6], ["m", 7], ["M", 7], ["P", 8], ["M", 9], ["M", 10]];
function IntervalsLesson({ sound }: { sound: Sound }) {
    const [root, setRoot] = useState("C");
    const [ci, setCi] = useState(3);
    const [q, n] = INTERVAL_CHOICES[ci];
    const low = N(`${root}4`);
    const high = noteAbove(low, q, n);
    const info = intervalBetween(low, high);
    const marks: Record<number, KeyMark> = { [midiOf(low)]: "root", [midiOf(high)]: "sel" };
    const lo = Math.floor(midiOf(low) / 12) * 12;
    return (
        <div>
            <Title icon="📏">Intervals</Title>
            <P>An interval is the distance between two notes. Its number counts letter names, with both notes included: C up to E is C D E, so it is a 3rd. Its quality comes from the half steps: perfect (P), major (M), minor (m), augmented (A) or diminished (d). Seconds, thirds, sixths and sevenths can be major or minor. Unisons, fourths, fifths and octaves are perfect. An interval bigger than an octave is compound: a 10th is a 3rd plus an octave.</P>
            <Box>
                <Pills value={root} onChange={setRoot} label="Lower note" options={ROOTS.map((r) => ({ id: r, label: r }))} />
                <div className="mt-2">
                    <Pills value={ci} onChange={setCi} label="Interval" options={INTERVAL_CHOICES.map(([qq, nn], k) => ({ id: k, label: `${qq}${nn}` }))} />
                </div>
                <p className="mt-3 text-lg font-bold">
                    {noteName(low)} up to {noteName(high)}: {info.long} ({info.semitones} half steps)
                </p>
                {info.short === "A4" || info.short === "d5" ? <p className="text-sm text-muted-foreground">A tritone: an augmented 4th and a diminished 5th both span 6 half steps.</p> : null}
                <div className="grid gap-2 sm:grid-cols-[1fr_1.4fr]">
                    <StaffView clef="treble" notes={[{ note: low }, { note: high }]} layout="line" />
                    <EarKeyboard lo={lo} hi={lo + 26} marks={marks} labels="c" onPress={(k) => sound.note(k)} label="Interval on the keyboard" />
                </div>
                <div className="mt-2 flex flex-wrap gap-2">
                    <PlayBtn onClick={() => sound.play(intervalEvents(midiOf(low), info.semitones, "up"))}>▶ One after the other</PlayBtn>
                    <PlayBtn onClick={() => sound.play(intervalEvents(midiOf(low), info.semitones, "harmonic"))}>▶ Together</PlayBtn>
                </div>
            </Box>
        </div>
    );
}

// ---------- chords ----------
function ChordsLesson({ sound }: { sound: Sound }) {
    const [root, setRoot] = useState("C");
    const [quality, setQuality] = useState<ChordQuality>("maj");
    const [inv, setInv] = useState(0);
    const r = N(`${root}4`);
    const seventh = SEVENTHS.includes(quality);
    const notes = invertNotes(buildChord(r, quality), inv);
    const safeInv = Math.min(inv, notes.length - 1);
    const midis = notes.map(midiOf);
    return (
        <div>
            <Title icon="🎶">Chords</Title>
            <P>A chord is three or more notes that sound together. A triad stacks two thirds on a root: root, third, fifth. Major and minor triads are the common ones. A diminished triad is two minor thirds. An augmented triad is two major thirds. Add one more third on top to make a seventh chord. A chord is in root position when the root is lowest. Put the third lowest and it is in first inversion. Put the fifth lowest, second inversion. Seventh chords have a third inversion too.</P>
            <Box>
                <Pills value={root} onChange={setRoot} label="Root" options={ROOTS.map((x) => ({ id: x, label: x }))} />
                <div className="mt-2">
                    <Pills value={quality} onChange={(v) => { setQuality(v); setInv(0); }} label="Quality" options={(Object.keys(CHORD_QUALITIES) as ChordQuality[]).map((k) => ({ id: k, label: CHORD_QUALITIES[k].name }))} />
                </div>
                <div className="mt-2">
                    <Pills value={safeInv} onChange={setInv} label="Inversion" options={(seventh ? [0, 1, 2, 3] : [0, 1, 2]).map((k) => ({ id: k, label: INVERSION_NAMES[k] }))} />
                </div>
                <p className="mt-3 text-lg font-bold">
                    {chordName(r, quality)}: {buildChord(r, quality).map(letterName).join(" ")}
                    <span className="ml-2 text-sm font-normal text-muted-foreground">
                        {INVERSION_NAMES[safeInv]} (figured bass {seventh ? FIGURES_SEVENTH[safeInv] : FIGURES_TRIAD[safeInv] || "5/3"})
                    </span>
                </p>
                <div className="mt-2">
                    <ChordDiagram root={r} quality={quality} inversion={safeInv} onPress={(k) => sound.note(k)} />
                </div>
                <div className="mt-2 flex flex-wrap gap-2">
                    <PlayBtn onClick={() => sound.play(chordEvents(midis, "block"))}>▶ Together</PlayBtn>
                    <PlayBtn onClick={() => sound.play(chordEvents(midis, "arp"))}>▶ One by one</PlayBtn>
                </div>
            </Box>
        </div>
    );
}

// ---------- progressions ----------
function ProgressionsLesson({ sound }: { sound: Sound }) {
    const [tonic, setTonic] = useState("C");
    const [pid, setPid] = useState(PROGRESSIONS[0].id);
    const prog = PROGRESSIONS.find((p) => p.id === pid)!;
    const keyList = prog.mode === "major" ? ROOTS : ["A", "D", "E", "G", "C", "B", "F♯"];
    const key = { tonic: keyList.includes(tonic) ? tonic : keyList[0], mode: prog.mode };
    const chords = prog.numerals.map((nm) => chordFromNumeral(key, nm));
    const events: Ev[] = progressionEvents(key, prog.numerals);
    return (
        <div>
            <Title icon="🛤️">Chord progressions</Title>
            <P>A progression is a chain of chords. We name each chord with a Roman numeral for the scale degree of its root. Capital letters are major chords (I, IV, V). Small letters are minor chords (ii, vi). The little ° marks a diminished chord. The same numerals work in any key, so you can move a progression anywhere.</P>
            <P>In a major key the triads are I ii iii IV V vi vii°. In C major that is C, Dm, Em, F, G, Am, B°.</P>
            <Box>
                <Pills value={pid} onChange={setPid} label="Progression" options={PROGRESSIONS.map((p) => ({ id: p.id, label: p.title }))} />
                <div className="mt-2">
                    <Pills value={key.tonic} onChange={setTonic} label="Key" options={keyList.map((x) => ({ id: x, label: `${x}${prog.mode === "minor" ? "m" : ""}` }))} />
                </div>
                <p className="mt-2 text-sm text-muted-foreground">{prog.note}</p>
                <div className="mt-3 grid gap-2 sm:grid-cols-4">
                    {chords.map((c, i) => (
                        <button key={i} type="button" onClick={() => sound.play(progressionEvents(key, [prog.numerals[i]]))} className="rounded-2xl border-2 border-border bg-card px-3 py-3 text-center hover:bg-accent">
                            <span className="block text-sm font-semibold text-muted-foreground">{romanNumeral(key, c.root, c.quality)}</span>
                            <span className="block text-2xl font-bold">{c.name}</span>
                            <span className="block text-xs text-muted-foreground">{c.notes.map(letterName).join(" ")}</span>
                        </button>
                    ))}
                </div>
                <div className="mt-2">
                    <PlayBtn onClick={() => sound.play(events)}>▶ Play the progression</PlayBtn>
                </div>
            </Box>
        </div>
    );
}

// ---------- rhythm ----------
const sigPattern: Record<string, boolean[]> = { "2/4": [true, false, true, false], "3/4": [true, false, true, false, true, false], "4/4": [true, false, true, false, true, false, true, false], "6/8": [true, false, false, true, false, false] };
function RhythmLesson({ sound }: { sound: Sound }) {
    const [sig, setSig] = useState("4/4");
    const ts = TIME_SIGS.find((t) => t.id === sig)!;
    const [grid, setGrid] = useState<boolean[]>([true, false, true, false, true, true, true, false]);
    const g = grid.length === slotsPerBar(ts) ? grid : sigPattern[sig];
    const beatSlots = sig === "6/8" ? 3 : 2;
    return (
        <div>
            <Title icon="🥁">Rhythm and time signatures</Title>
            <P>Rhythm is how long each note lasts. Note values are fractions of each other: a whole note lasts as long as two half notes, four quarter notes or eight eighth notes. A dot after a note adds half of its length.</P>
            <div className="mt-3 overflow-x-auto">
                <table className="w-full min-w-[28rem] text-left text-base">
                    <thead>
                        <tr className="border-b-2 border-border text-sm text-muted-foreground">
                            <th className="py-1 pr-3">Note</th>
                            <th className="pr-3">Symbol</th>
                            <th className="pr-3">Beats in 4/4</th>
                            <th>Length</th>
                        </tr>
                    </thead>
                    <tbody>
                        {NOTE_VALUES.map((v) => (
                            <tr key={v.id} className="border-b border-border">
                                <td className="py-1 pr-3 font-semibold">{v.name}</td>
                                <td className="pr-3 text-2xl">{v.symbol}</td>
                                <td className="pr-3">{v.beats}</td>
                                <td>
                                    <span className="inline-block h-3 rounded bg-primary" style={{ width: `${v.units * 12}px` }} />
                                </td>
                            </tr>
                        ))}
                    </tbody>
                </table>
            </div>
            <P>A time signature has two numbers. The top says how many beats are in a bar. The bottom says which note gets one beat: 4 is a quarter note and 8 is an eighth note. 4/4 has four quarter-note beats. 3/4 has three. 6/8 has six eighth notes, felt as two big beats of three.</P>
            <Box>
                <Pills value={sig} onChange={setSig} label="Time signature" options={TIME_SIGS.map((t) => ({ id: t.id, label: t.id }))} />
                <p className="mt-2 text-sm text-muted-foreground">{ts.feel}</p>
                <div className="mt-3">
                    <RhythmGrid slots={slotsPerBar(ts)} beatSlots={beatSlots} value={g} onToggle={(i) => setGrid(g.map((v, j) => (j === i ? !v : v)))} />
                </div>
                <div className="mt-3 flex flex-wrap justify-center gap-2">
                    <PlayBtn onClick={() => sound.play(rhythmEvents(g, sig === "6/8" ? 120 : 80, { countIn: ts.beatsPerBar, beatSlots }))}>▶ Play with a count-in</PlayBtn>
                </div>
            </Box>
        </div>
    );
}

// ---------- words ----------
function WordsLesson({ sound }: { sound: Sound }) {
    const [bpm, setBpm] = useState(90);
    return (
        <div>
            <Title icon="🔊">Dynamics and tempo</Title>
            <P>Dynamics say how loud to play. Most are short Italian words. Tempo words say how fast. Beats per minute (BPM) puts a number on it: 60 BPM is one beat every second.</P>
            <div className="mt-3 grid gap-4 md:grid-cols-2">
                <table className="w-full text-left text-base">
                    <thead>
                        <tr className="border-b-2 border-border text-sm text-muted-foreground">
                            <th className="py-1">Sign</th>
                            <th>Word</th>
                            <th>Meaning</th>
                        </tr>
                    </thead>
                    <tbody>
                        {DYNAMICS.map((d) => (
                            <tr key={d.sym} className="border-b border-border">
                                <td className="py-1 font-serif text-lg font-bold italic">{d.sym}</td>
                                <td>{d.word}</td>
                                <td>{d.meaning}</td>
                            </tr>
                        ))}
                    </tbody>
                </table>
                <table className="w-full text-left text-base">
                    <thead>
                        <tr className="border-b-2 border-border text-sm text-muted-foreground">
                            <th className="py-1">Word</th>
                            <th>Meaning</th>
                            <th>BPM</th>
                        </tr>
                    </thead>
                    <tbody>
                        {TEMPO_WORDS.map((t) => (
                            <tr key={t.word} className="border-b border-border">
                                <td className="py-1 font-semibold">{t.word}</td>
                                <td>{t.meaning}</td>
                                <td className="text-sm text-muted-foreground">{t.bpm}</td>
                            </tr>
                        ))}
                    </tbody>
                </table>
            </div>
            <p className="mt-1 text-xs text-muted-foreground">BPM ranges are rough. They differ between books and composers.</p>
            <Box>
                <label className="flex flex-wrap items-center gap-3 text-base font-semibold">
                    Metronome: {bpm} BPM
                    <input type="range" min={40} max={200} value={bpm} onChange={(e) => setBpm(Number(e.target.value))} className="min-w-40 flex-1" />
                </label>
                <div className="mt-2">
                    <PlayBtn onClick={() => sound.play(rhythmEvents([true, false, true, false, true, false, true, false], bpm))}>▶ Four clicks</PlayBtn>
                </div>
            </Box>
        </div>
    );
}

// ---------- tunes ----------
function TunesLesson({ sound }: { sound: Sound }) {
    return (
        <div>
            <Title icon="🎵">Tunes to hear</Title>
            <P>Listen with your eyes on the notes. These tunes are traditional or public-domain themes, plus short pieces composed for this game. Try to sing the first note, then find the next one by ear.</P>
            <div className="mt-3 grid gap-3 md:grid-cols-2">
                {TUNES.map((t) => {
                    const notes = tuneNotes(t);
                    const names = t.notes.map(([n]) => n.replace("b", "♭"));
                    const clef = clefOf(notes[0][0]);
                    return (
                        <div key={t.id} className="rounded-2xl border-2 border-border bg-background p-3">
                            <h3 className="font-bold">{t.title}</h3>
                            <p className="text-xs text-muted-foreground">
                                {t.source} · {t.key}
                            </p>
                            <p className="mt-1 text-sm">{t.about}</p>
                            <p className="mt-1 break-words text-sm font-semibold">{names.join(" ")}</p>
                            <div className="mt-1">
                                <StaffView clef={clef} notes={t.notes.slice(0, 6).map(([n]) => ({ note: N(n) }))} caption="First notes" />
                            </div>
                            <PlayBtn onClick={() => sound.play(tuneEvents(notes, 0.45))}>▶ Play</PlayBtn>
                        </div>
                    );
                })}
            </div>
        </div>
    );
}
