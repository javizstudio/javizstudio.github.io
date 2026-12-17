// Stories 21 to 30: medicine, materials, and the computer age. Facts are written in our own words from the sources named above each fact.
import { story, type Story } from "./types";

export const STORIES_C: Story[] = [
    story({
        // Source (who and when): Encyclopaedia Britannica, "penicillin" https://www.britannica.com/science/penicillin, "Alexander Fleming" https://www.britannica.com/biography/Alexander-Fleming and "Howard Florey" https://www.britannica.com/biography/Howard-Walter-Florey-Baron-Florey
        id: "penicillin",
        title: "Penicillin",
        icon: "🧫",
        hue: 100,
        year: 1928,
        from: 1928,
        to: 1945,
        whenLabel: "Fleming's discovery in 1928 CE. Made into a medicine in the early 1940s CE",
        place: "London, then Oxford, England",
        region: "Europe",
        who: ["Alexander Fleming (discovery)", "Howard Florey and Ernst Chain (made it a medicine)", "Norman Heatley and a big team"],
        matchWho: "Alexander Fleming (noticed the mould, 1928)",
        problem: "Even a small cut could turn into a deadly infection. Doctors had very few medicines to fight germs.",
        whoWhen: "Alexander Fleming, a scientist in London, noticed the germ-killing mould in 1928. Later, in Oxford, Howard Florey, Ernst Chain and their team turned it into a medicine in the early 1940s.",
        // Source (what happened): Encyclopaedia Britannica, "Alexander Fleming" https://www.britannica.com/biography/Alexander-Fleming
        happened: "Fleming came back from a holiday and found a dish of germs with mould growing on it. Around the mould, the germs had gone. He guessed the mould made something that kills germs. He named it penicillin.",
        // Source (how it works): Encyclopaedia Britannica, "penicillin" https://www.britannica.com/science/penicillin
        steps: [
            "Fleming saw a clear ring around a mould on a dish of germs. The germs would not grow there.",
            "The mould makes a substance that kills some germs. This is penicillin.",
            "In the 1940s, Florey, Chain and their team learned to make enough to treat sick people.",
            "Penicillin kills bacteria, the germs behind some infections. It does not work on colds or flu.",
        ],
        // Source (did you know): Encyclopaedia Britannica, "penicillin" https://www.britannica.com/science/penicillin
        didYouKnow: "Fleming, Florey and Chain shared a Nobel Prize in 1945. Doctors still use penicillin today.",
        quiz: { q: "Who found the mould that kills germs?", options: ["Gutenberg", "Edison", "Fleming"], answer: 2 },
    }),
    story({
        // Source (who and when): Encyclopaedia Britannica, "Stephanie Kwolek" https://www.britannica.com/biography/Stephanie-Kwolek and "Kevlar" https://www.britannica.com/science/Kevlar
        id: "kevlar",
        title: "Kevlar",
        icon: "🛡️",
        hue: 60,
        year: 1965,
        from: 1965,
        to: 1971,
        whenLabel: "1965 CE",
        place: "Wilmington, Delaware, United States",
        region: "North America",
        who: ["Stephanie Kwolek, a chemist"],
        matchWho: "Stephanie Kwolek",
        problem: "Car tyres and safety gear needed something very strong that was also light. Steel is strong but heavy.",
        whoWhen: "Stephanie Kwolek was a chemist at a company called DuPont in the United States. In 1965 she discovered the fibre that became Kevlar.",
        // Source (what happened): Encyclopaedia Britannica, "Stephanie Kwolek" https://www.britannica.com/biography/Stephanie-Kwolek
        happened: "Kwolek was looking for a strong, light fibre. She made a liquid that was thin and cloudy, not thick and clear like others. A helper was not sure it could be spun. She asked him to try. The fibre was very strong.",
        // Source (how it works): Encyclopaedia Britannica, "Kevlar" https://www.britannica.com/science/Kevlar
        steps: [
            "Plastics are made of very long chains of molecules. Usually the chains are tangled.",
            "In Kevlar, the chains are spun so they line up straight, side by side.",
            "When you pull, all the straight chains share the load.",
            "That makes a light fibre that is much stronger than steel of the same weight. Woven cloth can stop a fast ball.",
        ],
        modelNote: "Simplified. Real molecules are far too small to see.",
        // Source (did you know): Encyclopaedia Britannica, "Kevlar" https://www.britannica.com/science/Kevlar
        didYouKnow: "Kevlar is used in safety vests, helmets, strong ropes, and bike tyres.",
        quiz: { q: "Why is Kevlar so strong?", options: ["Its long chains line up straight", "It is very thick", "It is full of air"], answer: 0 },
    }),
    story({
        // Source (who and when): Encyclopaedia Britannica, "Hedy Lamarr" https://www.britannica.com/biography/Hedy-Lamarr
        id: "frequency-hopping",
        title: "Hedy's Secret Signal",
        icon: "📡",
        hue: 320,
        year: 1942,
        from: 1941,
        to: 1942,
        whenLabel: "Patent in 1942 CE",
        place: "Hollywood, United States",
        region: "North America",
        who: ["Hedy Lamarr (film star and inventor)", "George Antheil (composer)"],
        matchWho: "Hedy Lamarr (and George Antheil)",
        problem: "Radio signals that guide a missile could be blocked, or jammed, by the other side. Jamming one channel was easy.",
        whoWhen: "Hedy Lamarr, a film star born in Vienna, and the composer George Antheil got a patent for a secret signalling idea in 1942. Many people helped later radio ideas, so they are not the only names.",
        // Source (what happened): Encyclopaedia Britannica, "Hedy Lamarr" https://www.britannica.com/biography/Hedy-Lamarr
        happened: "Lamarr and Antheil thought of a radio signal that jumps between many channels. They planned to use paper rolls, like a player piano, to tell the sender and receiver when to jump. The navy did not use it at the time.",
        // Source (how it works): Encyclopaedia Britannica, "Hedy Lamarr" https://www.britannica.com/biography/Hedy-Lamarr
        steps: [
            "A signal on one channel is easy to block or to listen to.",
            "The idea: hop to a new channel again and again, in a secret order.",
            "The sender and the receiver follow the same pattern, like two people with the same song sheet.",
            "A jammer cannot guess the next jump. Today, some wireless tech, like Bluetooth, also hops between channels.",
        ],
        modelNote: "Simplified. Modern hopping is done by computer chips and was developed by many engineers.",
        // Source (did you know): Encyclopaedia Britannica, "Hedy Lamarr" https://www.britannica.com/biography/Hedy-Lamarr
        didYouKnow: "Their patent used 88 channels, the same number as the keys on a piano.",
        quiz: { q: "What is the idea of frequency hopping?", options: ["Make the signal louder", "Jump between channels in a secret pattern", "Use a longer wire"], answer: 1 },
    }),
    story({
        // Source (who and when): Encyclopaedia Britannica, "computer" https://www.britannica.com/technology/computer and "ENIAC" https://www.britannica.com/technology/ENIAC
        id: "computer",
        title: "The Computer",
        icon: "💻",
        hue: 235,
        year: 1941,
        from: 1941,
        to: 1946,
        whenLabel: "About 1941 to 1946 CE",
        place: "Germany, Britain and the United States",
        region: "Many places",
        who: ["Konrad Zuse (Germany)", "The Colossus team (Britain)", "The ENIAC team (United States)", "Kay McNulty, Betty Jennings, Betty Snyder, Marlyn Wescoff, Fran Bilas, Ruth Lichterman (ENIAC's first programmers)"],
        problem: "Hard sums, like working out where a shell would land, took people many days by hand.",
        whoWhen: "No single person invented the computer. Konrad Zuse built a working program-controlled computer in Germany in 1941. Engineers in Britain built Colossus in 1943 to 1944. In the United States, the ENIAC was finished in 1945 and shown to the public in 1946.",
        // Source (what happened): Encyclopaedia Britannica, "ENIAC" https://www.britannica.com/technology/ENIAC
        happened: "ENIAC filled a whole room and used thousands of glowing glass tubes. To make it do a job, people had to plug cables and set switches. The first six people who did this were women: Kay McNulty, Betty Jennings, Betty Snyder, Marlyn Wescoff, Fran Bilas and Ruth Lichterman.",
        // Source (how it works): Encyclopaedia Britannica, "computer" https://www.britannica.com/technology/computer
        steps: [
            "A computer follows instructions, one step at a time.",
            "Input: you type, click or tap. That sends information in.",
            "The processor works with numbers made of 0s and 1s. Memory keeps what it needs.",
            "Output: the screen, the speaker or the printer shows the answer.",
        ],
        // Source (did you know): Encyclopaedia Britannica, "computer" https://www.britannica.com/technology/computer
        didYouKnow: "Before electronic computers, a 'computer' was a person who did sums for a living.",
        quiz: { q: "What numbers does a computer use inside?", options: ["Only 7", "Letters only", "Only 0 and 1"], answer: 2 },
    }),
    story({
        // Source (who and when): Encyclopaedia Britannica, "Ada Lovelace" https://www.britannica.com/biography/Ada-Lovelace
        id: "analytical-engine",
        title: "Ada's Notes",
        icon: "🧮",
        hue: 285,
        year: 1843,
        from: 1837,
        to: 1843,
        whenLabel: "1843 CE",
        place: "London, England",
        region: "Europe",
        who: ["Ada Lovelace (wrote the notes)", "Charles Babbage (designed the Analytical Engine)"],
        matchWho: "Ada Lovelace",
        problem: "Tables of numbers for ships and maths were worked out by hand, and people made mistakes.",
        whoWhen: "Charles Babbage designed a big calculating machine, the Analytical Engine, in the 1830s. It was never finished. In 1843 Ada Lovelace published notes about it that were longer than the article she was translating.",
        // Source (what happened): Encyclopaedia Britannica, "Ada Lovelace" https://www.britannica.com/biography/Ada-Lovelace
        happened: "Ada translated an article about Babbage's engine from French. She added her own notes. One note lists the steps for the machine to work out a set of numbers, called Bernoulli numbers. Many people call it the first computer program. She also wondered if such a machine could make music.",
        // Source (how it works): Encyclopaedia Britannica, "Ada Lovelace" https://www.britannica.com/biography/Ada-Lovelace
        steps: [
            "Babbage designed an engine of gears and rods. It was never built in his lifetime.",
            "It would follow punched cards, like those that tell a weaving loom its pattern.",
            "Ada wrote the steps for the cards to work out numbers.",
            "She also thought the engine could work with more than numbers. Maybe even music!",
        ],
        modelNote: "The Analytical Engine was only a design. This is a drawing of the idea.",
        // Source (did you know): Encyclopaedia Britannica, "Ada Lovelace" https://www.britannica.com/biography/Ada-Lovelace
        didYouKnow: "Ada's father was the poet Lord Byron. A computer language called Ada is named after her.",
        quiz: { q: "What did Ada write about?", options: ["Babbage's engine", "A ship", "A new kind of paper"], answer: 0 },
    }),
    story({
        // Source (who and when): Encyclopaedia Britannica, "Grace Hopper" https://www.britannica.com/biography/Grace-Hopper
        id: "compiler",
        title: "The Compiler",
        icon: "🔄",
        hue: 170,
        year: 1952,
        from: 1951,
        to: 1959,
        whenLabel: "1952 CE",
        place: "Philadelphia, United States",
        region: "North America",
        who: ["Grace Hopper (mathematician and US Navy officer)"],
        matchWho: "Grace Hopper",
        problem: "People had to write computer programs in strings of numbers. It was slow, and one slip spoiled everything.",
        whoWhen: "Grace Hopper, a mathematician and US Navy officer, made a program in 1952 called the A-0 system. It is often called the first compiler.",
        // Source (what happened): Encyclopaedia Britannica, "Grace Hopper" https://www.britannica.com/biography/Grace-Hopper
        happened: "Hopper wanted people to write programs in words that are closer to English. Her A-0 system turned a list of steps into the machine's own numbers. Later she helped lead the way to the language COBOL.",
        // Source (how it works): Encyclopaedia Britannica, "compiler" https://www.britannica.com/technology/compiler
        steps: [
            "Computers only understand machine code, made of 0s and 1s.",
            "People would like to write easier words.",
            "A compiler is a program that translates the words into machine code.",
            "Now people can tell computers what to do without writing the 0s and 1s themselves.",
        ],
        // Source (did you know): Smithsonian National Museum of American History, "Log Book With Computer Bug" https://americanhistory.si.edu/collections/search/object/nmah_334663
        didYouKnow: "In 1947, her team taped a real moth, found in a computer, into their logbook. They wrote that it was the first case of an actual bug being found.",
        quiz: { q: "What does a compiler do?", options: ["Cleans the screen", "Translates words into machine code", "Charges the battery"], answer: 1 },
    }),
    story({
        // Source (who and when): Encyclopaedia Britannica, "Internet" https://www.britannica.com/technology/Internet and "ARPANET" https://www.britannica.com/topic/ARPANET
        id: "internet",
        title: "The Internet",
        icon: "🌐",
        hue: 205,
        year: 1969,
        from: 1969,
        to: 1983,
        whenLabel: "First link in 1969 CE. Joined into one network in 1983 CE",
        place: "California and other places, United States and Britain",
        region: "Many places",
        who: ["Paul Baran and Donald Davies (packet ideas)", "The ARPANET teams", "Vint Cerf and Bob Kahn (TCP/IP, 1974)"],
        problem: "Computers could not talk to each other. Each one was alone, and sharing data meant carrying tapes or disks.",
        whoWhen: "The internet came from many people. Paul Baran in the US and Donald Davies in Britain had the idea of sending data in small packets. The ARPANET linked computers in 1969. Vint Cerf and Bob Kahn designed the TCP/IP rules in 1974.",
        // Source (what happened): Encyclopaedia Britannica, "ARPANET" https://www.britannica.com/topic/ARPANET
        happened: "On 29 October 1969, a computer at UCLA tried to send the word LOGIN to a computer far away at the Stanford Research Institute. The link broke after the first two letters, LO. The team fixed it, and the network grew.",
        // Source (how it works): Encyclopaedia Britannica, "Internet" https://www.britannica.com/technology/Internet
        steps: [
            "Computers far apart are joined by cables, fibres and radio.",
            "A message is cut into small pieces called packets.",
            "Each packet may travel a different way, through machines called routers.",
            "At the end, the packets are put back in order to make the whole message.",
        ],
        // Source (did you know): Encyclopaedia Britannica, "Internet" https://www.britannica.com/technology/Internet
        didYouKnow: "On 1 January 1983, the ARPANET switched to TCP/IP. Many people count that as the birthday of the internet.",
        quiz: { q: "What is a packet?", options: ["A bag of crisps", "A type of cable", "A small piece of a message"], answer: 2 },
    }),
    story({
        // Source (who and when): Encyclopaedia Britannica, "Tim Berners-Lee" https://www.britannica.com/biography/Tim-Berners-Lee and CERN, "A short history of the Web" https://home.cern/science/computing/birth-web/short-history-web
        id: "web",
        title: "The World Wide Web",
        icon: "🕸️",
        hue: 190,
        year: 1989,
        from: 1989,
        to: 1991,
        whenLabel: "Idea in 1989 CE. First web pages in 1990 to 1991 CE",
        place: "CERN, near Geneva, on the border of Switzerland and France",
        region: "Europe",
        who: ["Tim Berners-Lee (British computer scientist)", "Robert Cailliau (a partner at CERN)"],
        matchWho: "Tim Berners-Lee",
        problem: "The internet could move files, but finding things was hard. You had to know where each file lived and how to ask for it.",
        whoWhen: "Tim Berners-Lee worked at CERN, a science lab in Europe. In March 1989 he wrote a plan for linking documents. In 1990 and 1991 he built the first web browser and server and the first web pages.",
        // Source (what happened): CERN, "A short history of the Web" https://home.cern/science/computing/birth-web/short-history-web
        happened: "Berners-Lee wanted scientists to share what they knew. He made pages with links you can click to jump to other pages. In 1993 CERN said anyone could use the web software for free.",
        // Source (how it works): Encyclopaedia Britannica, "World Wide Web" https://www.britannica.com/topic/World-Wide-Web
        steps: [
            "The internet moves data, but it is hard to find a page.",
            "Berners-Lee's idea: pages joined by links. Click a link to jump.",
            "Every page has an address, called a URL. Your browser asks a web server for that page.",
            "The server sends the page back. You see it, and you can click the next link.",
        ],
        // Source (did you know): CERN, "A short history of the Web" https://home.cern/science/computing/birth-web/short-history-web
        didYouKnow: "The web and the internet are not the same thing. The web is a way to share pages, and it runs on the internet.",
        quiz: { q: "What is the address of a web page called?", options: ["A URL", "A zip", "A battery"], answer: 0 },
    }),
    story({
        // Source (who and when): Encyclopaedia Britannica, "touch screen" https://www.britannica.com/technology/touch-screen
        id: "touchscreen",
        title: "The Touchscreen",
        icon: "📱",
        hue: 260,
        year: 1965,
        from: 1965,
        to: 2007,
        whenLabel: "First finger-touch screen in 1965 CE. Popular on phones from 2007 CE",
        place: "England, the United States and more",
        region: "Many places",
        who: ["E. A. Johnson (England, 1965)", "Many engineers at many companies"],
        problem: "Computers needed a keyboard and a mouse. Phones had lots of small buttons. Many things could not be done with just a finger.",
        whoWhen: "Many people worked on touchscreens. E. A. Johnson, an engineer in England, described a finger-touch screen in 1965. Phones with touchscreens came out in the 1990s, and they became popular after 2007.",
        // Source (what happened): Encyclopaedia Britannica, "touch screen" https://www.britannica.com/technology/touch-screen
        happened: "Johnson's touch screen was meant to help air traffic controllers. Engineers improved it for decades. Now many people carry a touchscreen in their pocket.",
        // Source (how it works): Encyclopaedia Britannica, "touch screen" https://www.britannica.com/technology/touch-screen
        steps: [
            "Your finger can carry a tiny bit of electricity.",
            "The glass has a grid of tiny wires with a weak electric field.",
            "When your finger touches, it changes the field at that spot.",
            "The phone works out where you touched. The app answers.",
        ],
        modelNote: "Simplified. This is a capacitive screen. Other kinds exist.",
        // Source (did you know): Encyclopaedia Britannica, "touch screen" https://www.britannica.com/technology/touch-screen
        didYouKnow: "A normal touchscreen may not work if you wear thick gloves, because the gloves block the finger's electricity.",
        quiz: { q: "What changes when your finger touches the screen?", options: ["The colour of the glass", "The electric field at that spot", "The weight of the phone"], answer: 1 },
    }),
    story({
        // Source (who and when): Encyclopaedia Britannica, "solar cell" https://www.britannica.com/science/solar-cell and "Edmond Becquerel" https://www.britannica.com/biography/Edmond-Becquerel
        id: "solar-panel",
        title: "Solar Panels",
        icon: "☀️",
        hue: 45,
        year: 1954,
        from: 1839,
        to: 1958,
        whenLabel: "Effect found in 1839 CE. First useful silicon cell in 1954 CE",
        place: "France, then New Jersey in the United States",
        region: "Many places",
        who: ["Edmond Becquerel (France, 1839)", "Daryl Chapin, Calvin Fuller and Gerald Pearson (Bell Labs, 1954)"],
        matchWho: "Chapin, Fuller and Pearson (Bell Labs silicon cell, 1954)",
        problem: "Power usually came from burning coal, oil or gas. It makes smoke, and some places far away had no power at all.",
        whoWhen: "Edmond Becquerel, a French scientist, saw in 1839 that light can make a little electricity. In 1954 three scientists at Bell Labs in the United States, Daryl Chapin, Calvin Fuller and Gerald Pearson, made the first useful silicon solar cell.",
        // Source (what happened): Encyclopaedia Britannica, "solar cell" https://www.britannica.com/science/solar-cell
        happened: "The Bell Labs cell turned sunlight into enough electricity to run small things. Solar cells soon powered satellites in space, like Vanguard 1 in 1958. Panels became cheaper and now power homes and towns.",
        // Source (how it works): Encyclopaedia Britannica, "solar cell" https://www.britannica.com/science/solar-cell
        steps: [
            "Sunlight carries energy in tiny packets.",
            "A solar cell is made of thin layers of silicon.",
            "Light hits the silicon and knocks tiny electrons loose. The layers push them one way.",
            "The electrons flow along a wire. That flow is electricity, and it can light a bulb!",
        ],
        modelNote: "Simplified. Real solar cells have special layers that are too small to see.",
        // Source (did you know): Encyclopaedia Britannica, "solar cell" https://www.britannica.com/science/solar-cell
        didYouKnow: "A solar panel still makes a little electricity on a cloudy day, but less than in full sun.",
        quiz: { q: "What does a solar cell turn into electricity?", options: ["Wind", "Sound", "Sunlight"], answer: 2 },
    }),
];
