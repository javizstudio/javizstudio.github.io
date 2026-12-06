# Chapter 14: Multi-Layer Caching — L1 + L2

[← Chapter 13: Monitoring](chapter-13-monitoring.md) | [Chapter 15: Production Checklist →](chapter-15-production.md)

---

## The Problem

The shipment tracking endpoint handles 50,000 requests per second. Each request does a Redis GET (1ms round-trip). That's 50,000 network calls per second. Redis handles it fine, but 1ms × 50,000 = 50 seconds of cumulative network wait per second across all threads.

For the hottest 1,000 shipments (the ones being tracked right now), can we skip the network entirely?

## The Two-Layer Architecture

```
Request → L1 (Caffeine, in-JVM, ~50ns) → L2 (Redis, network, ~1ms) → Database (~50ms)
```

- **L1 (Caffeine):** In-process cache. Zero network. Nanosecond access. But local to each JVM — 6 app servers = 6 independent L1 caches.
- **L2 (Redis):** Shared across all servers. Millisecond access. Single source of truth for cached data.

## Caffeine: The Best Java Local Cache

```xml
<dependency>
    <groupId>com.github.ben-manes.caffeine</groupId>
    <artifactId>caffeine</artifactId>
    <version>3.1.8</version>
</dependency>
```

### Standalone Caffeine

```java
Cache<String, ShipmentDTO> localCache = Caffeine.newBuilder()
    .maximumSize(10_000)           // max entries
    .expireAfterWrite(Duration.ofSeconds(10))  // short TTL!
    .recordStats()                 // enable hit/miss metrics
    .build();

// Use it
ShipmentDTO dto = localCache.getIfPresent("shipment:ABC123");
localCache.put("shipment:ABC123", dto);
```

## Two-Layer Cache Service

```java
@Service
public class TwoLayerCacheService {
    private final Cache<String, Object> l1 = Caffeine.newBuilder()
        .maximumSize(10_000)
        .expireAfterWrite(Duration.ofSeconds(10))
        .build();

    private final RedisTemplate<String, Object> l2;

    public Object get(String key) {
        // L1 check (nanoseconds)
        Object value = l1.getIfPresent(key);
        if (value != null) return value;

        // L2 check (milliseconds)
        value = l2.opsForValue().get(key);
        if (value != null) {
            l1.put(key, value); // promote to L1
            return value;
        }

        return null; // cache miss
    }

    public void put(String key, Object value, Duration redisTtl) {
        l1.put(key, value);
        l2.opsForValue().set(key, value, redisTtl);
    }

    public void evict(String key) {
        l1.invalidate(key);
        l2.delete(key);
    }
}
```

## Spring Cache with Composite Manager

Register both Caffeine and Redis as cache managers:

```java
@Configuration
@EnableCaching
public class MultiLayerCacheConfig {

    @Bean
    @Primary
    public CacheManager cacheManager(RedisConnectionFactory redisFactory) {
        // Caffeine for hot data (short TTL)
        var caffeineCacheManager = new CaffeineCacheManager();
        caffeineCacheManager.setCaffeine(Caffeine.newBuilder()
            .maximumSize(5_000)
            .expireAfterWrite(Duration.ofSeconds(10)));

        // Redis for shared data (longer TTL)
        var redisConfig = RedisCacheConfiguration.defaultCacheConfig()
            .entryTtl(Duration.ofMinutes(5))
            .serializeValuesWith(
                SerializationPair.fromSerializer(
                    new GenericJackson2JsonRedisSerializer()));

        var redisCacheManager = RedisCacheManager.builder(redisFactory)
            .cacheDefaults(redisConfig)
            .build();

        // Composite: check Caffeine first, then Redis
        var composite = new CompositeCacheManager();
        composite.setCacheManagers(List.of(caffeineCacheManager, redisCacheManager));
        composite.setFallbackToNoOpCache(false);
        return composite;
    }
}
```

**Caveat:** Spring's CompositeCacheManager checks managers in order but doesn't automatically promote L2 hits to L1. For full two-layer behavior, use the manual approach or a library like `cache2k` with Redis.

## L1 Invalidation Across Servers

The critical problem: Server A updates a shipment and evicts its L1 cache. Servers B through F still have the stale L1 entry for up to 10 seconds.

Solution: Redis Pub/Sub for L1 invalidation.

```java
@Service
public class L1InvalidationService {
    private final Cache<String, Object> l1;
    private final StringRedisTemplate redis;

    // Publish invalidation
    public void invalidateEverywhere(String key) {
        l1.invalidate(key);
        redis.convertAndSend("l1:invalidate", key);
    }

    // Listen for invalidation from other servers
    @Bean
    public RedisMessageListenerContainer l1InvalidationListener(
            RedisConnectionFactory factory) {
        var container = new RedisMessageListenerContainer();
        container.setConnectionFactory(factory);
        container.addMessageListener(
            (message, pattern) -> {
                String key = new String(message.getBody());
                l1.invalidate(key);
            },
            new ChannelTopic("l1:invalidate")
        );
        return container;
    }
}
```

Now when any server evicts a key, all servers evict their L1 copy within milliseconds.

## Sizing the L1 Cache

| Factor | Guidance |
|---|---|
| Max entries | Top N hottest keys (1K-50K typically) |
| TTL | Short! 5-30 seconds. L1 staleness is invisible to other servers |
| Memory | Monitor JVM heap. 10K entries × 1KB = ~10MB |
| Eviction | Size-based (maximumSize) + time-based (expireAfterWrite) |

**Key insight:** L1 TTL should be much shorter than L2 TTL. L1 is for microsecond access to ultra-hot data. L2 is the shared truth.

## Metrics

```java
Cache<String, Object> l1 = Caffeine.newBuilder()
    .maximumSize(10_000)
    .expireAfterWrite(Duration.ofSeconds(10))
    .recordStats()
    .build();

// Expose stats
CacheStats stats = l1.stats();
double l1HitRate = stats.hitRate();           // 0.85 = 85%
long l1Evictions = stats.evictionCount();
double avgLoadTime = stats.averageLoadPenalty(); // ns
```

Wire into Micrometer:

```java
@Bean
public CaffeineCacheMetrics l1Metrics(MeterRegistry registry) {
    return new CaffeineCacheMetrics(l1, "l1.cache", List.of());
}
```

## What You Learned

- **Caffeine** — best-in-class JVM local cache
- **L1 + L2 architecture** — nanosecond local + millisecond shared
- **L1 invalidation** — Pub/Sub to sync across servers
- **Short L1 TTL** — 5-30 seconds to limit staleness
- **CompositeCacheManager** — Spring's built-in multi-layer support

The tracking page now responds in under 1ms for hot shipments. The system handles 50,000 req/sec without breaking a sweat. One chapter left: the production checklist.

---

[← Chapter 13: Monitoring](chapter-13-monitoring.md) | [Chapter 15: Production Checklist →](chapter-15-production.md)
