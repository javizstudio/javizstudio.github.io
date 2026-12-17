// The statutory spelling word lists for England, Years 3 and 4 and Years 5 and 6.
// Source: "National curriculum in England: English programmes of study", English appendix 1: Spelling
// (GOV.UK, Department for Education, 2013). Crown copyright, used under the Open Government Licence v3.0:
// https://www.nationalarchives.gov.uk/doc/open-government-licence/version/3/
// The example sentences are our own.
import type { Item } from "./engine";

/** The 100 entries of the Years 3 and 4 list, exactly as the official document prints them */
export const Y34_ENTRIES: readonly string[] = [
    "accident(ally)", "actual(ly)", "address", "answer", "appear", "arrive", "believe", "bicycle", "breath", "breathe",
    "build", "busy/business", "calendar", "caught", "centre", "century", "certain", "circle", "complete", "consider",
    "continue", "decide", "describe", "different", "difficult", "disappear", "early", "earth", "eight/eighth", "enough",
    "exercise", "experience", "experiment", "extreme", "famous", "favourite", "February", "forward(s)", "fruit", "grammar",
    "group", "guard", "guide", "heard", "heart", "height", "history", "imagine", "increase", "important",
    "interest", "island", "knowledge", "learn", "length", "library", "material", "medicine", "mention", "minute",
    "natural", "naughty", "notice", "occasion(ally)", "often", "opposite", "ordinary", "particular", "peculiar", "perhaps",
    "popular", "position", "possess(ion)", "possible", "potatoes", "pressure", "probably", "promise", "purpose", "quarter",
    "question", "recent", "regular", "reign", "remember", "sentence", "separate", "special", "straight", "strange",
    "strength", "suppose", "surprise", "therefore", "though/although", "thought", "through", "various", "weight", "woman/women",
];

/** The 100 entries of the Years 5 and 6 list, exactly as the official document prints them */
export const Y56_ENTRIES: readonly string[] = [
    "accommodate", "accompany", "according", "achieve", "aggressive", "amateur", "ancient", "apparent", "appreciate", "attached",
    "available", "average", "awkward", "bargain", "bruise", "category", "cemetery", "committee", "communicate", "community",
    "competition", "conscience*", "conscious*", "controversy", "convenience", "correspond", "criticise (critic + ise)", "curiosity", "definite", "desperate",
    "determined", "develop", "dictionary", "disastrous", "embarrass", "environment", "equip (\u2013ped, \u2013ment)", "especially", "exaggerate", "excellent",
    "existence", "explanation", "familiar", "foreign", "forty", "frequently", "government", "guarantee", "harass", "hindrance",
    "identity", "immediate(ly)", "individual", "interfere", "interrupt", "language", "leisure", "lightning", "marvellous", "mischievous",
    "muscle", "necessary", "neighbour", "nuisance", "occupy", "occur", "opportunity", "parliament", "persuade", "physical",
    "prejudice", "privilege", "profession", "programme", "pronunciation", "queue", "recognise", "recommend", "relevant", "restaurant",
    "rhyme", "rhythm", "sacrifice", "secretary", "shoulder", "signature", "sincere(ly)", "soldier", "stomach", "sufficient",
    "suggest", "symbol", "system", "temperature", "thorough", "twelfth", "variety", "vegetable", "vehicle", "yacht",
];

/** The words to practise for one entry: "busy/business" is two words, "accident(ally)" is accident and accidentally */
const SPECIAL: Record<string, string[]> = {
    "accident(ally)": ["accident", "accidentally"],
    "actual(ly)": ["actual", "actually"],
    "forward(s)": ["forward", "forwards"],
    "occasion(ally)": ["occasion", "occasionally"],
    "possess(ion)": ["possess", "possession"],
    "immediate(ly)": ["immediate", "immediately"],
    "sincere(ly)": ["sincere", "sincerely"],
    "criticise (critic + ise)": ["criticise"],
    "equip (\u2013ped, \u2013ment)": ["equip", "equipped"],
};
export const expand = (entry: string): string[] => SPECIAL[entry] ?? entry.replace(/\*/g, "").split("/");

const SENTENCES = `
accident|It was an accident, so nobody was cross.
accidentally|I accidentally stepped on the cat's tail.
actual|The actual size of the fish was tiny.
actually|It is actually quite easy.
address|Write your address on the envelope.
answer|Do you know the answer to this sum?
appear|Stars appear in the sky at night.
arrive|We arrive at the beach at noon.
believe|I believe you are right.
bicycle|She rides her bicycle to school.
breath|Take a deep breath and count to five.
breathe|Fish cannot breathe out of the water.
build|Let's build a tall tower with blocks.
busy|Mum is busy in the kitchen.
business|He runs a small business selling cakes.
calendar|Put the party date on the calendar.
caught|The goalkeeper caught the ball.
centre|Stand in the centre of the circle.
century|A century is one hundred years.
certain|I am certain I left my bag here.
circle|Draw a circle with a compass.
complete|Complete the puzzle before dinner.
consider|Please consider my idea.
continue|You may continue reading your book.
decide|It is hard to decide what to eat.
describe|Can you describe your pet to us?
different|Each snowflake is different.
difficult|The last question was very difficult.
disappear|The magician made the rabbit disappear.
early|The birds sing early in the morning.
earth|The earth goes around the sun.
eight|A spider has eight legs.
eighth|She came eighth in the race.
enough|Have we got enough milk for everyone?
exercise|Daily exercise keeps you fit and well.
experience|Riding a horse was a new experience.
experiment|We did an experiment with ice.
extreme|The desert has extreme heat.
famous|The singer is famous all over the world.
favourite|Pizza is my favourite food.
February|February is the shortest month.
forward|Take one step forward.
forwards|The car rolled forwards down the hill.
fruit|An apple is a juicy fruit.
grammar|We learn grammar in English lessons.
group|Sit in a group on the carpet.
guard|A guard stood at the castle gate.
guide|The guide showed us around the cave.
heard|I heard a loud bang outside.
heart|Your heart beats faster when you run.
height|We measured the height of the tree.
history|In history we learn about the Romans.
imagine|Imagine you can fly like a bird.
increase|Prices increase every year.
important|It is important to wash your hands.
interest|She has a great interest in space.
island|A small island sat in the middle of the sea.
knowledge|Books are full of knowledge.
learn|Children learn to swim at our school.
length|Measure the length of the desk.
library|I borrowed a book from the library.
material|Wool is a soft material.
medicine|Take your medicine with a drink of water.
mention|Please do not mention the surprise.
minute|Wait one minute, please.
natural|A cave is a natural home for bats.
naughty|The naughty puppy chewed my shoe.
notice|Did you notice the new poster?
occasion|A birthday is a special occasion.
occasionally|We occasionally eat out on Fridays.
often|We often walk to the park.
opposite|Hot is the opposite of cold.
ordinary|It was an ordinary day at school.
particular|Is there a particular book you want?
peculiar|The soup had a peculiar smell.
perhaps|Perhaps it will rain tomorrow.
popular|Football is a popular game.
position|Stand in the first position.
possess|Pirates possess a chest of gold.
possession|A phone is a precious possession.
possible|Is it possible to reach the moon?
potatoes|We had roast potatoes for dinner.
pressure|Check the air pressure in the tyres.
probably|It will probably snow tonight.
promise|I promise to be home by six.
purpose|What is the purpose of this tool?
quarter|A quarter of the cake is left.
question|Put up your hand to ask a question.
recent|The recent storm broke a branch.
regular|We have a regular bedtime.
reign|The queen's reign lasted many years.
remember|Remember to bring your coat.
sentence|Write a sentence about your dog.
separate|Keep the red pens separate from the blue.
special|Today is a special day.
straight|Draw a straight line with a ruler.
strange|I heard a strange noise.
strength|The weightlifter has great strength.
suppose|I suppose we could go now.
surprise|We planned a surprise for Gran.
therefore|It was raining, therefore we stayed in.
though|I went out even though it was cold.
although|Although it was late, we kept playing.
thought|I thought of a clever plan.
through|The train went through a tunnel.
various|The shop sells various kinds of sweets.
weight|What is the weight of this parcel?
woman|A woman waved from the window.
women|The women ran in a race.
accommodate|The hotel can accommodate fifty guests.
accompany|I will accompany you to the station.
according|According to the map, we turn left.
achieve|You can achieve great things.
aggressive|The aggressive dog barked loudly.
amateur|He is an amateur chef who loves to bake.
ancient|The museum has ancient Egyptian pots.
apparent|It was apparent that she was upset.
appreciate|I appreciate your help.
attached|The tag was attached to the bag.
available|Is this seat available?
average|The average score was seven.
awkward|The box was awkward to carry.
bargain|The coat was a bargain.
bruise|I got a bruise on my knee.
category|Sort the books by category.
cemetery|The old cemetery is quiet and green.
committee|The school committee met on Monday.
communicate|Bees communicate by dancing.
community|Our community holds a fair every summer.
competition|She won first prize in the competition.
conscience|His conscience told him to tell the truth.
conscious|The patient was conscious and talking.
controversy|The new rule caused controversy.
convenience|Shops open late for your convenience.
correspond|Pen friends correspond by letter.
criticise|It is unkind to criticise someone's drawing.
curiosity|Curiosity led the cat to the box.
definite|We need a definite answer by noon.
desperate|The lost hiker was desperate for water.
determined|She is determined to finish the race.
develop|Seeds develop into plants.
dictionary|Look up the word in a dictionary.
disastrous|The picnic was disastrous in the pouring rain.
embarrass|Do not embarrass me in front of my friends.
environment|We must look after the environment.
equip|The school will equip every class with tablets.
equipped|The ship was equipped with a radar.
especially|I love cake, especially chocolate cake.
exaggerate|Do not exaggerate. The fish was not that big.
excellent|You did an excellent job.
existence|Dinosaurs are no longer in existence.
explanation|Give an explanation for your answer.
familiar|That song sounds familiar.
foreign|She speaks three foreign languages.
forty|There are forty chairs in the hall.
frequently|He frequently visits his gran.
government|The government makes the laws.
guarantee|The toy comes with a one-year guarantee.
harass|Bullies harass other children.
hindrance|The fog was a hindrance to the drivers.
identity|Keep your identity safe online.
immediate|We need an immediate answer.
immediately|Come here immediately!
individual|Each individual has a different fingerprint.
interfere|Please do not interfere with my work.
interrupt|It is rude to interrupt someone.
language|French is a beautiful language.
leisure|I read in my leisure time.
lightning|Lightning flashed across the sky.
marvellous|What a marvellous surprise!
mischievous|The mischievous monkey stole my hat.
muscle|Your biceps is a strong muscle.
necessary|It is necessary to wear a helmet.
neighbour|My neighbour waters my plants.
nuisance|The buzzing fly is a nuisance.
occupy|The toys occupy the whole floor.
occur|Accidents can occur at any time.
opportunity|This is a great opportunity to learn.
parliament|The Prime Minister speaks in parliament.
persuade|Can I persuade you to stay?
physical|Running is good physical exercise.
prejudice|We should never show prejudice.
privilege|It is a privilege to be your teacher.
profession|My mum's profession is nursing.
programme|We watched a programme about whales.
pronunciation|Check the pronunciation of each word.
queue|Wait in the queue for your turn.
recognise|I recognise that tune.
recommend|I recommend this book.
relevant|Keep to facts that are relevant.
restaurant|We ate pizza at the restaurant.
rhyme|Cat and hat rhyme.
rhythm|Clap along to the rhythm.
sacrifice|He made a big sacrifice to help us.
secretary|The secretary answered the phone.
shoulder|A parrot sat on his shoulder.
signature|Write your signature at the bottom.
sincere|She gave a sincere apology.
sincerely|He sincerely thanked us.
soldier|The soldier saluted the flag.
stomach|My stomach rumbled before lunch.
sufficient|Is this rope sufficient to reach the ground?
suggest|I suggest we start now.
symbol|A heart is a symbol of love.
system|The solar system has eight planets.
temperature|The temperature dropped overnight.
thorough|Be thorough when you clean your teeth.
twelfth|December is the twelfth month.
variety|The shop has a variety of hats.
vegetable|A carrot is a vegetable.
vehicle|A bus is a large vehicle.
yacht|The yacht sailed across the bay.
`;

/** word (lower case) -> sentence */
export const SENTENCE_OF: ReadonlyMap<string, string> = new Map(
    SENTENCES.trim()
        .split("\n")
        .map((line) => {
            const [word, sentence] = line.split("|");
            return [word.toLowerCase(), sentence] as const;
        }),
);

/** The practice items for a slice of entries */
export function statutoryItems(entries: readonly string[]): Item[] {
    return entries.flatMap(expand).map((word) => {
        const sentence = SENTENCE_OF.get(word.toLowerCase());
        if (!sentence) throw new Error(`No sentence for ${word}`);
        return { id: word.toLowerCase(), word, sentence };
    });
}
