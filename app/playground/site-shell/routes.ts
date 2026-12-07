// The pages of the site as a tree of paths, for the site terminal (cd, ls, open...). A test checks that this list
// matches the page.tsx files on disk and the cards in the playground hub, so a new page cannot be forgotten.

export type Route = { path: string; icon: string; title: string; tag: string; description: string };

export const ROUTES: Route[] = [
    { path: "/", icon: "🏠", title: "Home", tag: "Home", description: "The Javiz home page." },
    { path: "/algorithms", icon: "🧩", title: "Puzzles", tag: "Learn", description: "Learn algorithms with animated puzzles." },
    { path: "/playground", icon: "🎮", title: "Playground", tag: "Games", description: "All the learning games and labs." },
    { path: "/playground/typing-shark", icon: "🦈", title: "Typing Shark", tag: "Typing", description: "Type fast to catch words before the shark escapes!" },
    { path: "/playground/chinese-flashcards", icon: "🀄", title: "Chinese Flash Cards", tag: "Language", description: "Learn every HSK 1 & HSK 2 word, topic by topic!" },
    { path: "/playground/ds-python", icon: "🐍", title: "Data Structures in Python", tag: "Coding", description: "Write a Stack, a linked list, a hash table, a search tree, a heap and graph searches in…" },
    { path: "/playground/redis-lab", icon: "🧰", title: "Redis Lab", tag: "Coding", description: "Type real Redis commands against a simulator: strings, lists, hashes, sets, sorted sets,…" },
    { path: "/playground/kafka-lab", icon: "📨", title: "Kafka Lab", tag: "Coding", description: "Run a tiny Kafka cluster: topics, partitions, key hashing, consumer groups, offsets, lag…" },
    { path: "/playground/neetcode-path", icon: "🧠", title: "NeetCode Path", tag: "Coding", description: "62 classic interview problems in 15 categories, from arrays and two pointers to dynamic…" },
    { path: "/playground/advanced-ds", icon: "🏗", title: "Advanced Data Structures", tag: "Coding", description: "Write a trie, union-find, Fenwick and segment trees, an LRU cache, an AVL tree, a Bloom…" },
    { path: "/playground/spring-integration", icon: "🌱", title: "Spring Integration Lab", tag: "Coding", description: "Wire channels, filters, routers, splitters and aggregators with short commands, and watch…" },
    { path: "/playground/chess-kingdom", icon: "♞", title: "Chess Kingdom", tag: "Kids", description: "A colourful chess course for kids: how each piece moves, the special rules, checkmate in 1…" },
    { path: "/playground/pattern-planet", icon: "🪐", title: "Pattern Planet", tag: "Kids", description: "Find the pattern for kids: red, blue, red, blue..." },
    { path: "/playground/doodle-studio", icon: "🎨", title: "Doodle Studio", tag: "Kids", description: "Learn to draw by tracing: lines, circles, faces, a book and a tree, then little story…" },
    { path: "/playground/terminal", icon: "⌨️", title: "Lab Terminal", tag: "Coding", description: "Play the Docker, EKS, AWS, Redis, Kafka and Spring Integration labs in a plain terminal,…" },
    { path: "/playground/ds-lab", icon: "🧱", title: "Data Structure Lab", tag: "Coding", description: "Learn arrays, stacks, queues, linked lists, hash maps, trees, heaps and graphs by running…" },
    { path: "/playground/ielts", icon: "🎧", title: "IELTS Vocab and Listening", tag: "Language", description: "Memorise 112 IELTS words with spaced-repetition cards and quizzes, and train your ears with…" },
    { path: "/playground/math-p1", icon: "🦁", title: "Maths with Leo", tag: "Maths", description: "Primary 1 maths for Singapore: counting, adding, time, money, shapes and more, with stars,…" },
    { path: "/playground/tsanim-captain", icon: "🎬", title: "Tsanim Captain", tag: "Coding", description: "Learn the tsanim animation engine by writing real scenes: shapes, transforms, text, maths,…" },
    { path: "/playground/tsanim-playground", icon: "🧪", title: "Tsanim Playground", tag: "Coding", description: "Write tsanim code and watch it animate: a Manim-style engine in your browser, with examples…" },
    { path: "/playground/piano-notes", icon: "🎹", title: "Piano Notes", tag: "Music", description: "Learn to read notes and find them on the keyboard, then play simple songs along in time." },
    { path: "/playground/eks-captain", icon: "☸️", title: "EKS Captain", tag: "Cloud", description: "Zero to hero on a simulated EKS cluster: kubectl, YAML, Ingress, Helm, RBAC and Karpenter." },
    { path: "/playground/python-captain", icon: "🐍", title: "Python Captain", tag: "Coding", description: "Learn Python by writing real code: variables, loops, functions, dicts and classes, checked…" },
    { path: "/playground/tailwind-captain", icon: "🌬", title: "Tailwind Captain", tag: "Coding", description: "Learn Tailwind CSS by styling real pages: spacing, flexbox, grid, hover states, responsive…" },
    { path: "/playground/docker-captain", icon: "🐳", title: "Docker Captain", tag: "Cloud", description: "Learn Docker on a simulated laptop: containers, images, Dockerfiles, volumes and more." },
    { path: "/playground/aws-captain", icon: "☁", title: "AWS Captain", tag: "Cloud", description: "Get ready for the AWS Cloud Practitioner exam in a simulated AWS account: Regions, IAM,…" },
    { path: "/playground/piano-notes/songs", icon: "🎹", title: "Piano Songs", tag: "Music", description: "Play-along song lessons for the piano." },
    { path: "/playground/sql-quest", icon: "🗄", title: "SQL Quest", tag: "Coding", description: "Learn SQL from SELECT to window functions and query performance, with real SQLite." },
    { path: "/playground/quant-arena", icon: "📈", title: "Quant Arena", tag: "Coding", description: "Probability, statistics and game theory for quant trading interviews." },
    { path: "/playground/git-lab", icon: "🌳", title: "Git Lab", tag: "Coding", description: "Learn Git with real commands and a live commit graph." },
    { path: "/playground/physics", icon: "🧲", title: "Physics Playground", tag: "Kids", description: "Mirrors, springs, throws and river drift you can play with." },
];
