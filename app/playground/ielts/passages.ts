// Listening passages in the style of the IELTS Listening test: a short dialogue or talk, then questions.
import type { Norm } from "./check";

export type PQuestion =
    | { kind: "fill"; label: string; answers: string[]; norm: Norm; /** the words in the script that give the answer */ evidence: string }
    | { kind: "choice"; label: string; options: string[]; correct: number; evidence: string };

export type Passage = {
    id: string;
    title: string;
    /** Which part of the real test it is like */
    section: string;
    intro: string;
    speakers: [string, string];
    /** who is 0 or 1 */
    script: { who: 0 | 1; text: string }[];
    questions: PQuestion[];
};

const say = (who: 0 | 1, text: string) => ({ who, text });

export const PASSAGES: Passage[] = [
    {
        id: "hotel",
        title: "Booking a hotel room",
        section: "Section 1 · a phone call",
        intro: "A woman phones a hotel to book a room. Complete the booking form.",
        speakers: ["Receptionist", "Caller"],
        script: [
            say(0, "Good morning, Riverside Hotel. How can I help you?"),
            say(1, "Hello. I'd like to book a double room, please."),
            say(0, "Certainly. Could I take your name?"),
            say(1, "Yes, it's Sarah Whitlock."),
            say(0, "Could you spell the surname for me?"),
            say(1, "Sure. W, H, I, T, L, O, C, K."),
            say(0, "Thank you. How many nights will you be staying?"),
            say(1, "Three nights, arriving on the fourteenth of June."),
            say(0, "A double room is ninety-five pounds a night, including breakfast."),
            say(1, "That's fine. Is there parking?"),
            say(0, "Yes, there is a car park behind the hotel. It costs eight pounds a day."),
            say(1, "Lovely. My mobile number is oh seven seven double oh, nine four five, three one two."),
            say(0, "Thank you, Ms Whitlock. Your booking is confirmed."),
        ],
        questions: [
            { kind: "fill", label: "Surname:", answers: ["Whitlock"], norm: "letters", evidence: "W, H, I, T, L, O, C, K" },
            { kind: "fill", label: "Number of nights:", answers: ["3", "three"], norm: "text", evidence: "Three nights" },
            { kind: "fill", label: "Arrival date: ___ June", answers: ["14", "14th", "fourteenth"], norm: "text", evidence: "fourteenth of June" },
            { kind: "fill", label: "Room price per night: £___", answers: ["95"], norm: "number", evidence: "ninety-five pounds a night" },
            { kind: "fill", label: "Car park, per day: £___", answers: ["8"], norm: "number", evidence: "eight pounds a day" },
            { kind: "fill", label: "Mobile number:", answers: ["07700945312"], norm: "phone", evidence: "oh seven seven double oh, nine four five, three one two" },
        ],
    },
    {
        id: "gym",
        title: "Joining a gym",
        section: "Section 1 · a conversation",
        intro: "A man asks about membership at a gym.",
        speakers: ["Staff member", "Customer"],
        script: [
            say(0, "Welcome to FitZone. Are you interested in membership?"),
            say(1, "Yes. What types do you offer?"),
            say(0, "We have three: Basic, Standard and Premium. Basic is twenty-five pounds a month and includes the gym only. Standard is thirty-eight pounds and also includes the swimming pool. Premium is fifty pounds and adds unlimited classes."),
            say(1, "I'd like to swim regularly, but I don't do classes."),
            say(0, "Then Standard is best for you. There is a joining fee of twenty pounds, but it's free this month."),
            say(1, "Great. When can I start?"),
            say(0, "You can come in from next Monday, the second of September. We're open from six a.m. to ten p.m. on weekdays."),
            say(1, "And at the weekend?"),
            say(0, "Eight until six."),
        ],
        questions: [
            { kind: "choice", label: "Which membership does the man choose?", options: ["Basic", "Standard", "Premium"], correct: 1, evidence: "Then Standard is best for you" },
            { kind: "fill", label: "Standard membership, per month: £___", answers: ["38"], norm: "number", evidence: "thirty-eight pounds" },
            { kind: "choice", label: "The joining fee this month is", options: ["£20", "free", "£38"], correct: 1, evidence: "it's free this month" },
            { kind: "fill", label: "Start date:", answers: ["2 September"], norm: "date", evidence: "the second of September" },
            { kind: "fill", label: "Weekday closing time: ___ p.m.", answers: ["10", "ten"], norm: "text", evidence: "to ten p.m." },
            { kind: "fill", label: "Weekend opening time: ___ a.m.", answers: ["8", "eight"], norm: "text", evidence: "Eight until six" },
        ],
    },
    {
        id: "library",
        title: "The university library",
        section: "Section 2 · a talk",
        intro: "A librarian talks to new students. Answer the questions.",
        speakers: ["Librarian", "Librarian"],
        script: [
            say(0, "Welcome to the university library, and thank you for coming to this short introduction."),
            say(0, "The library opens at half past eight in the morning and closes at ten at night, Monday to Friday."),
            say(0, "There are four floors. The ground floor has the help desk and the computers."),
            say(0, "The second floor holds the science books, and the third floor is for silent study. Please do not talk there."),
            say(0, "You can borrow up to ten books at a time, for a period of three weeks."),
            say(0, "If a book is returned late, the fine is fifty pence a day. You can renew books online, so you should never need to pay a fine."),
            say(0, "Group study rooms must be booked at the help desk, and you can use a room for a maximum of two hours."),
        ],
        questions: [
            { kind: "fill", label: "The library opens at ___ a.m.", answers: ["8:30"], norm: "time", evidence: "half past eight" },
            { kind: "fill", label: "Number of floors:", answers: ["4", "four"], norm: "text", evidence: "four floors" },
            { kind: "choice", label: "Which floor is for silent study?", options: ["Ground floor", "Second floor", "Third floor"], correct: 2, evidence: "third floor is for silent study" },
            { kind: "fill", label: "Maximum number of books:", answers: ["10", "ten"], norm: "text", evidence: "ten books at a time" },
            { kind: "fill", label: "Fine for a late book, per day:", answers: ["50p", "50 pence", "£0.50", "50"], norm: "price", evidence: "fifty pence a day" },
            { kind: "fill", label: "Study room limit (hours):", answers: ["2", "two"], norm: "text", evidence: "maximum of two hours" },
        ],
    },
    {
        id: "sleep",
        title: "Sleep and learning",
        section: "Section 4 · an academic talk",
        intro: "A lecturer talks about a study on sleep. Answer the questions.",
        speakers: ["Lecturer", "Lecturer"],
        script: [
            say(0, "Today I'd like to talk about sleep and learning."),
            say(0, "Most adults need between seven and nine hours of sleep each night, while teenagers need between eight and ten hours."),
            say(0, "In a recent study, researchers followed five hundred university students for one term."),
            say(0, "The students who slept for less than six hours did worse in their exams than those who slept for more than eight."),
            say(0, "The biggest effect was on memory: tired students remembered about forty per cent less new information."),
            say(0, "The researchers also found that drinking coffee late in the day made it harder to fall asleep."),
            say(0, "Their main recommendation was to keep a regular bedtime, even at weekends."),
        ],
        questions: [
            { kind: "fill", label: "Teenagers need eight to ___ hours of sleep.", answers: ["10", "ten"], norm: "text", evidence: "eight and ten hours" },
            { kind: "fill", label: "Number of students in the study:", answers: ["500", "five hundred"], norm: "text", evidence: "five hundred university students" },
            { kind: "choice", label: "What did poor sleep affect most?", options: ["Concentration", "Memory", "Mood"], correct: 1, evidence: "biggest effect was on memory" },
            { kind: "fill", label: "Tired students remembered ___ % less.", answers: ["40", "forty"], norm: "text", evidence: "forty per cent less" },
            { kind: "choice", label: "What was the main recommendation?", options: ["Drink less coffee", "Start lessons later", "Keep a regular bedtime"], correct: 2, evidence: "keep a regular bedtime" },
        ],
    },
    {
        id: "study-group",
        title: "Planning a presentation",
        section: "Section 3 · two students",
        intro: "Two students plan a class presentation. Choose the correct answers.",
        speakers: ["Maya", "Tom"],
        script: [
            say(0, "Have you decided on a topic for the presentation?"),
            say(1, "I was thinking of renewable energy, but it's very broad."),
            say(0, "True. What about focusing on solar power in developing countries?"),
            say(1, "Good idea, there's plenty of data on that. Should we divide the work?"),
            say(0, "I'll do the introduction and the research on costs. Could you cover the environmental benefits?"),
            say(1, "Sure. And we can write the conclusion together. When shall we meet?"),
            say(0, "The library is closed on Sunday, so Saturday morning?"),
            say(1, "I have football until eleven. How about two o'clock?"),
            say(0, "Fine. Let's meet at two on Saturday, in the café."),
        ],
        questions: [
            { kind: "choice", label: "What topic will they present?", options: ["Wind farms in Europe", "Solar power in developing countries", "Nuclear power"], correct: 1, evidence: "solar power in developing countries" },
            { kind: "choice", label: "Who will research the costs?", options: ["Maya", "Tom", "Both of them"], correct: 0, evidence: "I'll do the introduction and the research on costs" },
            { kind: "choice", label: "What will Tom cover?", options: ["The introduction", "The environmental benefits", "The conclusion"], correct: 1, evidence: "Could you cover the environmental benefits" },
            { kind: "choice", label: "When will they meet?", options: ["Saturday at 11 a.m.", "Saturday at 2 p.m.", "Sunday at 2 p.m."], correct: 1, evidence: "Let's meet at two on Saturday" },
            { kind: "fill", label: "Where will they meet?", answers: ["café", "cafe", "the café", "the cafe"], norm: "text", evidence: "in the café" },
        ],
    },
    {
        id: "museum",
        title: "City Museum tour",
        section: "Section 2 · a talk",
        intro: "A guide welcomes visitors to a museum. Complete the notes.",
        speakers: ["Guide", "Guide"],
        script: [
            say(0, "Good morning, everyone, and welcome to the City Museum."),
            say(0, "Our tour starts at a quarter past ten and lasts about ninety minutes."),
            say(0, "Tickets are twelve pounds fifty for adults. Children under five go in free."),
            say(0, "We begin in the Roman gallery on the ground floor. Photography is not allowed in this gallery, but you can take photos everywhere else."),
            say(0, "The gift shop is on the first floor, next to the café."),
            say(0, "Please keep your bags with you, as the cloakroom is closed today."),
        ],
        questions: [
            { kind: "fill", label: "The tour starts at:", answers: ["10:15"], norm: "time", evidence: "quarter past ten" },
            { kind: "fill", label: "Length of the tour (minutes):", answers: ["90", "ninety"], norm: "text", evidence: "ninety minutes" },
            { kind: "fill", label: "Adult ticket: £___", answers: ["12.50"], norm: "price", evidence: "twelve pounds fifty" },
            { kind: "choice", label: "Photography is not allowed in the ___ gallery.", options: ["Roman", "Egyptian", "Modern"], correct: 0, evidence: "Roman gallery on the ground floor" },
            { kind: "choice", label: "The gift shop is on the", options: ["ground floor", "first floor", "second floor"], correct: 1, evidence: "gift shop is on the first floor" },
        ],
    },
];
