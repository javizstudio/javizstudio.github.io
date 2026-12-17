// Poker School: the seven worlds and their levels.
// A level is a round of five questions. Each question is checked by a pure function (see questions.ts).

import { rng, type Rng } from "./cards";
import * as Q from "./questions";
import type { Question } from "./questions";

export type World = { id: number; title: string; icon: string; blurb: string };
export type Level = {
    id: string;
    world: number;
    title: string;
    /** short lesson shown before the round */
    lesson: string[];
    gen: (r: Rng, i: number) => Question;
    /** which side tool to show: a chart, a bankroll graph or nothing */
    tool?: "chart" | "bankroll";
};

export const ROUND = 5;
/** right answers needed to pass a level (3 stars for all five, 2 for four, 1 for three) */
export const PASS = 3;

export const WORLDS: World[] = [
    { id: 1, title: "Rules and hand rankings", icon: "🃏", blurb: "Rank hands, pick the winner, use kickers and split pots." },
    { id: 2, title: "Outs and the rule of 2 and 4", icon: "🎯", blurb: "Count the cards that help you and turn them into a chance." },
    { id: 3, title: "Pot odds and expected value", icon: "⚖️", blurb: "Is the price right? Call or fold, scored by EV." },
    { id: 4, title: "Preflop and position", icon: "🪑", blurb: "Which hands to play from which seat. A chart is a guide, not a law." },
    { id: 5, title: "Postflop play", icon: "🌊", blurb: "Board texture, bet sizes, value bets, bluffs and fold equity." },
    { id: 6, title: "Opponents", icon: "🧑‍🤝‍🧑", blurb: "Four kinds of players. Change your plan to beat each one." },
    { id: 7, title: "Bankroll, variance and habits", icon: "📈", blurb: "Why good players still lose, and how to protect yourself." },
];

export const LEVELS: Level[] = [
    {
        id: "w1-rank",
        world: 1,
        title: "Name the hand",
        lesson: [
            "A Texas Hold'em hand is the best five cards out of seven: your two hole cards plus five shared board cards.",
            "From strongest to weakest: straight flush, four of a kind, full house, flush, straight, three of a kind, two pair, one pair, high card.",
            "An ace can be high (10-J-Q-K-A) or low (A-2-3-4-5, the lowest straight, called the wheel). K-A-2-3-4 is not a straight.",
        ],
        gen: Q.qName,
    },
    {
        id: "w1-winner",
        world: 1,
        title: "Pick the winner",
        lesson: ["At showdown each player makes the best five-card hand from their own two cards and the board.", "Name both hands, then compare. The higher category wins. If the category is the same, compare the ranks inside it."],
        gen: Q.qWinner,
    },
    {
        id: "w1-kicker",
        world: 1,
        title: "Kickers",
        lesson: ["A kicker is a side card that is not part of the pair, trips or other main combination.", "With the same pair, the higher kicker wins. If the kickers match, compare the next one, up to five cards in all.", "Sometimes the board has better cards than both kickers. Then nobody's kicker matters and the pot is split."],
        gen: Q.qKicker,
    },
    {
        id: "w1-tricky",
        world: 1,
        title: "Straights, flushes and the wheel",
        lesson: ["Flush beats straight. Full house beats flush.", "A-2-3-4-5 is a five-high straight, the lowest one. 6-high beats it.", "Straight flushes beat everything except a higher straight flush."],
        gen: Q.qTricky,
    },
    {
        id: "w1-split",
        world: 1,
        title: "Split pots and side pots",
        lesson: ["If the best hands are equal (suits never break ties), the pot is split. When the board itself is the best hand, everyone \"plays the board\".", "When a player is all-in for less, a side pot is made. The short stack can only win from each player as much as it put in."],
        gen: (r, i) => (i < 2 ? Q.qTie(r, i) : i === 2 ? Q.qSplitChips(r, i) : Q.qSidePot(r, i - 3)),
    },
    {
        id: "w2-count",
        world: 2,
        title: "Count the outs",
        lesson: ["An out is an unseen card that makes your hand better.", "A flush draw has 9 outs: 13 cards in the suit minus the 4 you can see.", "A pocket pair has 2 outs to make a set. Count unseen cards only."],
        gen: Q.qCountFlush,
    },
    {
        id: "w2-straight",
        world: 2,
        title: "Straight draws",
        lesson: ["Open-ended straight draw: 8 outs (two ranks, 4 cards each). Gutshot: 4 outs. A draw at the edge, like A-K-Q-J, has only 4.", "A flush draw plus an open-ended straight draw is a combo draw: 15 outs, because two cards count twice."],
        gen: Q.qCountStraight,
    },
    {
        id: "w2-pick",
        world: 2,
        title: "Tap the outs",
        lesson: ["Tap every card that completes the hand. Each rank has four cards, and each suit has thirteen.", "Cards you can already see are not outs."],
        gen: Q.qPickOuts,
    },
    {
        id: "w2-rule",
        world: 2,
        title: "The rule of 4 and 2",
        lesson: ["Flop to river (two cards to come): chance to hit is about outs x 4, in percent.", "Turn to river (one card to come): about outs x 2.", "This is a quick estimate you can do at the table."],
        gen: Q.qRule,
    },
    {
        id: "w2-exact",
        world: 2,
        title: "How good is the rule?",
        lesson: ["Exact chance with two cards to come: 1 - (unseen - outs)/unseen x (unseen - 1 - outs)/(unseen - 1), with 47 unseen cards on the flop.", "Example: 9 outs on the flop is 35.0% exactly. The rule says 36%. With 15 outs the rule says 60% but the truth is 54.1%, so it over-counts as outs grow."],
        gen: Q.qExact,
    },
    {
        id: "w3-req",
        world: 3,
        title: "Pot odds",
        lesson: ["Pot odds are the price of a call. You must put in C chips to win a pot of P.", "The equity you need to break even is C / (P + C), where P already includes the bet you face.", "Example: pot 100, a bet of 50. You call 50 into 150. You need 50 / 200 = 25%."],
        gen: Q.qRequired,
    },
    {
        id: "w3-callfold",
        world: 3,
        title: "Call or fold?",
        lesson: ["Call when your equity is higher than the equity the price needs. Fold when it is lower.", "This is the same idea as expected value in Quant Arena. A call is good when its EV is above zero."],
        gen: Q.qCallFold,
    },
    {
        id: "w3-ev",
        world: 3,
        title: "Expected value in chips",
        lesson: ["EV of a call = equity x (pot + call) - call. Folding is worth 0.", "Positive EV does not mean you win this time. It means the decision wins over many hands."],
        gen: Q.qEvNumber,
    },
    {
        id: "w3-implied",
        world: 3,
        title: "Implied odds",
        lesson: ["Sometimes the pot odds are too low, but you can win more chips on later streets when you hit. These are implied odds.", "Break-even extra = call / hit chance - pot - call.", "Implied odds are guesses about what the opponent will pay. Count only chips you are likely to win."],
        gen: Q.qImplied,
    },
    {
        id: "w3-raise",
        world: 3,
        title: "Fold, call or raise?",
        lesson: ["A raise wins in two ways: the opponent folds, or you win a bigger pot.", "EV of a raise = fold% x pot + call% x (equity x final pot - your chips). The first part is your fold equity.", "Mixing bluffs and value so you are hard to read is part of Game Theory Gym."],
        gen: Q.qBestOption,
    },
    {
        id: "w4-facts",
        world: 4,
        title: "Starting-hand maths",
        lesson: ["There are 1,326 different two-card hands: 6 pairs of each rank (78 pairs in all), 4 suited and 12 offsuit combinations of each non-pair.", "Pocket pair: 3/51 = 5.9%. Suited: 12/51 = 23.5%. A particular pair like AA: 6/1,326 = 0.45%."],
        gen: Q.qPreflopFacts,
    },
    {
        id: "w4-late",
        world: 4,
        title: "Late position: cutoff and button",
        lesson: ["Position is acting after your opponents. You see what they do first, so you can play more hands from late seats.", "A chart is a guide. Real tables, stack sizes and opponents change what is best.", "A common 6-max chart opens about 25% from the cutoff and 40% from the button."],
        gen: Q.qChartLate,
        tool: "chart",
    },
    {
        id: "w4-early",
        world: 4,
        title: "Early position",
        lesson: ["Under the gun, five players act after you. Someone is likely to have a strong hand. Open about 12 to 15% of hands.", "Suited aces, big pairs and broadway cards are the core. Offsuit trash is folded."],
        gen: Q.qChartEarly,
        tool: "chart",
    },
    {
        id: "w4-mixed",
        world: 4,
        title: "Chart trainer: all seats",
        lesson: ["Only clear decisions are asked here. Close hands are where good players disagree.", "Notice how the same hand can be a fold in one seat and a raise in another."],
        gen: Q.qChartMixed,
        tool: "chart",
    },
    {
        id: "w5-texture",
        world: 5,
        title: "Read the board",
        lesson: ["A dry board has few draws, for example K-7-2 of different suits. A wet board has many, for example 9-8-6 with two hearts.", "A paired board has two cards of the same rank.", "Wetness: three of a suit or three connected cards make a board wet."],
        gen: Q.qTexture,
    },
    {
        id: "w5-sizing",
        world: 5,
        title: "Bet sizing and texture",
        lesson: ["A continuation bet (c-bet) is a bet on the flop by the player who raised before the flop.", "Guideline: bet small on dry boards (about 1/3 pot) and bigger on wet boards (about 2/3 to 3/4 pot).", "Bigger bets make draws pay more, and make weak hands fold."],
        gen: Q.qSizing,
    },
    {
        id: "w5-breakeven",
        world: 5,
        title: "Fold equity: the bluff maths",
        lesson: ["A bluff wins when the opponent folds. Fold equity is the chance they fold.", "Break-even fold% = bet / (pot + bet). A half-pot bet needs 33% folds. A pot-sized bet needs 50%."],
        gen: Q.qBreakEven,
    },
    {
        id: "w5-bluffsize",
        world: 5,
        title: "Choose a bluff size",
        lesson: ["If the opponent folds F% of the time, a pure bluff of size B earns F x pot - (1 - F) x B.", "Smaller bets need fewer folds. That is why a small bluff works against players who fold a lot."],
        gen: Q.qBluffSize,
    },
    {
        id: "w5-river",
        world: 5,
        title: "Value bet, check or bluff?",
        lesson: ["Value bet when you beat most hands that call.", "Check when you win sometimes but a bet would be called mostly by better hands.", "Bluff only with hands that cannot win a showdown, and only when the fold chance is enough."],
        gen: Q.qRiverPlan,
    },
    {
        id: "w5-semi",
        world: 5,
        title: "Semi-bluffs",
        lesson: ["A semi-bluff bets a drawing hand. You can win by folds or by hitting.", "Fold equity plus draw equity often makes a bet better than calling or checking."],
        gen: Q.qSemiBluff,
    },
    {
        id: "w6-style",
        world: 6,
        title: "Meet the players",
        lesson: ["Tight players play few hands, loose players play many.", "Passive players call, aggressive players bet and raise.", "Four bots at the free-play table: the Rock (tight-passive), the Maniac (loose-aggressive), the Station (calls everything) and the Regular (tight-aggressive)."],
        gen: Q.qWhichStyle,
    },
    {
        id: "w6-bluffvs",
        world: 6,
        title: "Bluff, or not?",
        lesson: ["Against a player who folds too little, a bluff costs money. Against a player who folds a lot, it makes money.", "The break-even fold rate is bet / (pot + bet). Compare it with the player's fold rate."],
        gen: Q.qBluffVs,
    },
    {
        id: "w6-adjust",
        world: 6,
        title: "Adjust your plan",
        lesson: ["Bluff less against calling stations. Value bet more and bigger.", "Respect the Rock when it raises. Steal from it when it checks.", "Let the Maniac bluff into your good hands."],
        gen: Q.qAdjust,
    },
    {
        id: "w6-ev",
        world: 6,
        title: "The price of a bluff",
        lesson: ["Use the real fold rates of each style. A bluff that earns 50 chips against the Rock loses almost as much against the Station.", "That is the whole point of adjusting."],
        gen: Q.qBluffEv,
    },
    {
        id: "w7-variance",
        world: 7,
        title: "Variance is large",
        lesson: ["Even a winning player is behind much of the time. Results swing a lot because the standard deviation is far larger than the winrate.", "After n blocks of 100 hands, the mean is winrate x n and the spread is sd x sqrt(n). Chance to be behind = Phi(-mean / spread)."],
        gen: Q.qBehind,
        tool: "bankroll",
    },
    {
        id: "w7-ruin",
        world: 7,
        title: "Risk of ruin",
        lesson: ["Risk of ruin is the chance to lose your whole bankroll. For a winner with winrate w and standard deviation s it is about exp(-2 x w x bankroll / s²).", "A bigger bankroll cuts the risk fast. This is a model and your real winrate is not known exactly."],
        gen: Q.qBankroll,
        tool: "bankroll",
    },
    {
        id: "w7-sample",
        world: 7,
        title: "How much data is enough?",
        lesson: ["Your measured winrate is noisy. Its standard error is sd / sqrt(n).", "It takes many thousands of hands to tell a small edge from luck. Do not judge yourself on one session."],
        gen: Q.qSample,
        tool: "bankroll",
    },
    {
        id: "w7-habits",
        world: 7,
        title: "Tilt and good habits",
        lesson: ["Tilt is playing worse because of emotion. Take breaks and quit when you are tired or angry.", "Judge decisions, not results. Review hands. Play only with money you can afford to lose, and this game uses play chips only."],
        gen: Q.qHabit,
    },
];

export function makeRound(level: Level, seed: number): Question[] {
    const r = rng(seed);
    const out: Question[] = [];
    for (let i = 0; i < ROUND; i++) {
        // some generators pick from a short list: ask again if the question is already in the round
        let q = level.gen(r, i);
        for (let tries = 0; tries < 50 && out.some((o) => o.id === q.id || o.prompt === q.prompt); tries++) q = level.gen(r, i);
        out.push(q);
    }
    return out;
}

export const starsFor = (right: number) => (right >= ROUND ? 3 : right >= ROUND - 1 ? 2 : right >= PASS ? 1 : 0);
export const passed = (right: number) => right >= PASS;
export const levelsOf = (world: number) => LEVELS.filter((l) => l.world === world);
