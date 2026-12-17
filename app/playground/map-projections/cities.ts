// Well-known cities, with city-centre coordinates rounded to two decimals.
import type { Pt } from "./geodesy";

export type City = { name: string; lon: number; lat: number };
export const CITIES: City[] = [
    { name: "London", lon: -0.13, lat: 51.51 },
    { name: "Tokyo", lon: 139.65, lat: 35.68 },
    { name: "New York", lon: -74.0, lat: 40.71 },
    { name: "Los Angeles", lon: -118.24, lat: 34.05 },
    { name: "Paris", lon: 2.35, lat: 48.86 },
    { name: "Sydney", lon: 151.21, lat: -33.87 },
    { name: "Cairo", lon: 31.24, lat: 30.04 },
    { name: "Beijing", lon: 116.41, lat: 39.9 },
    { name: "Rio de Janeiro", lon: -43.17, lat: -22.91 },
    { name: "Cape Town", lon: 18.42, lat: -33.92 },
    { name: "Madrid", lon: -3.7, lat: 40.42 },
    { name: "Reykjavik", lon: -21.94, lat: 64.15 },
    { name: "Singapore", lon: 103.82, lat: 1.35 },
    { name: "Nairobi", lon: 36.82, lat: -1.29 },
    { name: "Mumbai", lon: 72.88, lat: 19.08 },
    { name: "Moscow", lon: 37.62, lat: 55.76 },
    { name: "Santiago", lon: -70.65, lat: -33.45 },
];
export const cityByName = (name: string): City => CITIES.find((c) => c.name === name) ?? CITIES[0];
export const cityPt = (name: string): Pt => {
    const c = cityByName(name);
    return [c.lon, c.lat];
};
