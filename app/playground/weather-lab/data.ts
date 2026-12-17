// Weather Lab: worlds, levels and facts.
//
// Checked against:
//   Water cycle (evaporation, condensation, precipitation, collection, states of matter):
//     https://science.nasa.gov/kids/earth/what-is-the-water-cycle   (NASA Science, "What is the water cycle?")
//   Clouds (stratus, cumulus, cirrus, nimbus, low/medium/high, why rising air cools):
//     https://weather.metoffice.gov.uk/learn-about/weather/types-of-weather/clouds   (UK Met Office)
//   Rainbows (sun behind you, water in front, red to violet order):
//     https://weather.metoffice.gov.uk/learn-about/weather/optical-effects/rainbows   (UK Met Office)
//   Beaufort wind scale (what you see on land at each force):
//     https://www.weather.gov/mfl/beaufort   (US National Weather Service, Miami)
//   Thunder and distance (sound takes about 5 seconds per mile, so about 3 seconds per kilometre):
//     https://www.weather.gov/safety/lightning-science-thunder   (US National Weather Service)
//   Lightning safety (go indoors when you hear thunder):
//     https://www.weather.gov/safety/lightning   (US National Weather Service)
//   Hurricane, typhoon, cyclone are the same kind of storm; 74 mph winds; the eye:
//     https://oceanservice.noaa.gov/facts/cyclone.html   (NOAA National Ocean Service)
// Also used, from standard physics and weather references (not fetched here): water freezes and boils at 0 and 100 °C
// at sea level, F = C x 9/5 + 32, the air cools about 6.5 °C per 1000 m in the standard atmosphere,
// the speed of sound in air is about 343 m/s, the main rainbow is a circle of 42 degrees around the point opposite the Sun.
import { RAINBOW_COLOURS, airTempAt, cToF, lightningKm, thunderDelaySeconds, type CloudId, type Level, type OrderItem, type Question } from "./weather";

export const WORLDS = [
    { icon: "💧", title: "The water cycle", blurb: "Follow a drop of water from the sea to the sky and back again." },
    { icon: "🌈", title: "Clouds and rainbows", blurb: "Spot the clouds. Then make a rainbow." },
    { icon: "🌡️", title: "Temperature", blurb: "Read thermometers, turn °C into °F and climb a mountain." },
    { icon: "🌬️", title: "Wind", blurb: "Warm air rises. Cool air rushes in. Make the wind blow." },
    { icon: "⛈️", title: "Storms and safety", blurb: "Count the seconds to find the storm. Stay safe." },
    { icon: "🗺️", title: "Be a forecaster", blurb: "Read the weather map. Tell everyone about tomorrow." },
];

export const CLOUD_NAMES: Record<CloudId, string> = { cumulus: "Cumulus", stratus: "Stratus", cirrus: "Cirrus", cumulonimbus: "Cumulonimbus" };
export const CLOUD_FACTS: Record<CloudId, string> = {
    cumulus: "Fluffy and heaped up, like cauliflower. Usually fair weather.",
    stratus: "A flat grey layer, like a blanket. Can bring drizzle.",
    cirrus: "High up, thin and wispy. Made of ice crystals.",
    cumulonimbus: "A tall, dark storm cloud. Brings heavy rain, thunder and lightning.",
};

const colourItems: OrderItem[] = RAINBOW_COLOURS.map((c) => ({ id: c, label: c[0].toUpperCase() + c.slice(1), icon: "", note: "" }));

const stageItems: OrderItem[] = [
    { id: "evaporation", label: "Evaporation", icon: "☀️", note: "The sun heats the sea. Water turns into invisible vapour and rises." },
    { id: "condensation", label: "Condensation", icon: "☁️", note: "High up the air is cool. The vapour turns back into tiny drops. They make clouds." },
    { id: "precipitation", label: "Precipitation", icon: "🌧️", note: "The cloud gets heavy. Rain or snow falls." },
    { id: "collection", label: "Collection", icon: "🌊", note: "Water runs into rivers and flows back to the sea." },
];
const placeItems: OrderItem[] = [
    { id: "desert", label: "A desert at noon", icon: "🏜️", note: "about 45 °C" },
    { id: "beach", label: "A sunny beach", icon: "🏖️", note: "about 30 °C" },
    { id: "fridge", label: "Inside a fridge", icon: "🧊", note: "about 4 °C" },
    { id: "freezer", label: "Inside a freezer", icon: "🥶", note: "about -18 °C" },
];

const cloudQ = (id: CloudId, options: [string, string, string]): Question => ({
    text: "Which cloud is this?",
    options,
    answer: options.indexOf(CLOUD_NAMES[id]) as 0 | 1 | 2,
    scene: `cloud:${id}`,
    why: `${CLOUD_NAMES[id]}: ${CLOUD_FACTS[id]}`,
});

const fl = (s: number) => lightningKm(s);

export const LEVELS: Level[] = [
    // ---------- 0. the water cycle ----------
    {
        id: "wc-sun", world: 0, title: "Warm the sea", kind: "cycle", goal: "evap", start: { sun: 20, cool: 50 },
        story: "The sea is cold and quiet. Make the sun strong. Drag the sun up, or use the slider.",
        hint: "Push the sun strength past 60. Watch the vapour rise.",
        tip: "Sunlight heats the sea. Water evaporates: it turns into invisible vapour and rises.",
    },
    {
        id: "wc-cloud", world: 0, title: "Make a cloud", kind: "cycle", goal: "cloud", start: { sun: 70, cool: 10 },
        story: "Lots of vapour is rising, but the sky is empty. Where is the cloud? High up the air is cooler. Cool it down.",
        hint: "Raise the cool slider until a cloud appears.",
        tip: "Rising air cools. Cool air cannot hold as much vapour. The vapour condenses into tiny drops. That is a cloud.",
    },
    {
        id: "wc-rain", world: 0, title: "Let it rain", kind: "cycle", goal: "rain", start: { sun: 50, cool: 30 },
        story: "There is a small cloud. It is too light to fall. Give it more water and more cold air until it gets heavy.",
        hint: "More sun and more cool make a bigger, heavier cloud. Rain starts when the cloud is dark.",
        tip: "When a cloud is full of water drops, they join up and fall as rain or snow. This is precipitation.",
    },
    {
        id: "wc-river", world: 0, title: "Fill the river", kind: "cycle", goal: "river", start: { sun: 70, cool: 60 },
        story: "A little rain is falling, but the river is nearly dry. Make a big storm cloud so the river flows back to the sea.",
        hint: "Push both sliders high. A strong river needs lots of rain.",
        tip: "Rain runs down hills into streams and rivers. They carry the water back to the sea. This is collection.",
    },
    {
        id: "wc-order", world: 0, title: "Put the stages in order", kind: "order",
        prompt: "Where does a drop of water go first? Put the four stages in order. Use the arrows.",
        items: stageItems, start: ["precipitation", "evaporation", "collection", "condensation"],
        story: "A drop of water travels all around the world. Can you put its journey in the right order?",
        hint: "It all starts with the sun heating the sea.",
        tip: "Evaporation, condensation, precipitation, collection. Then it starts again. That is why it is called a cycle.",
    },
    {
        id: "wc-melt", world: 0, title: "Where does ice melt?", kind: "dial", scene: "states",
        prompt: "Move the temperature to the exact point where ice starts to melt.",
        label: "Temperature", unit: "°C", min: -30, max: 130, step: 1, start: -15, lo: 0, hi: 0,
        story: "Water has three forms: ice, liquid water and steam. The temperature decides which one you get.",
        hint: "Ice melts at 0 degrees Celsius.",
        tip: "At sea level, ice melts at 0 °C. Below that, water is a solid. Above it, water is a liquid.",
    },
    {
        id: "wc-boil", world: 0, title: "Where does water boil?", kind: "dial", scene: "states",
        prompt: "Move the temperature to the exact point where water boils.",
        label: "Temperature", unit: "°C", min: -30, max: 130, step: 1, start: 20, lo: 100, hi: 100,
        story: "Heat the water in the pot. At one special temperature it starts to bubble hard and turn into steam.",
        hint: "Water boils at 100 degrees Celsius.",
        tip: "At sea level, water boils at 100 °C. Above that you have steam, which is water vapour. You cannot see it.",
    },

    // ---------- 1. clouds and rainbows ----------
    {
        id: "cl-spot", world: 1, title: "Cloud spotter", kind: "quiz",
        story: "A cloud spotter looks up and names the clouds. Look at each picture. Which cloud is it?",
        hint: "Fluffy is cumulus. Flat and grey is stratus. High and wispy is cirrus. Tall and dark is cumulonimbus.",
        tip: "Cumulus is fluffy, stratus is flat, cirrus is high and wispy, cumulonimbus is a tall storm cloud.",
        questions: [
            cloudQ("cumulus", ["Cumulus", "Stratus", "Cirrus"]),
            cloudQ("stratus", ["Cirrus", "Stratus", "Cumulonimbus"]),
            cloudQ("cirrus", ["Cumulus", "Cirrus", "Cumulonimbus"]),
            cloudQ("cumulonimbus", ["Stratus", "Cumulus", "Cumulonimbus"]),
        ],
    },
    {
        id: "cl-weather", world: 1, title: "What do clouds tell us?", kind: "quiz",
        story: "Clouds are weather clues. Match each clue to the right cloud.",
        hint: "Cumulus means fair. Stratus is a blanket. Cirrus is high. Cumulonimbus is a storm.",
        tip: "Names help. Cumulo means heaped. Strato means layered. Cirro means high and wispy. Nimbus means rain-bearing.",
        questions: [
            { text: "Which cloud brings thunder and lightning?", options: ["Cirrus", "Cumulonimbus", "Cumulus"], answer: 1, why: "Cumulonimbus clouds are tall storm clouds." },
            { text: "Which fluffy cloud goes with fair weather?", options: ["Cumulus", "Stratus", "Cumulonimbus"], answer: 0, why: "Small white cumulus clouds usually mean a nice day." },
            { text: "Which cloud is a flat grey blanket?", options: ["Cirrus", "Cumulus", "Stratus"], answer: 2, why: "Stratus is a flat, smooth layer. It can bring drizzle." },
            { text: "Which cloud is high up and made of ice crystals?", options: ["Cirrus", "Stratus", "Cumulus"], answer: 0, why: "Cirrus clouds float very high, where it is freezing." },
        ],
    },
    {
        id: "rb-make", world: 1, title: "Make a rainbow", kind: "rainbow", start: { sunSide: "front", rainSide: "behind", height: 30 },
        story: "You are standing in a field. Rain is falling and the sun is out. But there is no rainbow. Move the sun and the rain.",
        hint: "Put the sun behind you and the rain in front of you. Keep the sun low in the sky.",
        tip: "A rainbow needs the sun behind you, rain in front, and a low sun. Raindrops bend the light and split it into colours.",
    },
    {
        id: "rb-order", world: 1, title: "Rainbow colours", kind: "order",
        prompt: "Put the colours in rainbow order. Start with the outside edge. Use the arrows.",
        items: colourItems, start: ["blue", "red", "violet", "yellow", "orange", "indigo", "green"],
        story: "Sunlight looks white, but it is made of many colours. The raindrops spread them out in a fixed order.",
        hint: "Red is on the outside. Violet is on the inside.",
        tip: "Red, orange, yellow, green, blue, indigo, violet. Red light bends least. Violet light bends most.",
    },

    // ---------- 2. temperature ----------
    {
        id: "t-read", world: 2, title: "Read the thermometer", kind: "dial", scene: "thermo", scales: "c", shown: 23,
        prompt: "What does the thermometer say? Set the slider to the same number.",
        label: "Reading", unit: "°C", min: -20, max: 50, step: 1, start: 10, lo: 23, hi: 23,
        story: "A thermometer has a thin tube with red liquid. When it gets warm, the liquid expands and climbs higher.",
        hint: "Look at where the top of the red liquid is. Read the number next to it.",
        tip: "The top of the liquid shows the temperature. Celsius (°C) is used in most of the world.",
    },
    {
        id: "t-set", world: 2, title: "A hot beach day", kind: "dial", scene: "thermo", scales: "c",
        prompt: "Drag the red liquid up to 30 °C. You can also use the slider.",
        label: "Temperature", unit: "°C", min: -20, max: 50, step: 1, start: 5, lo: 30, hi: 30,
        story: "It is a lovely day at the beach. The forecast says it will be 30 degrees. Show it on the thermometer.",
        hint: "Find the line marked 30 and bring the liquid up to it.",
        tip: "30 °C is a hot summer day. Water freezes at 0 °C and boils at 100 °C.",
    },
    {
        id: "t-c2f", world: 2, title: "Celsius to Fahrenheit", kind: "dial", scene: "thermo", scales: "c", shown: 20,
        prompt: "It is 20 °C. What is that in °F? Use F = C × 9/5 + 32.",
        label: "Fahrenheit", unit: "°F", min: 0, max: 120, step: 1, start: 32, lo: cToF(20), hi: cToF(20),
        story: "Some countries, like the USA, use Fahrenheit. Your pen pal says it is 20 °C where you live. What is that for her?",
        hint: "20 × 9 = 180. Divide by 5 to get 36. Add 32.",
        tip: "Multiply by 9, divide by 5, add 32. So 20 °C is 68 °F. Also 0 °C is 32 °F and 100 °C is 212 °F.",
    },
    {
        id: "t-f2c", world: 2, title: "Fahrenheit to Celsius", kind: "dial", scene: "thermo", scales: "f", shown: 30,
        prompt: "The thermometer shows 86 °F. What is that in °C? Use C = (F − 32) × 5/9.",
        label: "Celsius", unit: "°C", min: -20, max: 50, step: 1, start: 0, lo: 30, hi: 30,
        story: "A holiday guide from America says it will be 86 degrees. Is that hot? Change it to Celsius to find out.",
        hint: "86 − 32 = 54. Then 54 × 5 = 270. Divide by 9.",
        tip: "Take away 32, multiply by 5, divide by 9. 86 °F is 30 °C. That is a hot day.",
    },
    {
        id: "t-places", world: 2, title: "Hot and cold places", kind: "order",
        prompt: "Put these places from the hottest to the coldest. Use the arrows.",
        items: placeItems, start: ["fridge", "desert", "freezer", "beach"],
        story: "Some places are very hot. Others are very cold. Can you sort them?",
        hint: "Think about which places feel hot and which feel icy.",
        tip: "A desert can reach 45 °C at noon. A freezer is about -18 °C. A fridge is just above freezing.",
    },
    {
        id: "t-mountain", world: 2, title: "Why is it cold up high?", kind: "dial", scene: "mountain", seaLevelC: 20, metres: 2000,
        prompt: "It is 20 °C at the bottom. The air gets 6.5 °C colder for every 1000 m up. How warm is it at the top, 2000 m up?",
        label: "Temperature at the top", unit: "°C", min: -10, max: 25, step: 1, start: 20, lo: airTempAt(20, 2000), hi: airTempAt(20, 2000),
        story: "You are climbing a mountain in a T-shirt. The air gets thinner and spreads out as you go up, so it cools down. Pack a coat!",
        hint: "2000 m is two lots of 1000 m. Two times 6.5 is 13. Take 13 away from 20.",
        tip: "Air cools about 6.5 °C for every 1000 m. That is why mountain tops are cold, even near the hot sun.",
    },

    // ---------- 3. wind ----------
    {
        id: "w-breeze", world: 3, title: "Why does the wind blow?", kind: "quiz",
        story: "It is a sunny day at the seaside. The land heats up faster than the sea. Look at the arrows.",
        hint: "Warm air is light. It rises. Cooler air rushes in to fill the gap.",
        tip: "Wind is air moving from high pressure to low pressure. Warm air rises, and cool air flows in. By day, a sea breeze blows onto the land.",
        questions: [
            { text: "The land is warm. What does the warm air do?", options: ["It sinks", "It rises", "It stops"], answer: 1, scene: "seabreeze", why: "Warm air is lighter, so it rises." },
            { text: "Where does the cooler air come from to take its place?", options: ["From the sea", "From the ground", "From space"], answer: 0, scene: "seabreeze", why: "The sea stays cooler. Its air flows in over the land." },
            { text: "Air moves from high pressure to...", options: ["Higher pressure", "Low pressure", "No pressure"], answer: 1, scene: "seabreeze", why: "Air flows from high pressure to low pressure. That flow is wind." },
        ],
    },
    {
        id: "w-sock", world: 3, title: "Windsock", kind: "dial", scene: "sock",
        prompt: "Make the windsock fly straight out, but keep it a breeze (under 39 km/h).",
        label: "Wind speed", unit: "km/h", min: 0, max: 80, step: 1, start: 4, lo: 28, hi: 38,
        story: "At the airport, a windsock shows how strong the wind is. It hangs down in no wind. It flies out when the wind is strong.",
        hint: "Push the wind up until the sock points straight out.",
        tip: "A windsock points the way the wind is blowing. It is fully out at about 28 km/h.",
    },
    {
        id: "w-scale", world: 3, title: "How windy is it?", kind: "quiz",
        story: "Sailors made a wind scale from what they could see. You can use things you see too. Which wind is it?",
        hint: "Calm is smoke going straight up. A breeze moves leaves. A strong wind waves big branches. A gale snaps twigs.",
        tip: "Calm, breeze, strong wind, gale. The real Beaufort scale has 13 steps, from 0 to 12.",
        questions: [
            { text: "Smoke goes straight up. Nothing moves.", options: ["Calm", "Breeze", "Gale"], answer: 0, scene: "wind:trees:2", why: "Calm: less than 6 km/h." },
            { text: "Leaves rustle and small twigs move.", options: ["Strong wind", "Calm", "Breeze"], answer: 2, scene: "wind:trees:20", why: "A breeze: 6 to 38 km/h." },
            { text: "Big branches wave and umbrellas are hard to hold.", options: ["Strong wind", "Breeze", "Gale"], answer: 0, scene: "wind:trees:50", why: "A strong wind: 39 to 61 km/h." },
            { text: "Twigs snap off trees. It is hard to walk.", options: ["Breeze", "Gale", "Calm"], answer: 1, scene: "wind:trees:70", why: "A gale: 62 km/h or more." },
        ],
    },
    {
        id: "w-trees", world: 3, title: "Bend the trees", kind: "dial", scene: "trees",
        prompt: "Make a strong wind. The big branches should wave and the trees should sway a lot. Not a gale!",
        label: "Wind speed", unit: "km/h", min: 0, max: 100, step: 1, start: 5, lo: 39, hi: 61,
        story: "You are the wind. Blow gently, then harder. Watch the trees, the smoke and the leaves.",
        hint: "A strong wind is between 39 and 61 km/h.",
        tip: "A strong wind is 39 to 61 km/h. A gale is 62 km/h or more. Stay away from trees in a gale.",
    },
    {
        id: "w-pinwheel", world: 3, title: "Spin the pinwheel", kind: "dial", scene: "pinwheel",
        prompt: "Make the pinwheel spin 2 to 3 times each second.",
        label: "Wind speed", unit: "km/h", min: 0, max: 100, step: 1, start: 10, lo: 40, hi: 60,
        story: "A pinwheel catches the wind with its paper sails. More wind means a faster spin.",
        hint: "Try a wind between 40 and 60 km/h.",
        tip: "A wind turbine works like a giant pinwheel. The wind turns it and makes electricity.",
    },

    // ---------- 4. storms and safety ----------
    {
        id: "s-count", world: 4, title: "How far is the storm?", kind: "dial", scene: "flash", seconds: 6,
        prompt: "Press the flash button, then watch the counter. How many kilometres away is the lightning? Sound takes about 3 seconds per km.",
        label: "Distance", unit: "km", min: 0, max: 10, step: 0.5, start: 0.5, lo: fl(6) - 0.35, hi: fl(6) + 0.35,
        story: "Light is super fast. Sound is slower. So you see lightning first and hear thunder later. The gap tells you how far away it is.",
        hint: "The thunder comes after 6 seconds. Divide the seconds by 3.",
        tip: "Count the seconds from flash to bang. Divide by 3 to get kilometres. 6 seconds means about 2 km.",
    },
    {
        id: "s-back", world: 4, title: "Predict the thunder", kind: "dial", scene: "flashback", km: 3,
        prompt: "The lightning is 3 km away. How many seconds until you hear the thunder? Set your guess, then press the button.",
        label: "Seconds", unit: "s", min: 0, max: 30, step: 1, start: 1, lo: thunderDelaySeconds(3) - 1, hi: thunderDelaySeconds(3) + 1,
        story: "Now do it the other way round. A storm is 3 km away. When will the rumble reach you?",
        hint: "3 seconds for every kilometre. 3 km is...",
        tip: "Sound travels about 343 metres each second. That is a little under 1 km in 3 seconds.",
    },
    {
        id: "s-safety", world: 4, title: "Thunderstorm safety", kind: "quiz",
        story: "You are outside and you hear thunder. What should you do? The rule is: when thunder roars, go indoors.",
        hint: "A building or a car with a roof keeps you safe. Open fields and tall trees do not.",
        tip: "If you can hear thunder, lightning can reach you. Go indoors. Wait 30 minutes after the last thunder.",
        questions: [
            { text: "You hear thunder at the park. Where do you go?", options: ["Under a big tree", "Into a building", "To the open field"], answer: 1, why: "A building keeps you safe. Trees and open fields do not." },
            { text: "The storm is moving away. When is it safe to go out?", options: ["Right away", "After 30 minutes without thunder", "After one minute"], answer: 1, why: "Lightning can still reach you. Wait 30 minutes after the last thunder." },
            { text: "Inside, what should you stay away from during a storm?", options: ["Windows and plumbing", "Your bed", "A sofa"], answer: 0, why: "Stay away from windows. Do not use baths or showers during a storm." },
        ],
    },
    {
        id: "s-hurricane", world: 4, title: "Hurricanes and typhoons", kind: "quiz",
        story: "The biggest storms grow over warm ocean water. They spin around a calm middle.",
        hint: "The name only depends on where the storm is. The storm is the same.",
        tip: "Hurricane, typhoon and tropical cyclone are the same kind of storm. The name depends on the ocean. Winds reach 74 mph (119 km/h) or more.",
        questions: [
            { text: "What is a typhoon?", options: ["A kind of tornado", "A hurricane in the Northwest Pacific", "A thunderstorm"], answer: 1, why: "Typhoon is the name for a hurricane in the Northwest Pacific." },
            { text: "What is the calm middle of the storm called?", options: ["The eye", "The nose", "The core clock"], answer: 0, why: "The eye is mostly cloud-free and calm. It is surrounded by the eyewall." },
            { text: "Where do hurricanes grow?", options: ["Over cold land", "Over warm ocean water", "Over snow"], answer: 1, why: "Warm, moist air over the sea feeds them." },
        ],
    },

    // ---------- 5. be a forecaster ----------
    {
        id: "f-symbols", world: 5, title: "Read the map", kind: "quiz",
        story: "A weather map is full of little symbols. Learn them, and you can read the sky from your sofa.",
        hint: "L is low pressure. H is high pressure.",
        tip: "L: low pressure, often cloudy and wet. H: high pressure, often dry and clear.",
        questions: [
            { text: "What does an L on the map mean?", options: ["Low pressure: cloudy and wet", "Lots of sun", "Land"], answer: 0, scene: "map", why: "Air rises in a low. That makes clouds and rain." },
            { text: "What does an H on the map mean?", options: ["Hot", "High pressure: dry and clear", "Hail"], answer: 1, scene: "map", why: "Air sinks in a high. Clouds melt away and the sky clears." },
            { text: "Which symbol means a thunderstorm?", options: ["☀️", "❄️", "⛈️"], answer: 2, scene: "map", why: "⛈️ is a storm with lightning." },
        ],
    },
    {
        id: "f-rain", world: 5, title: "Will it rain tomorrow?", kind: "forecast", clues: { pressure: "falling", clouds: "thick", strongWind: false, tempC: 14 },
        story: "You are the weather forecaster. Read the clues on the map. What will tomorrow be like?",
        hint: "The pressure is falling and thick clouds are coming.",
        tip: "Falling pressure and thick clouds coming mean rain is likely.",
    },
    {
        id: "f-sun", world: 5, title: "Clear skies ahead", kind: "forecast", clues: { pressure: "rising", clouds: "none", strongWind: false, tempC: 22 },
        story: "A new day, a new map. Read the clues again.",
        hint: "Rising pressure and no clouds coming.",
        tip: "Rising pressure and clear skies mean a dry, sunny day.",
    },
    {
        id: "f-snow", world: 5, title: "A cold front", kind: "forecast", clues: { pressure: "falling", clouds: "thick", strongWind: false, tempC: -3 },
        story: "It is freezing outside. The pressure is falling and thick clouds are coming.",
        hint: "Rain clouds in freezing air do not give rain.",
        tip: "When the air is at or below 0 °C, the water in the cloud falls as snow.",
    },
    {
        id: "f-hot", world: 5, title: "Dress for a hot day", kind: "dress", today: { tempC: 33, sunny: true, rain: false },
        story: "Tomorrow is 33 °C and sunny. Pick the right things for the character to wear.",
        hint: "Light clothes, and protect your head and your eyes from the sun.",
        tip: "On a hot, sunny day wear light clothes, a hat and sunglasses. Drink water too.",
    },
    {
        id: "f-cold", world: 5, title: "Dress for a cold, wet day", kind: "dress", today: { tempC: 4, sunny: false, rain: true },
        story: "Tomorrow is 4 °C and rainy. Pick the right things to wear.",
        hint: "Keep warm and keep dry.",
        tip: "On a cold, wet day, wear a coat, scarf and gloves. Take an umbrella too.",
    },
];
