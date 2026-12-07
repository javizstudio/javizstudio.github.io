// Chemistry Lab levels. Each level has a story, a goal and a tip, and is checked by the pure function solved(level, state).
import { TABLE_ELEMENTS, byZ } from "./elements";
import { charge, electronsToNoble, gramsOf, isSimplestBalance, mixPH, molarMass, moleculeOk, outerElectrons, outerShellFull, react, type AtomState, type Bond, type Equation } from "./engine";

export type World = { title: string; icon: string; blurb: string; color: string };

export const WORLDS: World[] = [
    { title: "Build an atom", icon: "⚛️", blurb: "Add protons, neutrons and electrons. See the shells fill up.", color: "#f97316" },
    { title: "Periodic table", icon: "🧩", blurb: "Elements sit in families. Find them on the map.", color: "#a855f7" },
    { title: "Molecules and bonds", icon: "🔗", blurb: "Join atoms so every atom has the right number of bonds.", color: "#0ea5e9" },
    { title: "Balance equations", icon: "⚖️", blurb: "Atoms never vanish. Make both sides match.", color: "#22c55e" },
    { title: "Acids and bases", icon: "🧪", blurb: "Mix liquids and watch the pH and the colour change.", color: "#ec4899" },
    { title: "Moles and reactions", icon: "🔥", blurb: "Count atoms by weighing them. Find what runs out first.", color: "#ef4444" },
];

type Base = { id: string; world: number; title: string; story: string; goal: string; tip: string };

export type AtomGoal = { sym?: string; mass?: number; charge?: number; full?: boolean };

export type Level = Base &
    (
        | { kind: "atom"; start: AtomState; want: AtomGoal; solution: AtomState }
        | { kind: "table"; target: number[] }
        | { kind: "molecule"; atoms: string[]; pos: [number, number][]; solution: Bond[] }
        | { kind: "ionic"; metal: string; nonmetals: string[] }
        | ({ kind: "balance"; solution: number[] } & Equation)
        | { kind: "acid"; ca: number; cb: number; start: { va: number; vb: number }; lo: number; hi: number; solution: { va: number; vb: number } }
        | { kind: "kitchen"; items: { id: string; name: string; pH: number }[] }
        | { kind: "weigh"; formula: string; moles: number }
        | ({ kind: "need"; known: number; grams: number; want: number /* species index: reactants first, then products */ } & Equation)
        | ({ kind: "limit"; grams: number[] } & Equation)
    );

export type State =
    | ({ kind: "atom" } & AtomState)
    | { kind: "table"; picked: number[] }
    | { kind: "molecule"; bonds: Bond[] }
    | { kind: "ionic"; got: number[] }
    | { kind: "balance"; coeffs: number[] }
    | { kind: "acid"; va: number; vb: number }
    | { kind: "kitchen"; guess: Record<string, number> }
    | { kind: "weigh"; grams: number }
    | { kind: "need"; grams: number }
    | { kind: "limit"; limiting: number; grams: number };

/** How close a weighed answer has to be (as a fraction) */
export const TOLERANCE = 0.02;
/** How close a kitchen pH guess has to be */
export const PH_TOLERANCE = 1;
/** Volume range of the acid and base sliders in mL */
export const MAX_ML = 100;

const mol = (atoms: string[], pos: [number, number][], solution: Bond[], b: Base): Level => ({ ...b, kind: "molecule", atoms, pos, solution });

export const LEVELS: Level[] = [
    // ---------- 0: build an atom ----------
    {
        id: "atom-hydrogen",
        world: 0,
        kind: "atom",
        title: "Hello, hydrogen",
        story: "Every atom has a tiny nucleus with protons. The number of protons decides which element it is. One proton makes hydrogen.",
        goal: "Make a neutral hydrogen atom.",
        tip: "1 proton = hydrogen. A neutral atom has as many electrons as protons.",
        start: { p: 0, n: 0, e: 0 },
        want: { sym: "H", charge: 0 },
        solution: { p: 1, n: 0, e: 1 },
    },
    {
        id: "atom-carbon12",
        world: 0,
        kind: "atom",
        title: "Carbon-12",
        story: "Carbon is in diamonds, pencils and you. The 12 in carbon-12 is the mass number: protons plus neutrons.",
        goal: "Make a neutral carbon atom with mass number 12.",
        tip: "Carbon has 6 protons. 6 protons + 6 neutrons = 12.",
        start: { p: 1, n: 0, e: 1 },
        want: { sym: "C", mass: 12, charge: 0 },
        solution: { p: 6, n: 6, e: 6 },
    },
    {
        id: "atom-deuterium",
        world: 0,
        kind: "atom",
        title: "Heavy hydrogen",
        story: "Atoms of one element can have different numbers of neutrons. These twins are called isotopes. Heavy hydrogen is used in some science labs.",
        goal: "Make a neutral hydrogen atom with mass number 2.",
        tip: "Isotopes have the same protons but different neutrons. Hydrogen-2 is called deuterium.",
        start: { p: 1, n: 0, e: 1 },
        want: { sym: "H", mass: 2, charge: 0 },
        solution: { p: 1, n: 1, e: 1 },
    },
    {
        id: "atom-sodium-ion",
        world: 0,
        kind: "atom",
        title: "Sodium gives one away",
        story: "Sodium has one lonely electron in its outer shell. It loves to give it away. Then the atom has one more proton than electrons.",
        goal: "Make a Na⁺ ion.",
        tip: "Charge = protons − electrons. Losing one electron makes a +1 ion. The number of protons never changes in chemistry.",
        start: { p: 11, n: 12, e: 11 },
        want: { sym: "Na", charge: 1 },
        solution: { p: 11, n: 12, e: 10 },
    },
    {
        id: "atom-neon-full",
        world: 0,
        kind: "atom",
        title: "Fill neon's shell",
        story: "Shells hold 2, then 8, then 8 electrons. Neon has two shells and likes them completely full. That is why neon hardly reacts.",
        goal: "Give this neon atom the right number of electrons so the outer shell is full and the atom is neutral.",
        tip: "A full outer shell is very stable. Noble gases all have one.",
        start: { p: 10, n: 10, e: 8 },
        want: { sym: "Ne", charge: 0, full: true },
        solution: { p: 10, n: 10, e: 10 },
    },
    {
        id: "atom-chloride",
        world: 0,
        kind: "atom",
        title: "Chlorine takes one",
        story: "Chlorine is one electron short of a full outer shell. It grabs one from sodium. Together they make table salt.",
        goal: "Make a chloride ion, Cl⁻, with a full outer shell.",
        tip: "Chloride has 18 electrons, the same as argon: shells 2, 8, 8.",
        start: { p: 17, n: 18, e: 17 },
        want: { sym: "Cl", charge: -1, full: true },
        solution: { p: 17, n: 18, e: 18 },
    },
    {
        id: "atom-oxide",
        world: 0,
        kind: "atom",
        title: "Oxide, a double gain",
        story: "Oxygen has 6 electrons in its outer shell. It needs 2 more to fill it up. That makes an ion with charge 2−.",
        goal: "Make an oxide ion, O²⁻, with a full outer shell.",
        tip: "Oxide has 10 electrons, just like neon. Atoms and ions with the same electrons have the same shells.",
        start: { p: 8, n: 8, e: 8 },
        want: { sym: "O", charge: -2, full: true },
        solution: { p: 8, n: 8, e: 10 },
    },

    // ---------- 1: periodic table ----------
    {
        id: "table-noble",
        world: 1,
        kind: "table",
        title: "Noble gases",
        story: "The far right column holds the noble gases. They are shy and almost never join in reactions. Balloons use one of them.",
        goal: "Tap every noble gas in the table (column 18).",
        tip: "Helium, neon, argon and krypton all have full outer shells.",
        target: [2, 10, 18, 36],
    },
    {
        id: "table-eleven",
        world: 1,
        kind: "table",
        title: "Who has 11 protons?",
        story: "The atomic number is the number of protons. It is also the order of the elements in the table.",
        goal: "Tap the element with atomic number 11.",
        tip: "It is sodium, Na. Its symbol comes from the Latin word natrium.",
        target: [11],
    },
    {
        id: "table-halogens",
        world: 1,
        kind: "table",
        title: "The halogens",
        story: "Column 17 has the halogens. Each is one electron short of a full shell, so they are very eager to react.",
        goal: "Tap every halogen up to krypton.",
        tip: "Fluorine, chlorine and bromine. Chlorine is in swimming pool water.",
        target: [9, 17, 35],
    },
    {
        id: "table-period2",
        world: 1,
        kind: "table",
        title: "Row number two",
        story: "A row is called a period. The period number tells you how many shells the atoms have.",
        goal: "Tap all the elements in period 2. It is the second row.",
        tip: "Period 2 runs from lithium (3) to neon (10). Each atom has 2 shells.",
        target: [3, 4, 5, 6, 7, 8, 9, 10],
    },
    {
        id: "table-first-column",
        world: 1,
        kind: "table",
        title: "One outer electron",
        story: "Elements in the same column have the same number of outer electrons. That is why they behave alike.",
        goal: "Tap all the elements in the first column (group 1). They each have 1 outer electron.",
        tip: "Group 1 is hydrogen, lithium, sodium and potassium. The metals are the alkali metals and they react fiercely with water.",
        target: [1, 3, 11, 19],
    },
    {
        id: "table-metalloids",
        world: 1,
        kind: "table",
        title: "Half metal, half not",
        story: "Metalloids sit on a staircase between the metals and the nonmetals. Silicon, in computer chips, is one.",
        goal: "Tap the four metalloids in this table.",
        tip: "Boron, silicon, germanium and arsenic. They conduct electricity a bit, which is useful for electronics.",
        target: [5, 14, 32, 33],
    },

    // ---------- 2: molecules and bonds ----------
    mol(["H", "H"], [[170, 180], [430, 180]], [[0, 1, 1]], {
        id: "mol-h2",
        world: 2,
        title: "Hydrogen gas, H₂",
        story: "Each atom has a number of bonds it wants. Hydrogen wants 1. Two hydrogen atoms can share one bond and both are happy.",
        goal: "Tap one atom, then another, to join them. Give every atom its bonds.",
        tip: "A bond is a pair of shared electrons. H₂ is the lightest gas there is.",
    }),
    mol(["O", "H", "H"], [[300, 90], [130, 270], [470, 270]], [[0, 1, 1], [0, 2, 1]], {
        id: "mol-h2o",
        world: 2,
        title: "Water, H₂O",
        story: "Oxygen wants 2 bonds. Each hydrogen wants 1. What a good fit!",
        goal: "Build H₂O. Every atom needs all its bonds, and no more.",
        tip: "The little number on each atom shows how many bonds it still wants. Zero and green means it is happy.",
    }),
    mol(["N", "H", "H", "H"], [[300, 90], [110, 260], [300, 290], [490, 260]], [[0, 1, 1], [0, 2, 1], [0, 3, 1]], {
        id: "mol-nh3",
        world: 2,
        title: "Ammonia, NH₃",
        story: "Nitrogen wants 3 bonds. Ammonia is used to make plant food.",
        goal: "Build NH₃.",
        tip: "Nitrogen has 5 outer electrons and shares 3 of them. That is why it makes 3 bonds.",
    }),
    mol(["C", "H", "H", "H", "H"], [[300, 180], [110, 80], [490, 80], [110, 290], [490, 290]], [[0, 1, 1], [0, 2, 1], [0, 3, 1], [0, 4, 1]], {
        id: "mol-ch4",
        world: 2,
        title: "Methane, CH₄",
        story: "Carbon wants 4 bonds. That makes carbon a great building block. Methane is the gas in a kitchen stove.",
        goal: "Build CH₄.",
        tip: "Carbon has 4 outer electrons. It can make 4 bonds, which is why it builds so many molecules.",
    }),
    mol(["O", "C", "O"], [[110, 100], [300, 270], [490, 100]], [[0, 1, 2], [1, 2, 2]], {
        id: "mol-co2",
        world: 2,
        title: "Carbon dioxide, CO₂",
        story: "Carbon needs 4 bonds, but each oxygen only wants 2. Tap two atoms again to make a double bond.",
        goal: "Build CO₂. Tap a pair more than once to change the bond from single to double to triple.",
        tip: "A double bond shares 2 pairs of electrons. Carbon has two double bonds, so 2 + 2 = 4.",
    }),
    mol(["N", "N"], [[160, 190], [440, 190]], [[0, 1, 3]], {
        id: "mol-n2",
        world: 2,
        title: "Nitrogen gas, N₂",
        story: "Each nitrogen wants 3 bonds, but there is only one other atom to bond with. A triple bond is the answer.",
        goal: "Build N₂ with a triple bond.",
        tip: "The triple bond is very strong. That is why the air around you is mostly lazy nitrogen.",
    }),
    mol(["C", "C", "H", "H", "H", "H"], [[220, 180], [380, 180], [90, 80], [90, 290], [510, 80], [510, 290]], [[0, 1, 2], [0, 2, 1], [0, 3, 1], [1, 4, 1], [1, 5, 1]], {
        id: "mol-c2h4",
        world: 2,
        title: "Ethene, C₂H₄",
        story: "Two carbons and four hydrogens. Plants make ethene to help fruit ripen.",
        goal: "Build C₂H₄. Each carbon gets two hydrogens and the carbons share a double bond.",
        tip: "Each carbon has 2 bonds to hydrogen and a double bond to the other carbon: 1 + 1 + 2 = 4.",
    }),
    {
        id: "ion-nacl",
        world: 2,
        kind: "ionic",
        title: "Salt, NaCl",
        story: "Not every bond is shared. Sodium gives its outer electron to chlorine. Then the two ions stick together because plus and minus attract.",
        goal: "Move electrons from sodium to chlorine so both end up with full outer shells.",
        tip: "This is an ionic bond. Sodium becomes Na⁺ and chlorine becomes Cl⁻.",
        metal: "Na",
        nonmetals: ["Cl"],
    },
    {
        id: "ion-mgcl2",
        world: 2,
        kind: "ionic",
        title: "Magnesium chloride, MgCl₂",
        story: "Magnesium has 2 outer electrons. Each chlorine only takes one. So one magnesium needs two chlorines.",
        goal: "Pass the electrons so that magnesium loses all its outer electrons and each chlorine has a full shell.",
        tip: "Mg²⁺ with two Cl⁻. The charges add up to zero, which is why the formula is MgCl₂.",
        metal: "Mg",
        nonmetals: ["Cl", "Cl"],
    },

    // ---------- 3: balance equations ----------
    {
        id: "bal-water",
        world: 3,
        kind: "balance",
        title: "Make water",
        story: "In a reaction, atoms are only rearranged. None are made or lost. So both sides need the same count of each atom.",
        goal: "Balance the equation with the smallest whole numbers.",
        tip: "Fix the oxygen first with a 2 in front of H₂O, then fix the hydrogen.",
        reactants: ["H2", "O2"],
        products: ["H2O"],
        solution: [2, 1, 2],
    },
    {
        id: "bal-ammonia",
        world: 3,
        kind: "balance",
        title: "Ammonia from air",
        story: "Farmers use ammonia for fertiliser. It is made from nitrogen and hydrogen.",
        goal: "Balance N₂ + H₂ → NH₃.",
        tip: "N₂ has 2 nitrogen atoms, so you need 2 NH₃. Then 6 hydrogen atoms are on the right.",
        reactants: ["N2", "H2"],
        products: ["NH3"],
        solution: [1, 3, 2],
    },
    {
        id: "bal-methane",
        world: 3,
        kind: "balance",
        title: "Burn methane",
        story: "Burning gas in a stove gives carbon dioxide and water. Oxygen from the air is used up.",
        goal: "Balance CH₄ + O₂ → CO₂ + H₂O.",
        tip: "Carbon is already fine. Fix hydrogen (2 H₂O), then count oxygen.",
        reactants: ["CH4", "O2"],
        products: ["CO2", "H2O"],
        solution: [1, 2, 1, 2],
    },
    {
        id: "bal-neutralise",
        world: 3,
        kind: "balance",
        title: "Lime meets acid",
        story: "Calcium hydroxide is a base. It reacts with hydrochloric acid and makes a salt and water. Watch the brackets: Ca(OH)₂ has 2 O and 2 H.",
        goal: "Balance Ca(OH)₂ + HCl → CaCl₂ + H₂O.",
        tip: "Count chlorine first: CaCl₂ needs 2 HCl. Then 2 + 2 hydrogens give 2 water.",
        reactants: ["Ca(OH)2", "HCl"],
        products: ["CaCl2", "H2O"],
        solution: [1, 2, 1, 2],
    },
    {
        id: "bal-propane",
        world: 3,
        kind: "balance",
        title: "Camping gas",
        story: "Propane fuels camping stoves. It makes a lot of carbon dioxide and water.",
        goal: "Balance C₃H₈ + O₂ → CO₂ + H₂O.",
        tip: "Carbon first (3 CO₂), then hydrogen (4 H₂O), and oxygen last: 6 + 4 = 10 atoms, so 5 O₂.",
        reactants: ["C3H8", "O2"],
        products: ["CO2", "H2O"],
        solution: [1, 5, 3, 4],
    },
    {
        id: "bal-alumina",
        world: 3,
        kind: "balance",
        title: "Aluminium rusts",
        story: "Aluminium grows a thin skin of aluminium oxide in air. It protects the metal underneath.",
        goal: "Balance Al + O₂ → Al₂O₃.",
        tip: "The oxygen counts 2 and 3 meet at 6. So 3 O₂ and 2 Al₂O₃, then 4 Al.",
        reactants: ["Al", "O2"],
        products: ["Al2O3"],
        solution: [4, 3, 2],
    },
    {
        id: "bal-iron",
        world: 3,
        kind: "balance",
        title: "Make iron",
        story: "In a blast furnace, carbon monoxide takes the oxygen away from iron ore. What is left is iron metal.",
        goal: "Balance Fe₂O₃ + CO → Fe + CO₂.",
        tip: "Fe₂O₃ gives 2 Fe. Its 3 oxygens go to 3 CO, which make 3 CO₂.",
        reactants: ["Fe2O3", "CO"],
        products: ["Fe", "CO2"],
        solution: [1, 3, 2, 3],
    },
    {
        id: "bal-sulfate",
        world: 3,
        kind: "balance",
        title: "Boss: swap partners",
        story: "Two compounds swap parts. Al₂(SO₄)₃ has 2 aluminium and 3 sulfate groups. Treat SO₄ as one block and count it.",
        goal: "Balance Al₂(SO₄)₃ + Ca(OH)₂ → Al(OH)₃ + CaSO₄.",
        tip: "Start with aluminium (2 Al(OH)₃). Then sulfate needs 3 CaSO₄, so you need 3 Ca(OH)₂.",
        reactants: ["Al2(SO4)3", "Ca(OH)2"],
        products: ["Al(OH)3", "CaSO4"],
        solution: [1, 3, 2, 3],
    },

    // ---------- 4: acids and bases ----------
    {
        id: "acid-neutral",
        world: 4,
        kind: "acid",
        title: "Make it neutral",
        story: "Acid has a pH below 7. Base has a pH above 7. Mix the same amount of acid and base and they cancel out into water and salt.",
        goal: "Add base until the pH is exactly 7. Both liquids are 0.10 mol/L.",
        tip: "Neutral means the moles of H⁺ and OH⁻ are equal. With the same strength, that means the same volume.",
        ca: 0.1,
        cb: 0.1,
        start: { va: 50, vb: 0 },
        lo: 7,
        hi: 7,
        solution: { va: 50, vb: 50 },
    },
    {
        id: "acid-weak-acid",
        world: 4,
        kind: "acid",
        title: "Just a bit sour",
        story: "Lemon juice is around pH 2. Let's make something almost that sour, starting with too much base.",
        goal: "Make a mixture with a pH between 2 and 3. Both liquids are 0.10 mol/L.",
        tip: "pH 2 to 3 means [H⁺] between 0.01 and 0.001 mol/L. A tiny bit of acid is left over.",
        ca: 0.1,
        cb: 0.1,
        start: { va: 50, vb: 50 },
        lo: 2,
        hi: 3,
        solution: { va: 50, vb: 42 },
    },
    {
        id: "acid-soapy",
        world: 4,
        kind: "acid",
        title: "Soapy water",
        story: "Soap is a base. Its pH is around 10 to 12. Too much base makes the indicator turn blue and purple.",
        goal: "Make a mixture with a pH between 11 and 12. Both liquids are 0.10 mol/L.",
        tip: "For excess base, use pOH = −log₁₀[OH⁻], then pH = 14 − pOH.",
        ca: 0.1,
        cb: 0.1,
        start: { va: 50, vb: 0 },
        lo: 11,
        hi: 12,
        solution: { va: 50, vb: 60 },
    },
    {
        id: "acid-strong",
        world: 4,
        kind: "acid",
        title: "Strong acid, weak dose",
        story: "This time the acid is 1.0 mol/L, ten times stronger than the base (0.10 mol/L). The same volumes will not cancel out.",
        goal: "Make the solution exactly pH 7.",
        tip: "Acid moles = 1.0 × volume. Base moles = 0.1 × volume. So you need ten times as much base as acid.",
        ca: 1,
        cb: 0.1,
        start: { va: 10, vb: 10 },
        lo: 7,
        hi: 7,
        solution: { va: 10, vb: 100 },
    },
    {
        id: "kitchen-ph",
        world: 4,
        kind: "kitchen",
        title: "Kitchen pH",
        story: "You find acids and bases at home too. Drag each pointer to where you think the thing sits on the pH scale.",
        goal: "Put every item within 1 pH step of its true value.",
        tip: "Lemon juice about 2, vinegar about 2.5, pure water 7, baking soda in water about 8.3, soap about 10.",
        items: [
            { id: "lemon", name: "Lemon juice", pH: 2 },
            { id: "vinegar", name: "Vinegar", pH: 2.5 },
            { id: "water", name: "Pure water", pH: 7 },
            { id: "soda", name: "Baking soda", pH: 8.3 },
            { id: "soap", name: "Soap", pH: 10 },
        ],
    },

    // ---------- 5: moles and reactions ----------
    {
        id: "mole-water",
        world: 5,
        kind: "weigh",
        title: "Weigh two moles of water",
        story: "A mole is a huge fixed number of particles (6.02 × 10²³). Its mass in grams is the molar mass. For water that is 2 × 1.008 + 15.999.",
        goal: "Set the scale to the mass of 2 mol of H₂O. You may be off by 2%.",
        tip: "mass = moles × molar mass. 2 × 18.015 = 36.03 g.",
        formula: "H2O",
        moles: 2,
    },
    {
        id: "mole-glucose",
        world: 5,
        kind: "weigh",
        title: "A tenth of a mole of sugar",
        story: "Glucose, C₆H₁₂O₆, is a sugar in your blood. Add up 6 carbons, 12 hydrogens and 6 oxygens to get its molar mass.",
        goal: "Set the scale to the mass of 0.1 mol of glucose. You may be off by 2%.",
        tip: "Molar mass = 180.156 g/mol. A tenth of that is about 18 g.",
        formula: "C6H12O6",
        moles: 0.1,
    },
    {
        id: "mole-oxygen-need",
        world: 5,
        kind: "need",
        title: "Burn the methane",
        story: "CH₄ + 2 O₂ → CO₂ + 2 H₂O. One mole of methane needs two moles of oxygen. So grams need a trip through moles.",
        goal: "How many grams of O₂ burn 16 g of CH₄ completely? You may be off by 2%.",
        tip: "16 g CH₄ is about 1 mol. It needs 2 mol of O₂. 2 × 32 = 64 g.",
        reactants: ["CH4", "O2"],
        products: ["CO2", "H2O"],
        known: 0,
        grams: 16,
        want: 1,
    },
    {
        id: "mole-limit-water",
        world: 5,
        kind: "limit",
        title: "What runs out? Water",
        story: "In the reactor 4 g of H₂ meets 16 g of O₂. The reaction stops when one of them is gone. That one is the limiting reagent.",
        goal: "Pick the reagent that runs out. Then set how many grams of water are made.",
        tip: "16 g O₂ = 0.5 mol. It needs 1 mol H₂ but there are almost 2 mol. So O₂ runs out. 0.5 mol O₂ makes 1 mol (18 g) of water.",
        reactants: ["H2", "O2"],
        products: ["H2O"],
        grams: [4, 16],
    },
    {
        id: "mole-limit-ammonia",
        world: 5,
        kind: "limit",
        title: "What runs out? Ammonia",
        story: "N₂ + 3 H₂ → 2 NH₃. Here 28 g of N₂ meets 3 g of H₂. Hydrogen is light, so 3 g is not many moles.",
        goal: "Pick the reagent that runs out. Then set how many grams of ammonia are made.",
        tip: "3 g H₂ is about 1.5 mol. It can only react with 0.5 mol of N₂, so H₂ runs out and about 1 mol NH₃ (17 g) forms.",
        reactants: ["N2", "H2"],
        products: ["NH3"],
        grams: [28, 3],
    },
];

// ---------- start states, answers and checking ----------

export function startState(level: Level): State {
    switch (level.kind) {
        case "atom":
            return { kind: "atom", ...level.start };
        case "table":
            return { kind: "table", picked: [] };
        case "molecule":
            return { kind: "molecule", bonds: [] };
        case "ionic":
            return { kind: "ionic", got: level.nonmetals.map(() => 0) };
        case "balance":
            return { kind: "balance", coeffs: [...level.reactants, ...level.products].map(() => 1) };
        case "acid":
            return { kind: "acid", ...level.start };
        case "kitchen":
            return { kind: "kitchen", guess: Object.fromEntries(level.items.map((i) => [i.id, 7])) };
        case "weigh":
            return { kind: "weigh", grams: 0 };
        case "need":
            return { kind: "need", grams: 0 };
        case "limit":
            return { kind: "limit", limiting: -1, grams: 0 };
    }
}

/** The grams a weigh, need or limit level is asking for */
export function targetGrams(level: Level): number {
    if (level.kind === "weigh") return level.moles * molarMass(level.formula);
    if (level.kind === "need") return gramsOf(level, level.known, level.grams, level.want);
    if (level.kind === "limit") return react(level, level.grams).productGrams[0];
    throw new Error("no target grams for this level");
}

/** Which reagent runs out first in a limit level */
export const limitingReagent = (level: Level & { kind: "limit" }) => react(level, level.grams).limiting;

const within = (got: number, want: number) => Math.abs(got - want) <= TOLERANCE * want;

/** The atom the player builds matches the goal */
export function atomMatches(a: AtomState, want: AtomGoal): boolean {
    if (want.sym !== undefined && byZ(a.p)?.sym !== want.sym) return false;
    if (want.mass !== undefined && a.p + a.n !== want.mass) return false;
    if (want.charge !== undefined && charge(a) !== want.charge) return false;
    if (want.full && !outerShellFull(a.e)) return false;
    return true;
}

export function solved(level: Level, state: State): boolean {
    if (level.kind !== state.kind) return false;
    switch (level.kind) {
        case "atom": {
            const s = state as { kind: "atom" } & AtomState;
            return atomMatches(s, level.want);
        }
        case "table": {
            const picked = new Set((state as { picked: number[] }).picked);
            return picked.size === level.target.length && level.target.every((z) => picked.has(z)) && [...picked].every((z) => TABLE_ELEMENTS.some((e) => e.z === z));
        }
        case "molecule":
            return moleculeOk(level.atoms, (state as { bonds: Bond[] }).bonds);
        case "ionic": {
            const got = (state as { got: number[] }).got;
            if (got.length !== level.nonmetals.length) return false;
            const metalZ = TABLE_ELEMENTS.find((e) => e.sym === level.metal)!.z;
            const needs = level.nonmetals.map((s) => electronsToNoble(TABLE_ELEMENTS.find((e) => e.sym === s)!.z));
            return got.every((g, i) => g === needs[i]) && got.reduce((a, b) => a + b, 0) === outerElectrons(metalZ);
        }
        case "balance":
            return isSimplestBalance(level, (state as { coeffs: number[] }).coeffs);
        case "acid": {
            const s = state as { va: number; vb: number };
            if (s.va + s.vb <= 0) return false;
            const { pH } = mixPH(level.ca, s.va, level.cb, s.vb);
            return pH >= level.lo && pH <= level.hi;
        }
        case "kitchen": {
            const guess = (state as { guess: Record<string, number> }).guess;
            return level.items.every((i) => typeof guess[i.id] === "number" && Math.abs(guess[i.id] - i.pH) <= PH_TOLERANCE);
        }
        case "weigh":
        case "need":
            return within((state as { grams: number }).grams, targetGrams(level));
        case "limit": {
            const s = state as { limiting: number; grams: number };
            return s.limiting === limitingReagent(level) && within(s.grams, targetGrams(level));
        }
    }
}

/** A state that solves the level, for tests and the hint button */
export function solutionState(level: Level): State {
    switch (level.kind) {
        case "atom":
            return { kind: "atom", ...level.solution };
        case "table":
            return { kind: "table", picked: [...level.target] };
        case "molecule":
            return { kind: "molecule", bonds: level.solution };
        case "ionic": {
            return { kind: "ionic", got: level.nonmetals.map((s) => electronsToNoble(TABLE_ELEMENTS.find((e) => e.sym === s)!.z)) };
        }
        case "balance":
            return { kind: "balance", coeffs: level.solution };
        case "acid":
            return { kind: "acid", ...level.solution };
        case "kitchen":
            return { kind: "kitchen", guess: Object.fromEntries(level.items.map((i) => [i.id, i.pH])) };
        case "weigh":
            return { kind: "weigh", grams: targetGrams(level) };
        case "need":
            return { kind: "need", grams: targetGrams(level) };
        case "limit":
            return { kind: "limit", limiting: limitingReagent(level), grams: targetGrams(level) };
    }
}
