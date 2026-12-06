// The pretend AWS global infrastructure: Regions, their Availability Zones, Local Zones and Wavelength Zones.
// Names and codes follow the real ones; AZ counts are what a new account sees.

export type RegionInfo = {
    name: string;
    city: string;
    geo: "North America" | "South America" | "Europe" | "Middle East" | "Africa" | "Asia Pacific";
    azs: number;
    /** Regions launched after March 2019 must be enabled ("opted in") before you can use them */
    optIn: boolean;
    /** Short code used in AZ IDs, e.g. use1 */
    code: string;
};

export const REGIONS: RegionInfo[] = [
    { name: "us-east-1", city: "N. Virginia", geo: "North America", azs: 6, optIn: false, code: "use1" },
    { name: "us-east-2", city: "Ohio", geo: "North America", azs: 3, optIn: false, code: "use2" },
    { name: "us-west-1", city: "N. California", geo: "North America", azs: 2, optIn: false, code: "usw1" },
    { name: "us-west-2", city: "Oregon", geo: "North America", azs: 4, optIn: false, code: "usw2" },
    { name: "ca-central-1", city: "Canada (Central)", geo: "North America", azs: 3, optIn: false, code: "cac1" },
    { name: "ca-west-1", city: "Calgary", geo: "North America", azs: 3, optIn: true, code: "caw1" },
    { name: "mx-central-1", city: "Mexico (Central)", geo: "North America", azs: 3, optIn: true, code: "mxc1" },
    { name: "sa-east-1", city: "São Paulo", geo: "South America", azs: 3, optIn: false, code: "sae1" },
    { name: "eu-west-1", city: "Ireland", geo: "Europe", azs: 3, optIn: false, code: "euw1" },
    { name: "eu-west-2", city: "London", geo: "Europe", azs: 3, optIn: false, code: "euw2" },
    { name: "eu-west-3", city: "Paris", geo: "Europe", azs: 3, optIn: false, code: "euw3" },
    { name: "eu-central-1", city: "Frankfurt", geo: "Europe", azs: 3, optIn: false, code: "euc1" },
    { name: "eu-central-2", city: "Zurich", geo: "Europe", azs: 3, optIn: true, code: "euc2" },
    { name: "eu-north-1", city: "Stockholm", geo: "Europe", azs: 3, optIn: false, code: "eun1" },
    { name: "eu-south-1", city: "Milan", geo: "Europe", azs: 3, optIn: true, code: "eus1" },
    { name: "eu-south-2", city: "Spain", geo: "Europe", azs: 3, optIn: true, code: "eus2" },
    { name: "me-south-1", city: "Bahrain", geo: "Middle East", azs: 3, optIn: true, code: "mes1" },
    { name: "me-central-1", city: "UAE", geo: "Middle East", azs: 3, optIn: true, code: "mec1" },
    { name: "il-central-1", city: "Tel Aviv", geo: "Middle East", azs: 3, optIn: true, code: "ilc1" },
    { name: "af-south-1", city: "Cape Town", geo: "Africa", azs: 3, optIn: true, code: "afs1" },
    { name: "ap-south-1", city: "Mumbai", geo: "Asia Pacific", azs: 3, optIn: false, code: "aps1" },
    { name: "ap-south-2", city: "Hyderabad", geo: "Asia Pacific", azs: 3, optIn: true, code: "aps2" },
    { name: "ap-east-1", city: "Hong Kong", geo: "Asia Pacific", azs: 3, optIn: true, code: "ape1" },
    { name: "ap-northeast-1", city: "Tokyo", geo: "Asia Pacific", azs: 3, optIn: false, code: "apne1" },
    { name: "ap-northeast-2", city: "Seoul", geo: "Asia Pacific", azs: 4, optIn: false, code: "apne2" },
    { name: "ap-northeast-3", city: "Osaka", geo: "Asia Pacific", azs: 3, optIn: false, code: "apne3" },
    { name: "ap-southeast-1", city: "Singapore", geo: "Asia Pacific", azs: 3, optIn: false, code: "apse1" },
    { name: "ap-southeast-2", city: "Sydney", geo: "Asia Pacific", azs: 3, optIn: false, code: "apse2" },
    { name: "ap-southeast-3", city: "Jakarta", geo: "Asia Pacific", azs: 3, optIn: true, code: "apse3" },
    { name: "ap-southeast-4", city: "Melbourne", geo: "Asia Pacific", azs: 3, optIn: true, code: "apse4" },
    { name: "ap-southeast-5", city: "Malaysia", geo: "Asia Pacific", azs: 3, optIn: true, code: "apse5" },
    { name: "ap-southeast-7", city: "Thailand", geo: "Asia Pacific", azs: 3, optIn: true, code: "apse7" },
];

/** Local Zones (compute close to a city) and Wavelength Zones (inside 5G networks), attached to a parent Region */
export const EXTRA_ZONES: { region: string; zone: string; id: string; type: "local-zone" | "wavelength-zone"; city: string }[] = [
    { region: "us-west-2", zone: "us-west-2-lax-1a", id: "usw2-lax1-az1", type: "local-zone", city: "Los Angeles" },
    { region: "us-west-2", zone: "us-west-2-phx-2a", id: "usw2-phx2-az1", type: "local-zone", city: "Phoenix" },
    { region: "us-east-1", zone: "us-east-1-bos-1a", id: "use1-bos1-az1", type: "local-zone", city: "Boston" },
    { region: "us-east-1", zone: "us-east-1-mia-1a", id: "use1-mia1-az1", type: "local-zone", city: "Miami" },
    { region: "us-east-1", zone: "us-east-1-wl1-bos-wlz-1", id: "use1-wl1-bos-wlz1", type: "wavelength-zone", city: "Boston (Verizon 5G)" },
    { region: "ap-northeast-1", zone: "ap-northeast-1-tpe-1a", id: "apne1-tpe1-az1", type: "local-zone", city: "Taipei" },
    { region: "ap-northeast-1", zone: "ap-northeast-1-wl1-nrt-wlz-1", id: "apne1-wl1-nrt-wlz1", type: "wavelength-zone", city: "Tokyo (KDDI 5G)" },
    { region: "ap-southeast-1", zone: "ap-southeast-1-bkk-1a", id: "apse1-bkk1-az1", type: "local-zone", city: "Bangkok" },
    { region: "eu-central-1", zone: "eu-central-1-ham-1a", id: "euc1-ham1-az1", type: "local-zone", city: "Hamburg" },
];

export const regionInfo = (name: string) => REGIONS.find((r) => r.name === name);

/** The AZs of a Region: ZoneName (account-specific letter) and ZoneId (the same physical AZ for everyone) */
export function azsOf(region: string): { name: string; id: string }[] {
    const r = regionInfo(region);
    if (!r) return [];
    // AZ IDs are shuffled against the letters per account, like the real ones
    const ids = Array.from({ length: r.azs }, (_, i) => `${r.code}-az${((i + 2) % r.azs) + 1}`);
    return ids.map((id, i) => ({ name: `${region}${"abcdef"[i]}`, id }));
}

export const ACCOUNT_ID = "111122223333";

/** Simulation seconds → an ISO timestamp (the game's clock starts on 3 March 2025) */
export const isoTime = (t: number) => new Date(Date.UTC(2025, 2, 3, 9, 0, 0) + t * 1000).toISOString().replace(/\.\d+Z$/, "Z");
