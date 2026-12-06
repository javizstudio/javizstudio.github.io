# Chapter 0: Before You Start

[Chapter 1: Your First Cache Hit →](chapter-01-first-cache.md)

---

## The Story

You're a backend developer at **ShipFast**, a logistics platform that tracks 500,000 shipments per day. The company started as a Spring Boot monolith hitting a single Postgres database. It worked fine at 10,000 shipments. At 500,000, the database is on fire.

Every API call runs 3-8 queries. The shipment tracking page — the one customers refresh every 30 seconds — does a JOIN across 4 tables. The P95 latency is 3.2 seconds. Customers are switching to competitors.

Your tech lead, **Priya**, drops by your desk:

"We need a caching layer. Redis. Java. You own it. The tracking page needs to be under 50ms by Friday."

You've used HashMap before. How different can Redis be?

Over 15 chapters, you'll take Redis caching from "I can SET and GET" to a production-grade, multi-layer, resilient caching system. Along the way, everything will break. The cache will serve stale data. Serialization will explode. Redis will run out of memory at 3 AM. A deploy will corrupt every cached object.

Each disaster teaches you something no tutorial could.

## The Cast

| Character | Role | Personality |
|---|---|---|
| **You** | Backend Developer | Solid Java skills, new to caching |
| **Priya** | Tech Lead | "Measure twice, cache once." |
| **Marcus** | Frontend Lead | "The API is slow." (Always.) |
| **Ops Nadia** | SRE | Sleeps with Grafana dashboards open |
| **CTO Raj** | CTO | "We're going global next quarter." |

## Prerequisites

### Java 17+

```bash
java --version
# openjdk 17.0.x or higher
```

### Docker + Redis 7

```bash
docker run -d --name redis-dev -p 6379:6379 redis:7-alpine
docker exec -it redis-dev redis-cli PING
# PONG
```

### Maven Project

Create a minimal project. We'll start with plain Jedis, then graduate to Spring Boot.

```xml
<project>
    <modelVersion>4.0.0</modelVersion>
    <groupId>io.shipfast</groupId>
    <artifactId>cache-lab</artifactId>
    <version>1.0.0</version>
    <properties>
        <maven.compiler.source>17</maven.compiler.source>
        <maven.compiler.target>17</maven.compiler.target>
    </properties>
    <dependencies>
        <dependency>
            <groupId>redis.clients</groupId>
            <artifactId>jedis</artifactId>
            <version>5.1.0</version>
        </dependency>
        <dependency>
            <groupId>com.fasterxml.jackson.core</groupId>
            <artifactId>jackson-databind</artifactId>
            <version>2.17.0</version>
        </dependency>
    </dependencies>
</project>
```

### Verify

```java
import redis.clients.jedis.Jedis;

public class PingTest {
    public static void main(String[] args) {
        try (var jedis = new Jedis("localhost", 6379)) {
            System.out.println(jedis.ping()); // PONG
        }
    }
}
```

If you see `PONG`, you're ready.

---

[Chapter 1: Your First Cache Hit →](chapter-01-first-cache.md)
