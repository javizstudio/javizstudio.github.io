// Stories 11 to 20: from the camera to X-rays. Facts are written in our own words from the sources named above each fact.
import { story, type Story } from "./types";

export const STORIES_B: Story[] = [
    story({
        // Source (who and when): Encyclopaedia Britannica, "Nicéphore Niépce" https://www.britannica.com/biography/Nicephore-Niepce and "Ibn al-Haytham" https://www.britannica.com/biography/Ibn-al-Haytham
        id: "camera",
        title: "The Camera",
        icon: "📷",
        hue: 220,
        year: 1826,
        from: 1011,
        to: 1839,
        whenLabel: "Ibn al-Haytham explained the idea about 1020 CE. Niépce's oldest surviving photo is about 1826 CE",
        place: "Egypt and Iraq (the idea), France (the photo)",
        region: "Europe",
        who: ["Ibn al-Haytham (explained how a dark room makes an image)", "Nicéphore Niépce (first surviving photo)", "Louis Daguerre (made it practical, 1839)"],
        matchWho: "Nicéphore Niépce (oldest surviving photo)",
        problem: "To keep a picture of a person or a place, someone had to draw or paint it. That took hours and days.",
        whoWhen: "Many people built the camera step by step. Ibn al-Haytham, a scientist who worked in Egypt about 1020 CE, wrote about how light makes a picture inside a dark room. Nicéphore Niépce, in France, made a photograph that has survived, about 1826. Louis Daguerre improved it in 1839.",
        // Source (what happened): Encyclopaedia Britannica, "Nicéphore Niépce" https://www.britannica.com/biography/Nicephore-Niepce
        happened: "Niépce put a metal plate coated with a special tar in a camera by his window. Light changed the tar slowly. The picture of the rooftops outside needed a very long time, many hours, to appear.",
        // Source (how it works): Encyclopaedia Britannica, "camera" https://www.britannica.com/technology/camera
        steps: [
            "Light bounces off things in all directions.",
            "A lens bends the light so it comes together at one spot.",
            "The picture lands on the film or sensor upside down.",
            "The film or sensor records the light. Click! That is a photo.",
        ],
        // Source (did you know): Encyclopaedia Britannica, "camera" https://www.britannica.com/technology/camera
        didYouKnow: "A pinhole in a dark box can make an upside-down picture too. It is called a camera obscura.",
        quiz: { q: "What does the lens in a camera do?", options: ["Makes sound", "Bends light to a focus", "Cools the camera"], answer: 1 },
    }),
    story({
        // Source (who and when): Encyclopaedia Britannica, "Louis Braille" https://www.britannica.com/biography/Louis-Braille
        id: "braille",
        title: "Braille",
        icon: "⠃",
        hue: 250,
        year: 1824,
        from: 1824,
        to: 1829,
        whenLabel: "1824 CE (he was 15). First book about it in 1829",
        place: "Paris, France",
        region: "Europe",
        who: ["Louis Braille"],
        matchWho: "Louis Braille",
        problem: "Books for blind readers used big raised letters. They were slow to read and very heavy, and blind people could not write with them easily.",
        whoWhen: "Louis Braille was a boy in France who could not see. He studied at a school for blind children in Paris. In 1824, when he was 15, he made a dot code that blind people could read and write.",
        // Source (what happened): Encyclopaedia Britannica, "Louis Braille" https://www.britannica.com/biography/Louis-Braille
        happened: "A soldier had shown Louis' school a system of raised dots. It was hard to learn. Louis made it smaller and simpler, with six dots in a cell. A fingertip can feel a whole cell at once.",
        // Source (how it works): Encyclopaedia Britannica, "Braille" https://www.britannica.com/topic/Braille-writing-system
        steps: [
            "A Braille cell has six dot places: two columns of three.",
            "Each letter is a pattern of raised dots. A is one dot. B is two dots, one above the other.",
            "C has two dots side by side along the top.",
            "A finger slides over the dots, cell by cell, and reads the word: C A B.",
        ],
        // Source (did you know): Encyclopaedia Britannica, "Louis Braille" https://www.britannica.com/biography/Louis-Braille
        didYouKnow: "The Braille code is used for many languages, and also for maths and music.",
        quiz: { q: "How many dot places are in one Braille cell?", options: ["Four", "Ten", "Six"], answer: 2 },
    }),
    story({
        // Source (who and when): Encyclopaedia Britannica, "bicycle" https://www.britannica.com/technology/bicycle
        id: "bicycle",
        title: "The Bicycle",
        icon: "🚲",
        hue: 120,
        year: 1817,
        from: 1817,
        to: 1885,
        whenLabel: "1817 CE, first running machine. Chain bikes by about 1885 CE",
        place: "Germany, France and England",
        region: "Europe",
        who: ["Karl von Drais (Germany)", "French makers of pedal bikes", "John Kemp Starley (England, safety bicycle)"],
        matchWho: "Karl von Drais (the first two-wheeler, 1817)",
        problem: "Horses needed food and care. Walking was slow. People wanted a cheap way to get around.",
        whoWhen: "Many people shaped the bicycle. In 1817 Karl von Drais, in Germany, made a two-wheeled machine you pushed along with your feet. Pedals came later in France. In England in the 1880s, makers added a chain and wheels of equal size, such as John Kemp Starley's Rover of 1885.",
        // Source (what happened): Encyclopaedia Britannica, "bicycle" https://www.britannica.com/technology/bicycle
        happened: "Drais's machine had no pedals. Riders sat on it and pushed their feet on the ground, like a scooter. People called it a running machine. It showed that you could balance on two wheels in a line.",
        // Source (how it works): Encyclopaedia Britannica, "bicycle" https://www.britannica.com/technology/bicycle
        steps: [
            "The first bikes had no pedals. Riders pushed with their feet.",
            "Pedals turn a big gear at the front.",
            "A chain carries the turning to a small gear on the back wheel.",
            "The small gear spins faster. One pedal turn makes the back wheel turn more than once!",
        ],
        // Source (did you know): Encyclopaedia Britannica, "bicycle" https://www.britannica.com/technology/bicycle
        didYouKnow: "Drais's early machine was nicknamed the dandy horse.",
        quiz: { q: "Why is the back gear small?", options: ["So the wheel spins faster", "So the chain is shorter than the bike", "To make the bike heavy"], answer: 0 },
    }),
    story({
        // Source (who and when): Encyclopaedia Britannica, "Alexander Graham Bell" https://www.britannica.com/biography/Alexander-Graham-Bell and "telephone" https://www.britannica.com/technology/telephone
        id: "telephone",
        title: "The Telephone",
        icon: "☎️",
        hue: 300,
        year: 1876,
        from: 1860,
        to: 1877,
        whenLabel: "1876 CE (patent in March)",
        place: "Boston, United States",
        region: "North America",
        who: ["Alexander Graham Bell (patent, 1876)", "Elisha Gray (filed a claim the same day)", "Antonio Meucci (earlier work)", "Thomas Watson (Bell's helper)"],
        matchWho: "Alexander Graham Bell (first telephone patent)",
        problem: "Messages by telegraph went as dots and dashes. You could not hear a friend's voice from far away.",
        whoWhen: "Alexander Graham Bell, born in Scotland, got the first telephone patent in the United States in 1876. Elisha Gray filed a similar claim on the very same day. Antonio Meucci had worked on a voice machine earlier. So there is a real dispute about who was first.",
        // Source (what happened): Encyclopaedia Britannica, "Alexander Graham Bell" https://www.britannica.com/biography/Alexander-Graham-Bell
        happened: "In March 1876, Bell and his helper Thomas Watson tested their machine in two rooms. Watson heard Bell's voice come through the wire. It was one of the first times a voice travelled as electricity.",
        // Source (how it works): Encyclopaedia Britannica, "telephone" https://www.britannica.com/technology/telephone
        steps: [
            "When you talk, your voice makes the air wiggle. These wiggles are sound waves.",
            "In the phone, a thin plate wiggles along with the air.",
            "The wiggling plate makes the electric current in the wire wiggle in the same way.",
            "At the other end, the current moves another plate. The air wiggles, and your friend hears your voice.",
        ],
        modelNote: "Simplified. Modern phones turn the wiggles into numbers first.",
        // Source (did you know): Encyclopaedia Britannica, "telephone" https://www.britannica.com/technology/telephone
        didYouKnow: "Bell's work with sound and speech came from his family's work with deaf people. His mother and his wife were both deaf.",
        quiz: { q: "What travels along the telephone wire?", options: ["Tiny water drops", "An electric signal", "Pieces of paper"], answer: 1 },
    }),
    story({
        // Source (who and when): Encyclopaedia Britannica, "incandescent lamp" https://www.britannica.com/technology/incandescent-lamp, "Thomas Edison" https://www.britannica.com/biography/Thomas-Edison and "Joseph Swan" https://www.britannica.com/biography/Joseph-Wilson-Swan
        id: "light-bulb",
        title: "The Light Bulb",
        icon: "💡",
        hue: 55,
        year: 1879,
        from: 1802,
        to: 1882,
        whenLabel: "Many tries from 1802 CE. Long-lasting bulbs in 1879 CE",
        place: "England and the United States",
        region: "Many places",
        who: ["Humphry Davy (early electric light)", "Joseph Swan (England)", "Thomas Edison (long-lasting bulb)", "Lewis Latimer (better filament making)"],
        matchWho: "Thomas Edison (a long-lasting bulb, 1879)",
        problem: "At night, people used candles and oil lamps. They smoked, they could start fires, and they gave only a small light.",
        whoWhen: "Many inventors worked on electric light. Humphry Davy showed a glowing electric light in the early 1800s. Joseph Swan in England and Thomas Edison in the United States made bulbs that lasted in 1878 to 1879. Edison's bulb of 1879 lasted long enough to be useful.",
        // Source (what happened): Encyclopaedia Britannica, "Thomas Edison" https://www.britannica.com/biography/Thomas-Edison
        happened: "Edison's team tried hundreds of materials for the thin glowing thread. In October 1879 a bulb with a carbon thread kept glowing for more than 13 hours. Better threads soon made bulbs that lasted far longer.",
        // Source (how it works): Encyclopaedia Britannica, "incandescent lamp" https://www.britannica.com/technology/incandescent-lamp
        steps: [
            "Electricity flows along a wire into the bulb.",
            "The thin thread inside, the filament, is hard to squeeze through. It gets very hot.",
            "A very hot thread glows. That glow is the light!",
            "The glass bulb has hardly any air, so the filament does not burn up.",
        ],
        modelNote: "Simplified. Modern bulbs often use gas inside and a metal filament. Many new lights are LEDs.",
        // Source (did you know): Encyclopaedia Britannica, "Lewis Latimer" https://www.britannica.com/biography/Lewis-Latimer
        didYouKnow: "Lewis Latimer, an American inventor and draftsman, patented a better way to make carbon filaments in the early 1880s.",
        quiz: { q: "What glows inside an old-style bulb?", options: ["A cold liquid", "A small fish", "A hot thin thread"], answer: 2 },
    }),
    story({
        // Source (who and when): Encyclopaedia Britannica, "Mary Anderson" https://www.britannica.com/biography/Mary-Anderson-American-inventor
        id: "wiper",
        title: "The Windscreen Wiper",
        icon: "🌧️",
        hue: 190,
        year: 1903,
        from: 1902,
        to: 1903,
        whenLabel: "1903 CE (patent in November)",
        place: "Alabama, United States",
        region: "North America",
        who: ["Mary Anderson"],
        matchWho: "Mary Anderson",
        problem: "In rain and snow, the glass in front of the driver got covered with water. Drivers had to stop, or open the window to see.",
        whoWhen: "Mary Anderson, an American from Alabama, got a patent for a window-cleaning device in November 1903.",
        // Source (what happened): Encyclopaedia Britannica, "Mary Anderson" https://www.britannica.com/biography/Mary-Anderson-American-inventor
        happened: "Mary Anderson was on a trip to New York in winter. She saw a tram driver struggle to see through sleet. She drew a swinging arm with a rubber blade, moved by a handle inside the vehicle. Later inventors made wipers that move by themselves.",
        // Source (how it works): Encyclopaedia Britannica, "Mary Anderson" https://www.britannica.com/biography/Mary-Anderson-American-inventor
        steps: [
            "Rain on the glass blocks the driver's view.",
            "A rubber blade is pressed on the glass at the end of an arm.",
            "The arm swings around a pivot, like a lever.",
            "The blade pushes the water off. The view is clear!",
        ],
        // Source (did you know): Encyclopaedia Britannica, "Mary Anderson" https://www.britannica.com/biography/Mary-Anderson-American-inventor
        didYouKnow: "Mary Anderson's wiper was moved by a handle inside the car. Today most wipers use a small electric motor.",
        quiz: { q: "What is a windscreen wiper's blade made of?", options: ["Rubber", "Glass", "Wood"], answer: 0 },
    }),
    story({
        // Source (who and when): Encyclopaedia Britannica, "radio" https://www.britannica.com/technology/radio and "Guglielmo Marconi" https://www.britannica.com/biography/Guglielmo-Marconi
        id: "radio",
        title: "The Radio",
        icon: "📻",
        hue: 20,
        year: 1895,
        from: 1887,
        to: 1901,
        whenLabel: "Radio waves shown in 1887 CE. Marconi's first signals in 1895 CE",
        place: "Germany, India, Russia, Italy and more",
        region: "Many places",
        who: ["Heinrich Hertz (proved radio waves, Germany)", "Jagadish Chandra Bose (India)", "Alexander Popov (Russia)", "Guglielmo Marconi (Italy)"],
        problem: "Telegraph messages needed a wire from one place to the next. Ships out at sea could not send a message to the shore.",
        whoWhen: "Radio had many helpers. Heinrich Hertz, in Germany, made and detected radio waves in 1887. Jagadish Chandra Bose in India and Alexander Popov in Russia worked on wireless signals. Guglielmo Marconi, from Italy, turned it into a working wireless telegraph from 1895.",
        // Source (what happened): Encyclopaedia Britannica, "Guglielmo Marconi" https://www.britannica.com/biography/Guglielmo-Marconi
        happened: "Marconi sent a wireless signal farther and farther, first across a field and then across the sea. In December 1901 he and his team reported hearing a signal across the Atlantic Ocean, from England to Newfoundland.",
        // Source (how it works): Encyclopaedia Britannica, "radio" https://www.britannica.com/technology/radio
        steps: [
            "A microphone turns sound into a small electric signal.",
            "A transmitter sends the signal out on invisible radio waves.",
            "The waves spread through the air in all directions.",
            "A radio's antenna catches the waves. The dial picks one station, and a speaker turns the signal back into sound.",
        ],
        // Source (did you know): Encyclopaedia Britannica, "radio" https://www.britannica.com/technology/radio
        didYouKnow: "Radio waves are a kind of light that our eyes cannot see. Phones and Wi-Fi use them too.",
        quiz: { q: "What carries a radio station's sound through the air?", options: ["Rain", "Radio waves", "Smoke"], answer: 1 },
    }),
    story({
        // Source (who and when): Encyclopaedia Britannica, "Wright brothers" https://www.britannica.com/biography/Wright-brothers and Smithsonian National Air and Space Museum, "1903 Wright Flyer" https://airandspace.si.edu/collection-objects/1903-wright-flyer/nasm_A19610048000
        id: "aeroplane",
        title: "The Aeroplane",
        icon: "✈️",
        hue: 210,
        year: 1903,
        from: 1853,
        to: 1903,
        whenLabel: "17 December 1903 CE",
        place: "Kitty Hawk, North Carolina, United States",
        region: "North America",
        who: ["Wilbur and Orville Wright", "George Cayley and Otto Lilienthal (earlier glider pioneers)"],
        matchWho: "Wilbur and Orville Wright",
        problem: "People watched birds and dreamed of flying. Gliders could fly a little, but nobody could control a flying machine with an engine.",
        whoWhen: "Wilbur and Orville Wright, brothers who built bicycles in Ohio, flew the first powered, controlled aeroplane on 17 December 1903. Earlier glider makers, like George Cayley and Otto Lilienthal, taught them a lot.",
        // Source (what happened): Smithsonian National Air and Space Museum, "The Wright Brothers" https://airandspace.si.edu/explore/stories/wright-brothers
        happened: "On a windy beach at Kitty Hawk, Orville flew the Wright Flyer for 12 seconds and about 120 feet (37 metres). They made four flights that day. The longest, by Wilbur, lasted almost a minute.",
        // Source (how it works): NASA Glenn Research Center, "What is lift?" https://www.grc.nasa.gov/www/k-12/airplane/lift1.html
        steps: [
            "Four forces act on a plane: lift up, weight down, thrust forward, drag back.",
            "The wing is tilted a little and curved. Moving air meets the wing.",
            "The wing turns the air downward. So the air pushes the wing up. That push is lift.",
            "A faster plane turns more air, so it makes more lift. When lift is bigger than weight, the plane climbs.",
        ],
        modelNote: "Simplified. Air going over the top of the wing does not need to 'meet up' with the air below. That is a common myth.",
        // Source (did you know): Smithsonian National Air and Space Museum, "The Wright Brothers" https://airandspace.si.edu/explore/stories/wright-brothers
        didYouKnow: "The Wright brothers built their own small wind tunnel to test wing shapes before they built their plane.",
        quiz: { q: "What gives a plane lift?", options: ["Air inside the wing", "Sound from the engine", "The wing turns air downward"], answer: 2 },
    }),
    story({
        // Source (who and when): Encyclopaedia Britannica, "refrigerator" https://www.britannica.com/technology/refrigerator and "Jacob Perkins" https://www.britannica.com/biography/Jacob-Perkins
        id: "fridge",
        title: "The Fridge",
        icon: "🧊",
        hue: 185,
        year: 1834,
        from: 1748,
        to: 1913,
        whenLabel: "Perkins' patent in 1834 CE. Home fridges came in the early 1900s",
        place: "London, England",
        region: "Europe",
        who: ["William Cullen (showed cooling in 1748)", "Jacob Perkins (American inventor in London)", "Carl von Linde (improved machines)"],
        matchWho: "Jacob Perkins (first practical cooling machine)",
        problem: "Food went bad quickly. People used cellars or blocks of ice cut from frozen lakes, and the ice melted.",
        whoWhen: "Many people built the fridge step by step. In 1748 William Cullen showed in Scotland that evaporating liquid makes things cold. In 1834 Jacob Perkins, an American working in London, got a patent for a cooling machine that used a loop of liquid and gas.",
        // Source (what happened): Encyclopaedia Britannica, "refrigerator" https://www.britannica.com/technology/refrigerator
        happened: "Perkins' machine could make ice with a loop of ether that boiled and was squeezed again and again. It was the first practical machine of this kind. Later makers made it smaller and safer until it fit in a kitchen.",
        // Source (how it works): Encyclopaedia Britannica, "refrigerator" https://www.britannica.com/technology/refrigerator
        steps: [
            "A fridge does not make cold. It moves heat from the inside to the outside.",
            "A special liquid flows through pipes inside. It soaks up heat and turns into gas.",
            "A pump called a compressor squeezes the gas. It gets hot.",
            "Pipes at the back let the heat out into the room. The gas turns back to liquid and goes round again.",
        ],
        // Source (did you know): Encyclopaedia Britannica, "refrigerator" https://www.britannica.com/technology/refrigerator
        didYouKnow: "The warm pipes at the back of a fridge are giving out the heat that was inside it.",
        quiz: { q: "What does a fridge do with heat?", options: ["It moves heat out", "It makes heat from nothing", "It eats heat"], answer: 0 },
    }),
    story({
        // Source (who and when): Encyclopaedia Britannica, "Wilhelm Röntgen" https://www.britannica.com/biography/Wilhelm-Conrad-Rontgen
        id: "x-ray",
        title: "X-rays",
        icon: "🦴",
        hue: 230,
        year: 1895,
        from: 1895,
        to: 1896,
        whenLabel: "8 November 1895 CE",
        place: "Würzburg, Germany",
        region: "Europe",
        who: ["Wilhelm Röntgen"],
        matchWho: "Wilhelm Röntgen",
        problem: "Doctors could not see broken bones or things inside the body without cutting it open.",
        whoWhen: "Wilhelm Röntgen was a physicist in Germany. In 1895 he found a new kind of invisible ray. Since he did not know what it was, he called it X, for unknown.",
        // Source (what happened): Encyclopaedia Britannica, "Wilhelm Röntgen" https://www.britannica.com/biography/Wilhelm-Conrad-Rontgen
        happened: "Röntgen was testing a glass tube in a dark room. A screen nearby began to glow, even though it was covered. He found the rays passed through paper and wood. Then he made a picture of his wife's hand, and you could see her bones and her ring.",
        // Source (how it works): Encyclopaedia Britannica, "X-ray" https://www.britannica.com/science/X-ray
        steps: [
            "An X-ray machine sends out invisible rays.",
            "The rays pass easily through soft parts like skin. Bones stop more of them.",
            "A detector behind catches the rays that get through.",
            "Bones leave a shadow on the picture. The doctor can see inside without cutting.",
        ],
        // Source (did you know): Encyclopaedia Britannica, "Marie Curie" https://www.britannica.com/biography/Marie-Curie
        didYouKnow: "In World War I, Marie Curie helped make X-ray vans for the army. People called them little Curies.",
        quiz: { q: "Why do bones show up in an X-ray picture?", options: ["Bones glow in the dark", "Bones stop more rays", "Bones are blue"], answer: 1 },
    }),
];
