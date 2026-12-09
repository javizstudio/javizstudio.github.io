// Countries for Stay Safe: which side of the road traffic uses, and the emergency numbers.
//
// Checked against (pages read with web_fetch unless noted):
//   UK 999 and 112:   https://www.nhs.uk/nhs-services/urgent-and-emergency-care-services/when-to-call-999/
//                     https://www.nidirect.gov.uk/articles/emergency-situations-and-keeping-safe
//                     (999 and 112 both work in the UK; 112 is the pan-European number)
//   EU 112:           https://europa.eu/youreurope/citizens/travel/security-and-emergencies/emergency/index_en.htm
//   Australia 000:    https://www.healthdirect.gov.au/healthcare-and-services/emergency-and-urgent-care/calling-triple-zero
//                     (000 for police, fire and ambulance. 112 also works from a mobile phone)
//   Singapore:        https://singapore.embassy.gov.au/sing/AHC_Bulletin_-_Civil.html
//                     (995 fire and ambulance, 999 police)
//   US and Canada 911 (direct fetch was blocked, so read from search results only):
//                     https://www.fcc.gov/pshs/services/911-services/consumer.html
//                     https://parks.canada.ca/pn-np/mtn/securiteenmontagne-mountainsafety/contact
//   Vietnam 113 police, 114 fire, 115 ambulance (direct fetch was blocked, so read from search results only):
//                     https://vn.usembassy.gov/victims-of-crime/
//   Traffic side: UK, Australia and Singapore drive on the left. The US, Canada, most of Europe and Vietnam
//                 drive on the right.

export type Side = "left" | "right";
export type Service = "police" | "fire" | "ambulance";
export type CountryId = "uk" | "us" | "ca" | "eu" | "au" | "sg" | "vn";

export type EmergencyNumber = { digits: string; services: Service[]; note: string };
export type Country = { id: CountryId; name: string; flag: string; side: Side; numbers: EmergencyNumber[] };

const ALL: Service[] = ["police", "fire", "ambulance"];

export const COUNTRIES: Country[] = [
    {
        id: "uk",
        name: "United Kingdom",
        flag: "🇬🇧",
        side: "left",
        numbers: [
            { digits: "999", services: ALL, note: "Police, fire and ambulance" },
            { digits: "112", services: ALL, note: "Also works" },
        ],
    },
    { id: "us", name: "United States", flag: "🇺🇸", side: "right", numbers: [{ digits: "911", services: ALL, note: "Police, fire and ambulance" }] },
    { id: "ca", name: "Canada", flag: "🇨🇦", side: "right", numbers: [{ digits: "911", services: ALL, note: "Police, fire and ambulance" }] },
    { id: "eu", name: "Europe (EU, most countries)", flag: "🇪🇺", side: "right", numbers: [{ digits: "112", services: ALL, note: "Police, fire and ambulance" }] },
    {
        id: "au",
        name: "Australia",
        flag: "🇦🇺",
        side: "left",
        numbers: [
            { digits: "000", services: ALL, note: "Police, fire and ambulance" },
            { digits: "112", services: ALL, note: "Also works from a mobile phone" },
        ],
    },
    {
        id: "sg",
        name: "Singapore",
        flag: "🇸🇬",
        side: "left",
        numbers: [
            { digits: "995", services: ["fire", "ambulance"], note: "Fire and ambulance" },
            { digits: "999", services: ["police"], note: "Police" },
        ],
    },
    {
        id: "vn",
        name: "Vietnam",
        flag: "🇻🇳",
        side: "right",
        numbers: [
            { digits: "113", services: ["police"], note: "Police" },
            { digits: "114", services: ["fire"], note: "Fire" },
            { digits: "115", services: ["ambulance"], note: "Ambulance" },
        ],
    },
];

export const SERVICE_NAME: Record<Service, string> = { police: "the police", fire: "the fire brigade", ambulance: "an ambulance" };

export function countryById(id: string): Country {
    return COUNTRIES.find((c) => c.id === id) ?? COUNTRIES[0];
}

/** Numbers in this country that reach the service you need */
export function numbersFor(country: Country, need: Service): EmergencyNumber[] {
    return country.numbers.filter((n) => n.services.includes(need));
}
