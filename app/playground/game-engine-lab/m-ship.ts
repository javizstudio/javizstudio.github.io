// World 8: Ship it. Reading, copyable files and checklists. No code is checked here.
// Versions below were looked up when this lab was written (December 2026). Always check the current docs.
import type { ReadMission } from "./types";

type Q = { question: string; options: [string, string, string]; answer: 0 };
const q = (question: string, right: string, w1: string, w2: string): Q => ({ question, options: [right, w1, w2], answer: 0 });

export const PHASER_VERSION_NOTE = "When this lab was written, npm install phaser gave Phaser 4.2.1 (the latest tag on npm). Everything taught here (Game, Scene, add, Arcade Physics, tweens, time, animations, camera, tilemaps, scenes) also exists in Phaser 3.90, the last 3.x release. Phaser 4 changed rendering internals, so check the Phaser 4 migration notes if you copy older tutorials.";

export const VITE_CONFIG = `import { defineConfig } from "vite";

// A GitHub Pages PROJECT site lives at https://<user>.github.io/<repo>/
// so the built files must be requested from /<repo>/ and not from /.
// Replace my-game with the name of your repository.
export default defineConfig({
    base: "/my-game/",
    build: {
        // Phaser is a big library. This only silences the size warning.
        chunkSizeWarningLimit: 1500,
    },
});
`;

export const MAIN_TS = `import Phaser from "phaser";
import { GameScene } from "./scenes/GameScene";

const config: Phaser.Types.Core.GameConfig = {
    type: Phaser.AUTO,
    width: 480,
    height: 320,
    backgroundColor: "#1e293b",
    physics: {
        default: "arcade",
        arcade: { gravity: { x: 0, y: 600 } },
    },
    scale: {
        mode: Phaser.Scale.FIT,
        autoCenter: Phaser.Scale.CENTER_BOTH,
    },
    scene: [GameScene],
};

new Phaser.Game(config);
`;

export const SCENE_TS = `import Phaser from "phaser";

export class GameScene extends Phaser.Scene {
    constructor() {
        super("Game");
    }

    preload(): void {
        // No leading slash: the path is relative to the page, so it works under /my-game/.
        this.load.image("ball", "assets/ball.png");
    }

    create(): void {
        const ball = this.physics.add.sprite(240, 40, "ball");
        ball.setBounce(0.8);
        ball.setCollideWorldBounds(true);
    }
}
`;

export const WORKFLOW_YML = `name: Deploy to GitHub Pages

on:
  push:
    branches: [main]
  workflow_dispatch:

permissions:
  contents: read
  pages: write
  id-token: write

concurrency:
  group: pages
  cancel-in-progress: false

jobs:
  build:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v7
      - uses: actions/setup-node@v7
        with:
          node-version: 22
          cache: npm
      - run: npm ci
      - run: npm run build
      - uses: actions/upload-pages-artifact@v5
        with:
          path: dist

  deploy:
    needs: build
    runs-on: ubuntu-latest
    environment:
      name: github-pages
      url: \${{ steps.deployment.outputs.page_url }}
    steps:
      - id: deployment
        uses: actions/deploy-pages@v5
`;

const CHECK_NOTE = "Check the current Phaser and Vite docs. Versions and defaults change.";

export const shipMissions: Array<ReadMission> = [
    {
        kind: "read",
        id: "ship-project",
        world: 7,
        icon: "📦",
        title: "Set up a real project",
        story: `The lab ran a small teaching copy of Phaser. A real game uses the real library. Vite is a fast build tool that works well with TypeScript. You need Node.js (Vite 8 asks for 20.19 or newer, or 22.12 or newer). ${PHASER_VERSION_NOTE}`,
        goal: "Create the project, install Phaser, and run the dev server. Tick each step when you did it (or understood it).",
        hint: CHECK_NOTE,
        learned: "npm create vite@latest makes a TypeScript project. npm install phaser adds the engine. npm run dev starts a live server.",
        quiz: q("Which command adds Phaser to your project?", "npm install phaser", "npm create phaser", "npm run phaser"),
        blocks: [
            {
                title: "1. Create and install",
                file: "terminal",
                code: `npm create vite@latest my-game -- --template vanilla-ts\ncd my-game\nnpm install\nnpm install phaser\nnpm run dev`,
                text: "If Vite asks questions, pick Vanilla and TypeScript. The dev server prints a local address. Open it in your browser.",
            },
            {
                title: "2. Project structure",
                file: "folders",
                code: `my-game/\n  index.html\n  package.json\n  tsconfig.json\n  vite.config.ts        <- you add this file (next mission)\n  public/\n    assets/\n      ball.png          <- files here are copied as they are\n  src/\n    main.ts             <- creates new Phaser.Game(config)\n    scenes/\n      GameScene.ts      <- class GameScene extends Phaser.Scene`,
                text: "Delete the demo files the template made (src/counter.ts, the CSS you do not need). Keep index.html: it has the script tag that loads src/main.ts.",
            },
            { title: "3. src/main.ts", file: "src/main.ts", code: MAIN_TS, text: "This is the same config you wrote in the lab, plus one import. The scale settings fit the game to the window on phones." },
            { title: "4. src/scenes/GameScene.ts", file: "src/scenes/GameScene.ts", code: SCENE_TS, text: "A scene is a class. In the real project you import Phaser at the top of each file." },
        ],
        checklist: ["Node.js is installed and npm --version works", "I ran npm create vite@latest with the vanilla-ts template", "I ran npm install and npm install phaser", "npm run dev shows my game in the browser", "I know that src/scenes/GameScene.ts is just a class extends Phaser.Scene"],
    },
    {
        kind: "read",
        id: "ship-base",
        world: 7,
        icon: "🧭",
        title: "The base setting and asset paths",
        story: "On GitHub Pages a project site lives under a folder: https://your-name.github.io/my-game/. If the page asks for /assets/index.js, the browser looks at https://your-name.github.io/assets/index.js, which does not exist. Vite's base setting fixes the paths in the built page. Your own file paths in code need the same care.",
        goal: "Add vite.config.ts with the right base and use asset paths that work under a folder.",
        hint: CHECK_NOTE,
        learned: "For a project site set base: '/<repo>/' in vite.config.ts. Load assets with paths that have no leading slash.",
        quiz: q("Your repository is space-run. What is the Vite base?", "/space-run/", "/", "/dist/"),
        blocks: [
            { title: "vite.config.ts", file: "vite.config.ts", code: VITE_CONFIG, text: "Use the exact repository name, with a slash on both sides. If the repository is named <user>.github.io (a user site), the base is just \"/\"." },
            {
                title: "Asset paths",
                file: "rules",
                code: `// Good: relative, works under /my-game/\nthis.load.image("ball", "assets/ball.png");\n\n// Also good: ask Vite for the base\nthis.load.image("ball", import.meta.env.BASE_URL + "assets/ball.png");\n\n// Bad on a project site: starts at the domain root\nthis.load.image("ball", "/assets/ball.png");`,
                text: "Put files in public/assets/. Vite copies public/ to dist/ without changing it. GitHub Pages runs on Linux, so ball.png and Ball.png are different files. Match the case exactly.",
            },
        ],
        checklist: ["vite.config.ts exists and base matches my repository name", "My image paths have no leading slash (or use import.meta.env.BASE_URL)", "My assets are in public/assets/", "I know a user site (<user>.github.io) uses base \"/\"", "File names match in upper and lower case"],
    },
    {
        kind: "read",
        id: "ship-build",
        world: 7,
        icon: "🔨",
        title: "Build and test before you deploy",
        story: "npm run build makes the finished site in the dist folder. npm run preview serves dist like a real web server, with your base path. Test there. The dev server hides base problems that the real site shows.",
        goal: "Build the project, preview it, and look for 404 errors in the browser's network tab.",
        hint: CHECK_NOTE,
        learned: "npm run build writes dist/. npm run preview serves it so you can test the real files before deploying.",
        quiz: q("Where do you test the build before deploying?", "npm run preview", "npm run dev only", "On GitHub, after pushing"),
        blocks: [
            { title: "Build and preview", file: "terminal", code: `npm run build\nnpm run preview`, text: "Preview prints an address that includes your base, for example http://localhost:4173/my-game/. Open that exact address." },
            {
                title: "What to look at",
                file: "checks",
                code: `1. Open DevTools (F12) and the Network tab.\n2. Reload the page. Every request should be 200, no 404.\n3. A blank page and a 404 for a script means the base is wrong.\n4. A green missing-texture box means an asset path or file name is wrong.\n5. Try it on your phone too (use your computer's network address).`,
                text: "dist/ is made fresh by each build. Do not edit it by hand and do not commit it if you deploy with GitHub Actions.",
            },
        ],
        checklist: ["npm run build finishes without errors", "npm run preview opens my game at the /my-game/ address", "The Network tab shows no 404", "The game works after a hard refresh", "I checked the game with touch on a phone or in the device toolbar"],
    },
    {
        kind: "read",
        id: "ship-deploy",
        world: 7,
        icon: "🚀",
        title: "Deploy with GitHub Actions",
        story: "GitHub Pages can publish your dist folder for you. The easiest modern way is a GitHub Actions workflow: it builds the site and uploads dist as a Pages artifact (actions/upload-pages-artifact), and a second job publishes it (actions/deploy-pages). You turn it on once in the repository settings.",
        goal: "Add the workflow file, switch Pages to GitHub Actions, push, and open your site.",
        hint: CHECK_NOTE,
        learned: "A workflow builds dist/ and publishes it with upload-pages-artifact and deploy-pages. Settings, Pages, Source must be GitHub Actions.",
        quiz: q("Which setting turns this workflow on?", "Settings, Pages, Source: GitHub Actions", "Settings, Branches, Delete", "Nothing, it is automatic"),
        blocks: [
            { title: ".github/workflows/deploy.yml", file: ".github/workflows/deploy.yml", code: WORKFLOW_YML, text: "npm ci needs package-lock.json in the repository, so commit it. The versions of the actions (v7, v5...) were the latest when this was written. Check each action's page for the current major version." },
            {
                title: "Turn on Pages",
                file: "steps",
                code: `1. Push your project to GitHub (branch main).\n2. On GitHub: Settings > Pages.\n3. Under Build and deployment, set Source to GitHub Actions.\n4. Push again, or run the workflow from the Actions tab.\n5. When the deploy job turns green, open https://<user>.github.io/<repo>/`,
                text: "The first run can take a minute or two.",
            },
            {
                title: "The other way: the gh-pages branch",
                file: "terminal",
                code: `npm install -D gh-pages\n# add to package.json scripts:\n#   "deploy": "npm run build && gh-pages -d dist"\nnpm run deploy\n# Then: Settings > Pages > Source: Deploy from a branch > gh-pages / (root)`,
                text: "This pushes the built dist folder to a branch called gh-pages from your own computer. It is simple, but the Actions way builds in the cloud and needs no extra package.",
            },
        ],
        checklist: ["The workflow file is at .github/workflows/deploy.yml", "package-lock.json is committed", "Settings > Pages > Source is GitHub Actions", "The workflow run is green in the Actions tab", "My game loads at https://<user>.github.io/<repo>/ with no 404s"],
    },
];
