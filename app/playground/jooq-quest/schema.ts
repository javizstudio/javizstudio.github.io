// jOOQ Quest: the shop database as jOOQ's code generator would see it. This is the one place that says which tables
// and columns exist, what Java type each column has, and what the generated Java files look like.

export type JT = "Integer" | "Long" | "Double" | "String" | "BigDecimal" | "Boolean" | "Object";

export type ColDef = { name: string; jt: JT; nullable: boolean; pk?: boolean };
export type TableDef = {
    /** SQL name, also the Java constant name in Tables */
    name: string;
    /** generated table class (com.example.db.tables.Customer) */
    cls: string;
    /** generated record class (com.example.db.tables.records.CustomerRecord) */
    record: string;
    cols: ColDef[];
};

export const CUSTOMER: TableDef = {
    name: "CUSTOMER",
    cls: "Customer",
    record: "CustomerRecord",
    cols: [
        { name: "ID", jt: "Integer", nullable: false, pk: true },
        { name: "NAME", jt: "String", nullable: false },
        { name: "EMAIL", jt: "String", nullable: true },
        { name: "CITY", jt: "String", nullable: false },
        { name: "AGE", jt: "Integer", nullable: false },
    ],
};

export const ORDERS: TableDef = {
    name: "ORDERS",
    cls: "Orders",
    record: "OrdersRecord",
    cols: [
        { name: "ID", jt: "Integer", nullable: false, pk: true },
        { name: "CUSTOMER_ID", jt: "Integer", nullable: false },
        { name: "PRODUCT", jt: "String", nullable: false },
        { name: "AMOUNT", jt: "Double", nullable: false },
        { name: "STATUS", jt: "String", nullable: false },
    ],
};

export const TABLES: TableDef[] = [CUSTOMER, ORDERS];
export const tableByName = (n: string) => TABLES.find((t) => t.name === n);

/** CUSTOMER_ID -> customerId, used to match columns to record components and to getX / setX methods */
export const camel = (col: string) => col.toLowerCase().replace(/_([a-z])/g, (_, c: string) => c.toUpperCase());
export const pascal = (col: string) => camel(col).replace(/^./, (c) => c.toUpperCase());

/** The CREATE TABLE statements of the shop (SQLite). The generated code below is what jOOQ makes from them. */
export const SHOP_DDL = [
    "CREATE TABLE CUSTOMER (ID INTEGER PRIMARY KEY AUTOINCREMENT NOT NULL, NAME VARCHAR(50) NOT NULL, EMAIL VARCHAR(100), CITY VARCHAR(50) NOT NULL, AGE INTEGER NOT NULL)",
    "CREATE TABLE ORDERS (ID INTEGER PRIMARY KEY AUTOINCREMENT NOT NULL, CUSTOMER_ID INTEGER NOT NULL REFERENCES CUSTOMER (ID), PRODUCT VARCHAR(50) NOT NULL, AMOUNT DOUBLE NOT NULL, STATUS VARCHAR(20) NOT NULL)",
];

export const TABLE_INFO: { name: string; about: string; columns: [string, string][] }[] = [
    { name: "CUSTOMER", about: "People who buy things", columns: [["ID", "Integer, the key"], ["NAME", "String"], ["EMAIL", "String, may be NULL"], ["CITY", "String"], ["AGE", "Integer"]] },
    { name: "ORDERS", about: "What they bought", columns: [["ID", "Integer, the key"], ["CUSTOMER_ID", "Integer → CUSTOMER.ID"], ["PRODUCT", "String"], ["AMOUNT", "Double"], ["STATUS", "paid, shipped or cancelled"]] },
];

/** The "Generated code" tab. Shortened: the real files also have Javadoc, constructors and a few more helpers. */
export const GENERATED_JAVA = `// ===== com/example/db/Tables.java =====
// One constant per table. Import them with:  import static com.example.db.Tables.*;
package com.example.db;

public class Tables {
    public static final Customer CUSTOMER = Customer.CUSTOMER;
    public static final Orders   ORDERS   = Orders.ORDERS;
}

// ===== com/example/db/tables/Customer.java =====
// The table class. Each column is a typed Field, so the compiler knows its Java type.
public class Customer extends TableImpl<CustomerRecord> {
    public static final Customer CUSTOMER = new Customer();

    public final TableField<CustomerRecord, Integer> ID    = createField(DSL.name("ID"),    SQLDataType.INTEGER.nullable(false).identity(true));
    public final TableField<CustomerRecord, String>  NAME  = createField(DSL.name("NAME"),  SQLDataType.VARCHAR(50).nullable(false));
    public final TableField<CustomerRecord, String>  EMAIL = createField(DSL.name("EMAIL"), SQLDataType.VARCHAR(100));
    public final TableField<CustomerRecord, String>  CITY  = createField(DSL.name("CITY"),  SQLDataType.VARCHAR(50).nullable(false));
    public final TableField<CustomerRecord, Integer> AGE   = createField(DSL.name("AGE"),   SQLDataType.INTEGER.nullable(false));

    public Customer as(String alias) { ... }   // CUSTOMER.as("c") gives a Customer you can use as c.NAME
}

// ===== com/example/db/tables/Orders.java =====
public class Orders extends TableImpl<OrdersRecord> {
    public static final Orders ORDERS = new Orders();

    public final TableField<OrdersRecord, Integer> ID          = ...;
    public final TableField<OrdersRecord, Integer> CUSTOMER_ID = ...;   // foreign key to CUSTOMER.ID
    public final TableField<OrdersRecord, String>  PRODUCT     = ...;
    public final TableField<OrdersRecord, Double>  AMOUNT      = ...;
    public final TableField<OrdersRecord, String>  STATUS      = ...;
}

// ===== com/example/db/tables/records/CustomerRecord.java =====
// One row of CUSTOMER. It has a primary key, so it is an UpdatableRecord (store, refresh, delete).
public class CustomerRecord extends UpdatableRecordImpl<CustomerRecord> {
    public Integer getId();            public void setId(Integer value);
    public String  getName();          public void setName(String value);
    public String  getEmail();         public void setEmail(String value);
    public String  getCity();          public void setCity(String value);
    public Integer getAge();           public void setAge(Integer value);
}

// ===== com/example/db/tables/records/OrdersRecord.java =====
public class OrdersRecord extends UpdatableRecordImpl<OrdersRecord> {
    public Integer getId();            public void setId(Integer value);
    public Integer getCustomerId();    public void setCustomerId(Integer value);
    public String  getProduct();       public void setProduct(String value);
    public Double  getAmount();        public void setAmount(Double value);
    public String  getStatus();        public void setStatus(String value);
}
`;
