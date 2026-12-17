// Game Theory Gym: worlds, levels and the rules for winning each one. No React in here.
import { adaptiveProbs, bestReplyMarks, bestShade, botById, curseProfit, decide, decisions, drawCommon, drawValues, dominator, firstPriceProfit, iterateDominance, leaf, makeCrowd, makeGame, mixed2x2, moveValues, mulberry32, pureNash, readyNodes, replayHuman, runCommons, runHunt, runPublicGoods, sample, secondPrice, solveTree, twoThirds, whyNotDominated, type Commons, type Decision, type Game, type GroupBot, type Hunt, type Move, type PublicGoods, type TNode } from "./engine";

export type World = { id: string; icon: string; title: string; blurb: string };
export const WORLDS: World[] = [
    { id: "pd", icon: "🤝", title: "Trust and betrayal", blurb: "Play the prisoner's dilemma against bots, then build a strategy and enter a tournament." },
    { id: "nash", icon: "🎯", title: "Best replies and Nash", blurb: "Underline best replies in payoff tables and spot the equilibria." },
    { id: "dom", icon: "✂️", title: "Dominance", blurb: "Cross out strategies that can never be right. Then guess 2/3 of the average." },
    { id: "mixed", icon: "🎲", title: "Mixed strategies", blurb: "Be unpredictable on purpose. Find the mix that leaves your opponent indifferent." },
    { id: "tree", icon: "🌳", title: "Game trees", blurb: "Work backwards from the end: threats, offers and the centipede." },
    { id: "auction", icon: "🔨", title: "Auctions", blurb: "Bid against bots. Learn why truth works in one auction and shading in another." },
    { id: "group", icon: "🌍", title: "Commons and trust", blurb: "Public goods, a shared lake and a partner who needs to trust you." },
];

type Base = { id: string; world: number; title: string; story: string; goal: string; tip: string };
export type Stars = [number, number, number];

export type MatchLevel = Base & { kind: "match"; bot: string; rounds: number; metric: "score" | "diff"; stars: Stars; seed: number };
export type BuildLevel = Base & { kind: "build"; noise: number; rounds: number; reps: number; seed: number; ranks: Stars; minAvg: number };
export type NashLevel = Base & { kind: "nash"; game: Game };
export type DominanceLevel = Base & { kind: "dominance"; game: Game };
export type TwoThirdsLevel = Base & { kind: "twothirds"; mix: number[]; size: number; seed: number };
export type AdaptiveGame = { name: string; youMoves: string[]; botMoves: string[]; you: number[][]; bot: number[][] };
export type AdaptiveLevel = Base & { kind: "adaptive"; game: AdaptiveGame; prior: number[]; rounds: number; sharpness: number; seed: number; stars: Stars };
export type IndifferenceLevel = Base & { kind: "indifference"; game: Game; youLabels: [string, string]; lineLabels: [string, string]; yLabel: string; tol: number };
export type TreeLevel = Base & { kind: "tree"; players: [string, string]; tree: TNode };
export type UltimatumLevel = Base & { kind: "ultimatum"; pie: number; thresholds: number[]; stars: Stars };
export type SecondPriceLevel = Base & { kind: "second"; bidders: number; rounds: number; seed: number; stars: Stars };
export type FirstPriceLevel = Base & { kind: "first"; bidders: number; draws: number; seed: number; stars: Stars };
export type CurseLevel = Base & { kind: "curse"; draws: number; seed: number; botMargin: number; stars: Stars };
export type PublicLevel = Base & { kind: "public"; params: PublicGoods; bots: GroupBot[]; rounds: number; measure: "you" | "group"; stars: Stars };
export type CommonsLevel = Base & { kind: "commons"; params: Commons; others: number[]; rounds: number; keep: number; stars: Stars };
export type HuntLevel = Base & { kind: "hunt"; rounds: number; stars: Stars };
export type Level = MatchLevel | BuildLevel | NashLevel | DominanceLevel | TwoThirdsLevel | AdaptiveLevel | IndifferenceLevel | TreeLevel | UltimatumLevel | SecondPriceLevel | FirstPriceLevel | CurseLevel | PublicLevel | CommonsLevel | HuntLevel;

// ---------------------------------------------------------------- games used in several places

export const GAMES = {
    pd: makeGame("Prisoner's dilemma", ["Cooperate", "Defect"], ["Cooperate", "Defect"], [[[3, 3], [0, 5]], [[5, 0], [1, 1]]]),
    bos: makeGame("Battle of the sexes", ["Opera", "Football"], ["Opera", "Football"], [[[3, 2], [0, 0]], [[0, 0], [2, 3]]]),
    stag: makeGame("Stag hunt", ["Stag", "Hare"], ["Stag", "Hare"], [[[4, 4], [0, 3]], [[3, 0], [3, 3]]]),
    chicken: makeGame("Chicken", ["Swerve", "Straight"], ["Swerve", "Straight"], [[[0, 0], [-1, 1]], [[1, -1], [-10, -10]]]),
    three: makeGame("Three by three", ["A", "B", "C"], ["X", "Y", "Z"], [[[4, 3], [1, 1], [2, 0]], [[1, 0], [3, 4], [0, 2]], [[2, 2], [0, 1], [3, 3]]]),
    rps: makeGame("Rock, paper, scissors", ["Rock", "Paper", "Scissors"], ["Rock", "Paper", "Scissors"], [[[0, 0], [-1, 1], [1, -1]], [[1, -1], [0, 0], [-1, 1]], [[-1, 1], [1, -1], [0, 0]]]),
    pennies: makeGame("Matching pennies", ["Heads", "Tails"], ["Heads", "Tails"], [[[1, -1], [-1, 1]], [[-1, 1], [1, -1]]]),
    asym: makeGame("Lopsided pennies", ["Heads", "Tails"], ["Heads", "Tails"], [[[2, -2], [-1, 1]], [[-1, 1], [1, -1]]]),
    penalty: makeGame("Penalty kick", ["Kick left", "Kick right"], ["Dive left", "Dive right"], [[[0.58, 0.42], [0.95, 0.05]], [[0.93, 0.07], [0.7, 0.3]]]),
    textbook: makeGame("Iterated dominance", ["T", "C", "B"], ["L", "M", "R"], [[[1, 0], [1, 3], [3, 0]], [[0, 3], [0, 1], [2, 0]], [[0, 2], [2, 4], [5, 3]]]),
    trap: makeGame("The tie trap", ["T", "C", "B"], ["L", "M", "R"], [[[3, 3], [1, 2], [2, 0]], [[2, 1], [0, 3], [2, 1]], [[1, 2], [4, 1], [0, 0]]]),
};

const mpGame: AdaptiveGame = { name: "Matching pennies", youMoves: ["Heads", "Tails"], botMoves: ["Heads", "Tails"], you: [[-1, 1], [1, -1]], bot: [[1, -1], [-1, 1]] };
const rpsGame: AdaptiveGame = { name: "Rock, paper, scissors", youMoves: ["Rock", "Paper", "Scissors"], botMoves: ["Rock", "Paper", "Scissors"], you: [[0, -1, 1], [1, 0, -1], [-1, 1, 0]], bot: [[0, -1, 1], [1, 0, -1], [-1, 1, 0]] };

// ---------------------------------------------------------------- game trees

const entry = decide("enter", 0, [
    ["Stay out", leaf(0, 4)],
    ["Enter", decide("react", 1, [["Fight", leaf(-1, -1)], ["Share", leaf(2, 2)]])],
]);
const entryCommit = decide("build", 1, [
    ["Build", decide("enter2", 0, [["Stay out", leaf(0, 3)], ["Enter", decide("react2", 1, [["Fight", leaf(-1, 2)], ["Share", leaf(2, 1)]])]])],
    ["Don't build", decide("enter3", 0, [["Stay out", leaf(0, 4)], ["Enter", decide("react3", 1, [["Fight", leaf(-1, -1)], ["Share", leaf(2, 2)]])]])],
]);
const ultimatum = decide("offer", 0, [
    ["Offer 1", decide("r1", 1, [["Accept", leaf(9, 1)], ["Reject", leaf(0, 0)]])],
    ["Offer 3", decide("r3", 1, [["Accept", leaf(7, 3)], ["Reject", leaf(0, 0)]])],
    ["Offer 5", decide("r5", 1, [["Accept", leaf(5, 5)], ["Reject", leaf(0, 0)]])],
]);
const centipede = decide("n1", 0, [
    ["Take", leaf(1, 0)],
    ["Pass", decide("n2", 1, [["Take", leaf(0, 2)], ["Pass", decide("n3", 0, [["Take", leaf(3, 1)], ["Pass", decide("n4", 1, [["Take", leaf(2, 4)], ["Pass", leaf(3, 3)]])]])]])],
]);
const bargain = (id: string, offers: number[], pie: number, fallback: [number, number]): TNode =>
    decide(`${id}-offer`, 0, offers.map((o) => [`Offer ${o}`, decide(`${id}-resp${o}`, 1, [["Accept", leaf(pie - o, o)], ["Reject", leaf(...fallback)]])] as [string, TNode]));
// If B rejects, the pie shrinks and B makes the last offer: keep all but 1.
const bargainHalf = bargain("h", [3, 5, 7], 10, [1, 4]);
const bargainMost = bargain("m", [3, 6, 8], 10, [1, 7]);

// ---------------------------------------------------------------- levels

const tft = "Tit-for-Tat";
export const LEVELS: Level[] = [
    // ---- world 0: trust and betrayal
    { id: "pd-allc", world: 0, kind: "match", title: "The pushover", bot: "allc", rounds: 10, metric: "score", seed: 1, stars: [40, 46, 50], story: "Cooperate = both get 3. Defect while they cooperate = you get 5, they get 0. Both defect = 1 each. This bot cooperates every round, no matter what you do.", goal: "Score at least 40 points in 10 rounds.", tip: "Against a bot that never reacts, defecting is free money. The trouble starts when the other side reacts." },
    { id: "pd-alld", world: 0, kind: "match", title: "The wall", bot: "alld", rounds: 10, metric: "score", seed: 1, stars: [6, 8, 10], story: "This bot defects every round. Whatever you play, it plays D.", goal: "Score as many points as you can. Can you beat 10?", tip: "Defect is the best reply to Always Defect. The most you can get is 10, and every Cooperate costs you a point." },
    { id: "pd-tft", world: 0, kind: "match", title: tft, bot: "tft", rounds: 10, metric: "score", seed: 1, stars: [28, 30, 32], story: "Tit-for-Tat cooperates in round 1, then copies whatever you did last round.", goal: "Score at least 30 points. 32 is the top score.", tip: "Cooperating for nine rounds gives 30. The extra 2 points come from defecting in the very last round, when there is no tomorrow to punish you." },
    { id: "pd-grudger", world: 0, kind: "match", title: "The Grudger", bot: "grudger", rounds: 10, metric: "diff", seed: 1, stars: [1, 3, 5], story: "The Grudger cooperates until you defect once. Then it defects for the rest of the match.", goal: "Finish with more points than the Grudger.", tip: "You can beat the Grudger, but only by one lump of 5 points. Defect early and you both end up stuck at 1 point a round." },
    { id: "pd-random", world: 0, kind: "match", title: "The coin flipper", bot: "random", rounds: 10, metric: "score", seed: 2, stars: [22, 26, 30], story: "This bot flips a coin every round. Its flips are pre-rolled so each try is the same.", goal: "Score at least 22 points.", tip: "A random bot ignores you, so there is nothing to teach it. Defect is better in every single round." },
    { id: "pd-pavlov", world: 0, kind: "match", title: "Win-stay, lose-shift", bot: "pavlov", rounds: 10, metric: "diff", seed: 1, stars: [10, 18, 25], story: "Pavlov repeats its move after a good result (3 or 5 points) and switches after a bad one (0 or 1).", goal: "Finish at least 10 points ahead of Pavlov.", tip: "Pavlov switches after every bad result, so a steady defector makes it cooperate every second round. You win the head-to-head by 25, but note that you only beat the bot, not the game: two cooperators would each get 30." },
    { id: "pd-tf2t", world: 0, kind: "match", title: "The forgiver", bot: "tf2t", rounds: 10, metric: "score", seed: 1, stars: [38, 40, 42], story: "Tit-for-Two-Tats only hits back after you defect twice in a row.", goal: "Score at least 38 points.", tip: "Never defect twice in a row and it never retaliates. Forgiveness can be farmed." },
    { id: "build-1", world: 0, kind: "build", title: "Build your first strategy", noise: 0, rounds: 100, reps: 5, seed: 2024, ranks: [4, 3, 2], minAvg: 0, story: "Now you write the strategy. Pick your rules, then enter a round-robin against all seven bots. Every strategy plays every other one for 100 rounds.", goal: "Finish in the top 4 of 8.", tip: "The winners are nice (never defect first) and firm (they punish). That is the lesson of Axelrod's famous tournaments." },
    { id: "build-2", world: 0, kind: "build", title: "A few slips", noise: 0.03, rounds: 100, reps: 5, seed: 77, ranks: [4, 3, 2], minAvg: 2.2, story: "Now 3 in 100 moves are mistakes: a cooperate comes out as a defect, or the other way round. Both sides see the mistake and react to it.", goal: "Finish in the top 4 of 8 and average at least 2.2 points a round.", tip: "Mistakes start fights that never end. Strategies that can forgive or ignore a single slip cope better." },
    { id: "build-3", world: 0, kind: "build", title: "Noisy world", noise: 0.05, rounds: 100, reps: 5, seed: 2024, ranks: [3, 2, 1], minAvg: 2.2, story: "5 in 100 moves are mistakes. Plain Tit-for-Tat gets stuck in revenge loops.", goal: "Finish in the top 3 of 8 and average at least 2.2 points a round. Reach 1st for three stars.", tip: "With noise, a little forgiveness or a patient grudge beats strict revenge. Forgiving Tit-for-Tat cooperates again after a slip." },

    // ---- world 1: best replies and Nash
    { id: "nash-pd", world: 1, kind: "nash", title: "Prisoner's dilemma", game: GAMES.pd, story: "Each cell shows two payoffs: the row player's on the left, the column player's on the right. First underline each player's best reply: for each column, the row player's best number. For each row, the column player's best number.", goal: "Underline the best replies, then pick the Nash equilibrium.", tip: "A Nash equilibrium is a cell where both numbers are underlined: neither player wants to switch. Here it is (Defect, Defect), even though (Cooperate, Cooperate) pays more." },
    { id: "nash-bos", world: 1, kind: "nash", title: "Battle of the sexes", game: GAMES.bos, story: "She prefers the opera, he prefers football, but both prefer going together.", goal: "Underline the best replies, then pick every pure Nash equilibrium.", tip: "Some games have more than one equilibrium. Both people at the opera and both at football are stable. Which one happens is a coordination problem." },
    { id: "nash-stag", world: 1, kind: "nash", title: "Stag hunt", game: GAMES.stag, story: "Two hunters can chase a stag together (4 each) or each take a hare alone (3). If you chase the stag alone, you get nothing.", goal: "Underline the best replies, then pick every pure Nash equilibrium.", tip: "Stag-Stag pays more but Hare-Hare is safer. Both are equilibria. Trust is what moves you from one to the other." },
    { id: "nash-chicken", world: 1, kind: "nash", title: "Chicken", game: GAMES.chicken, story: "Two drivers race at each other. Swerving looks weak (-1), but a crash is a disaster (-10).", goal: "Underline the best replies, then pick every pure Nash equilibrium.", tip: "The equilibria are the cells where exactly one driver swerves. Each prefers to be the one who does not." },
    { id: "nash-3x3", world: 1, kind: "nash", title: "Three by three", game: GAMES.three, story: "No strategy here beats all the others everywhere. You have to check every column and every row.", goal: "Underline the best replies, then pick every pure Nash equilibrium.", tip: "With no dominant strategy you cannot shortcut. Best replies are the tool that always works." },
    { id: "nash-rps", world: 1, kind: "nash", title: "Rock, paper, scissors", game: GAMES.rps, story: "Win = 1, lose = -1, draw = 0. Mark each player's best replies as before.", goal: "Underline the best replies. Then decide: is any cell an equilibrium?", tip: "No cell has both numbers underlined: there is always a move that beats what the other did. The equilibrium needs random play. See the mixed strategies world." },

    // ---- world 2: dominance
    { id: "dom-pd", world: 2, kind: "dominance", title: "Easy cuts", game: GAMES.pd, story: "Click a row or a column to cross it out if some other strategy is strictly better against everything the other player might do.", goal: "Cross out every strategy that can never be right.", tip: "Defect beats Cooperate for both players, whatever the other does. Rational players never cooperate in a one-shot dilemma." },
    { id: "dom-textbook", world: 2, kind: "dominance", title: "Cut, then cut again", game: GAMES.textbook, story: "Some cuts only become possible after other cuts. Start with whatever is dominated now, then look again at the smaller table.", goal: "Keep cutting until one cell is left.", tip: "Iterated elimination: once a strategy is gone, nobody will play it, so other strategies can become dominated. The order does not change the final answer." },
    { id: "dom-trap", world: 2, kind: "dominance", title: "The tie trap", game: GAMES.trap, story: "Watch out. A strategy is only dominated if another one is strictly better against every move. A tie is not enough.", goal: "Cross out only what is truly dominated, until nothing else can go.", tip: "Weak dominance (better or equal) is not the same. Cutting weakly dominated strategies can remove equilibria, so the safe tool is strict dominance." },
    { id: "tt-1", world: 2, kind: "twothirds", title: "Guess 2/3 of the average", mix: [5, 3, 2], size: 20, seed: 7, story: "20 players and you each pick a number from 0 to 100. The winner is closest to 2/3 of the average of all picks. Level-0 players pick at random, level-1 players answer them, and so on.", goal: "Win: be closer to 2/3 of the average than any bot.", tip: "Do not pick the perfect-logic answer, pick the best reply to the crowd you actually face. Each level of thinking multiplies by 2/3." },
    { id: "tt-2", world: 2, kind: "twothirds", title: "A smarter crowd", mix: [1, 3, 4, 2], size: 24, seed: 11, story: "This crowd has done the maths. Most of them pick the level-1, 2 or 3 answers.", goal: "Win again. Adjust for how deep this crowd thinks.", tip: "The Nash equilibrium is 0, but you win by being one step ahead of the crowd, not ten. Too clever loses." },

    // ---- world 3: mixed strategies
    { id: "adapt-mp", world: 3, kind: "adaptive", title: "Matching pennies vs the tracker", game: mpGame, prior: [8, 2], rounds: 30, sharpness: 8, seed: 5, stars: [-2, 3, 7], story: "You win a point when the coins differ, the bot wins when they match. The bot tracks how often you play Heads and aims to match your habit. It starts out believing you love Heads.", goal: "Play 30 rounds and finish with a score of -2 or better.", tip: "Any bias gets exploited. The equilibrium is a fair coin: 1/2 each, which no tracker can beat. If you can read the bot's belief, you can do even better." },
    { id: "adapt-rps", world: 3, kind: "adaptive", title: "Rock, paper, scissors vs the tracker", game: rpsGame, prior: [6, 2, 2], rounds: 30, sharpness: 8, seed: 9, stars: [-2, 2, 5], story: "The bot watches your move counts and plays what beats your most common move. It starts out believing you love Rock.", goal: "Play 30 rounds and finish with a score of -2 or better.", tip: "The equilibrium is 1/3 each. Anything else gives the bot an edge. The tracker is beatable only if you change habits faster than it learns them." },
    { id: "mix-asym", world: 3, kind: "indifference", title: "Make them indifferent: lopsided pennies", game: GAMES.asym, youLabels: ["Heads", "Tails"], lineLabels: ["Opponent plays Heads", "Opponent plays Tails"], yLabel: "Opponent's expected payoff", tol: 0.02, story: "You are the row player. Heads-Heads pays you 2, Tails-Tails pays you 1, a mismatch costs you 1. Drag your mix p (the chance you play Heads). The chart shows what each of your opponent's pure moves earns them.", goal: "Set p so that both of their moves earn the same.", tip: "In a mixed equilibrium you pick p to make the other player indifferent. Then they cannot gain by changing, and you cannot be exploited. Here p = 2/5, not 1/2." },
    { id: "mix-penalty", world: 3, kind: "indifference", title: "The penalty kick", game: GAMES.penalty, youLabels: ["Kick left", "Kick right"], lineLabels: ["Keeper dives left", "Keeper dives right"], yLabel: "Chance the keeper saves it", tol: 0.02, story: "The kicker is stronger on the left, so the keeper dives left more often. A kick to the left scores 58% if the keeper guesses left and 95% if not. A kick to the right scores 93% or 70%.", goal: "As the kicker, find the chance of kicking left that leaves the keeper indifferent.", tip: "The kicker aims left only about 38% of the time even though the left is the stronger side. Real penalty data from football looks like this." },
    { id: "mix-bos", world: 3, kind: "indifference", title: "Battle of the sexes, mixed", game: GAMES.bos, youLabels: ["Opera", "Football"], lineLabels: ["They choose Opera", "They choose Football"], yLabel: "Their expected payoff", tol: 0.02, story: "The same battle of the sexes game has a third equilibrium where both players randomise. You are the one who prefers the opera. Find your mix.", goal: "Find the chance of choosing Opera that makes your partner indifferent.", tip: "The mixed equilibrium is p = 3/5 for you. It is worse for both than either pure equilibrium. Mixing is a last resort." },

    // ---- world 4: game trees
    { id: "tree-entry", world: 4, kind: "tree", title: "The empty threat", players: ["Entrant", "Incumbent"], tree: entry, story: "A new firm decides whether to enter a market. The existing firm says it will fight a price war. Payoffs are (entrant, incumbent). Start at the end of the tree: click the best move at each decision, working backwards.", goal: "Solve the tree from the bottom up.", tip: "Fighting is not credible: once the entrant is in, sharing pays the incumbent 2 and fighting pays -1. The threat should not scare anyone, so the entrant enters." },
    { id: "tree-commit", world: 4, kind: "tree", title: "A credible threat", players: ["Entrant", "Incumbent"], tree: entryCommit, story: "Now the incumbent can build spare capacity before the entrant decides. It costs 1, but it makes a price war cheaper.", goal: "Solve the tree from the bottom up.", tip: "Commitment changes the later incentives. After building, fighting is the best reply, so the threat is credible and the entrant stays out." },
    { id: "tree-ultimatum", world: 4, kind: "tree", title: "The ultimatum game", players: ["Proposer", "Responder"], tree: ultimatum, story: "A proposer splits 10 coins. The responder accepts, or both get nothing.", goal: "Solve the tree from the bottom up.", tip: "Backward induction says offer the minimum: any positive amount beats nothing. Real people reject low offers, which is why the next level exists." },
    { id: "ult-play", world: 4, kind: "ultimatum", title: "Ultimatum against a real responder", pie: 10, thresholds: [3, 3, 3, 3, 3, 3, 3, 3], stars: [40, 47, 50], story: "Be the proposer for 8 rounds. This responder accepts any offer at or above a hidden limit and rejects everything below it. Find the limit.", goal: "Earn at least 40 coins over 8 rounds.", tip: "The textbook answer is to offer 1, but this responder rejects that. Good play probes the limit: offering too little costs a round, offering too much costs coins." },
    { id: "tree-centipede", world: 4, kind: "tree", title: "The centipede", players: ["Player 1", "Player 2"], tree: centipede, story: "Players alternate. Take the pot now or pass and let it grow. Payoffs are (player 1, player 2). Passing all the way would give (3, 3).", goal: "Solve the tree from the bottom up.", tip: "At the last node taking is better, so the one before it should take too, and so on all the way back. Player 1 takes immediately, though both could do better." },
    { id: "tree-barg-half", world: 4, kind: "tree", title: "Bargaining against the clock", players: ["Proposer", "Responder"], tree: bargainHalf, story: "A pie of 10 is split. If the responder rejects, the pie shrinks to 5 and the responder makes the final offer, keeping 4 and giving 1.", goal: "Solve the tree from the bottom up.", tip: "The responder can walk away to 4, so any offer below 5 is rejected. Waiting is costly for both, which is what disciplines the first offer." },
    { id: "tree-barg-slow", world: 4, kind: "tree", title: "A pie that shrinks slowly", players: ["Proposer", "Responder"], tree: bargainMost, story: "This time the pie only shrinks from 10 to 8 if the responder rejects. The responder then keeps 7 and gives 1.", goal: "Solve the tree from the bottom up.", tip: "The less waiting hurts, the more the patient side demands. In Rubinstein's bargaining model the share depends on how fast the pie shrinks." },

    // ---- world 5: auctions
    { id: "auc-second", world: 5, kind: "second", title: "Second-price auction", bidders: 4, rounds: 10, seed: 31, stars: [0.6, 0.85, 1], story: "Sealed bids. The highest bid wins but pays the second-highest bid. You see your private value, then bid. Three bots bid their true value. You play 10 auctions.", goal: "Match the profit of bidding your true value every time.", tip: "In a Vickrey auction, bidding your value can never be worse than any other bid. Bidding higher risks paying more than the item is worth, and bidding lower loses auctions you wanted to win." },
    { id: "auc-first-3", world: 5, kind: "first", title: "First-price auction, 3 bidders", bidders: 3, draws: 4000, seed: 5, stars: [0.9, 0.96, 0.99], story: "Now the winner pays their own bid. Values are random between 0 and 100. The two bots bid 2/3 of their value. You choose what share of your value to bid, then run 4000 auctions to see your average profit.", goal: "Find a bid share that earns at least 90% of the best possible average.", tip: "Bidding your full value means you win but profit nothing. With n bidders the equilibrium bid is (n-1)/n of your value. For 3 bidders that is 2/3." },
    { id: "auc-first-5", world: 5, kind: "first", title: "First-price auction, 5 bidders", bidders: 5, draws: 4000, seed: 15, stars: [0.9, 0.96, 0.99], story: "Five bidders now. The four bots bid 4/5 of their value. Run auctions with different bid shares and find the best one.", goal: "Find a bid share that earns at least 90% of the best possible average.", tip: "More competition means less shading: (n-1)/n goes from 2/3 to 4/5. With many bidders your bid approaches your value and profit shrinks towards zero." },
    { id: "auc-curse", world: 5, kind: "curse", title: "The winner's curse", draws: 4000, seed: 21, botMargin: 8, stars: [0.8, 0.9, 0.97], story: "A jar of coins is worth the same to everyone, between 50 and 150, but each of 4 bidders only sees a noisy estimate (off by up to 20). The bots shave 8 off their estimates. First, press Watch (everybody bids their raw estimate) to see what the winner pays.", goal: "Set a margin below your own estimate that earns at least 80% of the best possible average profit.", tip: "The winner is the bidder who guessed highest, so the winner is the one most likely to be wrong in the optimistic direction. Smart bidders shave their estimates before bidding." },

    // ---- world 6: commons and trust
    { id: "pub-goods", world: 6, kind: "public", title: "Public goods", params: { endowment: 20, multiplier: 1.6, players: 4 }, bots: ["conditional", "conditional", "conditional"], rounds: 8, measure: "you", stars: [205, 215, 228], story: "Four players each get 20 coins a round and choose how many to put into a shared pot. The pot is multiplied by 1.6 and split equally. Your three partners are conditional cooperators: each gives what the others gave last round.", goal: "Earn at least 205 coins over 8 rounds.", tip: "Each coin you give returns only 0.4 to you, so giving looks like a loss. But conditional cooperators copy you, so generosity is repaid. Watch the last round, though: there is no tomorrow to repay it." },
    { id: "pub-freerider", world: 6, kind: "public", title: "The free rider", params: { endowment: 20, multiplier: 1.6, players: 4 }, bots: ["conditional", "conditional", "freerider"], rounds: 8, measure: "group", stars: [720, 780, 830], story: "Same game, but one of the partners never gives anything. The conditional cooperators see the free rider and start giving less.", goal: "Get the whole group to earn at least 720 coins in total. Notice what it costs you.", tip: "Giving is a loss for you alone (each coin returns 0.4), yet everyone giving beats everyone keeping. This is the heart of a social dilemma: the group wants one thing and each person is tempted by another." },
    { id: "commons", world: 6, kind: "commons", title: "Tragedy of the commons", params: { capacity: 100, growth: 0.6, start: 100, fishers: 4 }, others: [3, 3, 3], rounds: 10, keep: 50, stars: [60, 85, 100], story: "Four fishers share a lake of up to 100 fish. Each season, every fisher asks for a catch. The fish left behind breed. Three bots each ask for 3 fish a season.", goal: "Catch at least 60 fish over 10 seasons, and leave 50 or more fish in the lake.", tip: "Past a point, extra fishing shrinks the lake and everyone's future catch. Sustainable yield is the most the lake can regrow each season." },
    { id: "stag-hunt", world: 6, kind: "hunt", title: "Building trust", rounds: 12, stars: [37, 48, 60], story: "Stag-Stag pays 6 each. Hare is safe: Hare pays 3 whatever the partner does. Stag against Hare pays you 0. Your partner is cautious. It hunts hare until it sees you choose Stag twice in a row.", goal: "Earn more than 36 points, the score for hunting hare all 12 rounds.", tip: "Trust costs something at the start. Two rounds of stag with no payoff buy ten rounds at 6 instead of 3." },
];

export const levelsOf = (world: number) => LEVELS.filter((l) => l.world === world);

// ---------------------------------------------------------------- scoring helpers for each kind

/** 1 to 3 stars from a score and three thresholds, or 0 if the first one is missed (higher is better) */
export function starsFor(value: number, stars: Stars): number {
    return value >= stars[2] ? 3 : value >= stars[1] ? 2 : value >= stars[0] ? 1 : 0;
}
/** Tournament stars: the rank counts only if the average score per round reaches the floor */
export function buildStars(l: BuildLevel, me: { rank: number; avg: number }): number {
    return me.avg >= l.minAvg ? starsForRank(me.rank, l.ranks) : 0;
}
/** For ranks (lower is better) */
export function starsForRank(rank: number, ranks: Stars): number {
    return rank <= ranks[2] ? 3 : rank <= ranks[1] ? 2 : rank <= ranks[0] ? 1 : 0;
}
/** Stars for finding things with a few wrong tries: 0 slips is 3 stars */
export const starsForTries = (wrong: number) => (wrong === 0 ? 3 : wrong <= 2 ? 2 : 1);

export function matchValue(l: MatchLevel, mine: Move[]): { you: number; bot: number; theirs: Move[]; value: number } {
    const r = replayHuman(botById(l.bot), mine, l.seed);
    return { you: r.you, bot: r.bot, theirs: r.theirs, value: l.metric === "score" ? r.you : r.you - r.bot };
}

/** Marks and checks for the Nash levels */
export function nashTruth(g: Game) {
    return { marks: bestReplyMarks(g), nash: pureNash(g) };
}

/** Dominance: is eliminating this strategy allowed right now? */
export function dominanceTruth(g: Game) {
    return iterateDominance(g);
}

/** The crowd for a two-thirds level */
export const crowdFor = (l: TwoThirdsLevel) => makeCrowd(l.mix, l.size, l.seed);
export const guessResult = (l: TwoThirdsLevel, guess: number) => twoThirds(crowdFor(l).picks, guess);
export function guessStars(l: TwoThirdsLevel, guess: number): number {
    const r = guessResult(l, guess);
    if (!r.winner) return 0;
    return r.error <= 0.75 ? 3 : r.error <= 2.5 ? 2 : 1;
}
/** The best whole-number guess against this crowd, by brute force */
export function bestGuess(l: TwoThirdsLevel): number {
    let best = 0;
    let bestErr = Infinity;
    for (let g = 0; g <= 100; g += 0.5) {
        const r = guessResult(l, g);
        if (r.winner && r.error < bestErr) {
            best = g;
            bestErr = r.error;
        }
    }
    return best;
}

/** One round against the tracking bot. Returns the bot's move, its probabilities and the payoffs. */
export function adaptiveRound(l: AdaptiveLevel, counts: number[], round: number, youMove: number, attempt = 0): { probs: number[]; bot: number; you: number } {
    const probs = adaptiveProbs(l.game.bot, counts, l.prior, l.sharpness);
    const rng = mulberry32(l.seed * 104729 + attempt * 7919 + round * 31);
    const bot = sample(probs, rng);
    return { probs, bot, you: l.game.you[youMove][bot] };
}
export function adaptiveRun(l: AdaptiveLevel, moves: number[], attempt = 0): { score: number; probs: number[][]; bots: number[] } {
    const counts = l.game.youMoves.map(() => 0);
    let score = 0;
    const probs: number[][] = [];
    const bots: number[] = [];
    moves.forEach((m, i) => {
        const r = adaptiveRound(l, counts, i, m, attempt);
        probs.push(r.probs);
        bots.push(r.bot);
        score += r.you;
        counts[m]++;
    });
    return { score, probs, bots };
}

/** The mixing level: p = chance of your first move. Opponent's expected payoff for both pure replies. */
export function indifferencePoint(l: IndifferenceLevel): number {
    return mixed2x2(l.game)!.p;
}

/** Ultimatum: accepted if the offer is at least the responder's limit */
export function ultimatumRun(l: UltimatumLevel, offers: number[]): { total: number; accepted: boolean[] } {
    const accepted = offers.map((o, i) => o >= l.thresholds[i % l.thresholds.length]);
    return { total: offers.reduce((s, o, i) => s + (accepted[i] ? l.pie - o : 0), 0), accepted };
}

/** Second-price level: the values and the bots' (truthful) bids, one row per round. */
export function secondDraws(l: SecondPriceLevel) {
    return drawValues(l.bidders, l.rounds, l.seed);
}
export function secondOutcome(values: number[], bid: number): { won: boolean; price: number; profit: number; rivals: number[] } {
    const bids = [bid, ...values.slice(1)];
    const r = secondPrice(bids);
    return { won: r.winner === 0, price: r.price, profit: r.winner === 0 ? values[0] - r.price : 0, rivals: values.slice(1) };
}
export const truthfulProfit = (l: SecondPriceLevel): number => secondDraws(l).reduce((s, v) => s + secondOutcome(v, v[0]).profit, 0);
export function secondStars(l: SecondPriceLevel, profit: number): number {
    const ref = truthfulProfit(l);
    return starsFor(profit / ref, l.stars);
}

export const firstDraws = (l: FirstPriceLevel) => drawValues(l.bidders, l.draws, l.seed);
export function firstStars(l: FirstPriceLevel, shade: number): number {
    const draws = firstDraws(l);
    return starsFor(firstPriceProfit(draws, shade).profit / bestShade(draws).profit, l.stars);
}
export const curseDraws = (l: CurseLevel) => drawCommon(l.draws, l.seed);
export function curseBest(l: CurseLevel): { margin: number; profit: number } {
    const d = curseDraws(l);
    let best = { margin: 0, profit: -Infinity };
    for (let m = 0; m <= 40; m += 0.5) {
        const p = curseProfit(d, m, l.botMargin).profit;
        if (p > best.profit) best = { margin: m, profit: p };
    }
    return best;
}
export function curseStars(l: CurseLevel, margin: number): number {
    const best = curseBest(l);
    const p = curseProfit(curseDraws(l), margin, l.botMargin).profit;
    return p <= 0 ? 0 : starsFor(p / best.profit, l.stars);
}

export const publicTotal = (l: PublicLevel, mine: number[]) => runPublicGoods(l.bots, mine, l.params);
export const commonsRun = (l: CommonsLevel, mine: number[]) => runCommons(mine, l.others, l.params);
export function commonsStars(l: CommonsLevel, mine: number[]): number {
    const r = commonsRun(l, mine);
    if (r.stocks[r.stocks.length - 1] < l.keep) return 0;
    return starsFor(r.total, l.stars);
}
export const huntRun = (mine: Hunt[]) => runHunt(mine);

/** Backward induction answers for a tree level */
export const treeTruth = (l: TreeLevel) => solveTree(l.tree);

// ---------------------------------------------------------------- checks the screens use (kept here so they can be tested)

export type Marks = { row: boolean[][]; col: boolean[][] };
export const emptyMarks = (g: Game): Marks => ({ row: g.a.map((r) => r.map(() => false)), col: g.a.map((r) => r.map(() => false)) });

/** Compare the player's underlines with the truth. Gives a hint about the first mistake. */
export function checkMarks(g: Game, m: Marks): { ok: boolean; hint: string } {
    const t = bestReplyMarks(g);
    for (let c = 0; c < g.cols.length; c++)
        for (let r = 0; r < g.rows.length; r++) {
            if (m.row[r][c] !== t.row[r][c]) return { ok: false, hint: t.row[r][c] ? `In the "${g.cols[c]}" column, the row player's biggest left-hand number is not underlined yet.` : `Look at the column "${g.cols[c]}": the row player's underlined number should be the biggest one there. One of your underlines is not.` };
        }
    for (let r = 0; r < g.rows.length; r++)
        for (let c = 0; c < g.cols.length; c++) {
            if (m.col[r][c] !== t.col[r][c]) return { ok: false, hint: t.col[r][c] ? `The column player has a best reply in the "${g.rows[r]}" row that you have not underlined. Compare the right-hand numbers along that row.` : `Look at the row "${g.rows[r]}": the column player's underlined number should be the biggest one along the row. One of your underlines is not.` };
        }
    return { ok: true, hint: "" };
}
/** Does the set of picked cells equal the set of pure Nash equilibria? */
export function checkNash(g: Game, picked: [number, number][]): { ok: boolean; hint: string } {
    const truth = pureNash(g);
    const key = (c: [number, number]) => `${c[0]},${c[1]}`;
    const want = new Set(truth.map(key));
    const got = new Set(picked.map(key));
    for (const c of picked) if (!want.has(key(c))) return { ok: false, hint: `(${g.rows[c[0]]}, ${g.cols[c[1]]}) is not an equilibrium. A cell only counts when both numbers in it are underlined.` };
    if (got.size < want.size) return { ok: false, hint: truth.length - got.size === 1 ? "There is one more equilibrium. Look for another cell where both numbers are underlined." : `There are ${truth.length - got.size} more equilibria. Look for cells where both numbers are underlined.` };
    return { ok: true, hint: "" };
}

/** Try to cross out a strategy. If it is not strictly dominated, explain why not. */
export function tryEliminate(g: Game, who: 0 | 1, s: number, rows: number[], cols: number[]): { ok: boolean; by: number; message: string } {
    const names = who === 0 ? g.rows : g.cols;
    const others = who === 0 ? g.cols : g.rows;
    const by = dominator(g, who, s, rows, cols);
    if (by >= 0) {
        const theirs = who === 0 ? cols : rows;
        const pay = (m: number, o: number) => (who === 0 ? g.a[m][o] : g.b[o][m]);
        const detail = theirs.map((o) => `vs ${others[o]}: ${pay(by, o)} > ${pay(s, o)}`).join(", ");
        return { ok: true, by, message: `${names[by]} beats ${names[s]} every time (${detail}). Crossed out.` };
    }
    const why = whyNotDominated(g, who, s, rows, cols);
    const pay = (m: number, o: number) => (who === 0 ? g.a[m][o] : g.b[o][m]);
    if (!why) return { ok: false, by: -1, message: `${names[s]} is not strictly dominated by one other strategy. Nothing beats it everywhere.` };
    const mineAlive = who === 0 ? rows : cols;
    const tied = mineAlive.find((t) => t !== s && pay(t, why.against) === pay(s, why.against));
    return { ok: false, by: -1, message: tied !== undefined ? `Not allowed. Against ${others[why.against]}, ${names[tied]} only ties with ${names[s]} (both get ${why.best}). Dominance needs strictly better against every move.` : `Not allowed. Against ${others[why.against]}, ${names[s]} gets ${why.best}, and no other strategy does better. Something is only dominated if another one beats it against every move.` };
}

/** Pick a move at a decision node in a tree level. Only nodes whose later decisions are solved can be picked. */
export function chooseTreeMove(tree: TNode, done: Set<string>, nodeId: string, move: number, players: [string, string]): { ok: boolean; message: string } {
    const node = decisions(tree).find((d) => d.id === nodeId) as Decision;
    if (!readyNodes(tree, done).includes(nodeId)) return { ok: false, message: "Work backwards. First solve the decisions that come after this one." };
    const vals = moveValues(node);
    const best = vals.reduce((b, v, i) => (v[node.player] > vals[b][node.player] ? i : b), 0);
    if (move === best) return { ok: true, message: `${players[node.player]} picks "${node.moves[move].label}" and gets ${vals[move][node.player]}.` };
    return { ok: false, message: `${players[node.player]} would get ${vals[move][node.player]} from "${node.moves[move].label}", but ${vals[best][node.player]} from "${node.moves[best].label}". Pick the move that is best for ${players[node.player]}.` };
}
