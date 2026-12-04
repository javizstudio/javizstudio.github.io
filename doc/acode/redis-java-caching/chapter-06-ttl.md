# Chapter 6: TTL Strategies — When Should Data Die?

[← Chapter 5: Cache Patterns](chapter-05-patterns.md) | [Chapter 7: Eviction & Memory →](chapter-07-eviction.md)

---

## The Problem

A customer calls support: "Your website shows my package arriving tomorrow, but the driver already delivered it 2 hours ago." The shipment status was cached with a 5-minute TTL. The status changed to DELIVERED, but the cache still served IN_TRANSIT for up to 5 minutes.

Meanwhile, the pricing page recalculates shipping rates from the database on every request — even though rates change once a week. No caching at all because "what if the price is wrong?"

Two extremes. Both wrong.

## TTL Design Principles

### Match TTL to Data Volatility

| Data Type | Change Frequency | TTL | Staleness Tolerance |
|---|---|---|---|
| Shipping rates | Weekly | 24 hours | High |
| Customer profiles | Rarely | 30 minutes | Medium |
| Shipment status | Per event | 30 seconds | Low |
| GPS coordinates | Every 10s | 15 seconds | Very low |
| Feature flags | On deploy | No TTL (manual invalidation) | None |

### Configure Per-Cache TTLs in Spring

```java
@Bean
public RedisCacheManager cacheManager(RedisConnectionFactory factory) {
    var defaultConfig = RedisCacheConfiguration.defaultCacheConfig()
        .entryTtl(Duration.ofMinutes(5))
        .serializeValuesWith(
            SerializationPair.fromSerializer(new GenericJackson2JsonRedisSerializer()));

    Map<String, RedisCacheConfiguration> configs = Map.of(
        "rates",      defaultConfig.entryTtl(Duration.ofHours(24)),
        "customers",  defaultConfig.entryTtl(Duration.ofMinutes(30)),
        "shipments",  defaultConfig.entryTtl(Duration.ofSeconds(30)),
        "gps",        defaultConfig.entryTtl(Duration.ofSeconds(15))
    );

    return RedisCacheManager.builder(factory)
        .cacheDefaults(defaultConfig)
        .withInitialCacheConfigurations(configs)
        .build();
}
```

## Jitter: Preventing Synchronized Expiration

If you cache 10,000 shipments all with TTL=60s, they all expire at roughly the same time. 10,000 simultaneous cache misses. Thundering herd again.

Add random jitter:

```java
public void cacheShipment(ShipmentDTO dto) {
    String key = "shipment:" + dto.trackingCode();
    int baseTtl = 60;
    int jitter = ThreadLocalRandom.current().nextInt(0, 15); // 0-15s random
    redis.opsForValue().set(key, dto, Duration.ofSeconds(baseTtl + jitter));
}
```

Now expirations spread across a 15-second window instead of all hitting at once.

## Sliding Expiration

Reset the TTL every time the key is accessed. Popular items stay cached longer.

```java
public ShipmentDTO find(String trackingCode) {
    String key = "shipment:" + trackingCode;
    ShipmentDTO cached = (ShipmentDTO) redis.opsForValue().get(key);
    if (cached != null) {
        // Reset TTL on access
        redis.expire(key, Duration.ofMinutes(5));
        return cached;
    }
    // ... cache miss logic
}
```

**Caution:** Sliding expiration means frequently-accessed stale data lives forever. Combine with a hard maximum TTL:

```java
public void cacheWithSlidingAndMaxTtl(String key, Object value) {
    redis.opsForValue().set(key, value, Duration.ofMinutes(5)); // sliding
    redis.opsForValue().set(key + ":created", Instant.now().toString(),
        Duration.ofHours(1)); // hard max
}

public Object getWithSlidingTtl(String key) {
    Object value = redis.opsForValue().get(key);
    if (value == null) return null;

    // Check hard max TTL
    String created = (String) redis.opsForValue().get(key + ":created");
    if (created != null) {
        Instant createdAt = Instant.parse(created);
        if (Duration.between(createdAt, Instant.now()).toHours() >= 1) {
            redis.delete(key);
            redis.delete(key + ":created");
            return null; // Force refresh
        }
    }

    redis.expire(key, Duration.ofMinutes(5)); // Reset sliding TTL
    return value;
}
```

## Negative Caching

A tracking code that doesn't exist still hits the database on every request. Cache the "not found" result too:

```java
@Cacheable(value = "shipments", key = "#trackingCode",
           unless = "#result == null")  // DON'T do this — null won't be cached
public ShipmentDTO find(String trackingCode) {
    return repo.findByTrackingCode(trackingCode);
}
```

Instead, cache a sentinel value:

```java
private static final ShipmentDTO NOT_FOUND = new ShipmentDTO(
    "NOT_FOUND", null, null, null, null, null, null, 0, 0);

public ShipmentDTO find(String trackingCode) {
    String key = "shipment:" + trackingCode;
    ShipmentDTO cached = (ShipmentDTO) redis.opsForValue().get(key);

    if (cached != null) {
        return "NOT_FOUND".equals(cached.trackingCode()) ? null : cached;
    }

    ShipmentDTO dto = repo.findByTrackingCode(trackingCode);
    if (dto == null) {
        // Cache the miss with short TTL
        redis.opsForValue().set(key, NOT_FOUND, Duration.ofSeconds(30));
        return null;
    }

    redis.opsForValue().set(key, dto, Duration.ofMinutes(5));
    return dto;
}
```

Without negative caching, an attacker can DDoS your database by requesting non-existent tracking codes.

## What You Learned

- **TTL per data type** — match volatility to expiration
- **Jitter** — randomize TTLs to prevent synchronized expiration
- **Sliding expiration** — popular items stay cached, with a hard max
- **Negative caching** — cache "not found" to protect the database

The TTLs are tuned. But at 2 AM, Nadia's pager goes off: "Redis memory usage: 98%. OOM kill imminent." The cache has been growing unchecked. Nobody configured a memory limit or eviction policy.

---

[← Chapter 5: Cache Patterns](chapter-05-patterns.md) | [Chapter 7: Eviction & Memory →](chapter-07-eviction.md)
