// The four brief cards for the floor plan designer, with one known good answer each.
import type { Placement, PlanSpec, RoomDef, Zone } from "./plan";

const room = (id: string, name: string, icon: string, w: number, h: number, zone: Zone): RoomDef => ({ id, name, icon, w, h, zone });

const hall = room("hall", "Hall", "🚪", 2, 2, "circulation");

export type PlanBrief = { id: string; spec: PlanSpec; solution: Placement };

export const PLAN_BRIEFS: Record<string, PlanBrief> = {
    little: {
        id: "little",
        spec: {
            cols: 10,
            rows: 6,
            entry: "hall",
            rooms: [hall, room("living", "Living room", "🛋", 4, 4, "public"), room("kitchen", "Kitchen", "🍳", 3, 3, "service"), room("bed", "Bedroom", "🛏", 3, 3, "private"), room("bath", "Bathroom", "🛁", 2, 2, "service")],
            rules: [
                { t: "north", room: "hall", text: "The hall touches the street side (top), so the front door opens into it." },
                { t: "south", room: "living", text: "The living room touches the sunny south side (bottom)." },
                { t: "adj", a: "kitchen", b: "living", text: "The kitchen shares a wall with the living room." },
                { t: "adj", a: "bath", b: "bed", text: "The bathroom shares a wall with the bedroom." },
                { t: "adj", a: "bath", b: "hall", text: "Guests can reach the bathroom from the hall." },
                { t: "connected", text: "You can walk from the hall to every room." },
                { t: "noThrough", text: "No room needs a walk through a bedroom or bathroom." },
            ],
        },
        solution: { hall: { x: 3, y: 0 }, living: { x: 3, y: 2 }, kitchen: { x: 0, y: 1 }, bed: { x: 7, y: 1 }, bath: { x: 5, y: 0 } },
    },
    family: {
        id: "family",
        spec: {
            cols: 12,
            rows: 8,
            entry: "hall",
            rooms: [hall, room("living", "Living room", "🛋", 4, 4, "public"), room("kitchen", "Kitchen", "🍳", 3, 3, "service"), room("bed1", "Main bedroom", "🛏", 4, 3, "private"), room("bed2", "Bedroom 2", "🛏", 3, 3, "private"), room("bed3", "Bedroom 3", "🛏", 3, 3, "private"), room("bath", "Bathroom", "🛁", 2, 2, "service")],
            rules: [
                { t: "north", room: "hall", text: "The hall touches the street side (top)." },
                { t: "south", room: "living", text: "The living room touches the sunny south side (bottom)." },
                { t: "adj", a: "kitchen", b: "living", text: "The kitchen shares a wall with the living room." },
                { t: "adj", a: "bath", b: "hall", text: "The bathroom opens off the hall." },
                { t: "adj", a: "bath", b: "bed2", text: "The bathroom shares a wall with bedroom 2." },
                { t: "notNorth", room: "bed1", text: "The main bedroom is away from the street (not on the top edge)." },
                { t: "notNorth", room: "bed2", text: "Bedroom 2 is away from the street." },
                { t: "notNorth", room: "bed3", text: "Bedroom 3 is away from the street." },
                { t: "connected", text: "You can walk from the hall to every room." },
                { t: "noThrough", text: "No room needs a walk through a bedroom or bathroom." },
            ],
        },
        solution: { hall: { x: 0, y: 0 }, living: { x: 3, y: 4 }, kitchen: { x: 0, y: 4 }, bed1: { x: 7, y: 5 }, bed2: { x: 3, y: 1 }, bed3: { x: 7, y: 2 }, bath: { x: 1, y: 2 } },
    },
    zones: {
        id: "zones",
        spec: {
            cols: 12,
            rows: 8,
            entry: "hall",
            rooms: [hall, room("living", "Living room", "🛋", 4, 3, "public"), room("dining", "Dining room", "🍽", 3, 3, "public"), room("kitchen", "Kitchen", "🍳", 3, 3, "service"), room("bed1", "Bedroom 1", "🛏", 3, 3, "private"), room("bed2", "Bedroom 2", "🛏", 3, 3, "private"), room("bath", "Bathroom", "🛁", 2, 2, "service")],
            rules: [
                { t: "north", room: "hall", text: "The hall touches the street side (top)." },
                { t: "south", room: "living", text: "The living room touches the sunny south side (bottom)." },
                { t: "adj", a: "dining", b: "living", text: "The dining room shares a wall with the living room." },
                { t: "adj", a: "kitchen", b: "dining", text: "The kitchen shares a wall with the dining room." },
                { t: "apart", a: "bed1", b: "living", text: "Bedroom 1 does not share a wall with the noisy living room." },
                { t: "apart", a: "bed2", b: "living", text: "Bedroom 2 does not share a wall with the living room." },
                { t: "apart", a: "bed1", b: "kitchen", text: "Bedroom 1 does not share a wall with the kitchen." },
                { t: "apart", a: "bed2", b: "kitchen", text: "Bedroom 2 does not share a wall with the kitchen." },
                { t: "adj", a: "bath", b: "hall", text: "The bathroom opens off the hall." },
                { t: "connected", text: "You can walk from the hall to every room." },
                { t: "noThrough", text: "No room needs a walk through a bedroom or bathroom." },
            ],
        },
        solution: { hall: { x: 0, y: 0 }, living: { x: 1, y: 5 }, dining: { x: 5, y: 3 }, kitchen: { x: 2, y: 2 }, bed1: { x: 8, y: 4 }, bed2: { x: 8, y: 1 }, bath: { x: 2, y: 0 } },
    },
    narrow: {
        id: "narrow",
        spec: {
            cols: 7,
            rows: 10,
            entry: "hall",
            rooms: [hall, room("living", "Living room", "🛋", 4, 3, "public"), room("kitchen", "Kitchen", "🍳", 3, 3, "service"), room("bed1", "Bedroom 1", "🛏", 3, 3, "private"), room("bed2", "Bedroom 2", "🛏", 3, 3, "private"), room("bath", "Bathroom", "🛁", 2, 2, "service")],
            rules: [
                { t: "north", room: "hall", text: "The hall touches the street side (top)." },
                { t: "south", room: "living", text: "The living room touches the sunny south side (bottom)." },
                { t: "adj", a: "kitchen", b: "living", text: "The kitchen shares a wall with the living room." },
                { t: "east", room: "bed1", text: "Bedroom 1 touches the east side (right) for morning light." },
                { t: "adj", a: "bath", b: "hall", text: "The bathroom opens off the hall." },
                { t: "adj", a: "bath", b: "bed1", text: "The bathroom shares a wall with bedroom 1." },
                { t: "connected", text: "You can walk from the hall to every room." },
                { t: "noThrough", text: "No room needs a walk through a bedroom or bathroom." },
            ],
        },
        solution: { hall: { x: 1, y: 0 }, living: { x: 3, y: 7 }, kitchen: { x: 3, y: 4 }, bed1: { x: 4, y: 1 }, bed2: { x: 0, y: 5 }, bath: { x: 2, y: 2 } },
    },
};
