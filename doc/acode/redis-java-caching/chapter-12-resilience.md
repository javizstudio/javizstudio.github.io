# Chapter 12: Resilience — When Redis Goes Down

[← Chapter 11: Distributed](chapter-11-distributed.md) | [Chapter 13: Monitoring →](chapter-13-monitoring.md)

---

## The Problem

Redis maintenance window. 30-second restart. During those 30 seconds, every cache call throws `RedisConnectionException`. Every API endpoint returns 500. The entire platform is down because a *cache* is unavailable.

Priya: "A cache failure should mean slower responses, not no responses."

## Graceful Degradation: Try-Catch Wrapper

The simplest approach. Catch Redis exceptions, fall through to the database.

```java
@Service
public class ResilientShipmentService {
    private final RedisTemplate<String, ShipmentDTO> redis;
    private final ShipmentRepository repo;

    public ShipmentDTO find(String code) {
        // Try cache
        try {
            ShipmentDTO cached = redis.opsForValue().get("shipment:" + code);
            if (cached != null) return cached;
        } catch (Exception e) {
            log.warn("Redis unavailable, falling back to DB: {}", e.getMessage());
        }

        // Fallback to DB
        ShipmentDTO dto = repo.findByCode(code);

        // Try to cache (don't fail if Redis is still down)
        try {
            if (dto != null) {
                redis.opsForValue().set("shipment:" + code, dto, Duration.ofMinutes(5));
            }
        } catch (Exception e) {
            // Silently skip caching
        }

        return dto;
    }
}
```

Works, but verbose. Every method needs the same try-catch pattern.

## Custom CacheErrorHandler

Spring provides a cleaner way. Handle all cache errors in one place:

```java
@Configuration
@EnableCaching
public class CacheConfig extends CachingConfigurerSupport {

    @Override
    public CacheErrorHandler errorHandler() {
        return new CacheErrorHandler() {
            @Override
            public void handleCacheGetError(RuntimeException e,
                    Cache cache, Object key) {
                log.warn("Cache GET failed [{}:{}]: {}",
                    cache.getName(), key, e.getMessage());
            }

            @Override
            public void handleCachePutError(RuntimeException e,
                    Cache cache, Object key, Object value) {
                log.warn("Cache PUT failed [{}:{}]: {}",
                    cache.getName(), key, e.getMessage());
            }

            @Override
            public void handleCacheEvictError(RuntimeException e,
                    Cache cache, Object key) {
                log.warn("Cache EVICT failed [{}:{}]: {}",
                    cache.getName(), key, e.getMessage());
            }

            @Override
            public void handleCacheClearError(RuntimeException e,
                    Cache cache) {
                log.warn("Cache CLEAR failed [{}]: {}",
                    cache.getName(), e.getMessage());
            }
        };
    }
}
```

Now `@Cacheable` methods silently fall through to the actual method when Redis is down. No code changes in your services.

## Circuit Breaker with Resilience4j

The try-catch approach still attempts a Redis connection on every request during an outage. Each attempt waits for the connection timeout (2 seconds) before failing. 1,000 requests × 2 seconds = disaster.

A circuit breaker stops trying after repeated failures:

```xml
<dependency>
    <groupId>io.github.resilience4j</groupId>
    <artifactId>resilience4j-spring-boot3</artifactId>
    <version>2.2.0</version>
</dependency>
```

```yaml
# application.yml
resilience4j:
  circuitbreaker:
    instances:
      redis:
        sliding-window-size: 10
        failure-rate-threshold: 50
        wait-duration-in-open-state: 30s
        permitted-number-of-calls-in-half-open-state: 3
```

```java
@Service
public class ResilientCacheService {
    private final RedisTemplate<String, Object> redis;
    private final CircuitBreaker circuitBreaker;

    public ResilientCacheService(RedisTemplate<String, Object> redis,
            CircuitBreakerRegistry registry) {
        this.redis = redis;
        this.circuitBreaker = registry.circuitBreaker("redis");
    }

    public Object get(String key) {
        return circuitBreaker.executeSupplier(() ->
            redis.opsForValue().get(key)
        );
    }

    public void set(String key, Object value, Duration ttl) {
        circuitBreaker.executeRunnable(() ->
            redis.opsForValue().set(key, value, ttl)
        );
    }
}
```

### Circuit Breaker States

```
CLOSED (normal) → 5 failures in 10 calls → OPEN (skip Redis entirely)
    ↑                                            ↓ (after 30s)
    └──── success ← HALF_OPEN (try 3 calls) ────┘
```

- **Closed:** All calls go to Redis normally.
- **Open:** All calls skip Redis immediately. No connection attempts. No timeouts.
- **Half-open:** After 30 seconds, allow 3 test calls. If they succeed, close the circuit.

## Dual-Write Safety

When Redis comes back after an outage, the cache is empty. All requests hit the DB. To prevent a stampede:

```java
@EventListener
public void onCircuitBreakerStateChange(CircuitBreakerOnStateTransitionEvent event) {
    if (event.getStateTransition() ==
            CircuitBreaker.StateTransition.OPEN_TO_HALF_OPEN) {
        log.info("Redis circuit half-open — warming cache gradually");
    }
    if (event.getStateTransition() ==
            CircuitBreaker.StateTransition.HALF_OPEN_TO_CLOSED) {
        log.info("Redis circuit closed — cache operational");
        cacheWarmer.warmHotKeys(); // pre-populate frequently accessed keys
    }
}
```

## What You Learned

- **Graceful degradation** — cache miss ≠ application failure
- **CacheErrorHandler** — centralized error handling for @Cacheable
- **Circuit breaker** — stop hammering a dead Redis
- **Cache warming** — pre-populate after recovery

The platform survives Redis outages now. But Nadia asks: "How do I know if the cache is actually helping? What's the hit rate? Which keys are slow?"

---

[← Chapter 11: Distributed](chapter-11-distributed.md) | [Chapter 13: Monitoring →](chapter-13-monitoring.md)
