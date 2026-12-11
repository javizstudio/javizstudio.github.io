"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { LayoutGrid, List, Search, Shapes } from "lucide-react";

const activities = [
    {
        href: "/playground/typing-shark",
        icon: "🦈",
        title: "Typing Shark",
        description: "Type fast to catch words before the shark escapes!",
        tags: ["Kids", "Typing"],
        edge: "oklch(0.78 0.12 235)",
    },
    {
        href: "/playground/chinese-flashcards",
        icon: "🀄",
        title: "Chinese Flash Cards",
        description: "Learn every HSK 1 & HSK 2 word, topic by topic!",
        tags: ["Language"],
        edge: "oklch(0.72 0.14 30)",
    },
    {
        href: "/playground/chinese-words",
        icon: "🏮",
        title: "Chinese Top Words",
        description: "Learn the 30, 100, 300 and then 1000 most common Chinese words, 10 at a time. Flip cards, quizzes and listening, with spaced review so words stick.",
        tags: ["Language", "Path"],
        edge: "oklch(0.68 0.19 25)",
    },
    {
        href: "/playground/ds-python",
        icon: "🐍",
        title: "Data Structures in Python",
        description: "Write a Stack, a linked list, a hash table, a search tree, a heap and graph searches in real Python. Hidden tests check your code, and how fast it is.",
        tags: ["Programming", "Path"],
        edge: "oklch(0.8 0.12 130)",
    },
    {
        href: "/playground/redis-lab",
        icon: "🧰",
        title: "Redis Lab",
        description: "Type real Redis commands against a simulator: strings, lists, hashes, sets, sorted sets, expiry, pub/sub and streams. See what each command costs.",
        tags: ["Programming", "Data"],
        edge: "oklch(0.7 0.18 25)",
    },
    {
        href: "/playground/kafka-lab",
        icon: "📨",
        title: "Kafka Lab",
        description: "Run a tiny Kafka cluster: topics, partitions, key hashing, consumer groups, offsets, lag and broker failures.",
        tags: ["Programming", "Data"],
        edge: "oklch(0.7 0.12 250)",
    },
    {
        href: "/playground/neetcode-path",
        icon: "🧠",
        title: "NeetCode Path",
        description: "62 classic interview problems in 15 categories, from arrays and two pointers to dynamic programming. Write real Python. Hidden tests check it, and how fast it is.",
        tags: ["Programming", "Path"],
        edge: "oklch(0.72 0.14 280)",
    },
    {
        href: "/playground/advanced-ds",
        icon: "🏗",
        title: "Advanced Data Structures",
        description: "Write a trie, union-find, Fenwick and segment trees, an LRU cache, an AVL tree, a Bloom filter and Dijkstra in real Python. Slow code is rejected.",
        tags: ["Programming", "Path"],
        edge: "oklch(0.7 0.13 200)",
    },
    {
        href: "/playground/system-design-lab",
        icon: "🏗",
        title: "System Design Lab",
        description: "Drag servers, caches, queues and databases onto a board, send traffic, then trigger spikes and failures. 34 missions from one server to a URL shortener, chat and news feed, plus an interview mode.",
        tags: ["Programming", "Cloud", "Path"],
        edge: "oklch(0.72 0.14 250)",
    },
    {
        href: "/playground/jpa-lab",
        icon: "🗄",
        title: "JPA Lab",
        description: "Arrange two transactions on a timeline and watch the SQL, row locks, deadlocks and exceptions. Isolation levels, @Version, FOR UPDATE, @Transactional and N+1.",
        tags: ["Programming", "Data", "Path"],
        edge: "oklch(0.72 0.14 235)",
    },
    {
        href: "/playground/vim-voyage",
        icon: "🦊",
        title: "Vim Voyage",
        description: "Learn Vim by moving a fox with h j k l, then collect scrolls for w, f, dd, ciw, search, macros and more. 45 map and text-trial levels, a cheat sheet and a practice buffer.",
        tags: ["Programming", "Path"],
        edge: "oklch(0.72 0.17 55)",
    },
    {
        href: "/playground/emacs-dojo",
        icon: "🪶",
        title: "Emacs Dojo",
        description: "Learn GNU Emacs in a simulated editor: kill and yank, search and replace, the mark, windows and buffers, keyboard macros, rectangles and M-x. 45 missions with a cheat sheet.",
        tags: ["Programming", "Path"],
        edge: "oklch(0.62 0.17 295)",
    },
    {
        href: "/playground/tmux-dojo",
        icon: "🥋",
        title: "tmux Dojo",
        description: "Learn tmux by doing in a simulated terminal: sessions, split panes, windows, layouts, copy mode and your own .tmux.conf. 36 missions with the real key bindings.",
        tags: ["Programming", "Path"],
        edge: "oklch(0.62 0.17 150)",
    },
    {
        href: "/playground/terraform-lab",
        icon: "🏗",
        title: "Terraform Lab",
        description: "Write .tf files and run init, plan, apply and destroy against a pretend cloud. Learn count vs for_each, modules, state mv and import, lifecycle rules, drift, locks and workspaces.",
        tags: ["Cloud", "Programming", "Path"],
        edge: "oklch(0.62 0.17 295)",
    },
    {
        href: "/playground/exposed-quest",
        icon: "🧩",
        title: "Exposed Quest",
        description: "Learn Kotlin Exposed, JetBrains' SQL library. Write real DSL and DAO code, see the SQL it generates, run it on a real database and fix the N+1 problem.",
        tags: ["Programming", "Data", "Path"],
        edge: "oklch(0.72 0.14 55)",
    },
    {
        href: "/playground/opencv-lab",
        icon: "👁",
        title: "OpenCV Lab",
        description: "Write real Python with OpenCV and NumPy in your browser. Straighten a photographed page, find lane lines, count coins and more, in 37 missions.",
        tags: ["Programming", "Data"],
        edge: "oklch(0.72 0.14 215)",
    },
    {
        href: "/playground/plot-studio",
        icon: "📈",
        title: "Plot Studio",
        description: "Learn matplotlib by writing real Python in your browser. Lines, bars, scatter and pie charts, subplots and annotations: match the target figure in 36 missions.",
        tags: ["Programming", "Data"],
        edge: "oklch(0.72 0.14 250)",
    },
    {
        href: "/playground/space-station",
        icon: "🛰️",
        title: "Space Station",
        description: "Join the crew and finish missions from Mission Control: line up the planets, spin the Earth, chase the Moon's phases, launch a satellite into orbit and dock a capsule.",
        tags: ["Kids", "Science"],
        edge: "oklch(0.55 0.2 270)",
    },
    {
        href: "/playground/body-quest",
        icon: "🫀",
        title: "Body Quest",
        description: "Build a skeleton, bend joints, follow the blood round the heart and lungs, and chase a sandwich through the body. 34 hands-on levels with stars.",
        tags: ["Kids", "Science"],
        edge: "oklch(0.68 0.2 20)",
    },
    {
        href: "/playground/time-and-money",
        icon: "⏰",
        title: "Time and Money",
        description: "Read and set a clock you can drag, plan a day, use a calendar, then count coins, pay at the shop and save for a toy. Dollars, pounds, euros, Singapore dollars or dong.",
        tags: ["Kids", "Maths"],
        edge: "oklch(0.8 0.15 80)",
    },
    {
        href: "/playground/circuit-lab",
        icon: "⚡",
        title: "Circuit Lab",
        description: "Build real circuits with batteries, bulbs, LEDs, buzzers, motors, fuses and meters. Measure volts and amps, graph Ohm's law, hear the buzzer hum and try not to burn anything out.",
        tags: ["Kids", "Science"],
        edge: "oklch(0.8 0.17 90)",
    },
    {
        href: "/playground/robo-lights",
        icon: "🤖",
        title: "Robo Lights",
        description: "Drag picture blocks to guide a little robot over tiles of different heights and light every blue bulb. Learn to turn, jump, repeat and use a P1 function, with sounds.",
        tags: ["Kids", "Programming"],
        edge: "oklch(0.72 0.15 230)",
    },
    {
        href: "/playground/how-things-work",
        icon: "🔧",
        title: "How Things Work",
        description: "Animated explanations of 12 machines: aircon, phone, telescope, fridge, microwave, motor, speaker, camera, GPS, Wi-Fi, solar panel and LED. Then order the steps, label the parts and try the experiments.",
        tags: ["Kids", "Science"],
        edge: "oklch(0.78 0.13 200)",
    },
    {
        href: "/playground/packet-quest",
        icon: "📦",
        title: "Packet Quest",
        description: "Watch packets cross a network hop by hop and open them like envelopes. Learn the layers, cables and bits, ARP, subnets, routing, TCP, UDP, DNS and NAT in 32 hands-on missions.",
        tags: ["Programming", "Cloud", "Path"],
        edge: "oklch(0.72 0.14 235)",
    },
    {
        href: "/playground/jwt-workshop",
        icon: "🪪",
        title: "JWT Workshop",
        description: "Decode and re-sign real JWTs, break alg none and a weak secret, then build a safe React and axios login with token refresh, rotation and logout against a sandboxed API.",
        tags: ["Programming", "Path"],
        edge: "oklch(0.55 0.2 280)",
    },
    {
        href: "/playground/spring-integration",
        icon: "🌱",
        title: "Spring Integration Lab",
        description: "Wire channels, filters, routers, splitters and aggregators with short commands, and watch every message hop. Learn queue, direct and pub/sub channels, wire taps and error channels.",
        tags: ["Programming"],
        edge: "oklch(0.74 0.15 150)",
    },
    {
        href: "/playground/chess-kingdom",
        icon: "♞",
        title: "Chess Kingdom",
        description: "A colourful chess course for kids: how each piece moves, the special rules, checkmate in 1 and 2 puzzles, tactics, and a game against the Baby Bot.",
        tags: ["Kids"],
        edge: "oklch(0.78 0.14 60)",
    },
    {
        href: "/playground/pattern-planet",
        icon: "🪐",
        title: "Pattern Planet",
        description: "Find the pattern for kids: red, blue, red, blue... 1, 2, 3... triangle, square, pentagon, which shape is next? Colours, numbers, letters and shapes, read aloud.",
        tags: ["Kids", "Maths"],
        edge: "oklch(0.76 0.14 330)",
    },
    {
        href: "/playground/doodle-studio",
        icon: "🎨",
        title: "Doodle Studio",
        description: "Learn to draw by tracing: lines, circles, faces, a book and a tree, then pencil shading (hatching, light and shadow), people in action (biking, swimming, studying, playing) and little story pictures (reading, playing together, a cute little wizard) with a funny meme caption. Hand-drawn look with rough.js.",
        tags: ["Kids", "Art"],
        edge: "oklch(0.78 0.14 20)",
    },
    {
        href: "/playground/terminal",
        icon: "⌨️",
        title: "Lab Terminal",
        description: "Play the Docker, EKS, AWS, Redis, Kafka and Spring Integration labs in a plain terminal, with only the keyboard. Type next for the next mission, hint for a hint, edit to change a file.",
        tags: ["Programming"],
        edge: "oklch(0.7 0.05 250)",
    },
    {
        href: "/playground/sql-quest",
        icon: "🗄",
        title: "SQL Quest",
        description: "Learn SQL from SELECT to GROUP BY, joins, CTEs, window functions with PARTITION BY, and making slow queries fast with indexes and query plans. Real SQLite runs in your browser.",
        tags: ["Data", "Programming", "Path"],
        edge: "oklch(0.72 0.12 210)",
    },
    {
        href: "/playground/quant-arena",
        icon: "📈",
        title: "Quant Arena",
        description: "Probability, statistics and game theory for quant trading interviews: expected value, Bayes, distributions, Kelly betting, Nash equilibria, and a market-making game. Simulate any answer.",
        tags: ["Data", "Maths"],
        edge: "oklch(0.72 0.14 160)",
    },
    {
        href: "/playground/git-lab",
        icon: "🌳",
        title: "Git Lab",
        description: "Learn Git by typing real commands and watching the commit graph: commit, branch, merge and fix conflicts, reset and revert, push and pull with a teammate, stash, cherry-pick and rebase.",
        tags: ["Programming", "Path"],
        edge: "oklch(0.7 0.15 40)",
    },
    {
        href: "/playground/physics",
        icon: "🧲",
        title: "Physics Playground",
        description: "Play with light, springs, throws and rivers: drag and turn mirrors to steer a laser, tune a spring's mass and stiffness, throw into the wind and swim across a drifting river.",
        tags: ["Kids", "Science"],
        edge: "oklch(0.72 0.16 150)",
    },
    {
        href: "/playground/chemistry-lab",
        icon: "⚗️",
        title: "Chemistry Lab",
        description: "Build atoms, join molecules, balance equations and mix acids to see the pH colour change. 40 levels in 6 worlds, plus a free lab.",
        tags: ["Kids", "Science"],
        edge: "oklch(0.72 0.17 160)",
    },
    {
        href: "/playground/algebra-quest",
        icon: "⚖️",
        title: "Algebra Quest",
        description: "Solve equations on a balance scale, then graph lines, flip inequality signs and factor quadratics. 37 levels plus endless practice in six worlds.",
        tags: ["Kids", "Maths"],
        edge: "oklch(0.72 0.15 230)",
    },
    {
        href: "/playground/math-tricks",
        icon: "🎩",
        title: "Math Magic",
        description: "Learn 29 mental-maths tricks like ×11, squaring 5s and any date's weekday. See why each works, then race the clock.",
        tags: ["Kids", "Maths"],
        edge: "oklch(0.70 0.20 305)",
    },
    {
        href: "/playground/rubik-cube",
        icon: "🧊",
        title: "Cube Coach",
        description: "Learn to solve a real 3x3 Rubik's cube, one layer at a time. 26 short lessons, a coach that names your step, and a timer with average of 5.",
        tags: ["Kids", "Path"],
        edge: "oklch(0.72 0.17 85)",
    },
    {
        href: "/playground/pandas-dojo",
        icon: "🐼",
        title: "Pandas Dojo",
        description: "Write real pandas code in your browser. 45 missions on a coffee-shop dataset: filtering, cleaning, groupby, merges, time series and speed. Every answer is checked on hidden data too.",
        tags: ["Data", "Programming", "Path"],
        edge: "oklch(0.72 0.14 150)",
    },
    {
        href: "/playground/game-theory",
        icon: "♟️",
        title: "Game Theory Gym",
        description: "Play the prisoner's dilemma against bots and enter a tournament. Click best replies in payoff tables, solve game trees, bid in auctions and watch a public good collapse.",
        tags: ["Maths"],
        edge: "oklch(0.62 0.19 275)",
    },
    {
        href: "/playground/ds-lab",
        icon: "🧱",
        title: "Data Structure Lab",
        description: "Learn arrays, stacks, queues, linked lists, hash maps, trees, heaps and graphs by running commands and watching the steps each one costs.",
        tags: ["Programming"],
        edge: "oklch(0.8 0.1 190)",
    },
    {
        href: "/playground/ielts",
        icon: "🎧",
        title: "IELTS Vocab and Listening",
        description: "Memorise 112 IELTS words with spaced-repetition cards and quizzes, and train your ears with numbers, dates, spelled names and short talks.",
        tags: ["Language"],
        edge: "oklch(0.78 0.11 260)",
    },
    {
        href: "/playground/math-p1",
        icon: "🦁",
        title: "Maths with Leo",
        description: "Primary 1 maths for Singapore: counting, adding, time, money, shapes and more, with stars, stickers and read-aloud.",
        tags: ["Kids", "Maths"],
        edge: "oklch(0.82 0.12 70)",
    },
    {
        href: "/playground/tsanim-captain",
        icon: "🎬",
        title: "Tsanim Captain",
        description: "Learn the tsanim animation engine by writing real scenes: shapes, transforms, text, maths, trackers and 3D.",
        tags: ["Programming", "Path"],
        edge: "oklch(0.76 0.13 340)",
    },
    {
        href: "/playground/tsanim-playground",
        icon: "🧪",
        title: "Tsanim Playground",
        description: "Write tsanim code and watch it animate: a Manim-style engine in your browser, with examples and video export.",
        tags: ["Programming"],
        edge: "oklch(0.74 0.12 20)",
    },
    {
        href: "/playground/piano-notes",
        icon: "🎹",
        title: "Piano Notes",
        description: "Learn to read notes and find them on the keyboard, then play simple songs along in time. Lessons teach the basic techniques.",
        tags: ["Music", "Kids"],
        edge: "oklch(0.74 0.12 300)",
    },
    {
        href: "/playground/eks-captain",
        icon: "☸️",
        title: "EKS Captain",
        description: "Zero to hero on a simulated EKS cluster: kubectl, YAML, Ingress, Helm, RBAC and Karpenter.",
        tags: ["Cloud", "Path"],
        edge: "oklch(0.8 0.1 175)",
    },
    {
        href: "/playground/python-captain",
        icon: "🐍",
        title: "Python Captain",
        description: "Learn Python by writing real code: variables, loops, functions, dicts and classes, checked by hidden tests.",
        tags: ["Programming", "Path"],
        edge: "oklch(0.8 0.13 105)",
    },
    {
        href: "/playground/tailwind-captain",
        icon: "🌬",
        title: "Tailwind Captain",
        description: "Learn Tailwind CSS by styling real pages: spacing, flexbox, grid, hover states, responsive layouts and themes.",
        tags: ["Programming", "Path"],
        edge: "oklch(0.78 0.12 215)",
    },
    {
        href: "/playground/docker-captain",
        icon: "🐳",
        title: "Docker Captain",
        description: "Learn Docker on a simulated laptop: containers, images, Dockerfiles, volumes and more.",
        tags: ["Cloud", "Path"],
        edge: "oklch(0.7 0.13 250)",
    },
    {
        href: "/playground/launch-lab",
        icon: "🚀",
        title: "Launch Lab",
        description: "Put your game site online and make it earn. Deploy on Cloudflare, log players in with Supabase, and unlock a paid world only after a verified payment webhook.",
        tags: ["Programming", "Cloud", "Path"],
        edge: "oklch(0.72 0.17 55)",
    },
    {
        href: "/playground/aws-captain",
        icon: "☁",
        title: "AWS Captain",
        description: "Get ready for the AWS Cloud Practitioner exam in a simulated AWS account: Regions, IAM, security services and more.",
        tags: ["Cloud", "Path"],
        edge: "oklch(0.78 0.15 65)",
    },
    {
        href: "/playground/nature-lab",
        icon: "🌿",
        title: "Nature Lab",
        description: "Put frog and butterfly life cycles in order, test what plants need in a garden, draw food chains and match animals to their homes. 29 levels.",
        tags: ["Kids", "Science"],
        edge: "oklch(0.72 0.17 145)",
    },
    {
        href: "/playground/weather-lab",
        icon: "⛅",
        title: "Weather Lab",
        description: "Warm the sea, make clouds, rain and rainbows, blow the wind and count the seconds to a storm. Then read the weather map and forecast tomorrow.",
        tags: ["Kids", "Science"],
        edge: "oklch(0.72 0.14 235)",
    },
    {
        href: "/playground/dino-dig",
        icon: "🦴",
        title: "Dino Dig",
        description: "Brush away sand, break rock and dig up fossil bones. Build ten famous dinosaurs, sort the time line, and tell dinosaurs from flying and sea reptiles.",
        tags: ["Kids", "Science"],
        edge: "oklch(0.72 0.14 70)",
    },
    {
        href: "/playground/fraction-pizza",
        icon: "🍕",
        title: "Fraction Pizza",
        description: "Run a pizza shop where customers order fractions. Cut, serve and compare halves, thirds and eighths, find equal fractions, add them and share fairly.",
        tags: ["Kids", "Maths"],
        edge: "oklch(0.78 0.15 55)",
    },
    {
        href: "/playground/shape-builder",
        icon: "📐",
        title: "Shape Builder",
        description: "Build shapes on a geoboard, turn angles with a protractor, find lines of symmetry, count tiles for area, fold cube nets and slide, flip and turn shapes on a grid.",
        tags: ["Kids", "Maths"],
        edge: "oklch(0.72 0.15 250)",
    },
    {
        href: "/playground/phonics-friends",
        icon: "🐥",
        title: "Phonics Friends",
        description: "Learn letter sounds with friendly animals, blend sounds into words, build words with letter tiles and read first sentences. For ages 4 to 7.",
        tags: ["Kids", "Language"],
        edge: "oklch(0.78 0.16 85)",
    },
    {
        href: "/playground/spelling-bee",
        icon: "🐝",
        title: "Spelling Bee",
        description: "A bee says a word and a sentence, and you spell it. Learn the spelling rules, fix mistakes letter by letter, and practise the Year 3 to 6 word lists.",
        tags: ["Kids", "Language"],
        edge: "oklch(0.8 0.17 85)",
    },
    {
        href: "/playground/world-explorer",
        icon: "🌍",
        title: "World Explorer",
        description: "Drag and zoom a real world map. Name continents and oceans, find countries, match capitals and flags, then fly trips and find the shortest route.",
        tags: ["Kids", "Language"],
        edge: "oklch(0.72 0.14 215)",
    },
    {
        href: "/playground/feelings-friends",
        icon: "🫶",
        title: "Feelings and Friends",
        description: "Meet twelve feelings, make faces with sliders, breathe with a growing bubble, read little stories about kind choices and keep a private feelings diary. No scores, just stickers.",
        tags: ["Kids"],
        edge: "oklch(0.82 0.12 70)",
    },
    {
        href: "/playground/stay-safe",
        icon: "🛟",
        title: "Stay Safe",
        description: "Join Pip the owl to cross the street safely, spot hazards at home, get out of a smoky house, stay private online and practise a pretend emergency call.",
        tags: ["Kids"],
        edge: "oklch(0.72 0.15 160)",
    },
    {
        href: "/playground/beat-maker",
        icon: "🥁",
        title: "Beat Maker",
        description: "Tap a grid to build drum, bass and melody loops, then press play. 25 short levels teach the beat, rests, note values and rock, dance, hip-hop and reggae grooves.",
        tags: ["Kids", "Music"],
        edge: "oklch(0.72 0.18 50)",
    },
    {
        href: "/playground/story-studio",
        icon: "🎬",
        title: "Story Studio",
        description: "Build animated stories with picture blocks. Make a cat, robot, dragon and ball move, talk, play sounds and chase each other, then play your story full screen.",
        tags: ["Kids", "Programming"],
        edge: "oklch(0.72 0.17 310)",
    },
    {
        href: "/playground/logic-lab",
        icon: "🧩",
        title: "Logic Lab",
        description: "Mini sudoku, picture puzzles, mazes with keys and doors, detective clue grids, pattern puzzles and Lights Out. Hints that explain why, and endless new puzzles.",
        tags: ["Kids", "Maths"],
        edge: "oklch(0.72 0.15 300)",
    },
    {
        href: "/playground/sketch-academy",
        icon: "✏️",
        title: "Sketch Academy",
        description: "A pencil-sketching course for teens and adults. Draw with a pencil that reacts to pressure and paper grain, then work through 42 drills on line, value, perspective, form, figure, texture and composition. Scores check accuracy, not art quality.",
        tags: ["Art", "Path"],
        edge: "oklch(0.55 0.02 260)",
    },
    {
        href: "/playground/spring-security-lab",
        icon: "🔐",
        title: "Spring Security Lab",
        description: "Edit a SecurityConfig and watch real requests walk the filter chain. 33 missions: matcher order, roles, BCrypt, JWT resource servers, CSRF, CORS and @PreAuthorize.",
        tags: ["Programming", "Path"],
        edge: "oklch(0.62 0.17 255)",
    },
    {
        href: "/playground/crypto-lab",
        icon: "🗝️",
        title: "Crypto Lab",
        description: "Run SHA-256 round by round, forge a length-extension MAC, add elliptic-curve points, leak an ECDSA key from a reused nonce, and step through a real TLS 1.3 handshake.",
        tags: ["Programming", "Path"],
        edge: "oklch(0.6 0.16 300)",
    },
    {
        href: "/playground/jooq-quest",
        icon: "🧱",
        title: "jOOQ Quest",
        description: "Write type-safe SQL in Java with jOOQ. See the SQL with its ? markers and bind values, run it on real SQLite, and check the result on hidden data.",
        tags: ["Programming", "Data", "Path"],
        edge: "oklch(0.62 0.15 250)",
    },
    {
        href: "/playground/economy-sim",
        icon: "💹",
        title: "Economy Sim",
        description: "Run a lemonade stand, clear a market, set interest rates as a central bank and trade between countries. 34 hands-on levels with sliders and charts.",
        tags: ["Maths", "Data"],
        edge: "oklch(0.72 0.15 160)",
    },
    {
        href: "/playground/money-manager",
        icon: "💰",
        title: "Money Manager",
        description: "Live your first years of adult life month by month: budget, build an emergency fund, beat debt and invest, with the maths shown. Educational, not financial advice.",
        tags: ["Maths"],
        edge: "oklch(0.72 0.17 150)",
    },
    {
        href: "/playground/poker-school",
        icon: "♠️",
        title: "Poker School",
        description: "Learn Texas Hold'em as a game of skill: hand rankings, outs, pot odds, position, bluffs and bankroll. Then play bots for play chips and see the maths of each decision.",
        tags: ["Maths"],
        edge: "oklch(0.55 0.15 150)",
    },
    {
        href: "/playground/bitcoin-lab",
        icon: "🪙",
        title: "Bitcoin Lab",
        description: "Learn how Bitcoin really works: hashes, Merkle trees, keys and addresses, UTXO transactions, mining and consensus. Mine a block, build a transaction, simulate a fork and spot the scams. Education, not investment advice.",
        tags: ["Programming", "Path"],
        edge: "oklch(0.75 0.16 70)",
    },
    {
        href: "/playground/farm-planner",
        icon: "🚜",
        title: "Farm Planner",
        description: "Plan a farm's day and week on a timeline. Learn priorities, deadlines, the critical path, sharing one tractor, and replanning when it rains.",
        tags: ["Maths"],
        edge: "oklch(0.72 0.17 140)",
    },
    {
        href: "/playground/java-concurrency",
        icon: "🧵",
        title: "Java Concurrency Lab",
        description: "Order thread steps, then let the lab try every interleaving to find lost updates, stale reads and deadlocks. 33 missions from count++ to virtual threads.",
        tags: ["Programming", "Path"],
        edge: "oklch(0.6 0.16 30)",
    },
    {
        href: "/playground/stats-lab",
        icon: "📊",
        title: "Stats Lab",
        description: "Statistics for data work. Read histograms and box plots, run central limit, confidence interval and A/B peeking simulations, and catch Simpson's paradox and p-hacking.",
        tags: ["Data", "Maths"],
        edge: "oklch(0.6 0.15 250)",
    },
    {
        href: "/playground/sheet-school",
        icon: "📗",
        title: "Sheet School",
        description: "Learn spreadsheets in a real working grid: formulas, fill with $ references, IF, SUMIFS, VLOOKUP and XLOOKUP, dates, PMT, pivot tables and charts. 40 missions that test your formulas on hidden data.",
        tags: ["Data"],
        edge: "oklch(0.6 0.15 150)",
    },
    {
        href: "/playground/history-time-machine",
        icon: "⏳",
        title: "History Time Machine",
        description: "Travel from the Big Bang and the dinosaurs to the first stone tools and the Moon landing. Drag a zoomable timeline, place events, spot myths and collect stamps in your time passport.",
        tags: ["Kids"],
        edge: "oklch(0.7 0.14 80)",
    },
    {
        href: "/playground/ear-trainer",
        icon: "👂",
        title: "Ear Trainer",
        description: "Learn notes, scales, intervals and chords, then train your ears with intervals, chords, melody and rhythm dictation. 33 missions, endless drills that bring back what you miss.",
        tags: ["Music", "Kids"],
        edge: "oklch(0.62 0.17 320)",
    },
    {
        href: "/playground/house-architect",
        icon: "🏠",
        title: "House Architect",
        description: "Learn how houses are designed and built. Place rooms on a floor plan, size beams, shade windows from the sun and pick roofs for the climate. 34 levels in 7 worlds.",
        tags: ["Science", "Maths", "Art"],
        edge: "oklch(0.72 0.14 55)",
    },
    {
        href: "/playground/knot-school",
        icon: "🪢",
        title: "Knot School",
        description: "Learn 17 useful knots with step-by-step rope animations, spot mistakes like the granny knot, pick the right knot for a job and tie them crossing by crossing.",
        tags: ["Kids", "Science"],
        edge: "oklch(0.68 0.13 200)",
    },
    {
        href: "/playground/kube-core",
        icon: "☸",
        title: "Kube Core",
        description: "Drive a simulated Kubernetes cluster with real kubectl commands and YAML. Watch pods, ReplicaSets, Services and traffic live, then fix rollouts, probes, scheduling and RBAC.",
        tags: ["Programming", "Cloud", "Path"],
        edge: "oklch(0.62 0.15 255)",
    },
    {
        href: "/playground/rust-ownership",
        icon: "🦀",
        title: "Rust Ownership",
        description: "Fix Rust borrow errors (E0382, E0499, E0502, E0597 and more) in 35 missions. See owners, borrows and lifetimes as bars next to your code, and stack and heap arrows.",
        tags: ["Programming", "Path"],
        edge: "oklch(0.68 0.17 45)",
    },
    {
        href: "/playground/type-quest",
        icon: "🟦",
        title: "Type Quest",
        description: "Learn TypeScript from basics to advanced types in 35 missions. Fix code until it type-checks, write types that pass Expect<Equal<...>> tests, and say what the editor hover shows.",
        tags: ["Programming", "Path"],
        edge: "oklch(0.62 0.17 255)",
    },
    {
        href: "/playground/next-lab",
        icon: "⚛️",
        title: "React & Next.js Lab",
        description: "Watch a component tree flash as state changes, then build an App Router folder and see its URLs. Covers keys, effects, Server vs Client, caching and Next.js 16.",
        tags: ["Programming", "Path"],
        edge: "oklch(0.62 0.17 245)",
    },
    {
        href: "/playground/code-from-zero",
        icon: "🌱",
        title: "Code From Zero",
        description: "A gentle programming course for adults with no IT background. Write real code, watch it run line by line with variables as labelled boxes, and build a tip calculator, budget tracker, grade checker, to-do list and quiz.",
        tags: ["Programming", "Path"],
        edge: "oklch(0.78 0.15 150)",
    },
    {
        href: "/playground/kitchen-science",
        icon: "🍳",
        title: "Kitchen Science",
        description: "Heat a steak, boil water on a mountain, build a mayonnaise. 32 levels on the real science of cooking, from Maillard browning to food safety.",
        tags: ["Science", "Kids"],
        edge: "oklch(0.72 0.17 55)",
    },
    {
        href: "/playground/night-sky",
        icon: "🔭",
        title: "Night Sky",
        description: "A planetarium with 176 real stars and 30 constellations. Pick a latitude, date and time, drag to look around, and solve 32 levels on the Moon, eclipses, planets and star-hopping.",
        tags: ["Science", "Kids"],
        edge: "oklch(0.35 0.12 265)",
    },
    {
        href: "/playground/big-history",
        icon: "🌌",
        title: "Big History",
        description: "Travel from the Big Bang to the first farmers. Place events on a cosmic calendar, dig fossils in the right rock layer, solve the human family tree and meet the five mass extinctions.",
        tags: ["Science", "Kids"],
        edge: "oklch(0.55 0.2 290)",
    },
    {
        href: "/playground/rock-lab",
        icon: "🪨",
        title: "Rock Lab",
        description: "Dig through Earth's layers, drag a rock round the rock cycle, scratch-test minerals and find a quake's epicentre from three stations. 35 levels from volcanoes to Pangaea.",
        tags: ["Science", "Kids"],
        edge: "oklch(0.62 0.17 45)",
    },
    {
        href: "/playground/kana-dojo",
        icon: "🥋",
        title: "Kana Dojo",
        description: "Learn hiragana and katakana with stroke-order tracing, romaji typing, and everyday words like コーヒー and テレビ. Missed kana come back for review.",
        tags: ["Language"],
        edge: "oklch(0.72 0.15 20)",
    },
    {
        href: "/playground/morse-code",
        icon: "📡",
        title: "Morse Code",
        description: "Learn the code of dots and dashes. Listen, tap a key, flash a light, and send SOS with a torch. 30 levels and a Koch trainer.",
        tags: ["Language", "Kids"],
        edge: "oklch(0.78 0.16 70)",
    },
    {
        href: "/playground/compose-lab",
        icon: "🐙",
        title: "Compose Lab",
        description: "Write compose.yaml and GitHub Actions-style pipelines, then watch a live picture of containers, networks and jobs. 39 missions fix real breakages: localhost vs service names, lost data, startup races, caches, matrix and rollbacks.",
        tags: ["Programming", "Cloud", "Path"],
        edge: "oklch(0.62 0.15 235)",
    },
    {
        href: "/playground/security-lab",
        icon: "🛡",
        title: "Security Lab",
        description: "Learn defensive security in a made-up sandbox: password strength maths, spotting phishing links and fake emails, fixing a vulnerable web app, secrets, backups and threat modelling. 37 missions with a cheat sheet.",
        tags: ["Programming", "Path"],
        edge: "oklch(0.58 0.16 25)",
    },
    {
        href: "/playground/map-projections",
        icon: "🌍",
        title: "Map Lab",
        description: "Why does Greenland look as big as Africa? Flatten the Earth with 11 map projections, drag countries around a Mercator map, and measure distortion with Tissot circles. 34 levels.",
        tags: ["Science", "Maths", "Kids"],
        edge: "oklch(0.72 0.14 235)",
    },
    {
        href: "/playground/kotlin-quest",
        icon: "🟣",
        title: "Kotlin Quest",
        description: "Learn Kotlin from val and var to data classes, sealed types, collections, lambdas and coroutines. Write real Kotlin in the browser and get kotlinc-style errors. 45 missions.",
        tags: ["Programming", "Path"],
        edge: "oklch(0.62 0.2 300)",
    },
    {
        href: "/playground/game-engine-lab",
        icon: "🎮",
        title: "Game Engine Lab",
        description: "Make 2D browser games in TypeScript with Phaser: physics, tilemaps, scenes and your own SVG art. Then ship it to GitHub Pages with Vite. 37 missions.",
        tags: ["Programming", "Art", "Path"],
        edge: "oklch(0.72 0.17 150)",
    },
    {
        href: "/playground/gesture-lab",
        icon: "🤟",
        title: "Gesture Lab",
        description: "What hand gestures mean around the world, and how to count on your fingers in China, Japan and Germany. Then build gesture rules on a hand tracker's 21 points, with or without a camera.",
        tags: ["Kids", "Programming", "Language"],
        edge: "oklch(0.72 0.14 40)",
    },
    {
        href: "/playground/svg-art-studio",
        icon: "🎨",
        title: "SVG Art Studio",
        description: "Write real SVG in 40 missions: shapes, paths with draggable curve points, gradients, tiles and sprite sheets. Draw eight game assets, then play a platformer made from your own art and send it to Game Engine Lab.",
        tags: ["Art", "Programming", "Kids"],
        edge: "oklch(0.72 0.17 340)",
    },
    {
        href: "/playground/times-tables",
        icon: "✖️",
        title: "Times Tables Fun",
        description: "Learn the 1 to 12 times tables with pictures, hops and a friendly car race. Facts you miss come back sooner, facts you know come back later.",
        tags: ["Kids", "Maths"],
        edge: "oklch(0.75 0.17 305)",
    },
    {
        href: "/playground/inventors",
        icon: "📖",
        title: "Inventors Storybook",
        description: "30 short picture stories about who invented the wheel, paper, the telephone, the web and more. Watch each machine work, win stickers, and match inventors to inventions.",
        tags: ["Kids", "Science"],
        edge: "oklch(0.8 0.13 85)",
    },
    {
        href: "/playground/origami",
        icon: "🦢",
        title: "Origami School",
        description: "Fold a cup, a plane, a frog, a fortune teller and a crane with animated step-by-step diagrams. Learn valley and mountain folds, then quiz yourself on lines and arrows.",
        tags: ["Kids", "Art"],
        edge: "oklch(0.72 0.14 20)",
    },
    {
        href: "/playground/simple-machines",
        icon: "🛠️",
        title: "Simple Machines",
        description: "Help Bolt the robot balance seesaws, haul a cart up a ramp, count pulley ropes, mesh gears and build a chain reaction that rings a bell. 32 levels with real lever, pulley, ramp and gear maths.",
        tags: ["Kids", "Science"],
        edge: "oklch(0.72 0.17 55)",
    },
];

type View = "grid" | "list" | "icons";

/** The tag chips, in this order. Tags not listed here are added at the end. */
const TAG_ORDER = ["Kids", "Programming", "Data", "Path", "Maths", "Science", "Art", "Cloud", "Language", "Music", "Typing"];
const TAGS = [...TAG_ORDER, ...activities.flatMap((a) => a.tags).filter((t) => !TAG_ORDER.includes(t))].filter((t, i, all) => all.indexOf(t) === i && activities.some((a) => a.tags.includes(t)));
const TAG_ABOUT: Record<string, string> = { Path: "Step-by-step courses that take you from beginner to advanced" };

const VIEWS: { id: View; label: string; Icon: typeof List }[] = [
    { id: "grid", label: "Cards", Icon: LayoutGrid },
    { id: "list", label: "List", Icon: List },
    { id: "icons", label: "Icons", Icon: Shapes },
];
const VIEW_KEY = "playground-view-v1";

function Tags({ tags, small }: { tags: string[]; small?: boolean }) {
    return (
        <span className="flex flex-wrap gap-1.5">
            {tags.map((t) => (
                <span key={t} className={`font-bold bg-sky/40 rounded-full ${small ? "text-xs px-2 py-0.5" : "text-sm px-3 py-1"}`}>
                    {t}
                </span>
            ))}
        </span>
    );
}

export default function PlaygroundHub() {
    const [query, setQuery] = useState("");
    const [tag, setTag] = useState<string | null>(null);
    const [view, setView] = useState<View>("grid");

    // The saved view is read after the first render, so the static HTML and the first client render match.
    useEffect(() => {
        const t = setTimeout(() => {
            const v = localStorage.getItem(VIEW_KEY);
            if (v === "grid" || v === "list" || v === "icons") setView(v);
        }, 0);
        return () => clearTimeout(t);
    }, []);
    function pickView(v: View) {
        setView(v);
        localStorage.setItem(VIEW_KEY, v);
    }

    const q = query.toLowerCase();
    const filtered = activities.filter(
        (a) =>
            (!tag || a.tags.includes(tag)) &&
            (a.title.toLowerCase().includes(q) || a.description.toLowerCase().includes(q) || a.tags.some((t) => t.toLowerCase().includes(q)))
    );

    return (
        <div className="flex-1 px-4 sm:px-6 py-12">
            <div className="max-w-4xl mx-auto">
                <div className="mb-8">
                    <h1 className="text-4xl sm:text-5xl font-bold mb-2">
                        <span aria-hidden="true">🎮</span> Playground
                    </h1>
                    <p className="text-lg text-muted-foreground">
                        Pick a game and have fun while you learn!
                    </p>
                </div>

                <div className="flex flex-wrap items-center gap-3 mb-4">
                    <div className="relative flex-1 min-w-56 max-w-md">
                        <Search aria-hidden="true" className="absolute left-4 top-1/2 -translate-y-1/2 size-5 text-muted-foreground" />
                        <label htmlFor="activity-search" className="sr-only">Search activities</label>
                        <input
                            id="activity-search"
                            type="search"
                            placeholder="Search games..."
                            value={query}
                            onChange={(e) => setQuery(e.target.value)}
                            className="w-full h-12 pl-12 pr-5 rounded-full border-2 bg-card text-base outline-none focus:border-primary transition-colors"
                        />
                    </div>
                    <div role="group" aria-label="View" className="ml-auto flex rounded-full border-2 bg-card p-1">
                        {VIEWS.map(({ id, label, Icon }) => (
                            <button
                                key={id}
                                type="button"
                                onClick={() => pickView(id)}
                                aria-pressed={view === id}
                                title={`${label} view`}
                                className={`flex items-center gap-1.5 rounded-full px-3 py-1.5 text-sm font-semibold transition-colors ${view === id ? "bg-primary text-primary-foreground" : "text-muted-foreground hover:text-foreground"}`}
                            >
                                <Icon aria-hidden="true" className="size-4" />
                                <span className="hidden sm:inline">{label}</span>
                                <span className="sr-only sm:hidden">{label} view</span>
                            </button>
                        ))}
                    </div>
                </div>

                <div role="group" aria-label="Filter by tag" className="flex flex-wrap gap-2 mb-8">
                    {[null, ...TAGS].map((t) => {
                        const on = tag === t;
                        const count = t ? activities.filter((a) => a.tags.includes(t)).length : activities.length;
                        return (
                            <button
                                key={t ?? "all"}
                                type="button"
                                onClick={() => setTag(on && t ? null : t)}
                                aria-pressed={on}
                                title={t ? TAG_ABOUT[t] : undefined}
                                className={`rounded-full border-2 px-3 py-1 text-sm font-bold transition-colors ${on ? "border-primary bg-primary text-primary-foreground" : "bg-card hover:border-primary"}`}
                            >
                                {t ?? "All"} <span className={on ? "opacity-80" : "text-muted-foreground"}>{count}</span>
                            </button>
                        );
                    })}
                </div>

                {filtered.length === 0 ? (
                    <p className="text-lg text-muted-foreground">
                        🔍 Nothing found. Try a different word{tag ? " or another tag" : ""}!
                    </p>
                ) : view === "list" ? (
                    <ul className="flex flex-col gap-3">
                        {filtered.map((a) => (
                            <li key={a.href}>
                                <Link href={a.href} className="card-pop group flex items-center gap-4 px-4 py-3" style={{ "--card-edge": a.edge } as React.CSSProperties}>
                                    <span aria-hidden="true" className="text-4xl shrink-0 w-12 text-center group-hover:animate-wiggle">{a.icon}</span>
                                    <span className="min-w-0 flex-1">
                                        <span className="flex flex-wrap items-center gap-x-3 gap-y-1">
                                            <span className="text-lg font-bold group-hover:text-primary transition-colors">{a.title}</span>
                                            <Tags tags={a.tags} small />
                                        </span>
                                        <span className="block text-sm text-muted-foreground">{a.description}</span>
                                    </span>
                                </Link>
                            </li>
                        ))}
                    </ul>
                ) : view === "icons" ? (
                    <div className="grid gap-4 grid-cols-3 sm:grid-cols-4 lg:grid-cols-6">
                        {filtered.map((a) => (
                            <Link
                                key={a.href}
                                href={a.href}
                                title={a.description}
                                className="card-pop group flex flex-col items-center gap-2 p-3 text-center"
                                style={{ "--card-edge": a.edge } as React.CSSProperties}
                            >
                                <span aria-hidden="true" className="text-5xl group-hover:animate-wiggle">{a.icon}</span>
                                <span className="text-sm font-bold leading-tight group-hover:text-primary transition-colors">{a.title}</span>
                            </Link>
                        ))}
                    </div>
                ) : (
                    <div className="grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
                        {filtered.map((a) => (
                            <Link
                                key={a.href}
                                href={a.href}
                                className="card-pop group p-6 block"
                                style={{ "--card-edge": a.edge } as React.CSSProperties}
                            >
                                <span aria-hidden="true" className="text-6xl block mb-3 group-hover:animate-wiggle">{a.icon}</span>
                                <h2 className="text-2xl font-bold group-hover:text-primary transition-colors">
                                    {a.title}
                                </h2>
                                <p className="mt-1 text-base text-muted-foreground">
                                    {a.description}
                                </p>
                                <span className="mt-4 block">
                                    <Tags tags={a.tags} />
                                </span>
                            </Link>
                        ))}
                    </div>
                )}
            </div>
        </div>
    );
}
