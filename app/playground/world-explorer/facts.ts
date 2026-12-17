// The facts behind World Explorer: continents, oceans and 60 well-known countries.
//
// Checked against (capitals, continents, locations):
//  - Natural Earth populated places 1:110m, the "Admin-0 capital" points. Public domain.
//    https://raw.githubusercontent.com/nvkelso/natural-earth-vector/master/geojson/ne_110m_populated_places_simple.geojson
//  - Wikipedia "List of national capitals" (it quotes UN and government sources).
//    https://en.wikipedia.org/wiki/List_of_national_capitals
//  - United Nations M49 regions, https://unstats.un.org/unsd/methodology/m49/overview/ (continents follow this geoscheme;
//    Russia counts as Europe, Turkey as Asia).
//  - ISO 3166 codes from https://github.com/lukes/ISO-3166-countries-with-regional-codes
//  The CIA World Factbook pages (cia.gov/the-world-factbook) could not be read by a script (they need a browser),
//  so they were not used. Landmarks and animals are well-known, simple facts about each country.
//  The cross-check script lives only in the build notes; world.test.ts checks capitals, codes and continents against
//  the map data in the repo.
//
// Disputed places (Western Sahara, Palestine, Kosovo, N. Cyprus, Somaliland, Taiwan, Crimea and others) follow Natural
// Earth's default drawing. None of them is a quiz question. Countries whose capital is argued about are left out.
import type { Pt } from "./topo";

export type ContinentCode = "AF" | "AN" | "AS" | "EU" | "NA" | "OC" | "SA";
export const CONTINENTS: { code: ContinentCode; name: string; color: string; spot: Pt }[] = [
    { code: "AF", name: "Africa", color: "#fde68a", spot: [22, 5] },
    { code: "AN", name: "Antarctica", color: "#e2e8f0", spot: [20, -80] },
    { code: "AS", name: "Asia", color: "#fecdd3", spot: [95, 45] },
    { code: "EU", name: "Europe", color: "#c7d2fe", spot: [15, 50] },
    { code: "NA", name: "North America", color: "#bbf7d0", spot: [-100, 42] },
    { code: "OC", name: "Oceania", color: "#fbcfe8", spot: [134, -25] },
    { code: "SA", name: "South America", color: "#fed7aa", spot: [-60, -10] },
];
export const continentName = (code: string) => CONTINENTS.find((c) => c.code === code)?.name ?? "";

/** Oceans as rough boxes [west, south, east, north]. A drop counts when it is inside a box and not on land. */
export type OceanBox = [number, number, number, number];
export const OCEANS: { name: string; boxes: OceanBox[]; spot: Pt }[] = [
    { name: "Pacific Ocean", boxes: [[150, -45, 180, 55], [-180, -55, -100, 50]], spot: [-140, 10] },
    { name: "Atlantic Ocean", boxes: [[-50, -45, -12, 55]], spot: [-30, 20] },
    { name: "Indian Ocean", boxes: [[52, -45, 100, 18]], spot: [80, -25] },
    { name: "Arctic Ocean", boxes: [[-180, 76, 180, 84]], spot: [0, 80] },
    { name: "Southern Ocean", boxes: [[-180, -66, 180, -58]], spot: [-120, -62] },
];
export const inOceanBoxes = (boxes: OceanBox[], lon: number, lat: number) => boxes.some(([w, s, e, n]) => lon >= w && lon <= e && lat >= s && lat <= n);

/** Natural Earth names that are short forms. Shown in full for kids. */
export const PRETTY: Record<string, string> = {
    "United States of America": "United States",
    "Dem. Rep. Congo": "Democratic Republic of the Congo",
    "Dominican Rep.": "Dominican Republic",
    "Central African Rep.": "Central African Republic",
    "Eq. Guinea": "Equatorial Guinea",
    "Solomon Is.": "Solomon Islands",
    "Falkland Is.": "Falkland Islands",
    "Fr. S. Antarctic Lands": "French Southern Lands",
    "Bosnia and Herz.": "Bosnia and Herzegovina",
    "Macedonia": "North Macedonia",
    "S. Sudan": "South Sudan",
    "W. Sahara": "Western Sahara",
    "eSwatini": "Eswatini",
};
export const prettyName = (neName: string) => PRETTY[neName] ?? neName;
/** Places where borders or status are argued about. They can be tapped on the map but never appear in questions. */
export const DISPUTED = new Set(["EH", "PS", "XK", "TW", "FK", "TF"]);
export const isDisputedShape = (iso2: string, name: string) => DISPUTED.has(iso2) || name === "N. Cyprus" || name === "Somaliland";

export type Country = {
    iso2: string;
    name: string;
    capital: string;
    cap: Pt; // capital [lon, lat]
    continent: ContinentCode;
    landmark: string;
    animal: string;
    emoji: string; // the animal
    note?: string; // something tricky about the capital
    multiCapital?: boolean; // left out of capital questions
};

const c = (iso2: string, name: string, capital: string, lon: number, lat: number, continent: ContinentCode, landmark: string, animal: string, emoji: string, note?: string, multiCapital?: boolean): Country => ({ iso2, name, capital, cap: [lon, lat], continent, landmark, animal, emoji, note, multiCapital });

export const COUNTRIES: Country[] = [
    // Europe
    c("GB", "United Kingdom", "London", -0.13, 51.51, "EU", "Big Ben", "Highland cow", "🐄"),
    c("FR", "France", "Paris", 2.35, 48.86, "EU", "Eiffel Tower", "Rooster", "🐓"),
    c("DE", "Germany", "Berlin", 13.4, 52.52, "EU", "Brandenburg Gate", "Dachshund", "🐕"),
    c("IT", "Italy", "Rome", 12.5, 41.9, "EU", "Colosseum", "Apennine wolf", "🐺"),
    c("ES", "Spain", "Madrid", -3.7, 40.42, "EU", "Sagrada Família", "Iberian lynx", "🐈"),
    c("PT", "Portugal", "Lisbon", -9.14, 38.72, "EU", "Belém Tower", "Portuguese water dog", "🐩"),
    c("NL", "Netherlands", "Amsterdam", 4.9, 52.37, "EU", "Kinderdijk windmills", "Friesian horse", "🐎", "Amsterdam is the capital. The government sits in The Hague.", true),
    c("GR", "Greece", "Athens", 23.73, 37.98, "EU", "Parthenon", "Loggerhead turtle", "🐢"),
    c("SE", "Sweden", "Stockholm", 18.07, 59.33, "EU", "Gamla Stan (Old Town)", "Moose", "🫎"),
    c("NO", "Norway", "Oslo", 10.75, 59.91, "EU", "Geirangerfjord", "Atlantic puffin", "🐧"),
    c("PL", "Poland", "Warsaw", 21.01, 52.23, "EU", "Wieliczka Salt Mine", "European bison", "🦬"),
    c("IE", "Ireland", "Dublin", -6.26, 53.35, "EU", "Cliffs of Moher", "Irish wolfhound", "🐕‍🦺"),
    c("CH", "Switzerland", "Bern", 7.45, 46.95, "EU", "Chapel Bridge in Lucerne", "St. Bernard dog", "🐕", "Bern is the federal city. Switzerland has no capital named in its law.", true),
    c("RU", "Russia", "Moscow", 37.62, 55.76, "EU", "Saint Basil's Cathedral", "Brown bear", "🐻"),
    c("IS", "Iceland", "Reykjavik", -21.94, 64.15, "EU", "Blue Lagoon", "Icelandic horse", "🐴"),
    c("UA", "Ukraine", "Kyiv", 30.52, 50.45, "EU", "Saint Sophia Cathedral", "White stork", "🕊️"),
    // Asia
    c("CN", "China", "Beijing", 116.41, 39.9, "AS", "Great Wall", "Giant panda", "🐼"),
    c("JP", "Japan", "Tokyo", 139.65, 35.68, "AS", "Mount Fuji", "Japanese macaque", "🐒"),
    c("IN", "India", "New Delhi", 77.21, 28.61, "AS", "Taj Mahal", "Bengal tiger", "🐅"),
    c("KR", "South Korea", "Seoul", 126.98, 37.57, "AS", "Gyeongbokgung Palace", "Jindo dog", "🐕"),
    c("TH", "Thailand", "Bangkok", 100.5, 13.76, "AS", "Grand Palace", "Asian elephant", "🐘"),
    c("VN", "Vietnam", "Hanoi", 105.85, 21.03, "AS", "Ha Long Bay", "Water buffalo", "🐃"),
    c("ID", "Indonesia", "Jakarta", 106.85, -6.21, "AS", "Borobudur temple", "Komodo dragon", "🦎"),
    c("PH", "Philippines", "Manila", 120.98, 14.6, "AS", "Chocolate Hills", "Philippine tarsier", "🐒"),
    c("SA", "Saudi Arabia", "Riyadh", 46.68, 24.71, "AS", "Hegra (Mada'in Salih)", "Arabian oryx", "🦌"),
    c("TR", "Turkey", "Ankara", 32.86, 39.93, "AS", "Hagia Sophia", "Kangal dog", "🐕"),
    c("MN", "Mongolia", "Ulaanbaatar", 106.91, 47.89, "AS", "Genghis Khan statue", "Bactrian camel", "🐫"),
    c("NP", "Nepal", "Kathmandu", 85.32, 27.72, "AS", "Boudhanath Stupa", "Red panda", "🦊"),
    c("KZ", "Kazakhstan", "Astana", 71.45, 51.17, "AS", "Baiterek Tower", "Saiga antelope", "🦌"),
    c("QA", "Qatar", "Doha", 51.53, 25.29, "AS", "Museum of Islamic Art", "Dromedary camel", "🐪"),
    // Africa
    c("EG", "Egypt", "Cairo", 31.24, 30.04, "AF", "Pyramids of Giza", "Nile crocodile", "🐊"),
    c("NG", "Nigeria", "Abuja", 7.4, 9.08, "AF", "Zuma Rock", "Cross River gorilla", "🦍", "Abuja is the capital. Lagos is the biggest city."),
    c("KE", "Kenya", "Nairobi", 36.82, -1.29, "AF", "Maasai Mara", "Lion", "🦁"),
    c("ZA", "South Africa", "Pretoria", 28.19, -25.75, "AF", "Table Mountain", "Springbok", "🦌", "South Africa has three capitals: Pretoria, Cape Town and Bloemfontein.", true),
    c("ET", "Ethiopia", "Addis Ababa", 38.74, 9.03, "AF", "Rock churches of Lalibela", "Ethiopian wolf", "🐺"),
    c("MA", "Morocco", "Rabat", -6.84, 34.02, "AF", "Hassan Tower", "Barbary macaque", "🐒"),
    c("GH", "Ghana", "Accra", -0.19, 5.6, "AF", "Cape Coast Castle", "Black-and-white colobus", "🐒"),
    c("TZ", "Tanzania", "Dodoma", 35.74, -6.16, "AF", "Mount Kilimanjaro", "Wildebeest", "🐃", "Dodoma is the capital. Dar es Salaam is the biggest city."),
    c("DZ", "Algeria", "Algiers", 3.06, 36.75, "AF", "Casbah of Algiers", "Fennec fox", "🦊"),
    c("MG", "Madagascar", "Antananarivo", 47.54, -18.91, "AF", "Avenue of the Baobabs", "Ring-tailed lemur", "🐒"),
    c("SN", "Senegal", "Dakar", -17.47, 14.72, "AF", "Lake Retba (the pink lake)", "Great white pelican", "🦢"),
    c("UG", "Uganda", "Kampala", 32.58, 0.35, "AF", "Rwenzori Mountains", "Grey crowned crane", "🦩"),
    // North America
    c("US", "United States", "Washington, D.C.", -77.04, 38.9, "NA", "Statue of Liberty", "Bald eagle", "🦅", "Washington, D.C. is the capital. New York is the biggest city."),
    c("CA", "Canada", "Ottawa", -75.7, 45.42, "NA", "CN Tower", "Beaver", "🦫", "Ottawa is the capital. Toronto is the biggest city."),
    c("MX", "Mexico", "Mexico City", -99.13, 19.43, "NA", "Chichén Itzá", "Axolotl", "🦎"),
    c("CU", "Cuba", "Havana", -82.37, 23.11, "NA", "Old Havana", "Bee hummingbird", "🐦"),
    c("JM", "Jamaica", "Kingston", -76.79, 17.97, "NA", "Dunn's River Falls", "Red-billed streamertail", "🐦"),
    c("CR", "Costa Rica", "San José", -84.08, 9.93, "NA", "Arenal Volcano", "Three-toed sloth", "🦥"),
    c("PA", "Panama", "Panama City", -79.52, 8.98, "NA", "Panama Canal", "Harpy eagle", "🦅"),
    // South America
    c("BR", "Brazil", "Brasília", -47.88, -15.79, "SA", "Christ the Redeemer", "Toco toucan", "🦜", "Brasília is the capital. Rio de Janeiro and São Paulo are bigger."),
    c("AR", "Argentina", "Buenos Aires", -58.38, -34.6, "SA", "Perito Moreno Glacier", "Rufous hornero", "🐦"),
    c("CL", "Chile", "Santiago", -70.67, -33.45, "SA", "Easter Island statues", "Huemul deer", "🦌"),
    c("PE", "Peru", "Lima", -77.04, -12.05, "SA", "Machu Picchu", "Llama", "🦙"),
    c("CO", "Colombia", "Bogotá", -74.07, 4.71, "SA", "Walled city of Cartagena", "Andean condor", "🦅"),
    c("VE", "Venezuela", "Caracas", -66.9, 10.48, "SA", "Angel Falls", "Venezuelan troupial", "🐦"),
    c("EC", "Ecuador", "Quito", -78.47, -0.18, "SA", "Galápagos Islands", "Galápagos tortoise", "🐢"),
    // Oceania
    c("AU", "Australia", "Canberra", 149.13, -35.28, "OC", "Sydney Opera House", "Kangaroo", "🦘", "Canberra is the capital. Sydney is the biggest city."),
    c("NZ", "New Zealand", "Wellington", 174.78, -41.29, "OC", "Milford Sound", "Kiwi", "🥝", "Wellington is the capital. Auckland is the biggest city."),
    c("FJ", "Fiji", "Suva", 178.44, -18.14, "OC", "Sigatoka Sand Dunes", "Fijian crested iguana", "🦎"),
    c("PG", "Papua New Guinea", "Port Moresby", 147.18, -9.44, "OC", "Kokoda Track", "Bird-of-paradise", "🦜"),
];
export const countryByIso = (iso2: string) => COUNTRIES.find((x) => x.iso2 === iso2);
/** Countries that have one clear capital and can be used in capital questions. */
export const CAPITAL_COUNTRIES = COUNTRIES.filter((x) => !x.multiCapital);
