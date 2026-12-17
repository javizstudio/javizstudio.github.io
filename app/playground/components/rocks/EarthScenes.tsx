"use client";

import { EARTH_RADIUS_KM, LAYERS, layerAt, tempAt } from "../../rock-lab/earth";
import { Frame, Slider, type SceneProps } from "./common";

const CX = 150;
const CY = 150;
const R = 135;
const rOf = (depthKm: number) => (R * (EARTH_RADIUS_KM - depthKm)) / EARTH_RADIUS_KM;

/** Cut-away of the planet. Pass a depth to show the drill. */
export function EarthDiagram({ depth, labels = true }: { depth?: number; labels?: boolean }) {
    const rings = LAYERS;
    const d = depth ?? 0;
    return (
        <Frame viewBox="0 0 400 300" label="Cross-section of the Earth with its four layers">
            {rings.map((l) => (
                <circle key={l.id} cx={CX} cy={CY} r={rOf(l.from)} fill={l.color} stroke="#1e293b" strokeWidth={1.5} />
            ))}
            <circle cx={CX} cy={CY} r={R} fill="none" stroke="#1e293b" strokeWidth={2} />
            {labels &&
                LAYERS.map((l, i) => {
                    const mid = i === 0 ? 0 : (l.from + l.to) / 2;
                    const y = 40 + i * 70;
                    const ry = i === 0 ? CY - R + 2 : CY - rOf(mid);
                    return (
                        <g key={l.id}>
                            <line x1={CX} y1={ry} x2={285} y2={y} stroke="#475569" strokeWidth={1} strokeDasharray="3 3" />
                            <circle cx={CX} cy={ry} r={3} fill="#1e293b" />
                            <text x={290} y={y - 4} fontSize={15} fontWeight={700} fill="#0f172a">
                                {l.name}
                            </text>
                            <text x={290} y={y + 11} fontSize={11} fill="#334155">
                                {l.from.toLocaleString("en-US")} to {Math.round(l.to).toLocaleString("en-US")} km
                            </text>
                            <text x={290} y={y + 25} fontSize={11} fill="#334155">
                                {l.tempFrom.toLocaleString("en-US")} to {l.tempTo.toLocaleString("en-US")} °C
                            </text>
                        </g>
                    );
                })}
            {depth !== undefined && (
                <g>
                    <line x1={CX} y1={CY - R - 8} x2={CX} y2={CY - rOf(d)} stroke="#0f172a" strokeWidth={4} />
                    <polygon points={`${CX - 8},${CY - rOf(d) - 2} ${CX + 8},${CY - rOf(d) - 2} ${CX},${CY - rOf(d) + 12}`} fill="#dc2626" stroke="#0f172a" strokeWidth={1.5} />
                </g>
            )}
        </Frame>
    );
}

export function DepthScene({ state, set }: SceneProps<"depth">) {
    const depth = state.depth ?? 0;
    const layer = layerAt(depth);
    return (
        <div className="flex flex-col gap-3">
            <EarthDiagram depth={depth} />
            <Slider label="Drill depth" value={depth} min={0} max={EARTH_RADIUS_KM} step={5} unit="km" onChange={(v) => set({ depth: v })} />
            <div className="rounded-xl border-2 border-border bg-card p-3">
                <p className="text-lg font-extrabold">
                    You are in the <span style={{ color: layer.color === "#fef3c7" ? "#b45309" : layer.color }}>{layer.name.toLowerCase()}</span>
                </p>
                <p className="text-sm">
                    It is about <b>{tempAt(depth).toLocaleString("en-US")} °C</b> here. The rock is {layer.state}.
                </p>
                <p className="text-sm text-muted-foreground">{layer.made}</p>
            </div>
            <p className="text-xs text-muted-foreground">Depths are textbook values. Temperatures are rounded estimates, nobody has drilled past about 12 km.</p>
        </div>
    );
}
