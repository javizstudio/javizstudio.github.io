# Chapter 1: Your First Cache Hit

[← Chapter 0: Overview](chapter-00-overview.md) | [Chapter 2: Structured Data →](chapter-02-hashes.md)

---

## The Problem

The shipment tracking endpoint takes 3.2 seconds. You profile it:

```sql
SELECT s.id, s.status, s.origin, s.destination, s.eta,
       c.name AS customer_name, c.email,
       d.name AS driver_name, d.phone,
       r.current_lat, r.current_lng, r.last_updated
FROM shipments s
JOIN customers c ON s.customer_id = c.id
JOIN drivers d ON s.driver_id = d.id
JOIN routes r ON s.route_id = r.id
WHERE s.tracking_code = 'SF-2024-ABC123';
```

One query. Four tables. Runs 50,000 times per hour because customers refresh the tracking page every 30 seconds. The same shipment data, queried over and over.

## Jedis: The Java Redis Client

Jedis is the simplest Java client for Redis. One class, synchronous calls, feels like JDBC.

```java
import redis.clients.jedis.Jedis;

try (var jedis = new Jedis("localhost", 6379)) {
    jedis.set("greeting", "hello from java");
    String value = jedis.get("greeting");
    System.out.println(value); // "hello from java"
}
```

Every Redis command maps to a Jedis method. `SET` → `set()`. `GET` → `get()`. `DEL` → `del()`.

## Cache-Aside in Java

The pattern: check Redis first. On miss, query the database, store the result in Redis, return it.

```java
import redis.clients.jedis.Jedis;
import com.fasterxml.jackson.databind.ObjectMapper;

public class ShipmentService {
    private final Jedis jedis = new Jedis("localhost", 6379);
    private final ObjectMapper mapper = new ObjectMapper();
    private final ShipmentRepository repo; // your DB access

    private static final int CACHE_TTL = 60; // seconds

    public ShipmentDTO getShipment(String trackingCode) throws Exception {
        String cacheKey = "shipment:" + trackingCode;

        // 1. Check cache
        String cached = jedis.get(cacheKey);
        if (cached != null) {
            return mapper.readValue(cached, ShipmentDTO.class);
        }

        // 2. Cache miss — query DB
        ShipmentDTO shipment = repo.findByTrackingCode(trackingCode);
        if (shipment == null) {
            return null;
        }

        // 3. Store in cache
        jedis.setex(cacheKey, CACHE_TTL, mapper.writeValueAsString(shipment));

        return shipment;
    }
}
```

### The DTO

```java
public record ShipmentDTO(
    String trackingCode,
    String status,
    String origin,
    String destination,
    String eta,
    String customerName,
    String driverName,
    double currentLat,
    double currentLng
) {}
```

## SET with Options

Redis SET has options. Jedis exposes them via `SetParams`:

```java
import redis.clients.jedis.params.SetParams;

// SET with TTL (EX = seconds)
jedis.set(cacheKey, json, SetParams.setParams().ex(60));

// SET only if key does NOT exist (NX) — useful for locks
jedis.set("lock:rebuild", "1", SetParams.setParams().nx().ex(5));

// SET only if key DOES exist (XX) — update only
jedis.set(cacheKey, json, SetParams.setParams().xx());
```

## TTL: Check and Manage

```java
// Remaining TTL in seconds
long ttl = jedis.ttl("shipment:SF-2024-ABC123");
// 54 → 54 seconds left
// -1 → no expiration set
// -2 → key doesn't exist

// Set expiration on existing key
jedis.expire("shipment:SF-2024-ABC123", 300);

// Remove expiration
jedis.persist("shipment:SF-2024-ABC123");
```

## Atomic Counters

Priya wants to know how many cache hits vs misses you're getting:

```java
public ShipmentDTO getShipment(String trackingCode) throws Exception {
    String cacheKey = "shipment:" + trackingCode;
    String cached = jedis.get(cacheKey);

    if (cached != null) {
        jedis.incr("stats:cache:hits");
        return mapper.readValue(cached, ShipmentDTO.class);
    }

    jedis.incr("stats:cache:misses");
    // ... fetch from DB and cache
}
```

`incr()` is atomic. 10,000 concurrent requests all incrementing the same counter will produce exactly 10,000. No race conditions.

```java
long hits = Long.parseLong(jedis.get("stats:cache:hits"));
long misses = Long.parseLong(jedis.get("stats:cache:misses"));
double hitRate = (double) hits / (hits + misses) * 100;
System.out.printf("Cache hit rate: %.1f%%\n", hitRate);
// Cache hit rate: 94.2%
```

## DEL and UNLINK

```java
// Synchronous delete
jedis.del("shipment:SF-2024-ABC123");

// Async delete (returns immediately, frees memory in background)
jedis.unlink("shipment:SF-2024-ABC123");

// Delete multiple keys
jedis.del("shipment:A", "shipment:B", "shipment:C");
```

Use `unlink()` for large values. `del()` blocks the Redis event loop until the memory is freed.

## The Result

```
Before: 3,200ms (DB query on every request)
After:    4ms (Redis GET on cache hit)
Hit rate: 94% after 5 minutes of traffic
```

Marcus stops complaining. Priya nods approvingly.

## What You Learned

- **Jedis** — synchronous Java Redis client
- **set/get/setex** — basic string caching
- **SetParams** — NX, XX, EX options
- **TTL** — automatic key expiration
- **incr** — atomic counters for metrics
- **Cache-aside pattern** — check cache → miss → query DB → populate cache

But there's a problem. Every time the driver's GPS updates (every 10 seconds), you have to deserialize the entire shipment JSON, change one field, re-serialize, and SET the whole thing again. For 50,000 active shipments, that's a lot of wasted work.

Priya: "Use hashes. Store fields individually."

---

[← Chapter 0: Overview](chapter-00-overview.md) | [Chapter 2: Structured Data →](chapter-02-hashes.md)
