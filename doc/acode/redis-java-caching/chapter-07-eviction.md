# Chapter 7: Eviction & Memory — The 3 AM OOM

[← Chapter 6: TTL Strategies](chapter-06-ttl.md) | [Chapter 8: Connection Pooling →](chapter-08-connection-pool.md)

---

## The Problem

3 AM. Nadia's pager: `redis-dev: memory usage 98%, OOM kill imminent`. Redis is using 3.8GB on a 4GB instance. No eviction policy configured. Redis refuses new writes with `OOM command not allowed when used memory > 'maxmemory'`.

The entire platform is returning 500 errors.

## Setting maxmemory

```redis
CONFIG SET maxmemory 3gb
CONFIG SET maxmemory-policy allkeys-lru
```

Or in `redis.conf`:

```
maxmemory 3gb
maxmemory-policy allkeys-lru
```

**Rule:** Set maxmemory to 75% of available RAM. The OS and Redis forks (RDB saves) need the rest.

## Eviction Policies

| Policy | Behavior | Use Case |
|---|---|---|
| `noeviction` | Reject writes when full (default!) | Never for caching |
| `allkeys-lru` | Evict least recently used key | **General caching** |
| `allkeys-lfu` | Evict least frequently used key | Hot/cold data mix |
| `volatile-lru` | LRU, but only keys with TTL | Mixed cache + persistent data |
| `volatile-lfu` | LFU, but only keys with TTL | Mixed cache + persistent data |
| `allkeys-random` | Random eviction | When all keys are equally important |
| `volatile-ttl` | Evict keys closest to expiration | When short-TTL = less important |

### For ShipFast

```
maxmemory-policy allkeys-lfu
```

LFU (Least Frequently Used) is better than LRU for caching. A shipment checked once yesterday (LRU: recent) is less valuable than a shipment checked 1,000 times today (LFU: frequent).

## Memory Analysis

```redis
INFO memory
# used_memory_human:3.2G
# maxmemory_human:4.0G
# mem_fragmentation_ratio:1.12

DBSIZE
# (integer) 2847391

MEMORY USAGE shipment:SF-2024-ABC123
# (integer) 312  — bytes used by this key
```

### Find the Big Keys

```bash
redis-cli --bigkeys
# Scanning the entire keyspace...
# [00.00%] Biggest string found so far '"shipment:SF-2024-XYZ"' with 15234 bytes
# [45.00%] Biggest hash found so far '"customer:99999"' with 47 fields
```

### Memory Breakdown by Key Pattern

```bash
redis-cli --memkeys --pattern "shipment:*"
```

## Monitoring Memory from Java

```java
@Scheduled(fixedRate = 60000)
public void checkRedisMemory() {
    Properties info = redis.getConnectionFactory()
        .getConnection().serverCommands().info("memory");
    String usedMemory = info.getProperty("used_memory");
    String maxMemory = info.getProperty("maxmemory");

    long used = Long.parseLong(usedMemory);
    long max = Long.parseLong(maxMemory);
    double pct = (double) used / max * 100;

    if (pct > 85) {
        log.warn("Redis memory at {}%", String.format("%.1f", pct));
    }
}
```

## Reducing Memory Usage

### 1. Shorter Keys

```
shipment:SF-2024-ABC123          → s:SF-2024-ABC123
customer:profile:42              → c:p:42
stats:cache:hits:2024-01-15      → st:h:20240115
```

Saves 10-30 bytes per key. With 3 million keys, that's 30-90MB.

### 2. Compress Large Values

```java
public class CompressedRedisSerializer implements RedisSerializer<Object> {
    private final GenericJackson2JsonRedisSerializer jsonSerializer =
        new GenericJackson2JsonRedisSerializer();

    @Override
    public byte[] serialize(Object value) {
        byte[] json = jsonSerializer.serialize(value);
        if (json == null || json.length < 1024) return json; // skip small values

        try (var baos = new ByteArrayOutputStream();
             var gzip = new GZIPOutputStream(baos)) {
            gzip.write(json);
            gzip.finish();
            return baos.toByteArray();
        } catch (IOException e) {
            return json; // fallback to uncompressed
        }
    }

    @Override
    public Object deserialize(byte[] bytes) {
        if (bytes == null) return null;
        try {
            byte[] decompressed;
            try (var bais = new ByteArrayInputStream(bytes);
                 var gzip = new GZIPInputStream(bais)) {
                decompressed = gzip.readAllBytes();
            }
            return jsonSerializer.deserialize(decompressed);
        } catch (IOException e) {
            return jsonSerializer.deserialize(bytes); // not compressed
        }
    }
}
```

### 3. Don't Cache What You Don't Need

```java
// Bad: cache the entire entity with 30 fields
@Cacheable("shipments")
public Shipment findFull(String code) { return repo.findByCode(code); }

// Good: cache only what the API returns
@Cacheable("shipments")
public ShipmentSummaryDTO findSummary(String code) {
    Shipment s = repo.findByCode(code);
    return new ShipmentSummaryDTO(s.getCode(), s.getStatus(), s.getEta());
}
```

## What You Learned

- **maxmemory** — always set it, 75% of available RAM
- **Eviction policies** — allkeys-lfu for most caching workloads
- **Memory analysis** — INFO, MEMORY USAGE, --bigkeys
- **Optimization** — shorter keys, compression, cache only what you need

Redis is stable at 75% memory. But the next morning, the app throws `JedisConnectionException: Cannot get a resource from the pool`. The connection pool is exhausted.

---

[← Chapter 6: TTL Strategies](chapter-06-ttl.md) | [Chapter 8: Connection Pooling →](chapter-08-connection-pool.md)
