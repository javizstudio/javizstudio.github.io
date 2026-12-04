# Chapter 5: Cache Patterns — Solving Real Problems

[← Chapter 4: Serialization](chapter-04-serialization.md) | [Chapter 6: TTL Strategies →](chapter-06-ttl.md)

---

## The Problem

A celebrity tweets their ShipFast tracking link. 50,000 people click it simultaneously. The cache entry just expired. All 50,000 requests miss the cache and hit Postgres at the same time. The database connection pool is exhausted in 200ms. The entire platform goes down for 4 minutes.

Nadia: "Thundering herd. Classic. Fix it."

## Pattern 1: Cache-Aside (Review)

You already know this one. Application manages the cache.

```java
@Cacheable(value = "shipments", key = "#trackingCode")
public ShipmentDTO find(String trackingCode) {
    return repo.findByTrackingCode(trackingCode);
}
```

**Problem:** Thundering herd on expiration. No protection against concurrent cache misses.

## Pattern 2: Cache-Aside with Stampede Lock

Only one thread rebuilds the cache. Others wait.

```java
@Service
public class ShipmentCacheService {
    private final StringRedisTemplate redis;
    private final ShipmentRepository repo;
    private final ObjectMapper mapper;

    public ShipmentDTO find(String trackingCode) throws Exception {
        String key = "shipment:" + trackingCode;
        String lockKey = "lock:rebuild:" + trackingCode;

        // 1. Check cache
        String cached = redis.opsForValue().get(key);
        if (cached != null) {
            return mapper.readValue(cached, ShipmentDTO.class);
        }

        // 2. Try to acquire rebuild lock (NX = only if not exists)
        Boolean acquired = redis.opsForValue()
            .setIfAbsent(lockKey, "1", Duration.ofSeconds(5));

        if (Boolean.TRUE.equals(acquired)) {
            try {
                // Double-check after acquiring lock
                cached = redis.opsForValue().get(key);
                if (cached != null) {
                    return mapper.readValue(cached, ShipmentDTO.class);
                }

                // 3. Rebuild
                ShipmentDTO dto = repo.findByTrackingCode(trackingCode);
                redis.opsForValue().set(key,
                    mapper.writeValueAsString(dto), Duration.ofMinutes(5));
                return dto;
            } finally {
                redis.delete(lockKey);
            }
        }

        // 4. Another thread is rebuilding — wait and retry
        Thread.sleep(100);
        cached = redis.opsForValue().get(key);
        return cached != null ? mapper.readValue(cached, ShipmentDTO.class) : null;
    }
}
```

50,000 requests arrive. One acquires the lock, queries the DB, populates the cache. The other 49,999 wait 100ms and get the cached result.

## Pattern 3: Write-Through

Every write updates both DB and cache. Cache is always fresh.

```java
@Service
public class ShipmentService {
    private final ShipmentRepository repo;
    private final RedisTemplate<String, ShipmentDTO> cache;

    public ShipmentDTO update(ShipmentDTO dto) {
        // 1. Write to DB
        repo.save(dto);

        // 2. Write to cache
        cache.opsForValue().set(
            "shipment:" + dto.trackingCode(), dto, Duration.ofMinutes(5));

        return dto;
    }
}
```

**Pros:** Cache is always consistent.
**Cons:** Write latency increases. Cache fills with data nobody reads.

## Pattern 4: Write-Behind (Async)

Write to cache immediately. Flush to DB asynchronously.

```java
@Service
public class ShipmentWriteBehindService {
    private final RedisTemplate<String, ShipmentDTO> cache;
    private final StringRedisTemplate redis;

    public void updateLocation(String trackingCode, double lat, double lng) {
        // 1. Update cache immediately
        String key = "shipment:" + trackingCode;
        cache.opsForHash().put(key, "currentLat", String.valueOf(lat));
        cache.opsForHash().put(key, "currentLng", String.valueOf(lng));

        // 2. Queue for async DB write
        redis.opsForList().rightPush("queue:db-writes",
            trackingCode + ":" + lat + ":" + lng);
    }
}

// Background worker
@Scheduled(fixedDelay = 5000)
public void flushWrites() {
    List<String> batch = new ArrayList<>();
    String item;
    while ((item = redis.opsForList().leftPop("queue:db-writes")) != null) {
        batch.add(item);
        if (batch.size() >= 100) break;
    }
    if (!batch.isEmpty()) {
        repo.batchUpdateLocations(batch);
    }
}
```

**Pros:** Writes are instant. DB gets efficient batches.
**Cons:** Data loss if Redis crashes before flush.

## Pattern 5: Refresh-Ahead

Proactively refresh the cache before it expires. No cache miss ever.

```java
@Service
public class RefreshAheadCache {
    private final RedisTemplate<String, String> redis;
    private final ShipmentRepository repo;
    private final ObjectMapper mapper;
    private final ScheduledExecutorService scheduler =
        Executors.newScheduledThreadPool(2);

    private static final long TTL_SECONDS = 300;
    private static final long REFRESH_THRESHOLD = 60; // refresh when < 60s left

    public ShipmentDTO find(String trackingCode) throws Exception {
        String key = "shipment:" + trackingCode;
        String cached = redis.opsForValue().get(key);

        if (cached != null) {
            // Check if close to expiration
            Long ttl = redis.getExpire(key);
            if (ttl != null && ttl < REFRESH_THRESHOLD) {
                scheduleRefresh(trackingCode);
            }
            return mapper.readValue(cached, ShipmentDTO.class);
        }

        // Cache miss — synchronous load
        return loadAndCache(trackingCode);
    }

    private void scheduleRefresh(String trackingCode) {
        scheduler.submit(() -> {
            try { loadAndCache(trackingCode); }
            catch (Exception e) { /* log and continue serving stale */ }
        });
    }

    private ShipmentDTO loadAndCache(String trackingCode) throws Exception {
        ShipmentDTO dto = repo.findByTrackingCode(trackingCode);
        redis.opsForValue().set("shipment:" + trackingCode,
            mapper.writeValueAsString(dto), Duration.ofSeconds(TTL_SECONDS));
        return dto;
    }
}
```

When TTL drops below 60 seconds, a background thread refreshes the cache. The current request still gets the (slightly stale) cached value instantly.

## Pattern Comparison

| Pattern | Consistency | Read Latency | Write Latency | Complexity |
|---|---|---|---|---|
| Cache-aside | Eventual | Miss = slow | N/A | Low |
| + Stampede lock | Eventual | Miss = wait | N/A | Medium |
| Write-through | Strong | Always fast | Slower | Low |
| Write-behind | Eventual | Always fast | Fast | High |
| Refresh-ahead | Near-real-time | Always fast | N/A | Medium |

## Which Pattern for ShipFast?

| Data | Pattern | Why |
|---|---|---|
| Shipment details | Cache-aside + stampede lock | Read-heavy, popular items get hammered |
| GPS coordinates | Write-behind | 50K updates/min, slight delay OK |
| Pricing/rates | Refresh-ahead | Must always be fast, changes infrequently |
| Customer profiles | Write-through | Changes on update, must be consistent |

## What You Learned

- **Thundering herd** — concurrent cache misses overwhelm the DB
- **Stampede lock** — NX-based lock ensures single rebuild
- **Write-through** — consistent but slower writes
- **Write-behind** — fast writes, async DB flush
- **Refresh-ahead** — proactive refresh before expiration
- **Pattern selection** — match the pattern to the data's access profile

The thundering herd is tamed. But Priya notices something: "Your cache TTLs are all 5 minutes. The pricing data changes once a day. The GPS data changes every 10 seconds. Why do they have the same TTL?"

---

[← Chapter 4: Serialization](chapter-04-serialization.md) | [Chapter 6: TTL Strategies →](chapter-06-ttl.md)
