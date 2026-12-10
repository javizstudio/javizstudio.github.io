// History Time Machine: eras, events, sources.
//
// Checked against (pages read while writing this file; dates marked "about" or "c." are ranges that historians use):
//   https://whc.unesco.org/en/list/1426/            Chauvet cave art: drawings dated 30,000 to 32,000 years before present (read)
//   https://whc.unesco.org/en/list/438/             Great Wall: built from the 3rd century BCE to the 17th century CE (read)
//   https://whc.unesco.org/en/list/1572/            Goebekli Tepe, World Heritage 2018 (listed; dates read from the Wikipedia article below)
//   https://en.wikipedia.org/wiki/Woolly_mammoth    last mammoths on Wrangel Island about 4,000 years ago, around 2000 BCE (read)
//   https://en.wikipedia.org/wiki/G%C3%B6bekli_Tepe about 9500 to 8000 BCE (read)
//   https://en.wikipedia.org/wiki/Homo_sapiens      Homo sapiens at least 300,000 years ago (read)
//   https://en.wikipedia.org/wiki/Control_of_fire_by_early_humans  fire use from about 1 million years ago, earlier claims debated (read)
//   https://en.wikipedia.org/wiki/Cretaceous%E2%80%93Paleogene_extinction_event  about 66 million years ago (read)
//   https://en.wikipedia.org/wiki/Great_Pyramid_of_Giza  built about 2600 BCE; workers' camps suggest paid workers (read; Britannica gives c. 2560 BCE)
//   https://en.wikipedia.org/wiki/Mohenjo-daro      built about 2500 BCE (read)
//   https://en.wikipedia.org/wiki/Cuneiform         number tablets 3500 to 3350 BCE in Uruk (read)
//   https://en.wikipedia.org/wiki/Rosetta_Stone     made 196 BCE, found 1799 (read)
//   https://en.wikipedia.org/wiki/Qin_Shi_Huang     emperor 221 to 210 BCE (read)
//   https://en.wikipedia.org/wiki/Terracotta_Army   found 1974 (read)
//   https://en.wikipedia.org/wiki/Cai_Lun           improved papermaking in 105 CE (read)
//   https://en.wikipedia.org/wiki/Bi_Sheng          movable type in 1041 to 1048 (read)
//   https://en.wikipedia.org/wiki/Parthenon         built 447 to 438 BCE, art until 432 BCE (read)
//   https://en.wikipedia.org/wiki/Colosseum         opened in 80 CE under Titus (read)
//   https://en.wikipedia.org/wiki/Caral             inhabited from about 2600 BCE (read)
//   https://en.wikipedia.org/wiki/Teotihuacan       founded about 100 BCE, big monuments until about 250 CE (read)
//   https://en.wikipedia.org/wiki/Cahokia           a city from about 1050 to 1350 CE (read)
//   https://en.wikipedia.org/wiki/Maya_civilization one of the earliest explicit uses of zero (read)
//   https://en.wikipedia.org/wiki/Tenochtitlan      1325 to 1521 (read)
//   https://en.wikipedia.org/wiki/Machu_Picchu      built about 1450 (read)
//   https://en.wikipedia.org/wiki/L%27Anse_aux_Meadows  Norse site about 1000 CE (read)
//   https://en.wikipedia.org/wiki/Angkor_Wat        built in the 12th century (read)
//   https://en.wikipedia.org/wiki/Mansa_Musa        hajj to Mecca in 1324 (read)
//   https://en.wikipedia.org/wiki/Magna_Carta       15 June 1215 (read)
//   https://en.wikipedia.org/wiki/Genghis_Khan      ruled the Mongols from 1206 to 1227 (read)
//   https://en.wikipedia.org/wiki/Black_Death       reached Europe in 1347 (read)
//   https://en.wikipedia.org/wiki/Zheng_He          seven voyages 1405 to 1433 (read)
//   https://en.wikipedia.org/wiki/Atlantic_slave_trade  about 12.5 million people carried off (read)
//   https://en.wikipedia.org/wiki/Slave_Trade_Act_1807  royal assent 25 March 1807 (read)
//   https://en.wikipedia.org/wiki/Gutenberg_Bible   printed in 1454 to 1455 (read)
//   https://en.wikipedia.org/wiki/Liverpool_and_Manchester_Railway  opened 1830 (read)
//   https://en.wikipedia.org/wiki/Wright_brothers   first flight 17 December 1903 (read)
//   https://en.wikipedia.org/wiki/Apollo_11         landed 20 July 1969 (read)
//   https://en.wikipedia.org/wiki/Sputnik_1         launched 4 October 1957 (read)
//   https://en.wikipedia.org/wiki/World_Wide_Web    proposed 1989, public 1991 (read)
//   https://en.wikipedia.org/wiki/Horned_helmet     no evidence that Vikings wore them (read)
// Listed as the reference for these facts, but the page blocked automated reading (HTTP 403 or timeout) on the day:
//   https://www.britannica.com/topic/Pyramids-of-Giza (c. 2560 BCE), https://www.britannica.com/animal/woolly-mammoth,
//   https://www.nasa.gov/mission/apollo-11/, https://humanorigins.si.edu/evidence/behavior/stone-tools (2.6 million years),
//   https://www.metmuseum.org/toah/ (Heilbrunn Timeline of Art History), https://www.britishmuseum.org/collection/object/Y_EA24
//   (Rosetta Stone), https://home.cern/science/computing/birth-web, https://www.un.org/en/about-us/history-of-the-un.
// Dates that come from general reference works rather than a page above (Hammurabi, Cleisthenes, 776 BCE, Caesar, Augustus,
// 476 CE, Charlemagne, Hagia Sophia, al-Khwarizmi, Qarawiyyin, Kublai Khan, Columbus, da Gama, Magellan, Mona Lisa, Copernicus,
// Galileo, Watt, telegraph, Edison, Benz, penicillin, the world wars, the UN, Gagarin, the Berlin Wall, ENIAC, ARPANET, iPhone)
// are standard textbook dates and are shown as plain years. Treat the "wiki" tag as "cross-checked on Wikipedia".

import { REF_YEAR, spanLabel } from "./dates";

export const ago = (n: number) => REF_YEAR - n;

export type SourceId = "unesco" | "britannica" | "smithsonian" | "wiki" | "nasa" | "met" | "bm" | "cern";
export const SOURCES: Record<SourceId, { name: string; url: string }> = {
    unesco: { name: "UNESCO World Heritage", url: "https://whc.unesco.org/en/list/" },
    britannica: { name: "Encyclopaedia Britannica", url: "https://www.britannica.com/" },
    smithsonian: { name: "Smithsonian Human Origins", url: "https://humanorigins.si.edu/" },
    wiki: { name: "Wikipedia (cross-check)", url: "https://en.wikipedia.org/" },
    nasa: { name: "NASA", url: "https://www.nasa.gov/" },
    met: { name: "Met Museum Heilbrunn Timeline", url: "https://www.metmuseum.org/toah/" },
    bm: { name: "British Museum", url: "https://www.britishmuseum.org/" },
    cern: { name: "CERN", url: "https://home.cern/" },
};

export type EraId = "deep" | "stone" | "cities" | "egypt" | "china" | "classical" | "americas" | "medieval" | "exploration" | "renaissance" | "industrial" | "modern" | "digital";

export type Era = {
    id: EraId;
    name: string;
    emoji: string;
    color: string; // hex
    span: string;
    blurb: string;
    guide: { name: string; emoji: string; role: string; says: string };
    facts: string[];
    focus: [number, number]; // years to show on the timeline
    stamp: string;
};

export const ERAS: Era[] = [
    {
        id: "deep", name: "Before people", emoji: "🌌", color: "#6366f1", span: "13.8 billion to 3 million years ago",
        blurb: "The universe, the Earth and the dinosaurs. This is far off the left edge of the timeline.",
        guide: { name: "Tock", emoji: "🐦", role: "Your clock-bird guide", says: "Tick tock! Hold on tight. We are going back before there were any people at all." },
        facts: [
            "Scientists think the universe began about 13.8 billion years ago, with the Big Bang.",
            "Earth formed about 4.5 billion years ago.",
            "The big dinosaurs died out about 66 million years ago. Birds are living dinosaurs.",
            "Our species is only about 300,000 years old. That is a tiny slice of Earth's story.",
        ],
        focus: [ago(3000000), ago(2000000)], stamp: "Deep Time",
    },
    {
        id: "stone", name: "Early humans and the Stone Age", emoji: "🔥", color: "#b45309", span: "3 million to 10,000 years ago",
        blurb: "People make tools, use fire, paint on cave walls and follow the herds.",
        guide: { name: "Ula", emoji: "🧒", role: "A young toolmaker (made-up guide)", says: "Hi, I am Ula. Mind the flint, it is sharp! Want to see how we make fire?" },
        facts: [
            "Some stone tools are about 2.6 million years old.",
            "People were using fire at least about a million years ago.",
            "Homo sapiens, our own species, appeared in Africa about 300,000 years ago.",
            "Painters decorated Chauvet Cave in France more than 30,000 years ago.",
            "Many Stone Age people moved around to find food. They lived in camps and huts, not only caves.",
        ],
        focus: [ago(3000000), ago(10000)], stamp: "Stone Age",
    },
    {
        id: "cities", name: "First farmers and cities", emoji: "🌾", color: "#ca8a04", span: "about 9500 BCE to 1500 BCE",
        blurb: "People plant crops, build the first cities and invent writing in Mesopotamia and the Indus Valley.",
        guide: { name: "Naru", emoji: "🧑‍🎓", role: "A scribe's apprentice in Sumer (made-up guide)", says: "Welcome to Sumer! I press signs into wet clay. Come and try it." },
        facts: [
            "Farming began in a region called the Fertile Crescent about 11,000 years ago.",
            "Goebekli Tepe in Turkey has huge carved stone pillars. People built it around 9500 BCE.",
            "Cuneiform, one of the first kinds of writing, was pressed into clay in Sumer.",
            "Mohenjo-daro, in the Indus Valley, had planned streets and drains about 4,500 years ago.",
            "Around 1750 BCE, King Hammurabi of Babylon had laws carved on stone for all to read.",
        ],
        focus: [-10000, -1000], stamp: "First Cities",
    },
    {
        id: "egypt", name: "Ancient Egypt", emoji: "🔺", color: "#d97706", span: "about 3100 BCE to 30 BCE",
        blurb: "Pharaohs, the Nile, pyramids and hieroglyphs.",
        guide: { name: "Kemi", emoji: "👧", role: "A boat-builder's daughter on the Nile (made-up guide)", says: "The Nile floods every year. That is why our fields are so green. Climb aboard!" },
        facts: [
            "The Great Pyramid of Giza was built around 2560 BCE for King Khufu.",
            "Workers' camps near Giza suggest that the builders were Egyptian workers, not slaves.",
            "Egyptians wrote with hieroglyphs. The Rosetta Stone, made in 196 BCE, helped people read them again.",
            "Cleopatra VII lived closer in time to the Moon landing than to the building of the Great Pyramid.",
        ],
        focus: [-3200, -30], stamp: "Pyramid Visit",
    },
    {
        id: "china", name: "Ancient China", emoji: "🐉", color: "#dc2626", span: "about 1600 BCE to 220 CE",
        blurb: "Dynasties, the first emperor, the Great Wall and paper.",
        guide: { name: "Mei", emoji: "👩", role: "A silk weaver (made-up guide)", says: "Ni hao! I weave silk. Let me show you the wall, the clay soldiers and the paper." },
        facts: [
            "In 221 BCE Qin Shi Huang joined many states into one empire.",
            "The Great Wall is many walls, built over about 2,000 years. It is not one wall from one emperor.",
            "The Terracotta Army has thousands of clay soldiers. Farmers found it in 1974.",
            "Paper was in use before Cai Lun. In 105 CE he improved how it was made.",
        ],
        focus: [-1700, 250], stamp: "Great Wall",
    },
    {
        id: "classical", name: "Ancient Greece and Rome", emoji: "🏛️", color: "#2563eb", span: "776 BCE to 476 CE",
        blurb: "Athens tries democracy. Rome grows from a city into an empire.",
        guide: { name: "Theo", emoji: "🧑", role: "A young citizen of Athens (made-up guide)", says: "Chaire! That means hello. Come and see the temple on the hill." },
        facts: [
            "Around 508 BCE, Athens started letting citizens vote on laws. Only free men could vote.",
            "The Parthenon in Athens was built mostly between 447 and 438 BCE.",
            "Rome's Colosseum opened in 80 CE.",
            "There is no year 0. From 50 BCE to 50 CE is 99 years.",
        ],
        focus: [-800, 480], stamp: "Forum Visit",
    },
    {
        id: "americas", name: "The Americas before 1492", emoji: "🌽", color: "#16a34a", span: "about 2600 BCE to 1500 CE",
        blurb: "Caral, the Maya, Teotihuacan, Cahokia, the Aztec capital and the Inca.",
        guide: { name: "Kuri", emoji: "🧒", role: "A young quipu keeper in the Andes (made-up guide)", says: "Hola! I keep records with knotted cords. Walk with me to the high mountains." },
        facts: [
            "Caral, in Peru, was a city by about 2600 BCE.",
            "The Maya built stone cities. They wrote with picture signs called glyphs and used a symbol for zero.",
            "Tenochtitlan was built on an island in a lake. People founded it in 1325.",
            "The Inca built Machu Picchu around 1450. They kept records on knotted cords called quipus.",
        ],
        focus: [-2700, 1500], stamp: "Maya Trail",
    },
    {
        id: "medieval", name: "The medieval world", emoji: "🕌", color: "#7c3aed", span: "476 CE to about 1450 CE",
        blurb: "Europe, the Islamic Golden Age, the Mongols, Mali and Song China.",
        guide: { name: "Amina", emoji: "👩‍🦱", role: "A traveller with a camel caravan (made-up guide)", says: "Salaam! My caravan goes from city to city. Today we meet scholars, khans and kings." },
        facts: [
            "Around 820 CE, al-Khwarizmi in Baghdad wrote a book on algebra. The word algebra comes from its title.",
            "In 1206 Genghis Khan united the Mongol tribes. The Mongol Empire became the largest land empire ever.",
            "In 1324 Mansa Musa, ruler of Mali, travelled to Mecca with a great deal of gold.",
            "Song China printed with movable type around 1041. That is about 400 years before Gutenberg.",
            "Vikings reached Newfoundland around 1000 CE. They did not wear horned helmets.",
            "People in the Middle Ages knew that the Earth is round.",
        ],
        focus: [476, 1460], stamp: "Silk Road",
    },
    {
        id: "exploration", name: "The age of exploration", emoji: "⛵", color: "#0891b2", span: "1405 to about 1800",
        blurb: "Ships link the continents. The links bring trade, new foods and great suffering.",
        guide: { name: "Sol", emoji: "🧑‍✈️", role: "A navigator in training (made-up guide)", says: "Ahoy! I read the stars and the compass. Not every voyage was a happy one, so listen well." },
        facts: [
            "Zheng He led seven big voyages from China between 1405 and 1433.",
            "Columbus crossed the Atlantic in 1492. Millions of people already lived in the Americas.",
            "From the early 1500s to the 1860s, about 12.5 million Africans were forced onto ships. This was cruel and unfair.",
            "Enslaved people resisted in many ways. They also kept their music, food and beliefs alive.",
            "Plants crossed the ocean too. Potatoes and maize reached Europe, Asia and Africa.",
        ],
        focus: [1400, 1870], stamp: "Open Sea",
    },
    {
        id: "renaissance", name: "The Renaissance and printing", emoji: "🎨", color: "#db2777", span: "about 1400 to 1650",
        blurb: "Artists, scientists and the printing press change how people share ideas.",
        guide: { name: "Lucia", emoji: "👧", role: "A printer's apprentice in Mainz (made-up guide)", says: "Ciao! Ink is on my fingers again. Let me show you how one press made many books." },
        facts: [
            "Around 1450 Johannes Gutenberg built a printing press with metal letters in Mainz.",
            "Leonardo da Vinci began the Mona Lisa around 1503.",
            "In 1543 Nicolaus Copernicus published a book that put the Sun at the centre.",
            "In 1609 Galileo began to study the Moon with a telescope.",
        ],
        focus: [1400, 1650], stamp: "Printing Press",
    },
    {
        id: "industrial", name: "The Industrial Revolution", emoji: "🏭", color: "#475569", span: "about 1760 to 1900",
        blurb: "Steam, factories, railways and electric light. Life changes fast, and not always for the better.",
        guide: { name: "Pip", emoji: "🧒", role: "A mill-town kid (made-up guide)", says: "Chuff chuff! My town is full of smoke and noise. Come and see the trains." },
        facts: [
            "James Watt patented his improved steam engine in 1769.",
            "The Liverpool and Manchester Railway opened in 1830.",
            "Many children worked long hours in factories. A law in 1833 limited their hours in British textile mills.",
            "In 1893 New Zealand became the first self-governing country where women could vote in national elections.",
            "Electric light bulbs became practical around 1879.",
        ],
        focus: [1750, 1900], stamp: "Steam Power",
    },
    {
        id: "modern", name: "The 20th century", emoji: "🚀", color: "#ea580c", span: "1901 to 2000",
        blurb: "Two world wars, new medicine, independence for many countries and the first steps on the Moon.",
        guide: { name: "June", emoji: "👩‍🚀", role: "A space-mad schoolgirl (made-up guide)", says: "Hello! I stayed up late to hear about the Moon. This century had sad days and big dreams." },
        facts: [
            "World War I lasted from 1914 to 1918. World War II lasted from 1939 to 1945. Many millions of people suffered.",
            "In 1945 countries created the United Nations to help keep the peace.",
            "Sputnik 1, the first satellite, launched in 1957. Yuri Gagarin became the first person in space in 1961.",
            "On 20 July 1969 Neil Armstrong and Buzz Aldrin landed on the Moon. Michael Collins stayed in orbit.",
            "In 1994 South Africans of all races voted together in a free election.",
        ],
        focus: [1895, 2000], stamp: "Moon Walk",
    },
    {
        id: "digital", name: "The digital age", emoji: "💻", color: "#0d9488", span: "1946 to today",
        blurb: "Computers, the internet and the web connect the whole world.",
        guide: { name: "Nova", emoji: "🤖", role: "A friendly robot (made-up guide)", says: "Beep! I am Nova. Each message you send has a long story behind it." },
        facts: [
            "ENIAC, an early electronic computer, was shown to the public in 1946. It filled a large room.",
            "The first message on ARPANET, an early network, was sent in 1969.",
            "Tim Berners-Lee proposed the World Wide Web in 1989. It opened to the public in 1991.",
            "The iPhone launched in 2007 and made smartphones popular.",
        ],
        focus: [1940, 2025], stamp: "Web Surfer",
    },
];

export const eraOf = (id: EraId) => ERAS.find((e) => e.id === id)!;

export type HEvent = {
    id: string;
    era: EraId;
    title: string;
    year: number; // start (negative = BCE)
    end?: number; // last year, for things that lasted a while
    approx?: boolean; // historians give "about" dates
    where: string;
    text: string;
    src: SourceId;
    prio: 1 | 2 | 3; // 3 shows first when the timeline is crowded
};

const ev = (id: string, era: EraId, title: string, year: number, where: string, text: string, src: SourceId, prio: 1 | 2 | 3, o: { end?: number; approx?: boolean } = {}): HEvent => ({ id, era, title, year, where, text, src, prio, ...o });

export const EVENTS: HEvent[] = [
    // before people
    ev("big-bang", "deep", "The Big Bang", ago(13.8e9), "Everywhere", "Scientists think the universe began about 13.8 billion years ago. Space itself began to grow.", "nasa", 3, { approx: true }),
    ev("earth-forms", "deep", "Earth forms", ago(4.5e9), "Our solar system", "Earth and the other planets formed from a cloud of dust and gas about 4.5 billion years ago.", "nasa", 2, { approx: true }),
    ev("dinos-appear", "deep", "The first dinosaurs", ago(230e6), "All over the world", "Dinosaurs first appeared about 230 million years ago. Some grew very big, and some were as small as a chicken.", "smithsonian", 2, { approx: true }),
    ev("dinos-end", "deep", "The big dinosaurs die out", ago(66e6), "All over the world", "A huge asteroid hit Earth about 66 million years ago. The big dinosaurs died out. Birds are the dinosaurs that survived.", "wiki", 3, { approx: true }),
    // stone age
    ev("stone-tools", "stone", "First stone tools", ago(2.6e6), "East Africa", "Early people knocked flakes off stones to make sharp edges. Some tools we know are about 2.6 million years old.", "smithsonian", 2, { approx: true }),
    ev("fire", "stone", "People use fire", ago(1e6), "Africa", "Fire kept people warm and safe. It let them cook food. We know of fire use from at least about a million years ago.", "wiki", 2, { approx: true }),
    ev("sapiens", "stone", "Homo sapiens appear", ago(300000), "Africa", "Our own species appeared in Africa about 300,000 years ago.", "wiki", 3, { approx: true }),
    ev("chauvet", "stone", "Chauvet cave paintings", ago(32000), "France", "Artists painted lions, horses and bears on the walls of Chauvet Cave more than 30,000 years ago.", "unesco", 3, { approx: true }),
    ev("mammoths", "stone", "Mammoths on Wrangel Island", -8000, "Arctic Ocean", "Woolly mammoths lived on Wrangel Island until about 4,000 years ago. That is around 2000 BCE.", "wiki", 2, { end: -2000, approx: true }),
    // first farmers and cities
    ev("farming", "cities", "Farming begins", -9000, "Fertile Crescent", "People planted wheat and barley and kept goats and sheep. They no longer had to move all the time.", "britannica", 3, { approx: true }),
    ev("gobekli", "cities", "Goebekli Tepe", -9500, "Turkey", "People raised huge carved stone pillars here. They did it long before cities or writing existed.", "unesco", 2, { end: -8000, approx: true }),
    ev("writing", "cities", "Writing begins in Sumer", -3300, "Mesopotamia", "Scribes pressed signs into wet clay. This writing is called cuneiform. It began with counting goods.", "bm", 3, { approx: true }),
    ev("mohenjo", "cities", "Mohenjo-daro", -2500, "Indus Valley", "This Indus Valley city had brick houses, planned streets and drains.", "unesco", 2, { approx: true }),
    ev("hammurabi", "cities", "Hammurabi's laws", -1754, "Babylon", "King Hammurabi had laws carved on a tall stone. People could go and read the rules.", "bm", 2, { approx: true }),
    // egypt
    ev("great-pyramid", "egypt", "The Great Pyramid of Giza", -2560, "Egypt", "King Khufu's pyramid was the tallest building in the world for thousands of years.", "britannica", 3, { approx: true }),
    ev("tutankhamun", "egypt", "Tutankhamun is pharaoh", -1332, "Egypt", "Tutankhamun became pharaoh as a child. He ruled for about nine years.", "britannica", 2, { end: -1323, approx: true }),
    ev("rosetta-made", "egypt", "The Rosetta Stone is made", -196, "Egypt", "A decree was carved in three kinds of writing. One was Greek, which scholars could read.", "bm", 2),
    ev("cleopatra-dies", "egypt", "Cleopatra VII dies", -30, "Egypt", "She was the last pharaoh of Egypt. Egypt then became part of the Roman Empire.", "britannica", 2),
    ev("rosetta-found", "egypt", "The Rosetta Stone is found", 1799, "Egypt", "French soldiers found the stone near the town of Rosetta.", "bm", 1),
    ev("hieroglyphs-read", "egypt", "Hieroglyphs are read again", 1822, "France", "Jean-Francois Champollion showed how to read hieroglyphs, using the Rosetta Stone.", "bm", 2),
    // china
    ev("shang", "china", "The Shang dynasty", -1600, "China", "Shang kings used bronze. Their writing on bones is the oldest Chinese writing we know.", "britannica", 2, { end: -1046, approx: true }),
    ev("zhou", "china", "The Zhou dynasty", -1046, "China", "The Zhou ruled for a very long time. Thinkers such as Confucius lived in this age.", "britannica", 2, { end: -256, approx: true }),
    ev("qin", "china", "The Qin dynasty", -221, "China", "Qin Shi Huang joined many states into one empire. He made one system of writing and money.", "wiki", 3),
    ev("great-wall", "china", "The Great Wall begins", -220, "China", "Builders began joining older walls. People kept adding and rebuilding for about 2,000 years.", "unesco", 3, { approx: true }),
    ev("terracotta", "china", "The Terracotta Army", -210, "China", "Thousands of clay soldiers were buried near the first emperor. Farmers found them in 1974.", "wiki", 2, { approx: true }),
    ev("han", "china", "The Han dynasty", -202, "China", "Under the Han, the Silk Road trade grew. The empire lasted about 400 years.", "britannica", 2, { end: 220 }),
    ev("paper", "china", "Cai Lun improves paper", 105, "China", "Cai Lun presented a better way to make paper from bark, rags and old fishing nets.", "wiki", 3),
    // greece and rome
    ev("olympics", "classical", "The first Olympic Games", -776, "Greece", "The Greeks held games at Olympia. This is the traditional date for the first Games.", "britannica", 2, { approx: true }),
    ev("rome-republic", "classical", "Rome becomes a republic", -509, "Rome", "By tradition, Romans sent away their last king. They chose leaders each year.", "britannica", 2, { approx: true }),
    ev("athens-democracy", "classical", "Athens tries democracy", -508, "Athens", "Citizens could vote on laws. Women, enslaved people and foreigners could not.", "britannica", 3, { approx: true }),
    ev("parthenon", "classical", "The Parthenon is built", -447, "Athens", "This temple to the goddess Athena took about nine years to build. Artists carved it for years more.", "wiki", 3, { end: -438 }),
    ev("caesar", "classical", "Julius Caesar is killed", -44, "Rome", "Caesar was a powerful general and ruler. Some senators attacked him on 15 March.", "britannica", 2),
    ev("augustus", "classical", "Augustus becomes emperor", -27, "Rome", "Augustus became the first Roman emperor. Peace followed for about 200 years.", "britannica", 2),
    ev("colosseum", "classical", "The Colosseum opens", 80, "Rome", "Crowds of about 50,000 watched shows here. It still stands in Rome today.", "wiki", 3),
    ev("rome-falls", "classical", "The western Roman Empire ends", 476, "Rome", "The last western emperor lost his throne. The eastern empire lasted nearly 1,000 years more.", "britannica", 2),
    // americas
    ev("caral", "americas", "Caral", -2600, "Peru", "People built pyramids and plazas at Caral. It is one of the oldest cities in the Americas.", "unesco", 2, { approx: true }),
    ev("olmec", "americas", "The Olmec build great centres", -1200, "Mexico", "The Olmec carved giant stone heads. Later peoples learned from them.", "britannica", 2, { approx: true }),
    ev("teotihuacan", "americas", "Teotihuacan grows", -100, "Mexico", "The city began about 100 BCE. It had two giant pyramids, the Sun and the Moon.", "wiki", 2, { approx: true }),
    ev("maya", "americas", "The Maya Classic Period", 250, "Mexico and Central America", "Maya cities such as Tikal had temples, ball courts and observatories. The Maya also used zero.", "wiki", 3, { end: 900, approx: true }),
    ev("cahokia", "americas", "Cahokia", 1050, "North America", "Cahokia, near today's St. Louis, had giant earth mounds. It was a big city.", "wiki", 2, { end: 1350, approx: true }),
    ev("tenochtitlan", "americas", "Tenochtitlan is founded", 1325, "Mexico", "The Mexica built a city on an island in a lake. It grew into the Aztec capital.", "wiki", 3),
    ev("inca-rise", "americas", "The Inca Empire grows", 1438, "Andes", "Under Pachacuti the Inca grew from one kingdom to a great empire with roads across the mountains.", "britannica", 2, { approx: true }),
    ev("machu-picchu", "americas", "Machu Picchu is built", 1450, "Peru", "The Inca built this mountain estate with fine stone walls and terraces.", "wiki", 3, { approx: true }),
    // medieval world
    ev("hagia-sophia", "medieval", "Hagia Sophia is finished", 537, "Constantinople", "This huge church with a great dome was finished in 537. It stands in today's Istanbul.", "britannica", 2),
    ev("tang", "medieval", "The Tang dynasty", 618, "China", "Tang China had big, busy cities and was famous for poetry and trade.", "britannica", 2, { end: 907 }),
    ev("charlemagne", "medieval", "Charlemagne is crowned", 800, "Rome", "The Pope crowned Charlemagne emperor. He ruled much of western Europe.", "britannica", 2),
    ev("algebra", "medieval", "Al-Khwarizmi writes on algebra", 820, "Baghdad", "A scholar in Baghdad wrote a book on solving equations. The word algebra comes from its title.", "britannica", 3, { approx: true }),
    ev("qarawiyyin", "medieval", "A university opens in Fez", 859, "Morocco", "Fatima al-Fihri founded al-Qarawiyyin. It is still a place of learning today.", "unesco", 2),
    ev("song", "medieval", "The Song dynasty", 960, "China", "Song China had large cities, paper money and new inventions.", "britannica", 2, { end: 1279 }),
    ev("lanse", "medieval", "Vikings reach North America", 1000, "Newfoundland", "Norse sailors built a small settlement at L'Anse aux Meadows. They did not wear horned helmets.", "wiki", 3, { approx: true }),
    ev("movable-type", "medieval", "Movable type in Song China", 1041, "China", "Bi Sheng made letters from baked clay. Printers could use them again and again.", "wiki", 3, { approx: true }),
    ev("angkor", "medieval", "Angkor Wat is built", 1113, "Cambodia", "Khmer builders made a giant temple in the early 1100s. It is still the biggest religious monument in the world.", "wiki", 3, { end: 1150, approx: true }),
    ev("genghis", "medieval", "Genghis Khan rules the Mongols", 1206, "Mongolia", "He united the Mongol tribes in 1206. His family built the largest land empire in history.", "wiki", 3, { end: 1227 }),
    ev("magna-carta", "medieval", "Magna Carta", 1215, "England", "The king agreed that he too had to follow the law.", "wiki", 3),
    ev("kublai", "medieval", "Kublai Khan founds the Yuan dynasty", 1271, "China", "A grandson of Genghis Khan became emperor of China.", "britannica", 2),
    ev("mansa-musa", "medieval", "Mansa Musa travels to Mecca", 1324, "Mali", "The ruler of Mali brought a great deal of gold on his pilgrimage. Many people heard about Mali.", "wiki", 3),
    ev("black-death", "medieval", "The Black Death reaches Europe", 1347, "Europe", "A deadly disease spread along trade routes. It reached Europe in 1347 and many people died.", "wiki", 2, { end: 1351 }),
    ev("jikji", "medieval", "A Korean book is printed with metal type", 1377, "Korea", "Monks printed the Jikji with metal letters. It is the oldest surviving book printed this way.", "britannica", 2),
    ev("great-zimbabwe", "medieval", "Great Zimbabwe", 1100, "Southern Africa", "Builders raised tall stone walls without mortar. People lived in this big town between about the 11th and 15th centuries.", "unesco", 2, { end: 1450, approx: true }),
    // exploration
    ev("zheng-he", "exploration", "Zheng He's voyages", 1405, "China to Africa", "A Chinese admiral led seven big fleets across the Indian Ocean.", "wiki", 3, { end: 1433 }),
    ev("columbus", "exploration", "Columbus crosses the Atlantic", 1492, "The Caribbean", "Columbus reached islands in the Caribbean. People had lived there for thousands of years.", "britannica", 3),
    ev("da-gama", "exploration", "Vasco da Gama reaches India", 1498, "Calicut", "He sailed around Africa to India. It opened a new sea road for trade.", "britannica", 2),
    ev("magellan", "exploration", "The first trip around the world", 1519, "The seas", "Five ships left Spain and one came back in 1522. It was the first voyage to sail around the world.", "britannica", 2, { end: 1522 }),
    ev("tenochtitlan-falls", "exploration", "Tenochtitlan falls", 1521, "Mexico", "Spanish soldiers and their Native allies took the city. Illness spread and hurt the people badly.", "wiki", 2),
    ev("slave-trade", "exploration", "The transatlantic slave trade", 1514, "Africa and the Americas", "About 12.5 million Africans were forced onto ships. Many did not survive the journey. It was cruel and unjust.", "wiki", 3, { end: 1866, approx: true }),
    ev("haiti", "exploration", "Haiti becomes free", 1804, "Haiti", "Enslaved people rose up and won freedom. They founded the first free Black republic.", "britannica", 2),
    ev("slave-ban-uk", "exploration", "Britain bans the slave trade", 1807, "Britain", "Parliament made it against the law to trade in enslaved people. Slavery itself ended later.", "wiki", 2),
    ev("slavery-ends-us", "exploration", "Slavery ends in the United States", 1865, "United States", "The 13th Amendment ended slavery. The fight for fair treatment went on for a long time.", "britannica", 2),
    // renaissance
    ev("gutenberg", "renaissance", "Gutenberg's printing press", 1450, "Mainz", "Johannes Gutenberg built a press with metal letters that could be moved around.", "met", 3, { approx: true }),
    ev("gutenberg-bible", "renaissance", "The Gutenberg Bible", 1455, "Mainz", "The first big book printed with this press was a Bible.", "wiki", 2, { approx: true }),
    ev("david", "renaissance", "Michelangelo carves David", 1501, "Florence", "A young sculptor turned one huge block of marble into a statue.", "met", 2, { end: 1504 }),
    ev("mona-lisa", "renaissance", "Leonardo begins the Mona Lisa", 1503, "Florence", "Leonardo da Vinci was an artist, inventor and scientist.", "met", 2, { approx: true }),
    ev("copernicus", "renaissance", "Copernicus publishes his book", 1543, "Poland", "He wrote that the Earth moves around the Sun.", "britannica", 2),
    ev("galileo", "renaissance", "Galileo studies the Moon", 1609, "Italy", "Galileo used a telescope and saw mountains and craters on the Moon.", "britannica", 2),
    // industrial
    ev("watt", "industrial", "Watt's steam engine", 1769, "Scotland", "James Watt made the steam engine much better. Factories and trains soon used it.", "britannica", 3),
    ev("railway", "industrial", "The first city-to-city railway", 1830, "England", "The Liverpool and Manchester Railway used steam trains to carry people and goods.", "wiki", 3),
    ev("factory-act", "industrial", "A law for factory children", 1833, "Britain", "A new law limited work hours for children in textile mills.", "britannica", 2),
    ev("telegraph", "industrial", "Morse sends a telegraph message", 1844, "United States", "Words could now travel along a wire in a moment.", "britannica", 2),
    ev("bell-phone", "industrial", "The telephone", 1876, "United States", "Alexander Graham Bell patented a way to talk to people far away.", "britannica", 2),
    ev("light-bulb", "industrial", "The electric light bulb", 1879, "United States", "Thomas Edison and others made light bulbs that lasted long enough to use.", "britannica", 3, { approx: true }),
    ev("benz-car", "industrial", "The Benz motor car", 1886, "Germany", "Karl Benz got a patent for a car with a petrol engine.", "britannica", 2),
    ev("suffrage-nz", "industrial", "Women vote in New Zealand", 1893, "New Zealand", "New Zealand was the first self-governing country to let all adult women vote in national elections.", "britannica", 2),
    // twentieth century
    ev("wright", "modern", "The first flight", 1903, "United States", "On 17 December the Wright brothers flew a powered aeroplane for 12 seconds.", "wiki", 3),
    ev("ww1", "modern", "World War I", 1914, "Europe and beyond", "Many countries fought. Millions of people died, and families lost sons and daughters.", "britannica", 3, { end: 1918 }),
    ev("penicillin", "modern", "Penicillin is found", 1928, "London", "Alexander Fleming noticed that mould killed germs. Medicines called antibiotics came from this.", "britannica", 2),
    ev("ww2", "modern", "World War II", 1939, "Across the world", "The war was even bigger. Millions of people died. Many were not soldiers.", "britannica", 3, { end: 1945 }),
    ev("un", "modern", "The United Nations", 1945, "San Francisco", "Countries made the UN to help solve problems without war.", "britannica", 2),
    ev("india-free", "modern", "India becomes independent", 1947, "India", "India and Pakistan became independent from British rule in August 1947.", "britannica", 2),
    ev("sputnik", "modern", "Sputnik 1", 1957, "Soviet Union", "The first satellite beeped as it circled Earth. The space age began.", "wiki", 2),
    ev("gagarin", "modern", "The first person in space", 1961, "Soviet Union", "Yuri Gagarin flew once around the Earth.", "britannica", 2),
    ev("moon-landing", "modern", "The Moon landing", 1969, "The Moon", "Apollo 11 landed on 20 July. Neil Armstrong and Buzz Aldrin walked on the Moon.", "wiki", 3),
    ev("berlin-wall", "modern", "The Berlin Wall opens", 1989, "Germany", "On 9 November people could cross the wall again. Soon Germany was one country.", "britannica", 2),
    ev("sa-election", "modern", "South Africa's first free election", 1994, "South Africa", "People of all races voted. Nelson Mandela became president.", "britannica", 2),
    // digital
    ev("eniac", "digital", "ENIAC is shown", 1946, "United States", "This early electronic computer filled a big room.", "britannica", 2),
    ev("arpanet", "digital", "The first ARPANET message", 1969, "United States", "Computers at two universities sent each other a message. It was a seed of the internet.", "britannica", 2),
    ev("web-proposal", "digital", "The web is proposed", 1989, "Switzerland", "Tim Berners-Lee wrote a plan for linking pages at CERN.", "cern", 2),
    ev("web-public", "digital", "The web opens to everyone", 1991, "Switzerland", "The first website went public. Soon anyone could make a page.", "wiki", 3),
    ev("genome", "digital", "The human genome is read", 2003, "Worldwide", "Scientists finished reading the human instruction book, called the genome.", "britannica", 2),
    ev("iphone", "digital", "The iPhone launches", 2007, "United States", "Phones with touch screens and apps became popular around the world.", "britannica", 2),
];

export const eventById = (id: string) => EVENTS.find((e) => e.id === id)!;
export const eventsOf = (era: EraId) => EVENTS.filter((e) => e.era === era);
/** The date range of an event as [first year, last year] */
export const rangeOf = (e: HEvent): [number, number] => [e.year, e.end ?? e.year];

/** "c. 2560 BCE" or "c. 1600 to 1046 BCE" */
export const spanLabelOf = (e: HEvent) => spanLabel(e.year, e.end, e.approx);
