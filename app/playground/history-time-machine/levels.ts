// The activities. Every level is checked by a pure function in game.ts.
import { centuryName, centuryOf, ordinal } from "./dates";
import type { EraId } from "./data";

export type Question = { q: string; options: string[]; answer: number; why: string };
export type NumberQ = { prompt: string; from: string | number; to: string | number; why: string }; // a string is an event id, a number is a year
export type Claim = { text: string; fact: boolean; why: string; calc?: { anchor: string; near: string; far: string } };
export type SortItem = { id: string; text: string; bin: string };

export type LevelBody =
    | { kind: "place"; lo: number; hi: number; tol: number; ids: string[] }
    | { kind: "order"; ids: string[]; start: string[] }
    | { kind: "chain"; steps: string[]; start: number[] }
    | { kind: "quiz"; questions: Question[] }
    | { kind: "number"; questions: NumberQ[] }
    | { kind: "same"; anchor: string; options: string[]; answer: string; slack: number }
    | { kind: "sort"; bins: { id: string; label: string }[]; items: SortItem[] }
    | { kind: "judge"; claims: Claim[] };

export type Level = LevelBody & { id: string; era: EraId; title: string; story: string; hint: string; learned: string };

/** A century question. The right answer is worked out by centuryName, and two classic mistakes are the wrong options. */
export const centuryQuestion = (q: string, year: number): Question => {
    const n = centuryOf(year);
    const bce = year < 0;
    const right = centuryName(year);
    const off = `${ordinal(n > 1 ? n - 1 : n + 1)} century${bce ? " BCE" : " CE"}`; // the "off by one" mistake
    const swap = `${ordinal(n)} century${bce ? " CE" : " BCE"}`; // BCE and CE mixed up
    const options = [right, off, swap];
    const turn = Math.abs(year) % 3;
    const rotated = options.map((_, i) => options[(i + turn) % 3]);
    return {
        q,
        options: rotated,
        answer: rotated.indexOf(right),
        why: `The year ${Math.abs(year)} ${bce ? "BCE" : "CE"} is in the ${right}. The 1st century is the years 1 to 100, the 2nd is 101 to 200, and so on.`,
    };
};

export const LEVELS: Level[] = [
    // ---- before people
    {
        id: "deep-order", era: "deep", kind: "order", title: "Oldest first",
        story: "Tock the clock-bird has five cards. They are all muddled up.",
        hint: "The Big Bang came first. Our own species came last.",
        learned: "The universe is billions of years old. Our species appeared only about 300,000 years ago.",
        ids: ["big-bang", "earth-forms", "dinos-appear", "dinos-end", "sapiens"],
        start: ["dinos-end", "sapiens", "big-bang", "dinos-appear", "earth-forms"],
    },
    {
        id: "deep-quiz", era: "deep", kind: "quiz", title: "Deep time quiz",
        story: "How well do you know the very long past?",
        hint: "Think about how big the gap is between dinosaurs and people.",
        learned: "People never met the big dinosaurs. Birds are their living relatives.",
        questions: [
            { q: "Did people ever meet a Tyrannosaurus rex?", options: ["No. They died out about 66 million years before our species began", "Yes, in the Stone Age", "Yes, in ancient Egypt"], answer: 0, why: "The big dinosaurs died out about 66 million years ago. Homo sapiens is only about 300,000 years old." },
            { q: "Which animals alive today are dinosaurs?", options: ["Crocodiles", "Birds", "Whales"], answer: 1, why: "Birds are the group of dinosaurs that survived." },
            { q: "About how old is the universe?", options: ["13.8 billion years", "13.8 million years", "13,800 years"], answer: 0, why: "Scientists estimate about 13.8 billion years since the Big Bang." },
        ],
    },
    // ---- stone age
    {
        id: "stone-order", era: "stone", kind: "order", title: "Stone Age firsts",
        story: "Ula has four cards from her story. Put them in the order they happened.",
        hint: "Tools came long before fire was common. Painting came last.",
        learned: "People made tools, used fire, became our species and then painted caves.",
        ids: ["stone-tools", "fire", "sapiens", "chauvet"],
        start: ["chauvet", "stone-tools", "sapiens", "fire"],
    },
    {
        id: "stone-myths", era: "stone", kind: "judge", title: "Fact or myth: Stone Age",
        story: "Ula hears a lot of strange stories. Which are true?",
        hint: "Think about how long ago the dinosaurs lived.",
        learned: "Stone Age people made art and used fire. They did not live with dinosaurs.",
        claims: [
            { text: "Stone Age people and dinosaurs lived at the same time.", fact: false, why: "The big dinosaurs died out about 66 million years ago. People came much later." },
            { text: "Stone Age people painted pictures on cave walls.", fact: true, why: "Chauvet Cave in France has paintings more than 30,000 years old." },
            { text: "All Stone Age people lived in caves.", fact: false, why: "Many lived in camps and huts. Caves were only one kind of home." },
            { text: "People used fire long before farming began.", fact: true, why: "Fire use goes back at least about a million years. Farming began about 11,000 years ago." },
        ],
    },
    // ---- first farmers and cities
    {
        id: "cities-chain", era: "cities", kind: "chain", title: "From farms to cities",
        story: "Naru wants to explain why cities began. Put the chain of causes in order.",
        hint: "Each step needs the one before it.",
        learned: "When farms made extra food, some people could do other jobs. Cities grew from that.",
        steps: ["People learn to grow wheat and barley", "Farms make more food than families need", "Some people can work as potters, builders and priests", "Villages grow into the first cities"],
        start: [2, 0, 3, 1],
    },
    {
        id: "cities-place", era: "cities", kind: "place", title: "Place it on the line",
        story: "Drag each card to where it belongs on this ruler from 40,000 BCE to 1000 BCE.",
        hint: "Cave paintings are oldest. Writing is the youngest of the three.",
        learned: "Cave art, big stone pillars and writing came thousands of years apart.",
        lo: -40000, hi: -1000, tol: 3000, ids: ["chauvet", "gobekli", "writing"],
    },
    {
        id: "cities-same", era: "cities", kind: "same", title: "At the same time",
        story: "While Mohenjo-daro was a busy city, what was happening elsewhere?",
        hint: "Look for something from about 2500 BCE.",
        learned: "The Indus Valley cities and the Egyptian pyramids are about the same age.",
        anchor: "mohenjo", options: ["gobekli", "great-pyramid", "hammurabi"], answer: "great-pyramid", slack: 100,
    },
    // ---- egypt
    {
        id: "egypt-sort", era: "egypt", kind: "sort", title: "Egypt or Mesopotamia?",
        story: "Kemi found six things in a museum. Which land is each from?",
        hint: "Mesopotamia means the land between two rivers. Egypt had the Nile.",
        learned: "Egypt and Mesopotamia both had writing, but they used different kinds of signs.",
        bins: [{ id: "egypt", label: "Egypt" }, { id: "meso", label: "Mesopotamia" }],
        items: [
            { id: "a", text: "Hieroglyphs on papyrus", bin: "egypt" },
            { id: "b", text: "A stepped ziggurat", bin: "meso" },
            { id: "c", text: "A clay tablet with cuneiform", bin: "meso" },
            { id: "d", text: "A pyramid tomb", bin: "egypt" },
            { id: "e", text: "A gold mask of a pharaoh", bin: "egypt" },
            { id: "f", text: "A city between the Tigris and Euphrates rivers", bin: "meso" },
        ],
    },
    {
        id: "egypt-same", era: "egypt", kind: "same", title: "Mammoths and pyramids",
        story: "Kemi says the Great Pyramid is very old. What else was alive at that time?",
        hint: "Some mammoths survived far away in the Arctic.",
        learned: "When the Great Pyramid was built, woolly mammoths still lived on Wrangel Island.",
        anchor: "great-pyramid", options: ["colosseum", "mammoths", "maya"], answer: "mammoths", slack: 0,
    },
    {
        id: "egypt-myths", era: "egypt", kind: "judge", title: "Fact or myth: Egypt and friends",
        story: "Kemi reads some surprising claims. Which are facts?",
        hint: "For the Cleopatra claim, count the years from each date.",
        learned: "Cleopatra lived nearer to us than to the Great Pyramid. Napoleon was about average height.",
        claims: [
            { text: "Napoleon was unusually short.", fact: false, why: "He was about average height for a man of his time. Cartoons made him look small." },
            { text: "Cleopatra lived closer in time to the Moon landing than to the building of the Great Pyramid.", fact: true, why: "It is 2,530 years from the pyramid to her death in 30 BCE. It is 1,998 years from then to 1969.", calc: { anchor: "cleopatra-dies", near: "moon-landing", far: "great-pyramid" } },
            { text: "The Rosetta Stone was found in 1799.", fact: true, why: "French soldiers found it near the town of Rosetta in 1799." },
            { text: "The Great Pyramid was built by slaves.", fact: false, why: "Workers' camps near Giza suggest the builders were Egyptian workers who were fed and housed." },
        ],
    },
    // ---- china
    {
        id: "china-order", era: "china", kind: "order", title: "Dynasties in order",
        story: "Mei is learning the dynasties. Help her put them in order.",
        hint: "The Shang came first. The Song came last.",
        learned: "Shang, Zhou, Qin, Han, Tang, Song. Each dynasty began after the one before it.",
        ids: ["shang", "zhou", "qin", "han", "tang", "song"],
        start: ["song", "qin", "shang", "tang", "zhou", "han"],
    },
    {
        id: "china-century", era: "china", kind: "quiz", title: "Centuries before the common era",
        story: "Mei counts years backwards for dates BCE. It looks odd at first.",
        hint: "The bigger the number of a BCE century, the older it is.",
        learned: "For BCE, the 3rd century BCE is older than the 2nd century BCE.",
        questions: [
            centuryQuestion("Qin Shi Huang became emperor in 221 BCE. Which century is that?", -221),
            centuryQuestion("Cai Lun improved paper in 105 CE. Which century is that?", 105),
            { q: "Which is older, the 3rd century BCE or the 2nd century BCE?", options: ["The 3rd century BCE", "The 2nd century BCE", "They are the same age"], answer: 0, why: "BCE years count down towards 1 BCE. A bigger century number means older." },
            centuryQuestion("Bi Sheng made movable type around 1041. Which century is that?", 1041),
        ],
    },
    {
        id: "china-myths", era: "china", kind: "judge", title: "Fact or myth: China",
        story: "Mei has heard these claims. Which are right?",
        hint: "The Great Wall is very long, but it is quite narrow.",
        learned: "The Great Wall is many walls built over 2,000 years. It is not easy to see from space.",
        claims: [
            { text: "You can easily see the Great Wall from the Moon.", fact: false, why: "It is long but narrow. Astronauts say it is very hard to see from space with the naked eye." },
            { text: "The Great Wall is one wall built by one emperor.", fact: false, why: "Many rulers built and rebuilt walls over about 2,000 years." },
            { text: "People in China made paper long before Europe did.", fact: true, why: "Paper was used in China from before 105 CE. It reached Europe much later." },
            { text: "Printing with movable type began in Song China.", fact: true, why: "Bi Sheng made movable type from clay around 1041." },
        ],
    },
    // ---- greece and rome
    {
        id: "classical-place", era: "classical", kind: "place", title: "A Grand Tour",
        story: "Theo travels from the pyramids to Athens to Rome. Place his three stops on the ruler.",
        hint: "The pyramid is very old. The Colosseum is in the first century CE.",
        learned: "The Great Pyramid is about 2,000 years older than the Parthenon.",
        lo: -3000, hi: 500, tol: 250, ids: ["great-pyramid", "parthenon", "colosseum"],
    },
    {
        id: "classical-century", era: "classical", kind: "quiz", title: "Which century?",
        story: "Theo wants to name centuries correctly. Careful, there is no year 0!",
        hint: "The year 1 to year 100 is the 1st century. Year 101 starts the 2nd.",
        learned: "The 1700s are the 18th century. Centuries are always one number higher than the hundreds.",
        questions: [
            centuryQuestion("The Colosseum opened in 80 CE. Which century is that?", 80),
            centuryQuestion("Julius Caesar died in 44 BCE. Which century is that?", -44),
            centuryQuestion("The American Declaration of Independence is from 1776. Which century is that?", 1776),
            { q: "The 1700s belong to which century?", options: ["The 17th century", "The 18th century", "The 19th century"], answer: 1, why: "The 1700s run from 1701 to 1800. That is the 18th century." },
            centuryQuestion("The year 100 CE is in which century?", 100),
            { q: "Which year comes right after 1 BCE?", options: ["Year 0", "1 CE", "2 BCE"], answer: 1, why: "There is no year 0. After 1 BCE comes 1 CE." },
        ],
    },
    {
        id: "classical-number", era: "classical", kind: "number", title: "How many years?",
        story: "Theo counts the years between two dates. Remember there is no year 0.",
        hint: "When you cross from BCE to CE, take away 1 from the total.",
        learned: "From 50 BCE to 50 CE is 99 years, because the calendar has no year 0.",
        questions: [
            { prompt: "How many years from 50 BCE to 50 CE?", from: -50, to: 50, why: "50 + 50 is 100. Take away 1 because there is no year 0. That makes 99." },
            { prompt: "How many years from the death of Julius Caesar to Augustus becoming emperor?", from: "caesar", to: "augustus", why: "44 BCE to 27 BCE is 17 years. Both dates are BCE, so no change." },
            { prompt: "How many years from the opening of the Colosseum to the year 2025?", from: "colosseum", to: 2025, why: "2025 minus 80 is 1,945 years." },
            { prompt: "How many years from the Great Pyramid (2560 BCE) to the Moon landing in 1969?", from: "great-pyramid", to: "moon-landing", why: "2560 + 1969 is 4,529. Take away 1 for the missing year 0. That makes 4,528." },
        ],
    },
    // ---- americas
    {
        id: "americas-order", era: "americas", kind: "order", title: "Peoples of the Americas",
        story: "Kuri lists six great places. Which came first, and which came last?",
        hint: "Caral is the oldest. Machu Picchu is the youngest.",
        learned: "Cities in the Americas go back more than 4,000 years.",
        ids: ["caral", "olmec", "maya", "cahokia", "tenochtitlan", "machu-picchu"],
        start: ["tenochtitlan", "caral", "machu-picchu", "maya", "cahokia", "olmec"],
    },
    {
        id: "americas-sort", era: "americas", kind: "sort", title: "Maya, Aztec or Inca?",
        story: "Kuri has six picture cards. Whose are they?",
        hint: "The Inca lived in the Andes. The Aztec capital was in a lake.",
        learned: "The Maya, Aztec and Inca were three different peoples with their own cities.",
        bins: [{ id: "maya", label: "Maya" }, { id: "aztec", label: "Aztec (Mexica)" }, { id: "inca", label: "Inca" }],
        items: [
            { id: "a", text: "Knotted cords called quipus", bin: "inca" },
            { id: "b", text: "Machu Picchu", bin: "inca" },
            { id: "c", text: "A capital city on an island in a lake", bin: "aztec" },
            { id: "d", text: "Garden plots in the lake, called chinampas", bin: "aztec" },
            { id: "e", text: "Stone pillars with glyphs at Tikal", bin: "maya" },
            { id: "f", text: "A calendar and a symbol for zero", bin: "maya" },
        ],
    },
    {
        id: "americas-quiz", era: "americas", kind: "quiz", title: "Americas quiz",
        story: "Kuri asks three questions.",
        hint: "Think about each place and what it was known for.",
        learned: "The Maya used zero, the Inca kept records with knots, and the Aztec built on a lake.",
        questions: [
            { q: "Which people built Machu Picchu?", options: ["The Maya", "The Inca", "The Olmec"], answer: 1, why: "The Inca built it around 1450 high in the Andes." },
            { q: "Where was the Aztec capital Tenochtitlan built?", options: ["On an island in a lake", "In a desert", "On the coast of the ocean"], answer: 0, why: "It stood on an island in a lake. Causeways linked it to the shore." },
            { q: "What did the Maya use as an early symbol for nothing?", options: ["A circle of knots", "A zero symbol", "A blank page"], answer: 1, why: "The Maya wrote a symbol for zero in their number system." },
        ],
    },
    // ---- the medieval world
    {
        id: "medieval-place", era: "medieval", kind: "place", title: "A medieval ruler",
        story: "Amina's caravan stops at four famous places. Place each one on the ruler from 500 to 1500 CE.",
        hint: "Hagia Sophia is early. The Black Death came near the end.",
        learned: "The medieval world lasted about a thousand years.",
        lo: 500, hi: 1500, tol: 60, ids: ["hagia-sophia", "algebra", "genghis", "black-death"],
    },
    {
        id: "medieval-same1", era: "medieval", kind: "same", title: "At the same time: 1215",
        story: "In 1215 King John of England signed the Magna Carta. Who else was in the news?",
        hint: "Look for a ruler who was busy in the early 1200s.",
        learned: "While Magna Carta was signed, Genghis Khan's Mongols were growing their empire.",
        anchor: "magna-carta", options: ["zheng-he", "genghis", "angkor"], answer: "genghis", slack: 0,
    },
    {
        id: "medieval-same2", era: "medieval", kind: "same", title: "At the same time: Mali",
        story: "Mansa Musa travelled to Mecca in 1324. Meanwhile, in Mexico...",
        hint: "Look for a city founded in the 1320s.",
        learned: "Mali's great ruler and the founding of Tenochtitlan are only a year apart.",
        anchor: "mansa-musa", options: ["machu-picchu", "magna-carta", "tenochtitlan"], answer: "tenochtitlan", slack: 5,
    },
    {
        id: "medieval-myths", era: "medieval", kind: "judge", title: "Fact or myth: the Middle Ages",
        story: "Amina has heard stories in many markets. Which ones are true?",
        hint: "Think of what scholars, ship captains and Viking helmets were really like.",
        learned: "Vikings had no horned helmets, and medieval scholars knew the Earth was round.",
        claims: [
            { text: "Vikings wore helmets with horns.", fact: false, why: "No Viking helmet with horns has been found. The idea came from later costumes." },
            { text: "People in the Middle Ages thought the Earth was flat.", fact: false, why: "Educated people knew the Earth is a sphere. The Greeks had shown this long before." },
            { text: "Mansa Musa gave away a great deal of gold on his journey to Mecca.", fact: true, why: "Writers in Cairo told of his gifts. Many people then heard about Mali's wealth." },
            { text: "The Black Death reached Europe in the 1300s.", fact: true, why: "It arrived in 1347 along trade routes and spread across Europe." },
        ],
    },
    // ---- exploration
    {
        id: "exploration-century", era: "exploration", kind: "quiz", title: "Centuries at sea",
        story: "Sol writes the voyages in a log book. Which century is each in?",
        hint: "Add one to the first two digits of the year.",
        learned: "The years 1401 to 1500 are the 15th century.",
        questions: [
            centuryQuestion("Zheng He began his voyages in 1405. Which century is that?", 1405),
            centuryQuestion("Columbus crossed the Atlantic in 1492. Which century is that?", 1492),
            centuryQuestion("Magellan's fleet set out in 1519. Which century is that?", 1519),
            centuryQuestion("The year 2000 is in which century?", 2000),
        ],
    },
    {
        id: "exploration-chain", era: "exploration", kind: "chain", title: "Ships and crops",
        story: "Sol explains how a potato from the Andes ended up on dinner plates far away.",
        hint: "Start with the ships. End with more food.",
        learned: "Foods from the Americas, such as potatoes and maize, helped people on other continents grow more food.",
        steps: ["Ships begin to sail across the Atlantic", "Ships carry plants, animals and germs both ways", "Potatoes and maize spread to farms in Europe, Asia and Africa", "Farmers can grow more food and populations grow"],
        start: [3, 1, 0, 2],
    },
    {
        id: "exploration-quiz", era: "exploration", kind: "quiz", title: "Hard history, told honestly",
        story: "Some of the history of this age is very sad. Sol wants you to know it.",
        hint: "Read each answer carefully.",
        learned: "About 12.5 million Africans were forced onto ships. People resisted, and in time the trade was banned.",
        questions: [
            { q: "About how many Africans were forced onto ships in the transatlantic slave trade?", options: ["About 12.5 million", "About 125,000", "About 1.25 billion"], answer: 0, why: "Historians count about 12.5 million people who were forced onto ships. Many did not survive." },
            { q: "What did the British Parliament do in 1807?", options: ["It made the slave trade illegal for British ships", "It began the slave trade", "It ended all slavery everywhere"], answer: 0, why: "The Slave Trade Act of 1807 banned the trade. Slavery itself ended in the British Empire later." },
            { q: "Which country did enslaved people found after winning their freedom in 1804?", options: ["Haiti", "Brazil", "Canada"], answer: 0, why: "Enslaved people in Haiti rose up. In 1804 they founded a free country." },
        ],
    },
    // ---- renaissance
    {
        id: "renaissance-match", era: "renaissance", kind: "sort", title: "Match the era",
        story: "Lucia has six things from three eras. Match each to its time.",
        hint: "Think about when each thing was made.",
        learned: "Each age has its own inventions and art.",
        bins: [{ id: "cities", label: "First cities" }, { id: "china", label: "Ancient China" }, { id: "renaissance", label: "Renaissance" }],
        items: [
            { id: "a", text: "Cuneiform writing on clay", bin: "cities" },
            { id: "b", text: "Paper, improved by Cai Lun", bin: "china" },
            { id: "c", text: "Gutenberg's printing press", bin: "renaissance" },
            { id: "d", text: "The Terracotta Army", bin: "china" },
            { id: "e", text: "Laws carved on stone by Hammurabi", bin: "cities" },
            { id: "f", text: "Michelangelo's statue of David", bin: "renaissance" },
        ],
    },
    {
        id: "renaissance-chain", era: "renaissance", kind: "chain", title: "The power of print",
        story: "Lucia wants to show how one machine changed the world.",
        hint: "Cheaper books come before more readers.",
        learned: "Printing made books cheaper, so ideas could travel faster.",
        steps: ["Gutenberg builds a press with metal letters", "Books become cheaper to make", "More people learn to read", "New ideas spread quickly across countries"],
        start: [2, 3, 0, 1],
    },
    {
        id: "renaissance-sources", era: "renaissance", kind: "sort", title: "Primary or secondary?",
        story: "A primary source comes from the time itself. A secondary source is written later about the past.",
        hint: "Ask: was it made by someone who was there at the time?",
        learned: "Historians use both. Primary sources show the past first hand. Secondary sources explain it.",
        bins: [{ id: "primary", label: "Primary source" }, { id: "secondary", label: "Secondary source" }],
        items: [
            { id: "a", text: "A letter written by an artist in 1500", bin: "primary" },
            { id: "b", text: "A school textbook about the Renaissance", bin: "secondary" },
            { id: "c", text: "A page from a Gutenberg Bible", bin: "primary" },
            { id: "d", text: "A museum website that explains how printing works", bin: "secondary" },
            { id: "e", text: "A film made in 2020 about Renaissance Italy", bin: "secondary" },
            { id: "f", text: "A diary kept by a merchant in 1500", bin: "primary" },
        ],
    },
    // ---- industrial
    {
        id: "industrial-order", era: "industrial", kind: "order", title: "Inventions in order",
        story: "Pip has five inventions. Which came first?",
        hint: "Steam came before electric light.",
        learned: "Steam power, the telegraph, light bulbs and cars each arrived within about 120 years.",
        ids: ["watt", "railway", "telegraph", "light-bulb", "benz-car"],
        start: ["light-bulb", "watt", "benz-car", "railway", "telegraph"],
    },
    {
        id: "industrial-chain", era: "industrial", kind: "chain", title: "Steam changes towns",
        story: "Pip's town has grown a lot. Why?",
        hint: "Engines come first. New rules come last.",
        learned: "Steam power led to factories, big towns and new laws.",
        steps: ["James Watt makes the steam engine much better", "Steam engines power factories and trains", "Many families move from farms to growing towns", "Towns get crowded and new laws protect workers and children"],
        start: [3, 0, 2, 1],
    },
    {
        id: "industrial-match", era: "industrial", kind: "sort", title: "Industrial, modern or digital?",
        story: "Pip's cousins are mixing up inventions. Sort them into their ages.",
        hint: "Think of trains and telegraphs first, then rockets, then the web.",
        learned: "Inventions come in waves: steam, then space and medicine, then computers.",
        bins: [{ id: "industrial", label: "Industrial age" }, { id: "modern", label: "20th century" }, { id: "digital", label: "Digital age" }],
        items: [
            { id: "a", text: "A steam locomotive", bin: "industrial" },
            { id: "b", text: "The telegraph", bin: "industrial" },
            { id: "c", text: "Penicillin", bin: "modern" },
            { id: "d", text: "The Sputnik satellite", bin: "modern" },
            { id: "e", text: "The World Wide Web", bin: "digital" },
            { id: "f", text: "A smartphone", bin: "digital" },
        ],
    },
    // ---- twentieth century
    {
        id: "modern-number", era: "modern", kind: "number", title: "Years and years",
        story: "June is writing a school project. Help her do the sums.",
        hint: "Subtract the earlier year from the later year.",
        learned: "The Moon landing was only 56 years before 2025. Many people alive today remember it or know someone who does.",
        questions: [
            { prompt: "How many years from the Moon landing to the year 2025?", from: "moon-landing", to: 2025, why: "2025 minus 1969 is 56." },
            { prompt: "How many years did World War I last, from 1914 to 1918?", from: "ww1", to: 1918, why: "1918 minus 1914 is 4." },
            { prompt: "How many years from Sputnik 1 to Yuri Gagarin's flight?", from: "sputnik", to: "gagarin", why: "1961 minus 1957 is 4." },
        ],
    },
    {
        id: "modern-sources", era: "modern", kind: "sort", title: "Primary or secondary?",
        story: "June needs sources for her project. Which are primary, and which are secondary?",
        hint: "A primary source was made at the time or by someone who was there.",
        learned: "A photo from 1969 is a primary source. A book written in 2015 about 1969 is a secondary source.",
        bins: [{ id: "primary", label: "Primary source" }, { id: "secondary", label: "Secondary source" }],
        items: [
            { id: "a", text: "A photograph taken on the Moon in 1969", bin: "primary" },
            { id: "b", text: "A letter a soldier wrote home in 1916", bin: "primary" },
            { id: "c", text: "A history book written in 2015 about World War I", bin: "secondary" },
            { id: "d", text: "A newspaper printed the day after the Moon landing", bin: "primary" },
            { id: "e", text: "A web article written last year about the Moon landing", bin: "secondary" },
        ],
    },
    {
        id: "modern-quiz", era: "modern", kind: "quiz", title: "20th century quiz",
        story: "June asks four questions.",
        hint: "Take your time. Some of these are about hard times.",
        learned: "The 20th century had two huge wars, then new ways to work together, and the first steps in space.",
        questions: [
            { q: "When did World War I end?", options: ["1918", "1914", "1945"], answer: 0, why: "It ended in 1918, after four years." },
            { q: "Why did countries create the United Nations in 1945?", options: ["To help keep the peace", "To plan a new war", "To build rockets"], answer: 0, why: "After a terrible war, countries wanted a way to solve problems by talking." },
            { q: "Who was the first person to walk on the Moon?", options: ["Neil Armstrong", "Yuri Gagarin", "Michael Collins"], answer: 0, why: "Neil Armstrong stepped out first. Buzz Aldrin followed. Michael Collins stayed in orbit." },
            { q: "What happened in Berlin in 1989?", options: ["The wall was opened", "The wall was built", "The war began"], answer: 0, why: "On 9 November 1989 people could cross the Berlin Wall again." },
        ],
    },
    // ---- digital
    {
        id: "digital-place", era: "digital", kind: "place", title: "The digital line",
        story: "Nova wants to place four big moments. Use the ruler from 1940 to 2025.",
        hint: "ENIAC is early. The iPhone is the youngest.",
        learned: "Computers filled rooms in 1946. Sixty years later they fit in a pocket.",
        lo: 1940, hi: 2025, tol: 5, ids: ["eniac", "arpanet", "web-public", "iphone"],
    },
    {
        id: "digital-number", era: "digital", kind: "number", title: "Digital sums",
        story: "Nova likes to count. Use the years you know.",
        hint: "Subtract the earlier year from the later year.",
        learned: "The web is only about 34 years old.",
        questions: [
            { prompt: "How many years from ENIAC being shown to the year 2025?", from: "eniac", to: 2025, why: "2025 minus 1946 is 79." },
            { prompt: "How many years from the web proposal to the web opening to the public?", from: "web-proposal", to: "web-public", why: "1991 minus 1989 is 2." },
            { prompt: "How many years from the first ARPANET message to the iPhone?", from: "arpanet", to: "iphone", why: "2007 minus 1969 is 38." },
        ],
    },
];

export const levelsOf = (era: EraId) => LEVELS.filter((l) => l.era === era);
