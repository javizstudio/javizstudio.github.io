// Big History: facts and dates, from the Big Bang to the first farmers.
//
// Every event has a best date `ago` (years before now) and a `lo`..`hi` range that is the span a source gives
// (or the spread between sources). The test checks that `ago` sits inside its range. Sources used. Dates marked
// "about" in the UI are estimates that scientists still refine:
//   Planck    Planck 2018 results VI, age of the universe 13.787 +/- 0.020 billion years   https://arxiv.org/abs/1807.06209
//   WMAP      NASA WMAP: atoms formed about 380,000 years after the Big Bang (377,700 +/- 3,200)   https://map.gsfc.nasa.gov/
//   JWST      NASA Webb: galaxies seen about 290 to 300 million years after the Big Bang   https://science.nasa.gov/mission/webb/
//   ICS       ICS International Chronostratigraphic Chart v2023/09, period boundaries   https://stratigraphy.org/chart
//   Connelly  Connelly et al. 2012 Science, oldest solar system solids 4.5672 billion years   https://doi.org/10.1126/science.1215507
//   Dalrymple Age of the Earth about 4.54 +/- 0.05 billion years (USGS "Age of the Earth")   https://pubs.usgs.gov/gip/geotime/age.html
//   Moon      Giant impact (Theia): Moon formed about 4.51 billion years ago (Barboni et al. 2017)   https://doi.org/10.1126/sciadv.1602365
//   Wilde     Wilde et al. 2001 Nature, Jack Hills zircon 4.4 billion years, hints of liquid water   https://doi.org/10.1038/35051550
//   Nutman    Nutman et al. 2016 Nature, stromatolites in 3.7 billion year old rocks, Greenland (disputed by some)   https://doi.org/10.1038/nature19355
//   Van K.    Van Kranendonk et al. 2008, Dresser Formation stromatolites 3.48 billion years   https://doi.org/10.1016/j.precamres.2007.06.003
//   GOE       Great Oxidation Event, about 2.4 billion years ago (Britannica, Wikipedia)   https://en.wikipedia.org/wiki/Great_Oxidation_Event
//   Euk       Oldest widely accepted eukaryote fossils 1.6 to 2.1 billion years   https://en.wikipedia.org/wiki/Eukaryote
//   Snowball  Cryogenian glaciations, 720 to 635 million years ago (ICS Cryogenian 720 to 635)   https://en.wikipedia.org/wiki/Snowball_Earth
//   Ediacaran Ediacaran period 635 to 538.8 million years (ICS), Avalon fossils about 575   https://en.wikipedia.org/wiki/Ediacaran
//   Cambrian  Cambrian base 538.8 million years (ICS), the explosion lasted roughly 20 million years   https://en.wikipedia.org/wiki/Cambrian_explosion
//   Haikou    Haikouichthys and Myllokunmingia, about 518 million years   https://en.wikipedia.org/wiki/Haikouichthys
//   Plants    Land plant spores about 470 million years (Rubinstein et al. 2010)   https://en.wikipedia.org/wiki/Evolutionary_history_of_plants
//   Pneumo    Pneumodesmus, earliest air-breathing land animal, about 428 million years   https://en.wikipedia.org/wiki/Pneumodesmus
//   Tiktaalik Tiktaalik roseae about 375 million years (Daeschler et al. 2006)   https://en.wikipedia.org/wiki/Tiktaalik
//   Burgess   Permian-Triassic extinction 251.9 million years (Burgess et al. 2014 PNAS)   https://doi.org/10.1073/pnas.1317692111
//   Dinos     Earliest dinosaurs 245 to 228 million years (Nyasasaurus to Eoraptor)   https://en.wikipedia.org/wiki/Dinosaur
//   Mammals   First mammals about 225 to 205 million years (Adelobasileus, Morganucodon)   https://en.wikipedia.org/wiki/Evolution_of_mammals
//   CAMP      End-Triassic extinction 201.4 million years (ICS Jurassic base)   https://en.wikipedia.org/wiki/Triassic%E2%80%93Jurassic_extinction_event
//   Jurassic  Brachiosaurus, Diplodocus, Stegosaurus about 150 to 155 million years   https://en.wikipedia.org/wiki/Morrison_Formation
//   Archaeop  Archaeopteryx about 150 million years   https://en.wikipedia.org/wiki/Archaeopteryx
//   Flowers   Earliest flowering plants, Archaefructus about 125 to 130 million years   https://en.wikipedia.org/wiki/Flowering_plant
//   Renne     Renne et al. 2013 Science, Chicxulub impact 66.043 +/- 0.011 million years   https://doi.org/10.1126/science.1230492
//   T. rex    Tyrannosaurus lived 68 to 66 million years (Hell Creek Formation)   https://en.wikipedia.org/wiki/Tyrannosaurus
//   Primates  First true primates about 55 million years (Teilhardina), Purgatorius about 66   https://en.wikipedia.org/wiki/Evolution_of_primates
//   Split     Human and chimpanzee lineages split about 5 to 8 million years ago   https://humanorigins.si.edu/evidence/genetics
//   Lucy      Lucy, Australopithecus afarensis, 3.2 million years (Johanson 1974)   https://humanorigins.si.edu/evidence/human-fossils/species/australopithecus-afarensis
//   Lomekwi   Lomekwi 3 stone tools, 3.3 million years (Harmand et al. 2015 Nature)   https://doi.org/10.1038/nature14464
//   Oldowan   Oldowan tools, Gona, 2.6 million years (Semaw et al. 1997)   https://humanorigins.si.edu/evidence/behavior/stone-tools
//   Acheulean Kokiselei hand axes 1.76 million years (Lepre et al. 2011 Nature)   https://doi.org/10.1038/nature10372
//   Habilis   Homo habilis 2.4 to 1.4 million years   https://humanorigins.si.edu/evidence/human-fossils/species/homo-habilis
//   Erectus   Homo erectus 2 to 0.1 million years, earliest about 1.9   https://humanorigins.si.edu/evidence/human-fossils/species/homo-erectus
//   Fire      Fire at Wonderwerk Cave about 1 million years (Berna et al. 2012), claims back to 1.7 debated   https://en.wikipedia.org/wiki/Control_of_fire_by_early_humans
//   Neander   Neanderthals about 430,000 to 40,000 years (Sima de los Huesos to Higham et al. 2014)   https://humanorigins.si.edu/evidence/human-fossils/species/homo-neanderthalensis
//   Sapiens   Jebel Irhoud, 315,000 +/- 34,000 years (Hublin et al. 2017 Nature)   https://doi.org/10.1038/nature22336
//   Denisova  Xiahe jaw 160,000 years (Chen et al. 2019 Science); Denisova Cave fossils to 200,000   https://doi.org/10.1126/science.aaw1 (Xiahe), https://en.wikipedia.org/wiki/Denisovan
//   Dispersal Main dispersal of Homo sapiens out of Africa, about 70,000 to 50,000 years   https://en.wikipedia.org/wiki/Recent_African_origin_of_modern_humans
//   Sulawesi  Oldest dated figurative cave art, Sulawesi, at least 51,200 years (Oktaviana et al. 2024 Nature)   https://doi.org/10.1038/s41586-024-07541-7
//   Higham    Neanderthals gone by about 41,000 to 39,000 years (Higham et al. 2014 Nature)   https://doi.org/10.1038/nature13621
//   Chauvet   Chauvet cave art about 30,000 to 36,000 years (UNESCO gives 30,000 to 32,000)   https://whc.unesco.org/en/list/1426/
//   Clark     Last Glacial Maximum, ice at its largest about 26,500 to 19,000 years (Clark et al. 2009 Science)   https://doi.org/10.1126/science.1172873
//   Holocene  Holocene begins 11,700 years before 2000 CE (ICS; Walker et al. 2009)   https://stratigraphy.org/chart
//   Neolithic First farmers, Fertile Crescent, about 12,000 to 10,000 years (Britannica, Wikipedia "Neolithic")   https://en.wikipedia.org/wiki/Neolithic
//   Extinct   The five mass extinctions and their losses (Wikipedia "Extinction event"; Barnosky et al. 2011 Nature)   https://en.wikipedia.org/wiki/Extinction_event
// The pages above were used from memory of what they say. They were not all re-opened while writing.

export const UNIVERSE_AGE = 13.8e9;

export type ChapterId = "cosmos" | "earth" | "life" | "animals" | "dinos" | "mammals" | "humans" | "ice";
export const CHAPTERS: { id: ChapterId; name: string; emoji: string; color: string; blurb: string }[] = [
    { id: "cosmos", name: "Big Bang and stars", emoji: "💥", color: "#7c3aed", blurb: "Space begins, then atoms, stars and galaxies." },
    { id: "earth", name: "Sun, Earth and Moon", emoji: "🌍", color: "#0369a1", blurb: "A cloud of dust becomes a Sun and a rocky planet." },
    { id: "life", name: "First life", emoji: "🦠", color: "#15803d", blurb: "Tiny cells, oxygen, ice and the first complex cells." },
    { id: "animals", name: "Animals take over", emoji: "🐟", color: "#0e7490", blurb: "Animals appear in the sea, then plants and animals reach land." },
    { id: "dinos", name: "Dinosaurs", emoji: "🦖", color: "#b45309", blurb: "Three periods of dinosaurs, and an asteroid." },
    { id: "mammals", name: "Mammals and primates", emoji: "🐒", color: "#be185d", blurb: "Small furry animals grow into many kinds, including primates." },
    { id: "humans", name: "Human family", emoji: "🦴", color: "#c2410c", blurb: "Apes, upright walkers, tools, fire and our own species." },
    { id: "ice", name: "Ice Age and first farmers", emoji: "❄️", color: "#1d4ed8", blurb: "Cave art, the Ice Age ends and people start to farm." },
];

export type SourceId = string;
export const SOURCES: Record<SourceId, { name: string; url: string }> = {
    Planck: { name: "Planck 2018 results", url: "https://arxiv.org/abs/1807.06209" },
    WMAP: { name: "NASA WMAP", url: "https://map.gsfc.nasa.gov/" },
    JWST: { name: "NASA Webb telescope", url: "https://science.nasa.gov/mission/webb/" },
    ICS: { name: "ICS International Chronostratigraphic Chart 2023", url: "https://stratigraphy.org/chart" },
    Connelly: { name: "Connelly et al. 2012 (age of the Solar System)", url: "https://doi.org/10.1126/science.1215507" },
    Dalrymple: { name: "USGS: Age of the Earth", url: "https://pubs.usgs.gov/gip/geotime/age.html" },
    Moon: { name: "Barboni et al. 2017 (age of the Moon)", url: "https://doi.org/10.1126/sciadv.1602365" },
    Wilde: { name: "Wilde et al. 2001 (Jack Hills zircon)", url: "https://doi.org/10.1038/35051550" },
    Nutman: { name: "Nutman et al. 2016 (3.7 billion year old stromatolites)", url: "https://doi.org/10.1038/nature19355" },
    VanK: { name: "Van Kranendonk et al. 2008 (Dresser Formation)", url: "https://doi.org/10.1016/j.precamres.2007.06.003" },
    GOE: { name: "Great Oxidation Event", url: "https://en.wikipedia.org/wiki/Great_Oxidation_Event" },
    Euk: { name: "Eukaryote", url: "https://en.wikipedia.org/wiki/Eukaryote" },
    Snowball: { name: "Snowball Earth", url: "https://en.wikipedia.org/wiki/Snowball_Earth" },
    Ediacaran: { name: "Ediacaran", url: "https://en.wikipedia.org/wiki/Ediacaran" },
    Cambrian: { name: "Cambrian explosion", url: "https://en.wikipedia.org/wiki/Cambrian_explosion" },
    Haikou: { name: "Haikouichthys", url: "https://en.wikipedia.org/wiki/Haikouichthys" },
    Plants: { name: "Evolutionary history of plants", url: "https://en.wikipedia.org/wiki/Evolutionary_history_of_plants" },
    Pneumo: { name: "Pneumodesmus", url: "https://en.wikipedia.org/wiki/Pneumodesmus" },
    Tiktaalik: { name: "Tiktaalik", url: "https://en.wikipedia.org/wiki/Tiktaalik" },
    Burgess: { name: "Burgess et al. 2014 (end-Permian)", url: "https://doi.org/10.1073/pnas.1317692111" },
    Dinos: { name: "Dinosaur", url: "https://en.wikipedia.org/wiki/Dinosaur" },
    Mammals: { name: "Evolution of mammals", url: "https://en.wikipedia.org/wiki/Evolution_of_mammals" },
    CAMP: { name: "Triassic-Jurassic extinction", url: "https://en.wikipedia.org/wiki/Triassic%E2%80%93Jurassic_extinction_event" },
    Jurassic: { name: "Morrison Formation", url: "https://en.wikipedia.org/wiki/Morrison_Formation" },
    Archaeop: { name: "Archaeopteryx", url: "https://en.wikipedia.org/wiki/Archaeopteryx" },
    Flowers: { name: "Flowering plant", url: "https://en.wikipedia.org/wiki/Flowering_plant" },
    Renne: { name: "Renne et al. 2013 (Chicxulub date)", url: "https://doi.org/10.1126/science.1230492" },
    TRex: { name: "Tyrannosaurus", url: "https://en.wikipedia.org/wiki/Tyrannosaurus" },
    Primates: { name: "Evolution of primates", url: "https://en.wikipedia.org/wiki/Evolution_of_primates" },
    Split: { name: "Smithsonian: human genetics", url: "https://humanorigins.si.edu/evidence/genetics" },
    Lucy: { name: "Smithsonian: Australopithecus afarensis", url: "https://humanorigins.si.edu/evidence/human-fossils/species/australopithecus-afarensis" },
    Lomekwi: { name: "Harmand et al. 2015 (Lomekwi tools)", url: "https://doi.org/10.1038/nature14464" },
    Oldowan: { name: "Smithsonian: stone tools", url: "https://humanorigins.si.edu/evidence/behavior/stone-tools" },
    Acheulean: { name: "Lepre et al. 2011 (Kokiselei hand axes)", url: "https://doi.org/10.1038/nature10372" },
    Habilis: { name: "Smithsonian: Homo habilis", url: "https://humanorigins.si.edu/evidence/human-fossils/species/homo-habilis" },
    Erectus: { name: "Smithsonian: Homo erectus", url: "https://humanorigins.si.edu/evidence/human-fossils/species/homo-erectus" },
    Fire: { name: "Control of fire by early humans", url: "https://en.wikipedia.org/wiki/Control_of_fire_by_early_humans" },
    Neander: { name: "Smithsonian: Homo neanderthalensis", url: "https://humanorigins.si.edu/evidence/human-fossils/species/homo-neanderthalensis" },
    Sapiens: { name: "Hublin et al. 2017 (Jebel Irhoud)", url: "https://doi.org/10.1038/nature22336" },
    Denisova: { name: "Denisovan", url: "https://en.wikipedia.org/wiki/Denisovan" },
    Dispersal: { name: "Recent African origin of modern humans", url: "https://en.wikipedia.org/wiki/Recent_African_origin_of_modern_humans" },
    Sulawesi: { name: "Oktaviana et al. 2024 (Sulawesi cave art)", url: "https://doi.org/10.1038/s41586-024-07541-7" },
    Higham: { name: "Higham et al. 2014 (end of the Neanderthals)", url: "https://doi.org/10.1038/nature13621" },
    Chauvet: { name: "UNESCO: Chauvet Cave", url: "https://whc.unesco.org/en/list/1426/" },
    Clark: { name: "Clark et al. 2009 (Last Glacial Maximum)", url: "https://doi.org/10.1126/science.1172873" },
    Holocene: { name: "ICS: Holocene begins 11,700 years ago", url: "https://stratigraphy.org/chart" },
    Neolithic: { name: "Neolithic", url: "https://en.wikipedia.org/wiki/Neolithic" },
    Extinct: { name: "Extinction event", url: "https://en.wikipedia.org/wiki/Extinction_event" },
};

export type BEvent = {
    id: string;
    chapter: ChapterId;
    title: string;
    emoji: string;
    /** best date, in years before now */
    ago: number;
    /** the span the source gives, in years before now (lo is the younger end) */
    lo: number;
    hi: number;
    text: string;
    src: SourceId;
};

const e = (id: string, chapter: ChapterId, title: string, emoji: string, ago: number, lo: number, hi: number, src: SourceId, text: string): BEvent => ({ id, chapter, title, emoji, ago, lo, hi, text, src });

/** Oldest first. The test checks the order. */
export const EVENTS: BEvent[] = [
    e("big-bang", "cosmos", "The Big Bang", "💥", 13.8e9, 13.7e9, 13.9e9, "Planck", "Space, time and all the energy in the universe began about 13.8 billion years ago. At first it was far hotter than the middle of a star."),
    e("first-atoms", "cosmos", "The first atoms", "⚛️", 13.8e9 - 380000, 13.79e9, 13.8e9, "WMAP", "About 380,000 years after the Big Bang, the universe cooled enough for hydrogen and helium atoms to form. Light could finally travel far."),
    e("first-stars", "cosmos", "The first stars", "⭐", 13.6e9, 13.5e9, 13.7e9, "JWST", "Gravity pulled clouds of hydrogen together. The first stars switched on about 100 to 200 million years after the Big Bang."),
    e("star-elements", "cosmos", "Stars make new elements", "🌟", 13.55e9, 13.4e9, 13.6e9, "JWST", "Inside stars, atoms squash together to make carbon, oxygen and iron. Big stars blow up as supernovae and spread these elements into space."),
    e("first-galaxies", "cosmos", "The first galaxies", "🌌", 13.5e9, 13.4e9, 13.6e9, "JWST", "Stars gathered into galaxies. The Webb telescope has seen galaxies that already existed about 300 million years after the Big Bang."),
    e("sun-forms", "earth", "The Sun forms", "☀️", 4.6e9, 4.56e9, 4.6e9, "Connelly", "A cloud of gas and dust, enriched by older stars, fell in on itself. The Sun formed about 4.6 billion years ago, with a disc of leftovers around it."),
    e("earth-forms", "earth", "Earth forms", "🌍", 4.54e9, 4.5e9, 4.57e9, "Dalrymple", "Dust in the disc stuck together into rocks, then planets. Earth is about 4.54 billion years old."),
    e("moon-impact", "earth", "The Moon-forming impact", "🌕", 4.51e9, 4.4e9, 4.53e9, "Moon", "A young planet about the size of Mars, called Theia, crashed into Earth. The cloud of melted rock that flew out joined together as the Moon."),
    e("first-oceans", "earth", "Oceans and the first crust", "🌊", 4.4e9, 4.2e9, 4.4e9, "Wilde", "Tiny zircon crystals from Australia are 4.4 billion years old. They hold clues that liquid water was already on Earth."),
    e("first-life", "life", "The first life", "🦠", 3.7e9, 3.5e9, 3.8e9, "Nutman", "The oldest possible signs of life are in 3.7 billion year old rocks. Scientists still argue about some of them. The first life was tiny single cells."),
    e("stromatolites", "life", "Stromatolites", "🪨", 3.48e9, 3.4e9, 3.5e9, "VanK", "Mats of tiny microbes trapped mud into layered mounds called stromatolites. Some in Western Australia are 3.48 billion years old. Some still grow today."),
    e("great-oxidation", "life", "The Great Oxidation Event", "💨", 2.4e9, 2.3e9, 2.5e9, "GOE", "Microbes that used sunlight made oxygen as waste. About 2.4 billion years ago oxygen began to build up in the air. Many microbes that hated oxygen died."),
    e("complex-cells", "life", "Complex cells", "🔬", 1.8e9, 1.6e9, 2.1e9, "Euk", "Some cells swallowed others and kept them as helpers. Mitochondria were once such cells. The new cells had a nucleus and could grow large."),
    e("snowball-earth", "life", "Snowball Earth", "🥶", 700e6, 635e6, 720e6, "Snowball", "Between about 720 and 635 million years ago, ice may have reached the sea near the equator. Scientists still debate how complete it was."),
    e("ediacaran", "animals", "Soft-bodied giants of the sea", "🪼", 575e6, 538.8e6, 635e6, "Ediacaran", "Frond and disc shaped animals, such as Dickinsonia, lay on the sea floor about 575 million years ago. They had no shells or bones."),
    e("cambrian-explosion", "animals", "The Cambrian explosion", "🦐", 530e6, 520e6, 538.8e6, "Cambrian", "In about 20 million years, most big animal groups appeared. Many had eyes, legs, shells and spines. It was fast, but it was still millions of years."),
    e("first-fish", "animals", "The first fish", "🐟", 518e6, 510e6, 520e6, "Haikou", "Small fish without jaws, like Haikouichthys, swam in Cambrian seas about 518 million years ago. They had a stiff rod down the back."),
    e("land-plants", "animals", "Plants reach land", "🌱", 470e6, 450e6, 480e6, "Plants", "Spores of the first land plants are about 470 million years old. These plants were tiny and low, like moss."),
    e("land-animals", "animals", "Animals reach land", "🐛", 428e6, 420e6, 430e6, "Pneumo", "A millipede called Pneumodesmus breathed air about 428 million years ago. Plants gave the first land animals food and shade."),
    e("tiktaalik", "animals", "Fish with legs", "🐊", 375e6, 374e6, 380e6, "Tiktaalik", "Tiktaalik was a fish with a neck and strong fins that could prop up its body. It lived about 375 million years ago, in shallow water."),
    e("coal-forests", "animals", "Coal forests and giant insects", "🌿", 330e6, 299e6, 359e6, "ICS", "In the Carboniferous period (359 to 299 million years ago) huge swamp forests grew. Their buried plants became coal. Dragonflies grew as big as crows."),
    e("permian-extinction", "animals", "The Great Dying", "🌋", 251.9e6, 251.8e6, 252.1e6, "Burgess", "About 251.9 million years ago, giant volcanic eruptions in Siberia heated the planet. Over 90 in every 100 sea species died. It was the worst extinction ever."),
    e("dinos-appear", "dinos", "The first dinosaurs", "🦕", 233e6, 228e6, 245e6, "Dinos", "Dinosaurs appeared in the Triassic period. The first ones were small and ran on two legs. Eoraptor is about 231 million years old."),
    e("mammals-appear", "dinos", "The first mammals", "🐁", 225e6, 205e6, 230e6, "Mammals", "Small, furry, warm-blooded animals appeared at about the same time as dinosaurs. They fed their babies milk."),
    e("end-triassic", "dinos", "End of the Triassic", "🌋", 201.4e6, 201.3e6, 201.6e6, "CAMP", "Volcanoes erupted as the big supercontinent Pangaea split. Many animals died, and dinosaurs took over the land. The Jurassic period began."),
    e("jurassic-giants", "dinos", "Jurassic giants", "🦕", 154e6, 150e6, 155e6, "Jurassic", "Brachiosaurus, Diplodocus, Stegosaurus and Allosaurus lived about 150 to 155 million years ago, in the Jurassic."),
    e("archaeopteryx", "dinos", "Archaeopteryx", "🪶", 150e6, 148e6, 151e6, "Archaeop", "Archaeopteryx had feathers, wings, teeth and a long bony tail. It shows how birds came from small feathered dinosaurs."),
    e("flowers", "dinos", "The first flowers", "🌸", 130e6, 125e6, 140e6, "Flowers", "Flowering plants spread in the Cretaceous period, about 125 to 140 million years ago. Bees and butterflies came later to feed on them."),
    e("t-rex", "dinos", "Tyrannosaurus rex", "🦖", 67e6, 66e6, 68e6, "TRex", "T. rex lived 68 to 66 million years ago. That is much closer to us in time than to Stegosaurus, which lived about 150 million years ago."),
    e("asteroid", "dinos", "The asteroid hits", "☄️", 66e6, 65.9e6, 66.1e6, "Renne", "An asteroid about 10 km wide hit what is now Mexico 66 million years ago. Dust and fire cooled the sky. All dinosaurs except birds died out."),
    e("primates", "mammals", "The first primates", "🐒", 56e6, 55e6, 66e6, "Primates", "Small tree-living animals with grasping hands appeared. The first true primates lived about 55 million years ago."),
    e("ape-split", "mammals", "Our family splits from chimpanzees", "🦍", 7e6, 5e6, 8e6, "Split", "Between about 5 and 8 million years ago, one group of apes gave rise to chimpanzees. Another gave rise to us and our extinct relatives."),
    e("lomekwi-tools", "humans", "The oldest known stone tools", "🪨", 3.3e6, 3.3e6, 3.4e6, "Lomekwi", "Sharp stones from Lomekwi in Kenya are about 3.3 million years old. The tool makers were not our species, Homo sapiens."),
    e("lucy", "humans", "Lucy", "🦴", 3.2e6, 3.18e6, 3.22e6, "Lucy", "Lucy was an Australopithecus afarensis. She was small, and her brain was about the size of a chimp's. She walked upright on two legs."),
    e("oldowan", "humans", "Oldowan tools", "🔨", 2.6e6, 2.5e6, 2.7e6, "Oldowan", "Oldowan tools are rounded stones with a few flakes knocked off. The sharp flakes cut meat and plants. They were found at Gona in Ethiopia."),
    e("ice-age", "ice", "The Ice Age begins", "🧊", 2.58e6, 2.5e6, 2.6e6, "ICS", "The Quaternary period began about 2.58 million years ago. Ice sheets grew and melted many times in cycles. We still live in this period."),
    e("habilis", "humans", "Homo habilis", "🙌", 2.3e6, 1.4e6, 2.4e6, "Habilis", "Homo habilis means \"handy man\". It lived about 2.4 to 1.4 million years ago, and it is linked with Oldowan tools."),
    e("erectus", "humans", "Homo erectus", "🚶", 1.9e6, 1.8e6, 2.0e6, "Erectus", "Homo erectus had long legs and walked far. It was the first human species to spread out of Africa. Some lived on until about 110,000 years ago."),
    e("acheulean", "humans", "Acheulean hand axes", "🪓", 1.76e6, 1.7e6, 1.8e6, "Acheulean", "Tool makers began shaping stones on both sides into teardrop hand axes about 1.76 million years ago. Making one needs planning."),
    e("fire", "humans", "Using fire", "🔥", 1.0e6, 0.79e6, 1.7e6, "Fire", "Burned bones and ash in Wonderwerk Cave in South Africa are about 1 million years old. Some scientists think fire was used even earlier."),
    e("neanderthals", "humans", "Neanderthals", "🧔", 400e3, 300e3, 430e3, "Neander", "Neanderthals lived in cold Europe and Western Asia. They were strong and short, made tools, and buried some of their dead."),
    e("sapiens", "humans", "Homo sapiens", "🧑", 300e3, 280e3, 350e3, "Sapiens", "Our own species is at least 300,000 years old. The oldest known fossils are from Jebel Irhoud in Morocco."),
    e("denisovans", "humans", "Denisovans", "🧬", 160e3, 120e3, 200e3, "Denisova", "Denisovans are known from a few bones and from DNA. A jaw from Tibet is about 160,000 years old. Some people today carry a little Denisovan DNA."),
    e("out-of-africa", "humans", "Sapiens spread across the world", "🌏", 60e3, 50e3, 70e3, "Dispersal", "A big wave of Homo sapiens left Africa about 70,000 to 50,000 years ago. Later they reached Australia, Europe and the Americas."),
    e("cave-art", "ice", "The oldest cave art", "🖐️", 51e3, 45e3, 52e3, "Sulawesi", "A painted scene of animals on Sulawesi, in Indonesia, is at least 51,200 years old. It is the oldest dated picture of its kind."),
    e("neanderthals-end", "ice", "The last Neanderthals", "🍂", 40e3, 39e3, 41e3, "Higham", "Neanderthals were gone from Europe by about 40,000 years ago. Many people today still carry a small amount of Neanderthal DNA."),
    e("chauvet", "ice", "Chauvet cave paintings", "🦁", 32e3, 30e3, 36e3, "Chauvet", "Artists in France painted lions, horses and rhinos in Chauvet Cave. The paintings are about 30,000 to 36,000 years old."),
    e("last-glacial-maximum", "ice", "The ice is at its largest", "🏔️", 21e3, 19e3, 26.5e3, "Clark", "At the Last Glacial Maximum, ice covered Canada and northern Europe. Sea level was over 100 m lower than today."),
    e("holocene", "ice", "The Ice Age ends", "🌤️", 11.7e3, 11.6e3, 11.8e3, "Holocene", "About 11,700 years ago the climate warmed. The Holocene epoch began. It is the warm spell we live in."),
    e("first-farmers", "ice", "The first farmers", "🌾", 11e3, 10e3, 12e3, "Neolithic", "In the Fertile Crescent, in the Middle East, people grew wheat and barley and kept sheep and goats. They began to live in villages."),
];

export const eventById = (id: string): BEvent => {
    const found = EVENTS.find((x) => x.id === id);
    if (!found) throw new Error(`no event ${id}`);
    return found;
};

// ---------------------------------------------------------------------------------------------------------------
// Rock layers. Boundaries in million years ago from the ICS chart v2023/09 (https://stratigraphy.org/chart).
// Older layers lie lower. "Precambrian" is an informal name, not an ICS period. Everything before the Cambrian is lumped together here.
export type Layer = { id: string; name: string; from: number; to: number; color: string; age: string };
// from = older boundary, to = younger boundary, both in million years ago
export const LAYERS: Layer[] = [
    { id: "precambrian", name: "Precambrian", from: 4567, to: 538.8, color: "#7f1d1d", age: "Age of microbes and soft animals" },
    { id: "cambrian", name: "Cambrian", from: 538.8, to: 486.85, color: "#a16207", age: "Age of the first animals with shells" },
    { id: "ordovician", name: "Ordovician", from: 486.85, to: 443.1, color: "#0f766e", age: "Age of sea animals" },
    { id: "silurian", name: "Silurian", from: 443.1, to: 419.62, color: "#4d7c0f", age: "First tiny land plants with stems" },
    { id: "devonian", name: "Devonian", from: 419.62, to: 358.86, color: "#b45309", age: "Age of fishes" },
    { id: "carboniferous", name: "Carboniferous", from: 358.86, to: 298.9, color: "#334155", age: "Coal forests and giant insects" },
    { id: "permian", name: "Permian", from: 298.9, to: 251.902, color: "#c2410c", age: "Before the Great Dying" },
    { id: "triassic", name: "Triassic", from: 251.902, to: 201.4, color: "#be123c", age: "First dinosaurs and mammals" },
    { id: "jurassic", name: "Jurassic", from: 201.4, to: 143.1, color: "#1d4ed8", age: "Giant plant eaters" },
    { id: "cretaceous", name: "Cretaceous", from: 143.1, to: 66, color: "#15803d", age: "Flowers and T. rex" },
    { id: "paleogene", name: "Paleogene", from: 66, to: 23.03, color: "#9333ea", age: "Mammals spread out" },
    { id: "neogene", name: "Neogene", from: 23.03, to: 2.58, color: "#0891b2", age: "Grasslands and apes" },
    { id: "quaternary", name: "Quaternary", from: 2.58, to: 0, color: "#64748b", age: "Ice Age and people" },
];
export const layerById = (id: string): Layer => {
    const found = LAYERS.find((x) => x.id === id);
    if (!found) throw new Error(`no layer ${id}`);
    return found;
};

/** The layer that holds a whole span (in million years ago). Null when the span crosses a boundary. */
export const layerOfSpan = (loMya: number, hiMya: number): Layer | null => LAYERS.find((l) => hiMya <= l.from && loMya >= l.to) ?? null;

export type Creature = {
    id: string;
    name: string;
    emoji: string;
    /** span of the fossils in million years ago: lo is the younger end */
    lo: number;
    hi: number;
    clue: string;
    src: string;
};

// Spans are in million years ago, from the pages named in the `src` field. Each span fits inside ONE layer on purpose.
export const CREATURES: Creature[] = [
    { id: "stromatolite", name: "Stromatolite", emoji: "🪨", lo: 3400, hi: 3500, clue: "A layered mound built by microbes.", src: "VanK" },
    { id: "dickinsonia", name: "Dickinsonia", emoji: "🪼", lo: 541, hi: 571, clue: "A flat, ribbed oval with no shell or bones.", src: "Ediacaran" },
    { id: "anomalocaris", name: "Anomalocaris", emoji: "🦐", lo: 500, hi: 508, clue: "A big hunter with two grasping arms. Burgess Shale, Canada.", src: "https://en.wikipedia.org/wiki/Anomalocaris" },
    { id: "haikouichthys", name: "Haikouichthys", emoji: "🐟", lo: 515, hi: 520, clue: "One of the first fish. It was only a few centimetres long.", src: "Haikou" },
    { id: "cameroceras", name: "Cameroceras", emoji: "🐚", lo: 460, hi: 470, clue: "A giant straight-shelled squid relative, perhaps 6 m long.", src: "https://en.wikipedia.org/wiki/Cameroceras" },
    { id: "cooksonia", name: "Cooksonia", emoji: "🌱", lo: 425, hi: 433, clue: "A tiny land plant with forked stems, only a few centimetres tall.", src: "https://en.wikipedia.org/wiki/Cooksonia" },
    { id: "dunkleosteus", name: "Dunkleosteus", emoji: "🦈", lo: 365, hi: 382, clue: "A fish in bony armour, with razor-sharp plates for teeth.", src: "https://en.wikipedia.org/wiki/Dunkleosteus" },
    { id: "tiktaalik", name: "Tiktaalik", emoji: "🐊", lo: 375, hi: 380, clue: "A fish with a neck and fins that could prop it up.", src: "Tiktaalik" },
    { id: "lepidodendron", name: "Scale tree", emoji: "🌴", lo: 310, hi: 330, clue: "A tall swamp tree with diamond-patterned bark. Its remains became coal.", src: "https://en.wikipedia.org/wiki/Lepidodendron" },
    { id: "meganeura", name: "Meganeura", emoji: "🪰", lo: 299.5, hi: 305, clue: "A dragonfly relative with wings about 70 cm across.", src: "https://en.wikipedia.org/wiki/Meganeura" },
    { id: "dimetrodon", name: "Dimetrodon", emoji: "🦎", lo: 272, hi: 295, clue: "A sail-backed animal that is more like a mammal than a dinosaur.", src: "https://en.wikipedia.org/wiki/Dimetrodon" },
    { id: "eoraptor", name: "Eoraptor", emoji: "🦖", lo: 229, hi: 231.4, clue: "A small, early dinosaur about as long as a dog.", src: "https://en.wikipedia.org/wiki/Eoraptor" },
    { id: "coelophysis", name: "Coelophysis", emoji: "🦎", lo: 203, hi: 216, clue: "A slim, light dinosaur that ran on two legs.", src: "https://en.wikipedia.org/wiki/Coelophysis" },
    { id: "plateosaurus", name: "Plateosaurus", emoji: "🦕", lo: 210, hi: 214, clue: "An early long-necked plant eater from Europe.", src: "https://en.wikipedia.org/wiki/Plateosaurus" },
    { id: "stegosaurus", name: "Stegosaurus", emoji: "🦕", lo: 150, hi: 155, clue: "Back plates and a tail with four spikes.", src: "Jurassic" },
    { id: "allosaurus", name: "Allosaurus", emoji: "🦖", lo: 150, hi: 155, clue: "The top hunter of its time, with a big head and sharp teeth.", src: "Jurassic" },
    { id: "brachiosaurus", name: "Brachiosaurus", emoji: "🦒", lo: 150, hi: 154, clue: "A giant with front legs longer than its back legs.", src: "Jurassic" },
    { id: "diplodocus", name: "Diplodocus", emoji: "🦕", lo: 152, hi: 154, clue: "A very long neck and an even longer whip tail.", src: "Jurassic" },
    { id: "archaeopteryx", name: "Archaeopteryx", emoji: "🪶", lo: 148.5, hi: 150.8, clue: "A feathered dinosaur with wings and teeth.", src: "Archaeop" },
    { id: "iguanodon", name: "Iguanodon", emoji: "🦕", lo: 122, hi: 126, clue: "A plant eater with a thumb spike.", src: "https://en.wikipedia.org/wiki/Iguanodon" },
    { id: "spinosaurus", name: "Spinosaurus", emoji: "🐊", lo: 93.5, hi: 99, clue: "A fish-eating giant with a tall sail on its back.", src: "https://en.wikipedia.org/wiki/Spinosaurus" },
    { id: "velociraptor", name: "Velociraptor", emoji: "🦅", lo: 71, hi: 75, clue: "A feathered hunter the size of a turkey, with a sickle claw.", src: "https://en.wikipedia.org/wiki/Velociraptor" },
    { id: "triceratops", name: "Triceratops", emoji: "🦏", lo: 66, hi: 68, clue: "Three horns and a bony frill.", src: "https://en.wikipedia.org/wiki/Triceratops" },
    { id: "t-rex", name: "Tyrannosaurus rex", emoji: "🦖", lo: 66, hi: 68, clue: "A huge hunter with a very strong bite.", src: "TRex" },
    { id: "titanoboa", name: "Titanoboa", emoji: "🐍", lo: 58, hi: 60, clue: "A snake about 13 m long, from the warm years after the dinosaurs.", src: "https://en.wikipedia.org/wiki/Titanoboa" },
    { id: "gastornis", name: "Gastornis", emoji: "🐦", lo: 45, hi: 56, clue: "A tall flightless bird with a huge beak.", src: "https://en.wikipedia.org/wiki/Gastornis" },
    { id: "basilosaurus", name: "Basilosaurus", emoji: "🐋", lo: 34, hi: 41, clue: "An early whale, 15 m long, with tiny back legs.", src: "https://en.wikipedia.org/wiki/Basilosaurus" },
    { id: "megalodon", name: "Megalodon", emoji: "🦈", lo: 3.6, hi: 23, clue: "A shark far bigger than a great white. Only teeth and bones are found.", src: "https://en.wikipedia.org/wiki/Megalodon" },
    { id: "lucy-fossil", name: "Lucy", emoji: "🦴", lo: 3.18, hi: 3.22, clue: "A small upright-walking ape from East Africa.", src: "Lucy" },
    { id: "smilodon", name: "Sabre-tooth cat", emoji: "🐯", lo: 0.01, hi: 1.6, clue: "A heavy cat with teeth like daggers.", src: "https://en.wikipedia.org/wiki/Smilodon" },
    { id: "mammoth", name: "Woolly mammoth", emoji: "🦣", lo: 0.004, hi: 0.4, clue: "A hairy elephant of the Ice Age with curved tusks.", src: "https://en.wikipedia.org/wiki/Woolly_mammoth" },
];
export const creatureById = (id: string): Creature => {
    const found = CREATURES.find((x) => x.id === id);
    if (!found) throw new Error(`no creature ${id}`);
    return found;
};

/** The layer where a creature's fossils are found */
export const layerOfCreature = (c: Creature): string => {
    const l = layerOfSpan(c.lo, c.hi);
    if (!l) throw new Error(`${c.id} crosses a boundary`);
    return l.id;
};

export type DinoPeriod = "triassic" | "jurassic" | "cretaceous";
export const DINO_ANSWER = (c: Creature): DinoPeriod => layerOfCreature(c) as DinoPeriod;

// ---------------------------------------------------------------------------------------------------------------
// The five mass extinctions. Dates and losses: Wikipedia "Extinction event" and Barnosky et al. 2011 (Nature 471).
// `pct` is about how many sea species were lost (the middle of the range given in `pctRange`).
export type Extinction = {
    id: string;
    name: string;
    emoji: string;
    ago: number; // million years ago
    lo: number;
    hi: number;
    pct: number;
    pctRange: [number, number];
    cause: string;
    victims: string;
    note: string;
};
export const EXTINCTIONS: Extinction[] = [
    { id: "ordovician", name: "Late Ordovician", emoji: "🧊", ago: 444, lo: 443, hi: 445.2, pct: 85, pctRange: [85, 85], cause: "Ice grew over the south pole, the sea level fell and the seas cooled.", victims: "Trilobites, brachiopods and corals in the sea.", note: "Life was all in the sea, so only sea animals were hit." },
    { id: "devonian", name: "Late Devonian", emoji: "🫧", ago: 372, lo: 359, hi: 375, pct: 75, pctRange: [70, 75], cause: "Seas lost oxygen, perhaps after new land plants and volcanoes changed the climate.", victims: "Reef builders and armoured fish such as Dunkleosteus.", note: "It came in several pulses over millions of years." },
    { id: "permian", name: "End-Permian, the Great Dying", emoji: "🌋", ago: 251.9, lo: 251.8, hi: 252.2, pct: 94, pctRange: [90, 96], cause: "Huge volcanic eruptions in Siberia heated the world and soured the sea.", victims: "Trilobites died out for ever. About 7 in 10 land vertebrates also died.", note: "The worst of all five." },
    { id: "triassic", name: "End-Triassic", emoji: "🔥", ago: 201.4, lo: 201.3, hi: 201.6, pct: 80, pctRange: [70, 84], cause: "Volcanoes erupted as the supercontinent Pangaea split apart.", victims: "Many big reptiles and amphibians. Dinosaurs survived and spread.", note: "It opened the way for the Jurassic dinosaurs." },
    { id: "cretaceous", name: "End-Cretaceous", emoji: "☄️", ago: 66, lo: 65.9, hi: 66.1, pct: 75, pctRange: [75, 76], cause: "An asteroid hit Mexico. Huge volcanoes in India added to the damage.", victims: "All dinosaurs except birds, flying reptiles and sea reptiles such as mosasaurs.", note: "Small mammals and birds survived." },
];
export const extinctionById = (id: string): Extinction => {
    const found = EXTINCTIONS.find((x) => x.id === id);
    if (!found) throw new Error(`no extinction ${id}`);
    return found;
};

// ---------------------------------------------------------------------------------------------------------------
// Stone Age periods. These start and end at different times in different places, so spans are in years ago and loose.
// Sources: Britannica "Stone Age", Wikipedia "Paleolithic", "Mesolithic", "Neolithic".
export type StonePeriodId = "palaeolithic" | "mesolithic" | "neolithic";
export const STONE_PERIODS: { id: StonePeriodId; name: string; hi: number; lo: number; sub: string }[] = [
    { id: "palaeolithic", name: "Palaeolithic", hi: 3.3e6, lo: 11.7e3, sub: "Old Stone Age. Hunting and gathering. Chipped stone." },
    { id: "mesolithic", name: "Mesolithic", hi: 11.7e3, lo: 5e3, sub: "Middle Stone Age. The ice has gone. Hunters live by forests and shores." },
    { id: "neolithic", name: "Neolithic", hi: 12e3, lo: 4.5e3, sub: "New Stone Age. Farming, villages, polished stone." },
];
export type StoneItem = { id: string; name: string; emoji: string; lo: number; hi: number; answer: StonePeriodId; clue: string };
export const STONE_ITEMS: StoneItem[] = [
    { id: "handaxe", name: "Acheulean hand axe", emoji: "🪓", lo: 300e3, hi: 1.76e6, answer: "palaeolithic", clue: "A stone shaped on both sides into a teardrop." },
    { id: "hearth", name: "Early campfire hearth", emoji: "🔥", lo: 790e3, hi: 1e6, answer: "palaeolithic", clue: "Ash and burned bone in a cave." },
    { id: "chauvet-paint", name: "Chauvet cave painting", emoji: "🦁", lo: 30e3, hi: 36e3, answer: "palaeolithic", clue: "Lions drawn on a cave wall by torchlight." },
    { id: "antler", name: "Star Carr antler headdress", emoji: "🦌", lo: 10.7e3, hi: 11.3e3, answer: "mesolithic", clue: "Red deer antlers worn by hunters near a lake in England." },
    { id: "canoe", name: "Pesse dugout canoe", emoji: "🛶", lo: 9.5e3, hi: 10e3, answer: "mesolithic", clue: "A pine log hollowed out, found in the Netherlands." },
    { id: "bow", name: "Holmegaard bow", emoji: "🏹", lo: 8.5e3, hi: 9.5e3, answer: "mesolithic", clue: "An elm wood hunting bow from Denmark." },
    { id: "wheat", name: "Wheat and barley fields", emoji: "🌾", lo: 10e3, hi: 11e3, answer: "neolithic", clue: "Seeds were sown and the harvest was stored." },
    { id: "goat", name: "Penned sheep and goats", emoji: "🐐", lo: 10e3, hi: 11e3, answer: "neolithic", clue: "Animals kept for milk, wool and meat." },
    { id: "gobekli", name: "Goebekli Tepe pillars", emoji: "🗿", lo: 10.5e3, hi: 11.6e3, answer: "neolithic", clue: "Huge carved stone pillars in Turkey, built before pottery." },
    { id: "skara", name: "Skara Brae village", emoji: "🏘️", lo: 4.5e3, hi: 5.2e3, answer: "neolithic", clue: "A village of stone houses with stone beds, in Orkney." },
];

// ---------------------------------------------------------------------------------------------------------------
// The human family tree. Spans are years ago. The tree is SIMPLIFIED: scientists still argue about many branches.
// Spans: Smithsonian Human Origins "species" pages (https://humanorigins.si.edu/evidence/human-fossils/species).
export type Hominin = {
    id: string;
    name: string;
    nick: string;
    emoji: string;
    hi: number; // oldest fossils, years ago
    lo: number; // youngest fossils, years ago (0 means still alive)
    parent: string | null;
    x: number; // 0..100, place across the tree picture
    clue: string;
    src: SourceId;
};
export const HOMININS: Hominin[] = [
    { id: "sahelanthropus", name: "Sahelanthropus tchadensis", nick: "Toumai", emoji: "💀", hi: 7e6, lo: 6e6, parent: null, x: 50, clue: "Skull from Chad, found in 2001. Might have walked upright. Close to the split from chimps.", src: "Split" },
    { id: "afarensis", name: "Australopithecus afarensis", nick: "Lucy's species", emoji: "🦴", hi: 3.85e6, lo: 2.95e6, parent: "sahelanthropus", x: 38, clue: "Small brain, walked on two legs, lived in East Africa. Famous skeleton found in 1974.", src: "Lucy" },
    { id: "paranthropus", name: "Paranthropus boisei", nick: "Nutcracker Man", emoji: "🦷", hi: 2.3e6, lo: 1.2e6, parent: "afarensis", x: 12, clue: "A side branch with huge cheek teeth and a crest on the skull. It chewed tough plants.", src: "https://humanorigins.si.edu/evidence/human-fossils/species/paranthropus-boisei" },
    { id: "habilis", name: "Homo habilis", nick: "Handy Man", emoji: "🙌", hi: 2.4e6, lo: 1.4e6, parent: "afarensis", x: 40, clue: "An early member of our own genus, Homo. Linked with simple Oldowan stone tools.", src: "Habilis" },
    { id: "erectus", name: "Homo erectus", nick: "Upright Man", emoji: "🚶", hi: 2.0e6, lo: 110e3, parent: "habilis", x: 55, clue: "Tall, long legs, big range. First to leave Africa. Lasted for well over a million years.", src: "Erectus" },
    { id: "floresiensis", name: "Homo floresiensis", nick: "The Hobbit", emoji: "🏝️", hi: 100e3, lo: 50e3, parent: "erectus", x: 90, clue: "Only about 1 m tall. Lived on one Indonesian island and had a small brain.", src: "https://en.wikipedia.org/wiki/Homo_floresiensis" },
    { id: "neanderthalensis", name: "Homo neanderthalensis", nick: "Neanderthal", emoji: "🧔", hi: 400e3, lo: 40e3, parent: "erectus", x: 28, clue: "Short, strong and built for the cold. Lived in Europe and Western Asia and buried its dead.", src: "Neander" },
    { id: "denisovan", name: "Denisovans", nick: "Denisova people", emoji: "🧬", hi: 200e3, lo: 50e3, parent: "erectus", x: 70, clue: "Known from DNA and a handful of bones from Siberia and Tibet. Cousins of Neanderthals.", src: "Denisova" },
    { id: "sapiens", name: "Homo sapiens", nick: "Us", emoji: "🧑", hi: 300e3, lo: 0, parent: "erectus", x: 50, clue: "High, round skull and small face. Born in Africa. The only human species alive today.", src: "Sapiens" },
];
export const hominById = (id: string): Hominin => {
    const found = HOMININS.find((x) => x.id === id);
    if (!found) throw new Error(`no hominin ${id}`);
    return found;
};

// ---------------------------------------------------------------------------------------------------------------
// Short fact cards used by the quiz levels live in levels.ts. Helpers for nice numbers are in calendar.ts.
