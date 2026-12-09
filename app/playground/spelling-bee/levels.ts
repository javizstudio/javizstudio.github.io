// Spelling Bee levels: 6 worlds. Words by pattern (worlds 1 to 4) and the statutory lists for England (worlds 5 and 6).
import type { Item } from "./engine";
import { Y34_ENTRIES, Y56_ENTRIES, statutoryItems } from "./statutory";

export type Level = {
    id: string;
    world: number;
    title: string;
    /** Year group the words are usually taught in */
    year: string;
    /** The rule, taught on the card before the round starts */
    rule: { heading: string; text: string; examples: string[] };
    items: Item[];
};
export type World = { id: number; icon: string; name: string; blurb: string; colour: string };

export const WORLDS: World[] = [
    { id: 0, icon: "🌼", name: "Sound Meadow", blurb: "Short vowels, blends and digraphs. Year 1.", colour: "#16a34a" },
    { id: 1, icon: "🪄", name: "Magic Garden", blurb: "Magic e and vowel teams. Years 1 and 2.", colour: "#9333ea" },
    { id: 2, icon: "🍎", name: "Ending Orchard", blurb: "-ing, -ed and plurals. Years 2 and 3.", colour: "#dc2626" },
    { id: 3, icon: "🪞", name: "Tricky Pond", blurb: "Tricky words and words that sound the same.", colour: "#0284c7" },
    { id: 4, icon: "🍯", name: "Honey Hive 3 and 4", blurb: "The statutory word list for Years 3 and 4.", colour: "#d97706" },
    { id: 5, icon: "👑", name: "Honey Hive 5 and 6", blurb: "The statutory word list for Years 5 and 6.", colour: "#be123c" },
];

/** Lines of "word|sentence". "word<base|sentence" adds the base word. "answer~other~other|sentence" is a homophone item. */
function parse(levelId: string, text: string): Item[] {
    return text
        .trim()
        .split("\n")
        .map((line, i) => {
            const [head, sentence] = line.split("|");
            if (head.includes("~")) {
                const choices = head.split("~");
                return { id: `${choices[0]}@${levelId}${i}`, word: choices[0], sentence, choices };
            }
            const [word, base] = head.split("<");
            return base ? { id: word, word, sentence, base } : { id: word, word, sentence };
        });
}
const lvl = (id: string, world: number, title: string, year: string, heading: string, text: string, examples: string[], words: string): Level => ({
    id,
    world,
    title,
    year,
    rule: { heading, text, examples },
    items: parse(id, words),
});

export const LEVELS: Level[] = [
    // ---------- world 1: Sound Meadow ----------
    lvl("cvc-a", 0, "Short a words", "Year 1", "Consonant, vowel, consonant", "Many short words are a consonant, then a vowel, then a consonant. Say each sound slowly: c-a-t. Here the vowel says a, like in cat.", ["cat", "map", "bag"], `
cat|The cat sat on the mat.
hat|He wore a red hat.
map|Use the map to find the way.
bag|Put the book in your bag.
sad|The clown looked sad.
tap|Turn off the tap.
ham|I had ham in my sandwich.
nap|The baby had a nap.
cap|She put on her cap.
van|A van parked outside.
`),
    lvl("cvc-ei", 0, "Short e and i words", "Year 1", "Short e and short i", "Short e sounds like the e in pen. Short i sounds like the i in pin. Say the word slowly and write one letter for each sound.", ["pen", "pin", "net"], `
pen|I write with a pen.
bed|It is time to go to bed.
net|The fish is in the net.
leg|The dog hurt its leg.
pig|The pig rolled in the mud.
sit|Sit down on the chair.
lip|Do not bite your lip.
tin|The beans are in a tin.
win|I hope our team will win.
pin|Stick a pin in the board.
`),
    lvl("cvc-ou", 0, "Short o and u words", "Year 1", "Short o and short u", "Short o sounds like the o in dog. Short u sounds like the u in sun. Say the word slowly and write one letter for each sound.", ["dog", "sun", "cup"], `
dog|The dog barked at the post.
hop|The frog can hop.
pot|Stir the soup in the pot.
mop|Use a mop to clean the floor.
sun|The sun is hot.
cup|Pour milk in the cup.
bus|We ride the bus to town.
mud|Pigs love mud.
rug|The cat sleeps on the rug.
fox|A fox ran across the field.
`),
    lvl("blends", 0, "Blends: st, tr, fl", "Year 1", "Two consonants, two sounds", "Sometimes two consonants stand side by side. Say both sounds quickly, like s-t in stop, t-r in trip and f-l in flag.", ["stop", "trip", "flag"], `
stop|Stop at the red light.
step|Take a big step.
trap|The mouse is in the trap.
trip|We went on a trip to the zoo.
flag|A flag waves on the pole.
flip|Flip the pancake over.
frog|A frog jumped in the pond.
plan|We have a plan for today.
clap|Clap your hands.
drum|Beat the drum loudly.
grab|Grab your coat.
swim|Fish swim in the sea.
`),
    lvl("digraphs", 0, "Digraphs: sh, ch, th, ck", "Year 1", "Two letters, one sound", "Some pairs of letters make just one sound. sh says sh, ch says ch, th says th. The pair ck says k and comes after a short vowel: duck.", ["ship", "chip", "thin", "duck"], `
ship|The ship sailed away.
shop|Mum went to the shop.
fish|A fish swims in the bowl.
chip|I ate a chip.
chop|Chop the carrots for the soup.
lunch|We eat lunch at noon.
thin|The paper is very thin.
this|This is my book.
bath|Have a bath before bed.
duck|The duck quacked.
sock|I lost a sock.
neck|A giraffe has a long neck.
`),
    // ---------- world 2: Magic Garden ----------
    lvl("a-e", 1, "Magic e: a-e", "Year 1", "The magic e makes the vowel say its name", "A silent e at the end of a word is magic. It makes the vowel before it say its own name. Cap is cap, but cape has a magic e.", ["cake", "gate", "lake"], `
cake|We baked a cake.
make|Let us make a card.
name|Write your name here.
game|Let us play a game.
late|Do not be late for school.
gate|Close the gate.
safe|The kitten is safe.
lake|Ducks swim on the lake.
wave|Wave goodbye to Gran.
plane|The plane flew high.
`),
    lvl("i-e", 1, "Magic e: i-e", "Year 1", "Magic e with i", "The magic e makes i say its name. Bit becomes bite. Say the long i sound, like in bike.", ["bike", "five", "smile"], `
bike|I ride my bike to the park.
like|I like jam.
time|What time is it?
five|I have five fingers on each hand.
nine|The clock said nine.
ride|Let us ride the pony.
kite|The kite flew high.
smile|Her smile is warm.
slide|Whee! I went down the slide.
white|Snow is white.
`),
    lvl("o-e-u-e", 1, "Magic e: o-e and u-e", "Year 2", "Magic e with o and u", "The magic e also works with o and u. Hop becomes hope and cub becomes cube.", ["home", "stone", "cube", "rule"], `
home|I walked home.
bone|The dog has a bone.
nose|Clowns have a red nose.
rope|Climb the rope.
stone|He threw a stone in the pond.
joke|Tell us a joke.
cube|An ice cube melted.
tube|Squeeze the tube.
huge|An elephant is huge.
rule|Follow the rule.
`),
    lvl("ai-ay", 1, "Vowel teams: ai and ay", "Year 1", "ai in the middle, ay at the end", "The letters ai and ay both say ay, like in rain and day. We find ai in the middle of a word and ay at the end.", ["rain", "paint", "day", "play"], `
rain|The rain fell all night.
train|The train left the station.
tail|The dog wags its tail.
mail|The mail came early.
snail|A snail is slow.
paint|Paint a picture.
wait|Wait for me.
day|It is a sunny day.
play|Let us play outside.
stay|Stay with me.
tray|Carry the tray with care.
away|Run away from the bee!
`),
    lvl("ee-ea", 1, "Vowel teams: ee and ea", "Year 1", "Two ways to write ee", "The sound ee can be written ee or ea, like in tree and eat. You have to learn which one a word uses.", ["tree", "feet", "eat", "beach"], `
see|I see a bird.
tree|Climb the tree.
bee|The bee buzzed.
feet|Wipe your feet.
sleep|It is time to sleep.
green|Grass is green.
eat|Eat your peas.
sea|Waves roll across the sea.
read|Read me a story.
team|Our team won.
beach|We played on the beach.
dream|I had a dream last night.
`),
    lvl("oa-ow", 1, "Vowel teams: oa and ow", "Year 2", "oa in the middle, ow at the end", "The sound oh can be written oa or ow, like in boat and snow. We find oa in the middle of a word and ow often at the end.", ["boat", "coat", "snow", "grow"], `
boat|A boat sails on the sea.
coat|Wear your coat.
road|Cross the road with care.
soap|Wash with soap.
goat|The goat ate grass.
toad|A toad sat on a log.
snow|Snow fell all night.
grow|Plants grow in spring.
yellow|A lemon is yellow.
window|Look out of the window.
slow|The tortoise is slow.
show|Show me your drawing.
`),
    // ---------- world 3: Ending Orchard ----------
    lvl("ing-1", 2, "Adding -ing", "Year 2", "Add -ing, and drop the e", "Add -ing to most words: jump becomes jumping. If a word ends in e, drop the e first: make becomes making.", ["jumping", "making", "riding"], `
jumping<jump|The frog is jumping.
playing<play|The kids are playing outside.
looking<look|I am looking for my shoes.
helping<help|She is helping Dad.
walking<walk|We are walking to school.
making<make|Mum is making tea.
taking<take|He is taking a photo.
having<have|We are having fun.
riding<ride|They are riding their bikes.
hoping<hope|I am hoping for sun.
writing<write|She is writing a letter.
smiling<smile|Why are you smiling?
`),
    lvl("double", 2, "Doubling the last letter", "Year 2", "One short vowel, one consonant: double it", "If a short word has one vowel and ends in one consonant, double that consonant before -ing or -ed. Run becomes running. Stop becomes stopped.", ["running", "stopped", "swimming"], `
running<run|The dog is running fast.
sitting<sit|The cat is sitting on the wall.
swimming<swim|We are swimming in the pool.
getting<get|It is getting dark.
stopped<stop|The bus stopped.
clapped<clap|The crowd clapped.
hopped<hop|The rabbit hopped away.
planned<plan|We planned a picnic.
hugged<hug|She hugged her mum.
dropped<drop|I dropped my pen.
shopping<shop|Dad is shopping for food.
chatting<chat|They are chatting.
`),
    lvl("ed-1", 2, "Adding -ed", "Year 2", "Three ways to add -ed", "Most words just add -ed: walked. If a word ends in e, add only d: liked. If it ends in a consonant and y, change the y to i and add -ed: tried.", ["walked", "liked", "tried"], `
walked<walk|We walked home.
jumped<jump|She jumped over the puddle.
played<play|They played tag.
liked<like|I liked the film.
baked<bake|Gran baked a pie.
moved<move|We moved house last year.
chased<chase|The dog chased the cat.
tried<try|I tried my best.
cried<cry|The baby cried.
carried<carry|He carried the box.
hurried<hurry|We hurried to class.
helped<help|She helped me.
`),
    lvl("plural-1", 2, "Plurals: -s and -es", "Year 2", "Add -es after s, x, ch or sh", "Add -s to most words to mean more than one: cats. If the word ends in s, x, ch or sh, add -es: boxes. You can hear the extra part.", ["cats", "boxes", "dishes"], `
cats<cat|Two cats sat on the wall.
dogs<dog|The dogs ran in the park.
books<book|Put the books away.
boxes<box|The boxes are heavy.
buses<bus|Two buses came at once.
dishes<dish|Wash the dishes.
wishes<wish|Make three wishes.
lunches<lunch|We packed our lunches.
foxes<fox|Foxes live in dens.
glasses<glass|Fill the glasses with water.
brushes<brush|The brushes are wet.
benches<bench|We sat on the park benches.
`),
    lvl("plural-2", 2, "Plurals: -ies", "Year 2", "Consonant and y: change y to ies", "If a word ends in a consonant and y, change the y to i and add -es: baby becomes babies. If a vowel comes before the y, just add -s: toy becomes toys.", ["babies", "cities", "toys"], `
babies<baby|The babies are asleep.
cities<city|Big cities are busy.
puppies<puppy|Three puppies played in the yard.
flies<fly|Flies buzz around the bin.
stories<story|I love bedtime stories.
ponies<pony|The ponies ate hay.
ladies<lady|The ladies had tea.
berries<berry|Birds eat berries.
toys<toy|Tidy up your toys.
boys<boy|The boys ran home.
keys<key|I lost my keys.
days<day|There are seven days in a week.
`),
    // ---------- world 4: Tricky Pond ----------
    lvl("tricky-1", 3, "Tricky words 1", "Years 1 and 2", "Words that break the rules", "Some words do not follow the sound rules. You just have to learn them by heart. Look at the word, say it, cover it, write it, and check.", ["said", "friend", "because"], `
said|"Hello," she said.
was|It was a sunny day.
they|They went home.
one|I have one sister.
some|Have some water.
come|Come and sit by me.
were|We were late.
friend|My friend lives next door.
people|Lots of people came.
because|I smiled because I was happy.
again|Try again.
little|A little bird sat on the branch.
`),
    lvl("tricky-2", 3, "Tricky words 2", "Years 2 and 3", "More words to learn by heart", "These words have letters you cannot hear, like the l in could. Break each word into small parts and say them in a funny way as you write: Wed-nes-day.", ["could", "beautiful", "money"], `
would|I would like some tea.
could|Could you help me?
should|You should wash your hands.
great|What a great idea!
water|Drink some water.
money|Save your money.
beautiful|The garden is beautiful.
clothes|Hang up your clothes.
colour|What colour is your bag?
every|Every child has a book.
whole|I ate the whole apple.
door|Shut the door.
grey|The sky is grey today.
`),
    lvl("homophones-1", 3, "Sound the same: there, to", "Years 2 and 3", "Same sound, different spelling", "Homophones sound the same but mean different things. Think about the meaning of the sentence. Their is about people, there is a place and they're means they are.", ["their", "there", "they're", "to", "too", "two"], `
their~there~they're|The children put on their coats.
there~their~they're|Look over there!
they're~there~their|I hope they're coming to my party.
there~their~they're|There is a cat on the wall.
their~there~they're|The dogs wagged their tails.
to~too~two|We went to the park.
too~to~two|It is too hot today.
two~to~too|I have two brothers.
too~to~two|Can I come too?
two~to~too|The two girls were twins.
`),
    lvl("homophones-2", 3, "Sound the same: by, here", "Years 2 and 3", "Words that sound the same", "These words sound the same but mean different things. Think about the meaning of the sentence. You buy things in a shop, and you hear with your ears.", ["by", "buy", "here", "hear", "see", "sea"], `
by~buy~bye|We sat by the river.
buy~by~bye|I want to buy some milk.
bye~by~buy|Wave and say bye to Gran.
here~hear|Come over here.
hear~here|I can hear music.
see~sea|I can see a ship.
sea~see|The sea is blue.
one~won|I have one pet.
won~one|Our team won the match.
no~know|No, thank you.
know~no|Do you know her name?
`),
    lvl("homophones-3", 3, "Sound the same: your, its", "Years 3 and 4", "Is it a possessive or a short form?", "An apostrophe can stand for missing letters: you're means you are and it's means it is. Your and its show who owns something. If you can say the long form, use the apostrophe.", ["your", "you're", "its", "it's", "whose", "who's"], `
your~you're|Is this your bag?
you're~your|I think you're right.
its~it's|The dog wagged its tail.
it's~its|It's time for bed.
where~wear~were|Where is my hat?
wear~where~were|Wear a hat in the sun.
write~right|Write your name.
right~write|Turn right at the corner.
new~knew|I got a new bike.
knew~new|She knew the answer.
whose~who's|Whose coat is this?
who's~whose|Who's coming to tea?
`),
    // ---------- world 5: Honey Hive 3 and 4 ----------
    ...[0, 1, 2, 3, 4].map((k) => statutoryLevel(`y34-${k + 1}`, 4, "Years 3 and 4", Y34_ENTRIES.slice(k * 20, k * 20 + 20))),
    // ---------- world 6: Honey Hive 5 and 6 ----------
    ...[0, 1, 2, 3, 4].map((k) => statutoryLevel(`y56-${k + 1}`, 5, "Years 5 and 6", Y56_ENTRIES.slice(k * 20, k * 20 + 20))),
];

function statutoryLevel(id: string, world: number, year: string, entries: readonly string[]): Level {
    const words = entries.flatMap((e) => e.replace(/[*()].*$/, "").split("/"));
    const first = words[0].toLowerCase();
    const last = words[words.length - 1].toLowerCase();
    return {
        id,
        world,
        title: `Words ${first} to ${last}`,
        year,
        rule: {
            heading: "Words every child should know",
            text: "These words are on the official spelling list for England. Many have tricky parts. Listen for each part of the word, then look for the part you might forget.",
            examples: statutoryItems(entries.slice(0, 3)).map((i) => i.word),
        },
        items: statutoryItems(entries),
    };
}

export const levelById = (id: string): Level | undefined => LEVELS.find((l) => l.id === id);
/** Every item in the game, by id (the first level that has a word decides its sentence) */
export const ALL_ITEMS: ReadonlyMap<string, Item> = (() => {
    const m = new Map<string, Item>();
    for (const l of LEVELS) for (const it of l.items) if (!m.has(it.id)) m.set(it.id, it);
    return m;
})();
