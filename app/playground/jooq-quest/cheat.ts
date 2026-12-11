// jOOQ Quest: the cheat sheet. Short, copyable lines. Every method name here is one that the game runs.

export type CheatItem = { code: string; note: string };
export type CheatSection = { icon: string; title: string; items: CheatItem[] };

export const CHEAT: CheatSection[] = [
    {
        icon: "🔌",
        title: "Set up",
        items: [
            { code: "DSLContext ctx = DSL.using(connection, SQLDialect.SQLITE);", note: "One DSLContext per connection and dialect." },
            { code: "import static com.example.db.Tables.*;", note: "Lets you write CUSTOMER instead of Tables.CUSTOMER." },
            { code: "import static org.jooq.impl.DSL.*;", note: "Lets you write count(), sum(...), select(...), exists(...)." },
            { code: "import org.jooq.Record;", note: "Import Record by name. With org.jooq.* it clashes with java.lang.Record." },
        ],
    },
    {
        icon: "🔎",
        title: "Read",
        items: [
            { code: "ctx.selectFrom(CUSTOMER).fetch()", note: "All columns, as CustomerRecords." },
            { code: "ctx.select(CUSTOMER.NAME, CUSTOMER.AGE).from(CUSTOMER).fetch()", note: "Some columns, as plain Records." },
            { code: ".where(c1).and(c2).or(c3)", note: "Conditions. and / or add brackets, a.or(b) is (a or b)." },
            { code: ".orderBy(CUSTOMER.AGE.desc()).limit(3).offset(3)", note: "Sort, then page. limit and offset are bind values." },
            { code: "selectDistinct(...)", note: "Remove duplicate rows." },
        ],
    },
    {
        icon: "🎯",
        title: "Conditions",
        items: [
            { code: "f.eq(v)  f.ne(v)  f.gt(v)  f.ge(v)  f.lt(v)  f.le(v)", note: "= <> > >= < <=. The value must have the field's Java type." },
            { code: 'f.like("A%")  f.notLike("%x")', note: "Pattern match. % means anything." },
            { code: 'f.in("a", "b")  f.notIn(...)  f.in(select(...))', note: "List or subquery." },
            { code: "f.between(1).and(9)", note: "Both ends included." },
            { code: "f.isNull()  f.isNotNull()", note: "Never use eq(null) to test for NULL." },
            { code: "exists(selectOne().from(T).where(...))", note: "True if the inner query finds a row." },
        ],
    },
    {
        icon: "🔗",
        title: "Joins and names",
        items: [
            { code: ".from(A).join(B).on(A.ID.eq(B.A_ID))", note: "Inner join. on(...) is needed before fetch()." },
            { code: ".leftJoin(B).on(...).where(B.ID.isNull())", note: "Rows of A without a match in B." },
            { code: 'Customer c = CUSTOMER.as("c");  c.NAME', note: "Table alias. Fields keep their types." },
            { code: 'CUSTOMER.NAME.as("customer")', note: "Column alias, names the result column." },
        ],
    },
    {
        icon: "📊",
        title: "Aggregates",
        items: [
            { code: "count()  count(f)  countDistinct(f)", note: "count() is count(*). count(f) skips NULLs." },
            { code: "sum(f)  avg(f)", note: "Give BigDecimal. Compare with BigDecimal.valueOf(100)." },
            { code: "max(f)  min(f)", note: "Keep the field's type." },
            { code: ".groupBy(f).having(count().ge(2))", note: "having filters groups, where filters rows." },
            { code: "ctx.fetchCount(T, condition)", note: "A quick count." },
        ],
    },
    {
        icon: "✏",
        title: "Change data",
        items: [
            { code: 'ctx.insertInto(T).set(T.A, "x").set(T.B, 1).execute()', note: "Insert one row. Nothing happens without execute()." },
            { code: 'ctx.insertInto(T, T.A, T.B).values("x", 1).values("y", 2).execute()', note: "Several rows, one statement." },
            { code: ".returningResult(T.ID).fetchOne(T.ID)", note: "Read the new id. Needs SQLite 3.38+." },
            { code: "ctx.update(T).set(T.A, v).where(...).execute()", note: "No where means every row." },
            { code: "ctx.deleteFrom(T).where(...).execute()", note: "Returns the number of rows." },
            { code: "ctx.batchInsert(r1, r2, r3).execute()", note: "One prepared statement, many records." },
        ],
    },
    {
        icon: "🧬",
        title: "Records and results",
        items: [
            { code: "r.get(CUSTOMER.NAME)   r.get(0)   r.get(\"NAME\")", note: "Typed by the field. By index or name it is Object." },
            { code: "r.get(f, Double.class)   r.value1()", note: "Convert, or read typed values of a Record1 to Record5." },
            { code: "CustomerRecord c = ctx.newRecord(CUSTOMER);  c.setName(\"x\");  c.store();", note: "Insert. A second store() updates changed fields." },
            { code: "c.refresh()   c.delete()", note: "Reload or delete by primary key." },
            { code: ".fetchOne()   .fetchSingle()   .fetchAny()", note: "No row: fetchOne gives null, fetchSingle throws NoDataFoundException, fetchAny gives null. Two or more rows: fetchOne and fetchSingle throw TooManyRowsException." },
            { code: ".fetchInto(MyDto.class)", note: "Map columns to the components of your own record." },
        ],
    },
    {
        icon: "🤝",
        title: "Transactions",
        items: [
            { code: "ctx.transaction(cfg -> { DSLContext tx = DSL.using(cfg); ... });", note: "Commit at the end, rollback on any exception." },
            { code: "int n = ctx.transactionResult(cfg -> { ... return 1; });", note: "Same, and returns a value." },
            { code: "catch (DataAccessException e)", note: "What jOOQ throws when the database says no." },
        ],
    },
    {
        icon: "🛡",
        title: "Safety",
        items: [
            { code: "CUSTOMER.NAME.eq(input)", note: "Safe: the value is a bind value (?)." },
            { code: 'ctx.fetch("... NAME = ?", input)', note: "Plain SQL with a bind value is safe too." },
            { code: 'ctx.fetch("... NAME = \'" + input + "\'")', note: "Never. String concatenation is SQL injection." },
            { code: 'condition("AGE > ?", n)   field("lower({0})", String.class, f)', note: "? is a bind value, {0} is a jOOQ part." },
            { code: "q.getSQL()  q.getBindValues()  q.getSQL(ParamType.INLINED)", note: "See the SQL, the values, and the inlined text." },
            { code: "MULTISET", note: "Nests results in one query. Emulated with JSON functions on SQLite. Not run in this game." },
        ],
    },
];
