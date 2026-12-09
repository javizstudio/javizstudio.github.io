// Names and ids used all over the simulator. They are made up: nothing here is a real account.

export const ACCOUNT_EMAIL = "you@example.com";
export const WORKERS_SUBDOMAIN = "javiz";
export const PAGES_PROJECT = "javiz-games";
export const WORKER_NAME = "launch-api";
export const WORKER_URL = `https://${WORKER_NAME}.${WORKERS_SUBDOMAIN}.workers.dev`;
export const WEBHOOK_PATH = "/webhooks/lemonsqueezy";
export const PROJECT_REF = "jvzsplgkqwtehdmnryob";
export const SUPABASE_URL = `https://${PROJECT_REF}.supabase.co`;
export const STORE_SLUG = "javiz-games";
export const CUSTOM_DOMAIN = "play.example.com";
export const COMPAT_DATE = "2026-01-15";

/** Fixed ids so tests and curl examples are stable. */
export const UID = {
    alice: "a11ce000-0000-4000-8000-000000000001",
    bob: "b0b00000-0000-4000-8000-000000000002",
    carol: "ca701000-0000-4000-8000-000000000003",
} as const;

export const KNOWN_USERS: Record<string, { id: string; name: string }> = {
    "alice@example.com": { id: UID.alice, name: "Alice" },
    "bob@example.com": { id: UID.bob, name: "Bob" },
    "carol@example.com": { id: UID.carol, name: "Carol" },
};

export const SIM_NOW = Date.UTC(2026, 0, 5, 12, 0, 0);
