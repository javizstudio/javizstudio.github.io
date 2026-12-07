// What the Data tab shows: the tables the player can use in every mission.

export type TableInfo = { name: string; about: string; columns: [string, string][] };

export const TABLE_INFO: TableInfo[] = [
    {
        name: "sales",
        about: "One row per order at the coffee shop",
        columns: [
            ["order_id", "unique number of the order"],
            ["date", "text like 2024-01-15"],
            ["customer_id", "99 means a guest"],
            ["product", "what was sold"],
            ["category", "Coffee, Tea, Bakery or Food"],
            ["qty", "how many"],
            ["price", "price of one item"],
            ["store", "North, South or Central"],
        ],
    },
    {
        name: "customers",
        about: "One row per known customer",
        columns: [
            ["customer_id", "matches sales"],
            ["name", "full name"],
            ["city", "where they live"],
            ["signup_date", "text date"],
            ["vip", "True or False"],
        ],
    },
    {
        name: "products",
        about: "The menu",
        columns: [
            ["product", "name"],
            ["category", "group"],
            ["price", "list price"],
            ["cost", "what it costs to make"],
        ],
    },
    {
        name: "prices",
        about: "A daily share price, one row per day",
        columns: [
            ["date", "a real date"],
            ["close", "closing price"],
            ["volume", "shares traded"],
        ],
    },
    {
        name: "leads",
        about: "Messy sign-ups typed by hand",
        columns: [
            ["lead_id", "number of the sign-up"],
            ["name", "capitals and spaces vary"],
            ["email", "some missing, some in capitals"],
            ["city", "some missing"],
            ["age", "some missing"],
            ["spend", "text, with n/a and empty values"],
            ["signup", "text date"],
        ],
    },
    {
        name: "stores",
        about: "Who manages each store. One store is listed twice",
        columns: [
            ["store", "matches sales"],
            ["manager", "name of the manager"],
        ],
    },
];
