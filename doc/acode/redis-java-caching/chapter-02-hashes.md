# Chapter 2: Structured Data — Hashes

[← Chapter 1: First Cache](chapter-01-first-cache.md) | [Chapter 3: Spring Boot + Redis →](chapter-03-spring-boot.md)

---

## The Problem

GPS updates arrive every 10 seconds for 50,000 active shipments. Your current approach:

1. `GET` the full JSON blob (2KB)
2. Deserialize to ShipmentDTO
3. Update `currentLat` and `currentLng`
4. Serialize back to JSON
5. `SET` the whole thing

That's 50,000 read-modify-write cycles every 10 seconds. And if two threads update the same shipment simultaneously, one overwrites the other's changes.

## Hashes: Field-Level Access

A Redis hash stores field-value pairs under a single key. Update one field without touching the rest.

```java
// Store a shipment as a hash
Map<String, String> fields = Map.of(
    "trackingCode", "SF-2024-ABC123",
    "status", "IN_TRANSIT",
    "origin", "New York",
    "destination", "Los Angeles",
    "eta", "2024-01-16T14:00:00Z",
    "customerName", "Acme Corp",
    "driverName", "Carlos",
    "currentLat", "39.7392",
    "currentLng", "-104.9903"
);
jedis.hset("shipment:SF-2024-ABC123", fields);
jedis.expire("shipment:SF-2024-ABC123", 300);
```

### Update One Field

```java
// GPS update — only touch the coordinates
jedis.hset("shipment:SF-2024-ABC123", "currentLat", "40.7128");
jedis.hset("shipment:SF-2024-ABC123", "currentLng", "-74.0060");
```

No deserialization. No race condition. Two fields updated independently.

### Read Specific Fields

```java
// The tracking page only needs status, ETA, and coordinates
List<String> values = jedis.hmget("shipment:SF-2024-ABC123",
    "status", "eta", "currentLat", "currentLng");
// ["IN_TRANSIT", "2024-01-16T14:00:00Z", "40.7128", "-74.0060"]
```

### Read All Fields

```java
Map<String, String> all = jedis.hgetAll("shipment:SF-2024-ABC123");
// {trackingCode=SF-2024-ABC123, status=IN_TRANSIT, ...}
```

## Mapping Hashes to Java Objects

```java
public class ShipmentCacheService {
    private final Jedis jedis;
    private static final int TTL = 300;

    public void cache(ShipmentDTO dto) {
        String key = "shipment:" + dto.trackingCode();
        jedis.hset(key, Map.of(
            "trackingCode", dto.trackingCode(),
            "status", dto.status(),
            "origin", dto.origin(),
            "destination", dto.destination(),
            "eta", dto.eta(),
            "customerName", dto.customerName(),
            "driverName", dto.driverName(),
            "currentLat", String.valueOf(dto.currentLat()),
            "currentLng", String.valueOf(dto.currentLng())
        ));
        jedis.expire(key, TTL);
    }

    public ShipmentDTO get(String trackingCode) {
        String key = "shipment:" + trackingCode;
        Map<String, String> data = jedis.hgetAll(key);
        if (data.isEmpty()) return null;

        return new ShipmentDTO(
            data.get("trackingCode"),
            data.get("status"),
            data.get("origin"),
            data.get("destination"),
            data.get("eta"),
            data.get("customerName"),
            data.get("driverName"),
            Double.parseDouble(data.get("currentLat")),
            Double.parseDouble(data.get("currentLng"))
        );
    }

    public void updateLocation(String trackingCode, double lat, double lng) {
        String key = "shipment:" + trackingCode;
        jedis.hset(key, Map.of(
            "currentLat", String.valueOf(lat),
            "currentLng", String.valueOf(lng)
        ));
    }
}
```

## Atomic Field Increments

```java
// Increment delivery count for a driver
jedis.hincrBy("driver:carlos:stats", "deliveries", 1);
jedis.hincrByFloat("driver:carlos:stats", "rating", 0.1);
```

No read-modify-write. No locks. Atomic.

## Hash Commands Reference

| Jedis Method | Redis Command | Description |
|---|---|---|
| `hset(key, field, value)` | HSET | Set one field |
| `hset(key, map)` | HSET | Set multiple fields |
| `hget(key, field)` | HGET | Get one field |
| `hmget(key, fields...)` | HMGET | Get multiple fields |
| `hgetAll(key)` | HGETALL | Get all fields |
| `hincrBy(key, field, n)` | HINCRBY | Atomic integer increment |
| `hincrByFloat(key, field, n)` | HINCRBYFLOAT | Atomic float increment |
| `hdel(key, fields...)` | HDEL | Delete fields |
| `hexists(key, field)` | HEXISTS | Check field existence |
| `hlen(key)` | HLEN | Count fields |

## When to Use Hashes vs JSON Strings

| Use Case | Hashes | JSON Strings |
|---|---|---|
| Partial updates | ✅ Update one field | ❌ Read-modify-write |
| Partial reads | ✅ HMGET specific fields | ❌ Deserialize entire blob |
| Nested objects | ❌ Flat fields only | ✅ Arbitrary nesting |
| Atomic field increment | ✅ HINCRBY | ❌ Not possible |
| Complex queries | ❌ No filtering | ❌ No filtering |

Rule of thumb: if you update or read individual fields frequently, use hashes. If the object is always read/written as a whole, JSON strings are simpler.

## What You Learned

- **HSET/HGET** — field-level access to cached objects
- **HMGET** — fetch only the fields you need
- **HINCRBY** — atomic field updates
- **Hash-to-object mapping** — manual but straightforward
- **Hashes vs JSON** — tradeoffs for different access patterns

The GPS updates are now instant — two field writes instead of a full read-modify-write cycle. But the boilerplate is growing. Every service has its own Jedis instance, its own serialization code, its own TTL management.

Priya: "We're a Spring Boot shop. Use Spring Data Redis. And look into @Cacheable."

---

[← Chapter 1: First Cache](chapter-01-first-cache.md) | [Chapter 3: Spring Boot + Redis →](chapter-03-spring-boot.md)
