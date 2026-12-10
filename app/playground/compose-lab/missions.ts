// The course: 9 worlds. Worlds 1 to 6 are Docker Compose, worlds 7 to 9 are CI/CD pipelines.

import type { SimWorld } from "../components/sim";
import { ciMissions } from "./missions-ci";
import { composeMissions } from "./missions-compose";
import type { Mission } from "./types";

export const WORLDS: readonly SimWorld[] = [
    { icon: "🌐", title: "First stack", summary: "A compose.yaml with services, image or build, published ports, and the YAML rules (indentation, no top-level version)." },
    { icon: "🕸", title: "Networks and names", summary: "Service-name DNS, why localhost does not work between containers, two networks, keeping a database private, host port vs container port." },
    { icon: "🔧", title: "Configuration", summary: "environment, the .env file, env_file and who wins, secrets as files, and a database volume that remembers its first password." },
    { icon: "💾", title: "Data", summary: "What survives down and down -v: container layer, named volumes, bind mounts. Wrong mount paths, undeclared volumes, live-editing a site." },
    { icon: "⏳", title: "Startup order", summary: "The startup race, restart policies, healthchecks with depends_on service_healthy, interval and start_period, and one-off migration jobs." },
    { icon: "🏗", title: "Real projects", summary: "Profiles for optional tools, override files for dev, scaling with replicas, a busy laptop port, and ${VAR:?} to fail loudly." },
    { icon: "🚦", title: "Pipelines", summary: "A GitHub Actions-style workflow: on, jobs, steps, runs-on, fail fast, needs for parallel jobs, and deploying only from main." },
    { icon: "⚡", title: "Faster pipelines", summary: "Caching dependencies with a key from the lock file, a matrix of Node versions, and artifacts that carry files between jobs." },
    { icon: "🚢", title: "Ship it", summary: "Keeping secrets out of logs, building and pushing an image tagged with the commit, environments with approval, and rolling back a bad deploy." },
];

export const RANKS = [
    { from: 0, icon: "🐣", title: "Newbie" },
    { from: 5, icon: "🐳", title: "Stack Builder" },
    { from: 9, icon: "🕸", title: "Network Wrangler" },
    { from: 14, icon: "💾", title: "Data Keeper" },
    { from: 18, icon: "🎼", title: "Conductor" },
    { from: 23, icon: "🏗", title: "Compose Pro" },
    { from: 28, icon: "🚦", title: "Pipeline Starter" },
    { from: 32, icon: "⚡", title: "Speed Tuner" },
    { from: 35, icon: "🚢", title: "Release Captain" },
] as const;

export function rankFor(completed: number, total: number) {
    if (completed >= total) return { icon: "🏅", title: "Ship-It Hero" };
    return [...RANKS].reverse().find((r) => completed >= r.from)!;
}

export const missions: Mission[] = [...composeMissions, ...ciMissions];

export const worldStart = (world: number) => Math.max(0, missions.findIndex((m) => m.world === world));
