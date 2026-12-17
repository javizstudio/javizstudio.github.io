// Stories 1 to 10: the oldest inventions. Facts are written in our own words from the sources named above each fact.
import { story, type Story } from "./types";

export const STORIES_A: Story[] = [
    story({
        // Source (who and when): Encyclopaedia Britannica, "lever" https://www.britannica.com/science/lever and "Archimedes" https://www.britannica.com/biography/Archimedes
        id: "lever",
        title: "The Lever",
        icon: "🪵",
        hue: 30,
        year: -250,
        from: -250,
        to: -250,
        whenLabel: "Very, very old. Archimedes explained it about 250 BCE",
        place: "Syracuse, a Greek city on the island of Sicily",
        region: "Europe",
        who: ["Nobody knows who used the first lever", "Archimedes of Syracuse (explained it)"],
        problem: "Long ago, people had to move big stones and heavy logs. Their hands and arms were not strong enough to lift them.",
        whoWhen: "Nobody knows who used the first lever. People have used sticks as levers for a very long time. About 250 BCE, a thinker called Archimedes wrote about how levers work.",
        // Source (what happened): Encyclopaedia Britannica, "Archimedes" https://www.britannica.com/biography/Archimedes (the Earth-moving boast is an old tale, not proven)
        happened: "Archimedes studied levers with careful rules. He showed that a long arm lets a small push balance a big weight. An old tale says he joked that he could move the whole Earth with a long enough lever. That is just a tale!",
        // Source (how it works): Encyclopaedia Britannica, "lever" https://www.britannica.com/science/lever
        steps: [
            "A big stone is too heavy to lift with your hands.",
            "Slide a long stick under the stone. Rest it on a small rock called the fulcrum.",
            "Push down on the long end. The stone goes up!",
            "The longer the arm you push, the smaller the push you need.",
        ],
        // Source (did you know): Encyclopaedia Britannica, "lever" https://www.britannica.com/science/lever
        didYouKnow: "A seesaw, scissors, a bottle opener and a wheelbarrow are all levers.",
        quiz: { q: "What is the small rock under a lever called?", options: ["The fulcrum", "The axle", "The pulley"], answer: 0 },
    }),
    story({
        // Source (who and when): Encyclopaedia Britannica, "wheel" https://www.britannica.com/technology/wheel
        id: "wheel",
        title: "The Wheel and Axle",
        icon: "🛞",
        hue: 20,
        year: -3500,
        from: -4000,
        to: -3000,
        whenLabel: "About 3500 BCE (we are not sure)",
        place: "Probably Mesopotamia, but also found in Europe",
        region: "Middle East",
        who: ["Unknown people", "Early farmers and potters"],
        problem: "Before the wheel, people dragged heavy loads along the ground. It rubbed and stuck, and it was very tiring.",
        whoWhen: "Nobody knows who invented the wheel. It was not one person. The oldest wheeled carts we know about are from about 3500 BCE in places like Mesopotamia, which is part of Iraq today.",
        // Source (what happened): Museum of Ljubljana / Encyclopaedia Britannica, "wheel" https://www.britannica.com/technology/wheel (wheel with axle found in the Ljubljana Marshes, about 3150 BCE)
        happened: "In the Ljubljana Marshes in Slovenia, people found a wooden wheel with its axle. It is about 5,000 years old, from about 3150 BCE. It shows that people long ago could already shape strong wheels from wood.",
        // Source (how it works): Encyclopaedia Britannica, "wheel" https://www.britannica.com/technology/wheel
        steps: [
            "Dragging a box rubs against the ground. The rubbing pulls back.",
            "Put round logs under the box. Now it rolls instead of rubbing.",
            "A wheel turns around a stick called the axle. Only a little rubbing happens at the axle.",
        ],
        // Source (did you know): Encyclopaedia Britannica, "wheel" https://www.britannica.com/technology/wheel
        didYouKnow: "Some very old wheels were made of solid wood planks, without any spokes.",
        quiz: { q: "What does a wheel help us do?", options: ["Make things heavier", "Roll instead of rub", "Make air hotter"], answer: 1 },
    }),
    story({
        // Source (who and when): Encyclopaedia Britannica, "zero" https://www.britannica.com/science/zero-mathematics and "Brahmagupta" https://www.britannica.com/biography/Brahmagupta
        id: "zero",
        title: "Zero",
        icon: "0️⃣",
        hue: 270,
        year: 628,
        from: -300,
        to: 700,
        whenLabel: "Many cultures. Brahmagupta wrote rules for zero in 628 CE",
        place: "India (and other places)",
        region: "Asia",
        who: ["Indian mathematicians", "Brahmagupta (rules for zero, 628 CE)", "Babylonians and the Maya (a zero mark)"],
        matchWho: "Brahmagupta (wrote the rules for zero)",
        problem: "Without a zero, numbers like 25 and 205 were easy to mix up. People used a gap, and a gap is hard to see.",
        whoWhen: "Zero grew from many people. The Babylonians used a mark for an empty place about 300 BCE. The Maya had a zero sign too. In India, thinkers treated zero as a real number. Brahmagupta wrote rules for it in 628 CE.",
        // Source (what happened): Encyclopaedia Britannica, "Brahmagupta" https://www.britannica.com/biography/Brahmagupta
        happened: "Brahmagupta was a mathematician in India. In his book from 628 CE he wrote clear rules for zero, such as what happens when you add zero to a number. That helped make zero a number you can calculate with.",
        // Source (how it works): Encyclopaedia Britannica, "zero" https://www.britannica.com/science/zero-mathematics
        steps: [
            "Each digit has a place: hundreds, tens and ones.",
            "Without a zero, 2 5 and 2 _ 5 look almost the same.",
            "Zero holds the empty tens place. Now 205 is clearly not 25.",
            "Zero is a number too. 5 take away 5 leaves 0.",
        ],
        // Source (did you know): Encyclopaedia Britannica, "zero" https://www.britannica.com/science/zero-mathematics
        didYouKnow: "Our digits 0 to 9 came through the Arab world to Europe, so they are often called Hindu-Arabic numerals.",
        quiz: { q: "Why is zero in 205 useful?", options: ["It makes the number bigger by magic", "It means the number is broken", "It holds the empty tens place"], answer: 2 },
    }),
    story({
        // Source (who and when): Encyclopaedia Britannica, "Cai Lun" https://www.britannica.com/biography/Cai-Lun and "paper" https://www.britannica.com/technology/paper
        id: "paper",
        title: "Paper",
        icon: "📜",
        hue: 40,
        year: 105,
        from: -200,
        to: 105,
        whenLabel: "About 105 CE (older paper bits are about 2,000 years old, or more)",
        place: "China, in the Han dynasty",
        region: "Asia",
        who: ["Cai Lun (traditionally given the credit)", "Many papermakers in China"],
        matchWho: "Cai Lun (traditionally given the credit)",
        problem: "People wrote on heavy bamboo strips, or on costly silk. Both were hard to carry or too expensive.",
        whoWhen: "Cai Lun was an official at the Han court in China. Around 105 CE he showed the emperor a way to make paper. Paper bits that are older have been found, so he did not make the very first. He is traditionally given the credit.",
        // Source (what happened): Encyclopaedia Britannica, "Cai Lun" https://www.britannica.com/biography/Cai-Lun
        happened: "Cai Lun's recipe used tree bark, old hemp and rags, and old fishing nets. He reported it to the emperor, and papermaking spread across China. Later it travelled along trade routes to many other lands.",
        // Source (how it works): Encyclopaedia Britannica, "paper" https://www.britannica.com/technology/paper
        steps: [
            "Soak plant fibres, like bark and rags, in water.",
            "Pound them into a soft, wet mush called pulp.",
            "Dip a flat mesh screen in the pulp. A thin, even layer of fibres stays on top.",
            "Press out the water and dry it in the sun. The fibres lock together as paper.",
        ],
        // Source (did you know): Encyclopaedia Britannica, "paper" https://www.britannica.com/technology/paper
        didYouKnow: "Paper-making spread from China across Asia to the Islamic world, and then reached Europe much later.",
        quiz: { q: "What is wet, mushy paper stuff called?", options: ["Pulp", "Glue", "Ink"], answer: 0 },
    }),
    story({
        // Source (who and when): Encyclopaedia Britannica, "compass" https://www.britannica.com/technology/compass-navigational-instrument and "Shen Kuo" https://www.britannica.com/biography/Shen-Kuo
        id: "compass",
        title: "The Compass",
        icon: "🧭",
        hue: 200,
        year: 1088,
        from: -200,
        to: 1119,
        whenLabel: "Lodestone pointers long ago. Shen Kuo wrote about a needle in 1088 CE",
        place: "China, in the Song dynasty",
        region: "Asia",
        who: ["Chinese scholars and sailors", "Shen Kuo (wrote about the needle compass)"],
        matchWho: "Shen Kuo (wrote about the needle compass)",
        problem: "On the open sea or in thick fog, there are no landmarks. Travellers could easily get lost.",
        whoWhen: "People in China found that a lodestone, a natural magnet, can point in one direction. The scholar Shen Kuo wrote about a magnetic needle in 1088 CE. Soon after, sailors used compasses at sea.",
        // Source (what happened): Encyclopaedia Britannica, "Shen Kuo" https://www.britannica.com/biography/Shen-Kuo
        happened: "Shen Kuo noticed something clever. A needle rubbed with a magnet points nearly north and south, but not exactly. He wrote that it leans a little off true south. Today we call this effect magnetic declination.",
        // Source (how it works): Encyclopaedia Britannica, "compass" https://www.britannica.com/technology/compass-navigational-instrument
        steps: [
            "The Earth is like a giant magnet. It has an invisible magnetic field around it.",
            "A compass needle is a tiny magnet that can spin freely.",
            "The needle swings to line up with the Earth's magnetic field.",
            "One end settles pointing north. Now you know which way to go!",
        ],
        modelNote: "The drawing is simplified. Real magnetic field lines are not so tidy.",
        // Source (did you know): Encyclopaedia Britannica, "compass" https://www.britannica.com/technology/compass-navigational-instrument
        didYouKnow: "A compass points to the Earth's magnetic north, which is close to, but not exactly at, the North Pole.",
        quiz: { q: "Why does a compass needle turn?", options: ["The wind pushes it", "It lines up with the Earth's magnetism", "The sun pulls it"], answer: 1 },
    }),
    story({
        // Source (who and when): Encyclopaedia Britannica, "movable type" https://www.britannica.com/technology/movable-type, "Bi Sheng" https://www.britannica.com/biography/Bi-Sheng and "Johannes Gutenberg" https://www.britannica.com/biography/Johannes-Gutenberg
        id: "printing",
        title: "Movable Type Printing",
        icon: "🖨️",
        hue: 350,
        year: 1040,
        from: 1040,
        to: 1455,
        whenLabel: "Bi Sheng about 1040s CE. Gutenberg in Europe about 1450 CE",
        place: "China first, then Korea and Germany",
        region: "Asia",
        who: ["Bi Sheng (clay type, China)", "Korean printers (metal type)", "Johannes Gutenberg (Germany, later)"],
        matchWho: "Bi Sheng (clay movable type, China)",
        problem: "Books were copied by hand, one letter at a time. A single book took weeks or months, so books were rare.",
        whoWhen: "Bi Sheng, in China, made movable type from clay in the 1040s CE. Printers in Korea made metal type later. Johannes Gutenberg built a printing press with metal type in Germany around 1450.",
        // Source (what happened): Encyclopaedia Britannica, "Bi Sheng" https://www.britannica.com/biography/Bi-Sheng
        happened: "Bi Sheng made each Chinese character as a small clay stamp and baked it hard. He set the stamps in a frame to print a page. Afterwards he could take them apart and use them again for a new page.",
        // Source (how it works): Encyclopaedia Britannica, "movable type" https://www.britannica.com/technology/movable-type
        steps: [
            "Copying a book by hand takes a very long time.",
            "Make a little block for every letter. These are the movable type.",
            "Line the letters up in a frame to spell a page. Brush on ink.",
            "Press paper on the letters. Print as many copies as you like. Then re-arrange the letters for the next page!",
        ],
        // Source (did you know): UNESCO Memory of the World, "Jikji" (1377, Korea) https://www.unesco.org/en/memory-world and Encyclopaedia Britannica, "movable type"
        didYouKnow: "A Korean Buddhist book called Jikji, printed in 1377 with metal type, is the oldest surviving book printed that way.",
        quiz: { q: "What is good about movable type?", options: ["Letters never need ink", "It prints without paper", "You can re-use the letters"], answer: 2 },
    }),
    story({
        // Source (who and when): Encyclopaedia Britannica, "al-Jazari" https://www.britannica.com/biography/al-Jazari
        id: "al-jazari",
        title: "al-Jazari's Machines",
        icon: "⚙️",
        hue: 160,
        year: 1206,
        from: 1180,
        to: 1206,
        whenLabel: "His book was finished in 1206 CE",
        place: "Amid (Diyarbakır today, in Turkey)",
        region: "Middle East",
        who: ["Ismail al-Jazari, an engineer"],
        matchWho: "Ismail al-Jazari",
        problem: "Raising water and telling the time took hard work. Rulers and farmers wanted machines to help.",
        whoWhen: "Ismail al-Jazari was an engineer who worked for rulers in Amid, in what is now Turkey. In 1206 CE he finished a book that explains how to build more than fifty clever machines.",
        // Source (what happened): Encyclopaedia Britannica, "al-Jazari" https://www.britannica.com/biography/al-Jazari
        happened: "In his book, al-Jazari drew and described water clocks, fountains, water-raising machines and moving figures. He wrote how to build each one, so other makers could copy his ideas.",
        // Source (how it works): Encyclopaedia Britannica, "al-Jazari" https://www.britannica.com/biography/al-Jazari (his water-raising machines used a crank with a connecting rod)
        steps: [
            "al-Jazari drew machines that raise water and keep time.",
            "A wheel turns round and round. A pin is fixed near its edge. That pin is the crank.",
            "A rod links the crank pin to a slider. As the wheel turns, the slider is pushed along.",
            "Round-and-round turns into back-and-forth pushing. That can work a pump!",
        ],
        // Source (did you know): Encyclopaedia Britannica, "al-Jazari" https://www.britannica.com/biography/al-Jazari
        didYouKnow: "His elephant clock was a water clock with an elephant, a dragon and other moving figures.",
        quiz: { q: "What does a crank do?", options: ["Turns round-and-round into back-and-forth", "Makes water hot", "Makes light"], answer: 0 },
    }),
    story({
        // Source (who and when): Encyclopaedia Britannica, "Christiaan Huygens" https://www.britannica.com/biography/Christiaan-Huygens
        id: "pendulum-clock",
        title: "The Pendulum Clock",
        icon: "🕰️",
        hue: 50,
        year: 1656,
        from: 1656,
        to: 1657,
        whenLabel: "1656 CE (patent in 1657)",
        place: "The Hague, in the Netherlands",
        region: "Europe",
        who: ["Christiaan Huygens (Dutch scientist)", "Galileo (studied the swinging pendulum)"],
        matchWho: "Christiaan Huygens",
        problem: "Old clocks gained or lost many minutes in a day. It was hard to know the time exactly.",
        whoWhen: "Christiaan Huygens, a Dutch scientist, designed the first pendulum clock in 1656. Before him, Galileo had studied how pendulums swing, so it was a shared idea.",
        // Source (what happened): Encyclopaedia Britannica, "Christiaan Huygens" https://www.britannica.com/biography/Christiaan-Huygens
        happened: "Huygens saw that a swinging weight on a rod makes a very steady beat. He used it to control a clock. His clocks were far more accurate than the clocks before them.",
        // Source (how it works): Encyclopaedia Britannica, "clock" https://www.britannica.com/technology/clock
        steps: [
            "A pendulum is a weight on a rod. It swings left and right.",
            "Each swing takes about the same time. That makes a steady beat.",
            "A part called the escapement lets one gear tooth go past on each swing.",
            "The falling weight turns the gears. The hands move one tick at a time.",
        ],
        modelNote: "Real clocks are a bit more complicated. This picture shows the main idea.",
        // Source (did you know): Encyclopaedia Britannica, "clock" https://www.britannica.com/technology/clock
        didYouKnow: "A pendulum about one metre long takes about one second for each swing.",
        quiz: { q: "What makes a pendulum clock tick steadily?", options: ["A spinning fan", "A swinging weight", "A hot fire"], answer: 1 },
    }),
    story({
        // Source (who and when): Encyclopaedia Britannica, "steam engine" https://www.britannica.com/technology/steam-engine and "Thomas Newcomen" https://www.britannica.com/biography/Thomas-Newcomen
        id: "steam-engine",
        title: "The Steam Engine",
        icon: "🚂",
        hue: 10,
        year: 1712,
        from: 1698,
        to: 1776,
        whenLabel: "Newcomen's engine in 1712 CE. Watt's better engines from the 1770s",
        place: "England and Scotland",
        region: "Europe",
        who: ["Thomas Savery (early pump)", "Thomas Newcomen", "James Watt (made it better)"],
        matchWho: "Thomas Newcomen (first working piston engine, 1712)",
        problem: "Coal mines filled with water. Pumping it out by hand or with horses was slow and costly.",
        whoWhen: "Several people worked on steam power. Thomas Savery made a steam pump in 1698. Thomas Newcomen built a piston engine in 1712 in England. James Watt, from Scotland, made steam engines much better in the 1760s and 1770s.",
        // Source (what happened): Encyclopaedia Britannica, "Thomas Newcomen" https://www.britannica.com/biography/Thomas-Newcomen
        happened: "Newcomen's engine pumped water out of a coal mine near Dudley Castle in England in 1712. It was big and used a lot of coal, but it worked. Later, steam engines drove factories, ships and trains.",
        // Source (how it works): Encyclopaedia Britannica, "steam engine" https://www.britannica.com/technology/steam-engine
        steps: [
            "A fire heats water in a boiler.",
            "Hot water turns into steam. Steam takes up much more room than water, so it pushes.",
            "The steam pushes the piston along inside a cylinder.",
            "The piston moves a rod. The rod turns a big wheel.",
        ],
        modelNote: "Simplified. Newcomen's first engine used cooling steam so that air pushed the piston. Later engines, like Watt's, used the push of the steam.",
        // Source (did you know): Encyclopaedia Britannica, "James Watt" https://www.britannica.com/biography/James-Watt
        didYouKnow: "The unit of power called the watt is named after James Watt.",
        quiz: { q: "What pushes the piston in a steam engine?", options: ["Wind", "Magnets", "Steam"], answer: 2 },
    }),
    story({
        // Source (who and when): Encyclopaedia Britannica, "Edward Jenner" https://www.britannica.com/biography/Edward-Jenner
        id: "vaccine",
        title: "The Vaccine",
        icon: "💉",
        hue: 140,
        year: 1796,
        from: 1774,
        to: 1798,
        whenLabel: "1796 CE (Jenner's famous test)",
        place: "Gloucestershire, England",
        region: "Europe",
        who: ["Edward Jenner (English doctor)", "Benjamin Jesty (farmer, tried it earlier)", "Healers in China, India, Africa and Turkey (older methods)"],
        matchWho: "Edward Jenner",
        problem: "Smallpox was a terrible illness. It spread fast and made many people very sick.",
        whoWhen: "Edward Jenner was an English country doctor. In 1796 he tested a way to protect people from smallpox. Healers in other lands had older methods, and a farmer called Benjamin Jesty had used cowpox in 1774.",
        // Source (what happened): Encyclopaedia Britannica, "Edward Jenner" https://www.britannica.com/biography/Edward-Jenner
        happened: "Jenner heard that dairy workers who caught mild cowpox seldom got smallpox. In May 1796 he gave an eight-year-old boy, James Phipps, some cowpox material. Later the boy did not get smallpox. Today doctors test vaccines far more carefully and safely.",
        // Source (how it works): Encyclopaedia Britannica, "vaccine" https://www.britannica.com/science/vaccine
        steps: [
            "Germs can make us sick. Our body has tiny defenders called white blood cells.",
            "A vaccine shows the defenders a harmless piece or a weak copy of a germ.",
            "The defenders practise and remember what the germ looks like.",
            "If the real germ comes later, the defenders know it and stop it fast.",
        ],
        modelNote: "Simplified. Real vaccines work in several clever ways.",
        // Source (did you know): World Health Organization, "Smallpox" https://www.who.int/health-topics/smallpox and Encyclopaedia Britannica, "vaccine"
        didYouKnow: "In 1980 the World Health Organization said smallpox was gone from the world. The word vaccine comes from the Latin word for cow.",
        quiz: { q: "What does a vaccine teach the body?", options: ["How to spot a germ", "How to run faster", "How to sleep"], answer: 0 },
    }),
];
