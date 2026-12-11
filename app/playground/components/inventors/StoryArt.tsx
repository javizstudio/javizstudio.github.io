import type { Story } from "../../inventors/types";
import { formatYear } from "../../inventors/stories";
import { Ground, INK, Person, Stage, T } from "./kit";

type Page = "problem" | "who" | "happened";

/** The picture at the top of the first three pages. A generic cartoon helper, not a portrait of anyone. */
export function StoryArt({ story, page }: { story: Story; page: Page }) {
    const mood = page === "problem" ? "worry" : page === "who" ? "smile" : "wow";
    const sky = `hsl(${story.hue} 80% ${page === "problem" ? 88 : 92}%)`;
    return (
        <Stage label={`Picture for ${story.title}`} sky={sky}>
            <Ground y={158} color={`hsl(${(story.hue + 90) % 360} 50% 62%)`} />
            {page === "problem" && (
                <g>
                    <ellipse cx="240" cy="40" rx="40" ry="18" fill="#cbd5e1" />
                    <ellipse cx="214" cy="48" rx="26" ry="14" fill="#cbd5e1" />
                    <ellipse cx="268" cy="50" rx="24" ry="13" fill="#cbd5e1" />
                </g>
            )}
            {page === "happened" &&
                [[220, 30], [270, 60], [190, 70], [290, 24]].map(([x, y], i) => (
                    <polygon key={i} points={`${x},${y - 8} ${x + 3},${y - 3} ${x + 9},${y - 2} ${x + 4},${y + 2} ${x + 6},${y + 8} ${x},${y + 4} ${x - 6},${y + 8} ${x - 4},${y + 2} ${x - 9},${y - 2} ${x - 3},${y - 3}`} fill="#fbbf24" stroke="#f59e0b" />
                ))}
            <Person x={70} y={92} s={1.5} hue={story.hue} mood={mood} />
            <circle cx="225" cy="106" r="46" fill="#fff" stroke={INK} strokeWidth="3" />
            <text x="225" y="124" fontSize="52" textAnchor="middle">
                {story.icon}
            </text>
            {page === "who" && (
                <g>
                    <rect x="150" y="14" width="140" height="26" rx="13" fill="#fff" stroke={INK} strokeWidth="2.5" />
                    <T x={220} y={32} size={13}>{formatYear(story.year)}</T>
                </g>
            )}
        </Stage>
    );
}
