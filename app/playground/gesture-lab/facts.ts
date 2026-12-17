// What hand gestures mean around the world. Facts only, kept short and careful: a gesture can mean different things
// in different places, and the same shape can be friendly in one country and rude in another.
// Each entry has a "// source:" comment on the line above it. The test checks that.
import type { PoseName } from "./hand-model";

export type Region = { where: string; meaning: string; rude?: boolean };
export type Fact = {
    id: string;
    name: string;
    pose: PoseName;
    /** which side of the hand the person looking at it sees */
    facing: "palm" | "back";
    regions: Region[];
    note: string;
};

export const FACTS: Fact[] = [
    // source: Wikipedia "Thumb signal" (Iran "bilakh", Tibet, number one in Germany, France, Hungary); Morris et al., Gestures: Their Origins and Distribution (1979)
    {
        id: "thumbs-up",
        name: "Thumbs up",
        pose: "thumbsUp",
        facing: "palm",
        regions: [
            { where: "English-speaking countries and much of the world", meaning: "Good, yes, well done" },
            { where: "Germany, France and Hungary", meaning: "The number one, when counting" },
            { where: "Iran", meaning: "A strong insult", rude: true },
            { where: "Tibet", meaning: "A traditional way to beg for mercy" },
        ],
        note: "Scuba divers use a thumb up to mean \"let's go up\". They use the OK sign for \"I am fine\".",
    },
    // source: Wikipedia "OK (gesture)" (Japan coin, France and Tunisia zero, obscene in some cultures); Wikipedia "Finger-counting" (OK or zero in France and Tunisia)
    {
        id: "ok-sign",
        name: "OK sign",
        pose: "ok",
        facing: "palm",
        regions: [
            { where: "Most English-speaking countries", meaning: "Okay, all is good" },
            { where: "Japan", meaning: "Money (the circle is a coin)" },
            { where: "France and Tunisia", meaning: "Zero, or worthless" },
            { where: "Brazil and some other countries", meaning: "Rude", rude: true },
            { where: "Underwater", meaning: "Scuba divers' sign for \"I am OK\"" },
        ],
        note: "A gesture that is friendly at home can be rude abroad. The OK sign is a classic example.",
    },
    // source: Wikipedia "V sign" (palm outward = victory, then peace; palm inward is insulting in Great Britain, Ireland, Australia, New Zealand and South Africa)
    {
        id: "v-palm-out",
        name: "V sign, palm out",
        pose: "peace",
        facing: "palm",
        regions: [
            { where: "Almost everywhere", meaning: "Victory, or peace" },
            { where: "Japan", meaning: "A common pose for photos (\"peace\")" },
        ],
        note: "Winston Churchill made it famous in World War II. In the 1960s it became the peace sign.",
    },
    // source: Wikipedia "V sign" (palm inward is an insulting gesture in Great Britain, Ireland, Australia, New Zealand and South Africa)
    {
        id: "v-palm-in",
        name: "V sign, palm in",
        pose: "peace",
        facing: "back",
        regions: [
            { where: "Britain, Ireland, Australia, New Zealand and South Africa", meaning: "Rude", rude: true },
            { where: "Many other places", meaning: "Usually read as the number two or as peace" },
        ],
        note: "Only the way the hand faces changes. Travellers have given it by accident when ordering two drinks.",
    },
    // source: Wikipedia "Moutza" and "Fig sign" (the moutza is the Greek open-palm insult); common knowledge: waving hello and goodbye with an open hand
    {
        id: "open-palm",
        name: "Open hand",
        pose: "open",
        facing: "palm",
        regions: [
            { where: "Most of the world", meaning: "A wave: hello, goodbye, or \"stop\"" },
            { where: "Greece", meaning: "Pushed towards someone's face it is the \"moutza\", a strong insult", rude: true },
        ],
        note: "A gentle wave is safe. Do not push an open palm towards a face.",
    },
    // source: Morris et al., Gestures (1979) on beckoning styles; Wikipedia "Beckoning" was not reachable when this was written, so this entry is stated with care (palm-up finger beckoning vs palm-down scooping)
    {
        id: "beckon",
        name: "Beckoning (come here)",
        pose: "beckon",
        facing: "palm",
        regions: [
            { where: "North America and much of Europe", meaning: "Come here (palm up, finger curls towards you)" },
            { where: "Japan, China and many parts of Asia", meaning: "Come here is shown palm down, with fingers waving towards the body" },
            { where: "Parts of Asia, for example the Philippines", meaning: "Beckoning a person with one finger is rude. It is how people call animals.", rude: true },
        ],
        note: "When in doubt, use a spoken invitation and a smile.",
    },
    // source: Morris et al., Gestures (1979) on pointing; common travel guidance that pointing a finger at a person is impolite in parts of Asia (an open hand is politer)
    {
        id: "pointing",
        name: "Pointing with a finger",
        pose: "one",
        facing: "palm",
        regions: [
            { where: "Much of Europe and the Americas", meaning: "Look there, or that one" },
            { where: "Parts of Asia and Africa", meaning: "Pointing a finger straight at a person can be rude. An open hand is politer.", rude: true },
        ],
        note: "Pointing at things is usually fine. Pointing at people is where care is needed.",
    },
    // source: Wikipedia "Fig sign" (good luck charm in Portugal and Brazil; rude in Turkey and several other countries; a children's "I've got your nose" game in many countries)
    {
        id: "fig",
        name: "The fig (thumb between two fingers)",
        pose: "fig",
        facing: "palm",
        regions: [
            { where: "Portugal and Brazil", meaning: "Good luck, and a charm against the evil eye" },
            { where: "Turkey, Russia and several other countries", meaning: "Rude, or a rude \"no\"", rude: true },
            { where: "The UK, the US and many more", meaning: "A children's game: \"I've got your nose\"" },
        ],
        note: "The same hand shape is a lucky charm in one place and an insult in another.",
    },
    // source: Wikipedia "Crossed fingers" (luck; considered rude in Vietnam; a sign of lying in German-speaking countries, where people press thumbs for luck)
    {
        id: "crossed",
        name: "Crossed fingers",
        pose: "crossed",
        facing: "palm",
        regions: [
            { where: "English-speaking countries", meaning: "Good luck, \"fingers crossed\"" },
            { where: "Vietnam", meaning: "Rude, especially towards another person", rude: true },
            { where: "German-speaking countries", meaning: "A sign of lying. Pressing your thumbs wishes luck." },
        ],
        note: "Children in many places cross their fingers behind the back when they tell a small fib.",
    },
    // source: Wikipedia "Wai (greeting)" (palms pressed together with a slight bow; the higher the hands and the lower the bow, the more respect; origin in the Indian Anjali Mudra, as in namaste)
    {
        id: "wai",
        name: "Namaste and the wai",
        pose: "open",
        facing: "palm",
        regions: [
            { where: "India and Nepal", meaning: "Namaste: a greeting and a farewell, with palms together" },
            { where: "Thailand", meaning: "The wai: the higher the hands and the lower the bow, the more respect" },
            { where: "Cambodia, Laos and Myanmar", meaning: "Similar palms-together greetings" },
        ],
        note: "A wai should be returned when it is offered. Visitors should not start one with someone younger.",
    },
    // source: Wikipedia "Sign of the horns" (rock concerts and luck charms; offensive "cuckold" meaning in Italy, Spain, Portugal, Greece, Colombia, Mexico when pointed at someone)
    {
        id: "horns",
        name: "The horns (index and little finger)",
        pose: "rock",
        facing: "palm",
        regions: [
            { where: "Rock and metal concerts, many sports fans", meaning: "Rock on, or team spirit" },
            { where: "Italy and the Mediterranean", meaning: "Down or level, a charm against bad luck" },
            { where: "Italy, Spain, Portugal, Greece, Colombia, Mexico", meaning: "Pointed up or at a person it can be an insult", rude: true },
        ],
        note: "The direction and the target decide the meaning.",
    },
    // source: Wikipedia "Shaka sign" (a Hawaiian friendly greeting, thumb and little finger out); the same shape means "call me" with a hand held to the ear in North America
    {
        id: "shaka",
        name: "Shaka (thumb and little finger)",
        pose: "call",
        facing: "palm",
        regions: [
            { where: "Hawaii and surf culture", meaning: "Friendly: hang loose, thanks, hello" },
            { where: "North America", meaning: "\"Call me\", held to the ear" },
            { where: "China", meaning: "The number six" },
        ],
        note: "The shaka is also how Chinese one-hand counting shows six.",
    },
    // source: Italian gesture guides, for example Wikipedia "Italian gestures" (fingertips pinched together, hand moved up and down = "what do you want?" or "what are you saying?")
    {
        id: "purse",
        name: "Pinched fingers (the hand purse)",
        pose: "purse",
        facing: "palm",
        regions: [
            { where: "Italy", meaning: "\"What do you want?\" or \"What are you saying?\", with the hand moving up and down" },
            { where: "Other countries", meaning: "No fixed meaning, often read as \"a little\" or \"wait\"" },
        ],
        note: "Italians often talk with their hands. Many gestures have a name.",
    },
    // source: Wikipedia "Finger-counting" (German and French systems start with the thumb; the American system starts with the index finger; in the UK both are acceptable); Pika, Nicoladis and Marentette (2009), "How to order a beer"
    {
        id: "count-two",
        name: "Two on your fingers: thumb first or index first",
        pose: "thumbTwo",
        facing: "palm",
        regions: [
            { where: "Germany and France", meaning: "Counting starts with the thumb, so thumb and index finger make two" },
            { where: "The US and the Americas", meaning: "Counting starts with the index finger, so index and middle finger make two" },
            { where: "The UK", meaning: "Both ways are used" },
        ],
        note: "People have been served the wrong number of drinks because of this.",
    },
    // source: Wikipedia "Chinese number gestures" (six: thumb and little finger; eight: thumb and index in an L in northern China; nine: hooked index finger; ten: a fist, or crossed index fingers; systems vary by region)
    {
        id: "count-china",
        name: "Chinese one-hand counting, 6 to 10",
        pose: "call",
        facing: "palm",
        regions: [
            { where: "China (six)", meaning: "Thumb and little finger out" },
            { where: "Northern China (eight)", meaning: "Thumb and index finger in an L, the other fingers closed" },
            { where: "Mainland China (nine)", meaning: "The index finger hooked" },
            { where: "China (ten)", meaning: "A closed fist, or two index fingers crossed" },
        ],
        note: "From seven to ten the signs differ by region. The numbers one to five are shown with the matching fingers.",
    },
    // source: Wikipedia "Finger-counting" (in Japan, counting for oneself starts with an open palm and folds the thumb first; to show a number to others the hand is used like an English speaker, index finger first)
    {
        id: "count-japan",
        name: "Japanese folding count",
        pose: "open",
        facing: "palm",
        regions: [
            { where: "Japan (counting to yourself)", meaning: "Start with an open hand and fold the thumb for 1, the index finger for 2, and so on" },
            { where: "Japan (showing a number to others)", meaning: "Index finger up is 1, like English speakers" },
        ],
        note: "So a fist means five when you count this way.",
    },
];

export const factById = (id: string): Fact | undefined => FACTS.find((f) => f.id === id);
