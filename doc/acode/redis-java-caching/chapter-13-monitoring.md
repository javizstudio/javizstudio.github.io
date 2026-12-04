# Chapter 13: Monitoring & Debugging — "Why Is the Hit Rate 40%?"

[← Chapter 12: Resilience](chapter-12-resilience.md) | [Chapter 14: Multi-Layer Caching →](chapter-14-multi-layer.md)

---

## The Problem

The cache has been running for a month. Priya asks: "What's our cache hit rate?" You don't know. Nobody instrumented it. You check Redis INFO and discover the hit rate is 40%. You expected 90%+. Something is wrong, but you can't see what.

## Redis Server Metrics

```redis
INFO stats
# keyspace_hits:4521890
# keyspace_misses:6782341
# Hit rate: 4521890 / (4521890 + 6782341) = 40% ← bad

INFO memory
# used_memory_human:2.1G
# maxmemory_human:3.0G
# evicted_keys:847291  ← keys being evicted! Cache too small

INFO clients
# connected_clients:47
# blocked_clients:0

SLOWLOG GET 10
# Shows the 10 slowest commands
```

The `evicted_keys` counter reveals the problem: Redis is evicting keys before their TTL expires because it's running out of memory. Keys get evicted → next request is a miss → hit rate drops.

## Micrometer + Prometheus Integration

Expose Redis metrics alongside your application metrics:

```xml
<dependency>
    <groupId>org.springframework.boot</groupId>
    <artifactId>spring-boot-starter-actuator</artifactId>
</dependency>
<dependency>
    <groupId>io.micrometer</groupId>
    <artifactId>micrometer-registry-prometheus</artifactId>
</dependency>
```

### Custom Cache Metrics

```java
@Component
public class CacheMetrics {
    private final MeterRegistry registry;
    private final Counter cacheHits;
    private final Counter cacheMisses;
    private final Timer cacheLatency;

    public CacheMetrics(MeterRegistry registry) {
        this.registry = registry;
        this.cacheHits = Counter.builder("cache.hits")
            .description("Cache hit count")
            .register(registry);
        this.cacheMisses = Counter.builder("cache.misses")
            .description("Cache miss count")
            .register(registry);
        this.cacheLatency = Timer.builder("cache.latency")
            .description("Cache operation latency")
            .register(registry);
    }

    public void recordHit() { cacheHits.increment(); }
    public void recordMiss() { cacheMisses.increment(); }

    public <T> T timed(Supplier<T> operation) {
        return cacheLatency.record(operation);
    }
}
```

### Per-Cache Hit Rate

```java
@Aspect
@Component
public class CacheMetricsAspect {
    private final MeterRegistry registry;

    @Around("@annotation(cacheable)")
    public Object measureCache(ProceedingJoinPoint pjp,
            Cacheable cacheable) throws Throwable {
        String cacheName = cacheable.value()[0];
        Timer.Sample sample = Timer.start(registry);

        Object result = pjp.proceed();

        sample.stop(Timer.builder("cache.operation")
            .tag("cache", cacheName)
            .tag("result", result != null ? "hit" : "miss")
            .register(registry));

        return result;
    }
}
```

## Key Metrics to Monitor

| Metric | Healthy | Alert Threshold |
|---|---|---|
| Hit rate | > 90% | < 70% |
| Evicted keys/sec | 0 | > 100/sec |
| Memory usage | < 75% maxmemory | > 85% |
| Connected clients | Stable | Sudden spike |
| Slowlog entries | 0 | Any command > 10ms |
| Latency (p99) | < 1ms | > 5ms |

## SLOWLOG: Finding Slow Commands

```redis
SLOWLOG GET 5
# 1) 1) (integer) 14            ← entry ID
#    2) (integer) 1705334400    ← timestamp
#    3) (integer) 15230         ← duration in microseconds (15ms!)
#    4) 1) "KEYS"               ← the command
#       2) "shipment:*"         ← KEYS in production!
```

Someone is running `KEYS shipment:*` in production. It scans all keys and blocks the event loop. Find it and replace with `SCAN`.

```redis
CONFIG SET slowlog-log-slower-than 5000
# Log commands slower than 5ms
```

## MONITOR: Live Command Stream

```redis
MONITOR
# 1705334400.123456 [0 127.0.0.1:52340] "GET" "shipment:SF-2024-ABC123"
# 1705334400.123789 [0 127.0.0.1:52340] "GET" "shipment:SF-2024-ABC123"
# 1705334400.124012 [0 127.0.0.1:52341] "GET" "shipment:SF-2024-ABC123"
```

**Warning:** MONITOR reduces Redis throughput by ~50%. Use only for short debugging sessions, never in production continuously.

## Debugging Low Hit Rates

Common causes:

1. **Cache too small** → evictions before TTL. Fix: increase maxmemory or cache fewer things.
2. **TTL too short** → keys expire before reuse. Fix: increase TTL.
3. **Key cardinality too high** → caching unique per-user data that's rarely re-requested. Fix: only cache shared/hot data.
4. **Cache key mismatch** → writing with one key format, reading with another. Fix: standardize key generation.

```java
// Bug: key mismatch
// Write path
redis.set("shipment:" + code.toUpperCase(), dto);
// Read path
redis.get("shipment:" + code.toLowerCase()); // always misses!

// Fix: normalize keys
private String cacheKey(String code) {
    return "shipment:" + code.toUpperCase();
}
```

## What You Learned

- **INFO stats** — hit rate, evictions, memory
- **Micrometer** — application-level cache metrics
- **SLOWLOG** — find slow commands
- **MONITOR** — live command debugging (use sparingly)
- **Hit rate debugging** — evictions, TTL, key cardinality, key mismatches

The hit rate is now 94% after increasing maxmemory and fixing a key normalization bug. But Priya wants more: "Redis round-trip is 1ms. For the tracking page that's called 50,000 times per second, even 1ms matters. Can we cache in the JVM too?"

---

[← Chapter 12: Resilience](chapter-12-resilience.md) | [Chapter 14: Multi-Layer Caching →](chapter-14-multi-layer.md)
