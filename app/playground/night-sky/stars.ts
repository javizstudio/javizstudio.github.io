// Night Sky: the star catalogue. About 170 of the brightest stars, J2000 positions, rounded to an arcminute,
// with visual magnitude, B-V colour and distance in light-years. Values are from the public-domain Yale Bright Star
// Catalogue and Hipparcos (distances are rounded and some are still debated, so the lessons say "about").
export interface Star {
    name: string;
    con: string;
    ra: number; // degrees
    dec: number; // degrees
    mag: number;
    bv: number;
    ly: number;
}
export interface Dso {
    id: string;
    name: string;
    ra: number;
    dec: number;
    mag: number;
    ly: number;
    kind: string;
}
export interface Constellation {
    id: string;
    name: string;
    lines: [string, string][];
}

const ra = (s: string) => {
    const [h, m] = s.split(" ").map(Number);
    return (h + m / 60) * 15;
};
const dec = (s: string) => {
    const [d, m] = s.split(" ").map(Number);
    return (s.startsWith("-") ? -1 : 1) * (Math.abs(d) + m / 60);
};

// name, constellation, RA (h m), Dec (d m), magnitude, B-V, light-years
const RAW: [string, string, string, string, number, number, number][] = [
    ["Dubhe", "UMa", "11 03.7", "+61 45", 1.79, 1.07, 123],
    ["Merak", "UMa", "11 01.8", "+56 23", 2.37, -0.02, 79],
    ["Phecda", "UMa", "11 53.8", "+53 41", 2.44, 0.0, 84],
    ["Megrez", "UMa", "12 15.4", "+57 02", 3.31, 0.08, 81],
    ["Alioth", "UMa", "12 54.0", "+55 58", 1.77, -0.02, 83],
    ["Mizar", "UMa", "13 23.9", "+54 56", 2.27, 0.02, 83],
    ["Alkaid", "UMa", "13 47.5", "+49 19", 1.86, -0.19, 104],
    ["Polaris", "UMi", "02 31.8", "+89 16", 1.98, 0.6, 433],
    ["Kochab", "UMi", "14 50.7", "+74 09", 2.08, 1.47, 131],
    ["Pherkad", "UMi", "15 20.7", "+71 50", 3.05, 0.05, 487],
    ["Yildun", "UMi", "17 32.2", "+86 35", 4.36, 0.06, 183],
    ["Epsilon Ursae Minoris", "UMi", "16 46.0", "+82 02", 4.21, 0.89, 347],
    ["Zeta Ursae Minoris", "UMi", "15 44.1", "+77 48", 4.32, 0.04, 380],
    ["Eta Ursae Minoris", "UMi", "16 17.5", "+75 45", 4.95, 0.34, 97],
    ["Betelgeuse", "Ori", "05 55.2", "+07 24", 0.42, 1.85, 550],
    ["Rigel", "Ori", "05 14.5", "-08 12", 0.13, -0.03, 860],
    ["Bellatrix", "Ori", "05 25.1", "+06 21", 1.64, -0.22, 250],
    ["Mintaka", "Ori", "05 32.0", "-00 18", 2.23, -0.22, 1200],
    ["Alnilam", "Ori", "05 36.2", "-01 12", 1.69, -0.18, 2000],
    ["Alnitak", "Ori", "05 40.8", "-01 57", 1.77, -0.21, 1260],
    ["Saiph", "Ori", "05 47.8", "-09 40", 2.06, -0.17, 650],
    ["Meissa", "Ori", "05 35.1", "+09 56", 3.54, -0.18, 1100],
    ["Sirius", "CMa", "06 45.1", "-16 43", -1.46, 0.0, 8.6],
    ["Mirzam", "CMa", "06 22.7", "-17 57", 1.98, -0.24, 500],
    ["Wezen", "CMa", "07 08.4", "-26 24", 1.84, 0.67, 1600],
    ["Adhara", "CMa", "06 58.6", "-28 58", 1.5, -0.21, 430],
    ["Aludra", "CMa", "07 24.1", "-29 18", 2.45, -0.08, 2000],
    ["Procyon", "CMi", "07 39.3", "+05 14", 0.34, 0.42, 11.5],
    ["Gomeisa", "CMi", "07 27.2", "+08 17", 2.89, -0.09, 170],
    ["Castor", "Gem", "07 34.6", "+31 53", 1.58, 0.03, 51],
    ["Pollux", "Gem", "07 45.3", "+28 02", 1.14, 1.0, 34],
    ["Alhena", "Gem", "06 37.7", "+16 24", 1.93, 0.0, 105],
    ["Mebsuta", "Gem", "06 43.9", "+25 08", 3.06, 1.4, 840],
    ["Tejat", "Gem", "06 22.9", "+22 31", 2.88, 1.64, 230],
    ["Wasat", "Gem", "07 20.1", "+21 59", 3.53, 0.34, 60],
    ["Aldebaran", "Tau", "04 35.9", "+16 31", 0.85, 1.54, 65],
    ["Elnath", "Tau", "05 26.3", "+28 36", 1.65, -0.13, 130],
    ["Zeta Tauri", "Tau", "05 37.6", "+21 09", 3.0, -0.19, 440],
    ["Ain", "Tau", "04 28.6", "+19 11", 3.53, 1.01, 150],
    ["Gamma Tauri", "Tau", "04 19.8", "+15 38", 3.65, 0.18, 154],
    ["Capella", "Aur", "05 16.7", "+46 00", 0.08, 0.8, 43],
    ["Menkalinan", "Aur", "05 59.5", "+44 57", 1.9, 0.03, 82],
    ["Mahasim", "Aur", "05 59.7", "+37 13", 2.62, -0.08, 170],
    ["Hassaleh", "Aur", "04 57.0", "+33 10", 2.69, 1.49, 500],
    ["Regulus", "Leo", "10 08.4", "+11 58", 1.35, -0.11, 79],
    ["Denebola", "Leo", "11 49.1", "+14 34", 2.14, 0.09, 36],
    ["Algieba", "Leo", "10 20.0", "+19 51", 2.01, 1.15, 130],
    ["Zosma", "Leo", "11 14.1", "+20 31", 2.56, 0.13, 58],
    ["Adhafera", "Leo", "10 16.7", "+23 25", 3.44, 0.31, 274],
    ["Rasalas", "Leo", "09 52.8", "+26 00", 3.88, 1.22, 133],
    ["Algenubi", "Leo", "09 45.9", "+23 46", 2.98, 0.81, 247],
    ["Chertan", "Leo", "11 14.2", "+15 26", 3.34, -0.01, 165],
    ["Spica", "Vir", "13 25.2", "-11 10", 0.98, -0.23, 250],
    ["Porrima", "Vir", "12 41.7", "-01 27", 2.74, 0.36, 38],
    ["Vindemiatrix", "Vir", "13 02.2", "+10 57", 2.83, 0.94, 110],
    ["Zavijava", "Vir", "11 50.7", "+01 46", 3.61, 0.55, 36],
    ["Heze", "Vir", "13 34.7", "-00 36", 3.37, 0.11, 74],
    ["Arcturus", "Boo", "14 15.7", "+19 11", -0.05, 1.23, 37],
    ["Izar", "Boo", "14 45.0", "+27 04", 2.7, 0.97, 202],
    ["Seginus", "Boo", "14 32.1", "+38 18", 3.03, 0.19, 85],
    ["Nekkar", "Boo", "15 01.9", "+40 23", 3.5, 0.97, 219],
    ["Muphrid", "Boo", "13 54.7", "+18 24", 2.68, 0.58, 37],
    ["Princeps", "Boo", "15 15.5", "+33 19", 3.47, 0.95, 160],
    ["Alphecca", "CrB", "15 34.8", "+26 43", 2.23, -0.02, 75],
    ["Nusakan", "CrB", "15 27.8", "+29 06", 3.68, 0.03, 112],
    ["Gamma Coronae Borealis", "CrB", "15 42.7", "+26 18", 3.84, -0.05, 170],
    ["Vega", "Lyr", "18 36.9", "+38 47", 0.03, 0.0, 25],
    ["Sheliak", "Lyr", "18 50.1", "+33 22", 3.45, 0.0, 960],
    ["Sulafat", "Lyr", "18 58.9", "+32 41", 3.24, -0.05, 620],
    ["Delta Lyrae", "Lyr", "18 54.5", "+36 54", 4.3, 1.7, 900],
    ["Zeta Lyrae", "Lyr", "18 44.8", "+37 36", 4.36, 0.0, 155],
    ["Deneb", "Cyg", "20 41.4", "+45 17", 1.25, 0.09, 2600],
    ["Sadr", "Cyg", "20 22.2", "+40 15", 2.2, 0.67, 1800],
    ["Albireo", "Cyg", "19 30.7", "+27 58", 3.18, 1.13, 430],
    ["Epsilon Cygni", "Cyg", "20 46.2", "+33 58", 2.46, 1.03, 72],
    ["Delta Cygni", "Cyg", "19 45.0", "+45 08", 2.87, -0.03, 165],
    ["Altair", "Aql", "19 50.8", "+08 52", 0.77, 0.22, 17],
    ["Tarazed", "Aql", "19 46.3", "+10 37", 2.72, 1.52, 460],
    ["Alshain", "Aql", "19 55.3", "+06 24", 3.71, 0.86, 45],
    ["Antares", "Sco", "16 29.4", "-26 26", 1.06, 1.83, 550],
    ["Dschubba", "Sco", "16 00.3", "-22 37", 2.32, -0.12, 400],
    ["Graffias", "Sco", "16 05.4", "-19 48", 2.62, -0.07, 530],
    ["Shaula", "Sco", "17 33.6", "-37 06", 1.63, -0.22, 570],
    ["Sargas", "Sco", "17 37.3", "-42 59", 1.87, 0.4, 270],
    ["Lesath", "Sco", "17 30.4", "-37 18", 2.69, -0.22, 580],
    ["Epsilon Scorpii", "Sco", "16 50.2", "-34 18", 2.29, 1.15, 65],
    ["Sigma Scorpii", "Sco", "16 21.2", "-25 36", 2.89, 0.13, 700],
    ["Tau Scorpii", "Sco", "16 35.9", "-28 13", 2.82, -0.27, 470],
    ["Zeta Scorpii", "Sco", "16 54.6", "-42 22", 3.62, 1.38, 150],
    ["Eta Scorpii", "Sco", "17 12.2", "-43 14", 3.33, 0.4, 72],
    ["Girtab", "Sco", "17 42.5", "-39 02", 2.41, -0.22, 464],
    ["Kaus Australis", "Sgr", "18 24.2", "-34 23", 1.85, -0.03, 143],
    ["Nunki", "Sgr", "18 55.3", "-26 18", 2.02, -0.13, 224],
    ["Ascella", "Sgr", "19 02.6", "-29 53", 2.6, 0.08, 89],
    ["Kaus Media", "Sgr", "18 21.0", "-29 50", 2.7, 1.38, 306],
    ["Kaus Borealis", "Sgr", "18 28.0", "-25 25", 2.81, 1.0, 77],
    ["Alnasl", "Sgr", "18 05.8", "-30 25", 2.99, 1.0, 97],
    ["Phi Sagittarii", "Sgr", "18 45.7", "-26 59", 3.17, -0.11, 233],
    ["Tau Sagittarii", "Sgr", "19 06.9", "-27 40", 3.32, 1.0, 120],
    ["Schedar", "Cas", "00 40.5", "+56 32", 2.24, 1.17, 228],
    ["Caph", "Cas", "00 09.2", "+59 09", 2.28, 0.34, 54],
    ["Navi", "Cas", "00 56.7", "+60 43", 2.47, -0.15, 610],
    ["Ruchbah", "Cas", "01 25.8", "+60 14", 2.68, 0.13, 99],
    ["Segin", "Cas", "01 54.4", "+63 40", 3.37, -0.15, 440],
    ["Markab", "Peg", "23 04.8", "+15 12", 2.49, -0.04, 133],
    ["Scheat", "Peg", "23 03.8", "+28 05", 2.42, 1.67, 200],
    ["Algenib", "Peg", "00 13.2", "+15 11", 2.83, -0.19, 390],
    ["Alpheratz", "And", "00 08.4", "+29 05", 2.06, -0.11, 97],
    ["Mirach", "And", "01 09.7", "+35 37", 2.05, 1.58, 197],
    ["Almach", "And", "02 03.9", "+42 20", 2.26, 1.37, 355],
    ["Acrux", "Cru", "12 26.6", "-63 06", 0.77, -0.24, 320],
    ["Mimosa", "Cru", "12 47.7", "-59 41", 1.25, -0.23, 280],
    ["Gacrux", "Cru", "12 31.2", "-57 07", 1.64, 1.59, 88],
    ["Imai", "Cru", "12 15.1", "-58 45", 2.8, -0.18, 345],
    ["Alpha Centauri", "Cen", "14 39.6", "-60 50", -0.01, 0.71, 4.37],
    ["Hadar", "Cen", "14 03.8", "-60 22", 0.61, -0.23, 390],
    ["Menkent", "Cen", "14 06.7", "-36 22", 2.06, 1.01, 59],
    ["Epsilon Centauri", "Cen", "13 39.9", "-53 28", 2.3, -0.22, 430],
    ["Zeta Centauri", "Cen", "13 55.5", "-47 17", 2.55, -0.22, 380],
    ["Canopus", "Car", "06 24.0", "-52 42", -0.74, 0.15, 310],
    ["Miaplacidus", "Car", "09 13.2", "-69 43", 1.68, 0.0, 113],
    ["Avior", "Car", "08 22.5", "-59 31", 1.86, 1.2, 600],
    ["Aspidiske", "Car", "09 17.1", "-59 17", 2.25, 0.18, 690],
    ["Achernar", "Eri", "01 37.7", "-57 14", 0.46, -0.16, 140],
    ["Cursa", "Eri", "05 08.1", "-05 05", 2.79, 0.13, 89],
    ["Fomalhaut", "PsA", "22 57.7", "-29 37", 1.16, 0.09, 25],
    ["Hamal", "Ari", "02 07.2", "+23 28", 2.0, 1.15, 66],
    ["Sheratan", "Ari", "01 54.6", "+20 48", 2.64, 0.16, 60],
    ["Mesarthim", "Ari", "01 53.5", "+19 18", 3.86, -0.04, 160],
    ["Diphda", "Cet", "00 43.6", "-17 59", 2.04, 1.02, 96],
    ["Menkar", "Cet", "03 02.3", "+04 05", 2.53, 1.63, 250],
    ["Mirfak", "Per", "03 24.3", "+49 52", 1.79, 0.48, 510],
    ["Algol", "Per", "03 08.2", "+40 57", 2.12, -0.05, 90],
    ["Zeta Persei", "Per", "03 54.1", "+31 53", 2.85, 0.12, 750],
    ["Epsilon Persei", "Per", "03 57.9", "+40 01", 2.89, -0.18, 640],
    ["Delta Persei", "Per", "03 42.9", "+47 47", 3.01, -0.13, 520],
    ["Gamma Persei", "Per", "03 04.8", "+53 30", 2.93, 0.7, 250],
    ["Alphard", "Hya", "09 27.6", "-08 40", 1.98, 1.44, 177],
    ["Rasalhague", "Oph", "17 34.9", "+12 34", 2.08, 0.15, 49],
    ["Sabik", "Oph", "17 10.4", "-15 43", 2.43, 0.06, 88],
    ["Cebalrai", "Oph", "17 43.5", "+04 34", 2.77, 1.17, 82],
    ["Yed Prior", "Oph", "16 14.3", "-03 41", 2.74, 1.58, 170],
    ["Han", "Oph", "16 37.2", "-10 34", 2.56, 0.02, 366],
    ["Deneb Algedi", "Cap", "21 47.0", "-16 08", 2.87, 0.07, 39],
    ["Dabih", "Cap", "20 21.0", "-14 47", 3.08, 0.79, 330],
    ["Sadalsuud", "Aqr", "21 31.6", "-05 34", 2.91, 0.83, 540],
    ["Sadalmelik", "Aqr", "22 05.8", "-00 19", 2.96, 0.98, 520],
    ["Alnair", "Gru", "22 08.2", "-46 58", 1.74, -0.15, 101],
    ["Arneb", "Lep", "05 32.7", "-17 49", 2.58, 0.21, 2200],
    ["Nihal", "Lep", "05 28.2", "-20 46", 2.84, 0.82, 160],
    ["Phact", "Col", "05 39.7", "-34 04", 2.64, -0.12, 260],
    ["Naos", "Pup", "08 03.6", "-40 00", 2.25, -0.27, 1090],
    ["Peacock", "Pav", "20 25.6", "-56 44", 1.94, -0.2, 180],
    ["Atria", "TrA", "16 48.7", "-69 02", 1.92, 1.44, 415],
    ["Ankaa", "Phe", "00 26.3", "-42 18", 2.4, 1.09, 77],
    ["Kornephoros", "Her", "16 30.2", "+21 29", 2.77, 0.94, 140],
    ["Zeta Herculis", "Her", "16 41.3", "+31 36", 2.81, 0.65, 35],
    ["Sarin", "Her", "17 15.0", "+24 50", 3.14, 0.08, 78],
    ["Rasalgethi", "Her", "17 14.6", "+14 23", 3.48, 1.44, 360],
    ["Pi Herculis", "Her", "17 15.0", "+36 49", 3.16, 1.44, 400],
    ["Eta Herculis", "Her", "16 42.9", "+38 55", 3.53, 0.92, 112],
    ["Epsilon Herculis", "Her", "17 00.3", "+30 56", 3.92, 0.0, 160],
    ["Eltanin", "Dra", "17 56.6", "+51 29", 2.23, 1.52, 154],
    ["Rastaban", "Dra", "17 30.4", "+52 18", 2.79, 0.98, 380],
    ["Thuban", "Dra", "14 04.4", "+64 22", 3.65, -0.05, 303],
    ["Altais", "Dra", "19 12.3", "+67 40", 3.07, 0.98, 97],
    ["Grumium", "Dra", "17 53.5", "+56 52", 3.75, 1.18, 113],
    ["Edasich", "Dra", "15 24.9", "+58 58", 3.29, 1.17, 100],
    ["Aldhibah", "Dra", "17 08.8", "+65 43", 3.17, -0.12, 330],
    ["Gienah", "Crv", "12 15.8", "-17 33", 2.59, -0.11, 154],
    ["Kraz", "Crv", "12 34.4", "-23 24", 2.65, 0.89, 140],
    ["Algorab", "Crv", "12 29.9", "-16 31", 2.94, -0.05, 87],
    ["Minkar", "Crv", "12 10.1", "-22 37", 3.0, 1.33, 303],
    ["Cor Caroli", "CVn", "12 56.0", "+38 19", 2.89, -0.12, 110],
    ["Zubeneschamali", "Lib", "15 17.0", "-09 23", 2.61, -0.11, 185],
    ["Zubenelgenubi", "Lib", "14 50.9", "-16 02", 2.75, 0.15, 77],
];

export const STARS: Star[] = RAW.map(([name, con, r, d, mag, bv, ly]) => ({ name, con, ra: ra(r), dec: dec(d), mag, bv, ly }));

export const DSOS: Dso[] = [
    { id: "M31", name: "Andromeda Galaxy (M31)", ra: ra("00 42.7"), dec: dec("+41 16"), mag: 3.4, ly: 2500000, kind: "galaxy" },
    { id: "M42", name: "Orion Nebula (M42)", ra: ra("05 35.4"), dec: dec("-05 27"), mag: 4.0, ly: 1340, kind: "nebula" },
    { id: "M45", name: "Pleiades (M45)", ra: ra("03 47.0"), dec: dec("+24 07"), mag: 1.6, ly: 444, kind: "cluster" },
    { id: "LMC", name: "Large Magellanic Cloud", ra: ra("05 23.6"), dec: dec("-69 45"), mag: 0.9, ly: 160000, kind: "galaxy" },
    { id: "SMC", name: "Small Magellanic Cloud", ra: ra("00 52.7"), dec: dec("-72 50"), mag: 2.7, ly: 200000, kind: "galaxy" },
];

const chain = (...names: string[]): [string, string][] => names.slice(1).map((n, i) => [names[i], n]);

export const CONSTELLATIONS: Constellation[] = [
    { id: "UMa", name: "Ursa Major (Big Dipper)", lines: [...chain("Dubhe", "Merak", "Phecda", "Megrez", "Dubhe"), ...chain("Megrez", "Alioth", "Mizar", "Alkaid")] },
    { id: "UMi", name: "Ursa Minor (Little Dipper)", lines: [...chain("Polaris", "Yildun", "Epsilon Ursae Minoris", "Zeta Ursae Minoris", "Eta Ursae Minoris", "Pherkad", "Kochab", "Zeta Ursae Minoris")] },
    { id: "Ori", name: "Orion", lines: [...chain("Meissa", "Betelgeuse", "Alnitak", "Saiph"), ...chain("Meissa", "Bellatrix", "Mintaka", "Rigel"), ...chain("Mintaka", "Alnilam", "Alnitak"), ...chain("Betelgeuse", "Meissa")] },
    { id: "CMa", name: "Canis Major", lines: [...chain("Mirzam", "Sirius", "Wezen", "Aludra"), ...chain("Wezen", "Adhara")] },
    { id: "CMi", name: "Canis Minor", lines: chain("Gomeisa", "Procyon") },
    { id: "Gem", name: "Gemini", lines: [...chain("Castor", "Mebsuta", "Tejat"), ...chain("Pollux", "Wasat", "Alhena"), ...chain("Mebsuta", "Wasat")] },
    { id: "Tau", name: "Taurus", lines: [...chain("Ain", "Gamma Tauri", "Aldebaran", "Zeta Tauri"), ...chain("Aldebaran", "Elnath")] },
    { id: "Aur", name: "Auriga", lines: chain("Capella", "Menkalinan", "Mahasim", "Elnath", "Hassaleh", "Capella") },
    { id: "Leo", name: "Leo", lines: [...chain("Regulus", "Algieba", "Adhafera", "Rasalas", "Algenubi"), ...chain("Algieba", "Zosma", "Denebola", "Chertan", "Regulus"), ...chain("Zosma", "Chertan")] },
    { id: "Vir", name: "Virgo", lines: [...chain("Vindemiatrix", "Porrima", "Zavijava"), ...chain("Porrima", "Heze", "Spica")] },
    { id: "Boo", name: "Bootes", lines: [...chain("Arcturus", "Izar", "Princeps", "Nekkar", "Seginus", "Izar"), ...chain("Arcturus", "Muphrid")] },
    { id: "CrB", name: "Corona Borealis", lines: chain("Nusakan", "Alphecca", "Gamma Coronae Borealis") },
    { id: "Lyr", name: "Lyra", lines: [...chain("Vega", "Zeta Lyrae", "Delta Lyrae", "Sulafat", "Sheliak", "Zeta Lyrae")] },
    { id: "Cyg", name: "Cygnus (Northern Cross)", lines: [...chain("Deneb", "Sadr", "Albireo"), ...chain("Delta Cygni", "Sadr", "Epsilon Cygni")] },
    { id: "Aql", name: "Aquila", lines: chain("Tarazed", "Altair", "Alshain") },
    { id: "Sco", name: "Scorpius", lines: [...chain("Graffias", "Dschubba", "Sigma Scorpii", "Antares", "Tau Scorpii", "Epsilon Scorpii", "Zeta Scorpii", "Eta Scorpii", "Sargas", "Girtab", "Shaula"), ...chain("Shaula", "Lesath")] },
    { id: "Sgr", name: "Sagittarius (Teapot)", lines: [...chain("Kaus Borealis", "Phi Sagittarii", "Nunki", "Tau Sagittarii", "Ascella", "Kaus Australis", "Kaus Media", "Kaus Borealis"), ...chain("Kaus Media", "Alnasl", "Kaus Australis")] },
    { id: "Cas", name: "Cassiopeia", lines: chain("Caph", "Schedar", "Navi", "Ruchbah", "Segin") },
    { id: "Peg", name: "Pegasus (Great Square)", lines: chain("Markab", "Scheat", "Alpheratz", "Algenib", "Markab") },
    { id: "And", name: "Andromeda", lines: chain("Alpheratz", "Mirach", "Almach") },
    { id: "Cru", name: "Crux (Southern Cross)", lines: [...chain("Acrux", "Gacrux"), ...chain("Mimosa", "Imai")] },
    { id: "Cen", name: "Centaurus", lines: [...chain("Alpha Centauri", "Hadar", "Epsilon Centauri", "Zeta Centauri", "Menkent")] },
    { id: "Per", name: "Perseus", lines: [...chain("Gamma Persei", "Mirfak", "Delta Persei", "Epsilon Persei", "Zeta Persei"), ...chain("Mirfak", "Algol")] },
    { id: "Her", name: "Hercules", lines: [...chain("Zeta Herculis", "Eta Herculis", "Pi Herculis", "Epsilon Herculis", "Zeta Herculis"), ...chain("Epsilon Herculis", "Sarin", "Rasalgethi"), ...chain("Zeta Herculis", "Kornephoros")] },
    { id: "Dra", name: "Draco", lines: [...chain("Eltanin", "Rastaban", "Grumium", "Eltanin"), ...chain("Eltanin", "Aldhibah", "Edasich", "Thuban")] },
    { id: "Crv", name: "Corvus", lines: chain("Gienah", "Algorab", "Kraz", "Minkar", "Gienah") },
    { id: "Lib", name: "Libra", lines: chain("Zubenelgenubi", "Zubeneschamali") },
    { id: "Ari", name: "Aries", lines: chain("Hamal", "Sheratan", "Mesarthim") },
    { id: "Lep", name: "Lepus", lines: chain("Arneb", "Nihal") },
    { id: "Oph", name: "Ophiuchus", lines: chain("Rasalhague", "Cebalrai", "Sabik", "Han", "Yed Prior", "Rasalhague") },
];

export const STAR_BY_NAME = new Map(STARS.map((s) => [s.name, s]));

export interface MeteorShower {
    name: string;
    peak: string; // month-day
    month: number;
    day: number;
    note: string;
}
/** Peak dates are the usual ones. They move by a day or so from year to year. */
export const METEOR_SHOWERS: MeteorShower[] = [
    { name: "Quadrantids", peak: "3 to 4 January", month: 1, day: 3, note: "Short, sharp peak. Best before dawn." },
    { name: "Lyrids", peak: "about 22 April", month: 4, day: 22, note: "Steady, with a few bright ones." },
    { name: "Eta Aquariids", peak: "about 6 May", month: 5, day: 6, note: "Made by dust from Halley's Comet. Best from the tropics and the south." },
    { name: "Perseids", peak: "about 12 August", month: 8, day: 12, note: "A summer favourite. Many fast, bright meteors." },
    { name: "Orionids", peak: "about 21 October", month: 10, day: 21, note: "Also from Halley's Comet." },
    { name: "Leonids", peak: "about 17 November", month: 11, day: 17, note: "Some years bring a real storm." },
    { name: "Geminids", peak: "about 14 December", month: 12, day: 14, note: "Often the best show of the year." },
];
