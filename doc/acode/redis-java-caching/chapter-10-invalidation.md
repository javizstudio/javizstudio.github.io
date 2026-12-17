# Chapter 10: Cache Invalidation — The Hard Problem

[← Chapter 9: Pipelines](chapter-09-pipelines.md) | [Chapter 11: Distributed Caching →](chapter-11-distributed.md)

---

## The Problem

A customer updates their shipping address. The database is updated. But the cached shipment still shows the old address for up to 5 minutes (the TTL). The customer calls support. Support says "try refreshing." The customer switches to a competitor.

> "There are only two hard things in Computer Science: cache invalidation and naming things." — Phil Karlton

## Strategy 1: TTL-Only (Accept Staleness)

The simplest approach. Set a TTL. Accept that data might be stale within that window.

```java
@Cacheable(value = "shipments", key = "#code")
public ShipmentDTO find(String code) {
    return repo.findByCode(code);
}
```

**When it works:** Leaderboards, analytics, non-critical data.
**When it doesn't:** Anything a customer sees and can change.

## Strategy 2: Explicit Eviction on Write

Delete the cache entry when the source data changes.

```java
@Service
public class ShipmentService {
    private final ShipmentRepository repo;

    @Cacheable(value = "shipments", key = "#code")
    public ShipmentDTO find(String code) {
        return repo.findByCode(code);
    }

    @CacheEvict(value = "shipments", key = "#dto.trackingCode()")
    public ShipmentDTO update(ShipmentDTO dto) {
        return repo.save(dto);
    }

    // Evict multiple related caches
    @Caching(evict = {
        @CacheEvict(value = "shipments", key = "#code"),
        @CacheEvict(value = "customerShipments", key = "#customerId")
    })
    public void reassign(String code, String customerId) {
        repo.reassign(code, customerId);
    }
}
```

**Problem:** Works within one service. But what if another service updates the data? The shipment service doesn't know.

## Strategy 3: Event-Driven Invalidation

Publish an event when data changes. All services that cache that data listen and evict.

```java
// Publisher — in the service that writes
@Service
public class ShipmentService {
    private final StringRedisTemplate redis;

    public ShipmentDTO update(ShipmentDTO dto) {
        repo.save(dto);
        // Publish invalidation event
        redis.convertAndSend("cache:invalidate:shipments", dto.trackingCode());
        return dto;
    }
}

// Listener — in every service that caches shipments
@Component
public class CacheInvalidationListener {
    private final RedisCacheManager cacheManager;

    @Bean
    public RedisMessageListenerContainer listenerContainer(
            RedisConnectionFactory factory) {
        var container = new RedisMessageListenerContainer();
        container.setConnectionFactory(factory);
        container.addMessageListener(
            (message, pattern) -> {
                String trackingCode = new String(message.getBody());
                Cache cache = cacheManager.getCache("shipments");
                if (cache != null) {
                    cache.evict(trackingCode);
                }
            },
            new ChannelTopic("cache:invalidate:shipments")
        );
        return container;
    }
}
```

Now when any service updates a shipment, all services evict their cached copy.

**Caveat:** Redis Pub/Sub is fire-and-forget. If a service is down during the event, it misses the invalidation. Combine with TTL as a safety net.

## Strategy 4: Versioned Keys

Include a version in the cache key. Bump the version to invalidate.

```java
@Service
public class VersionedCacheService {
    private final StringRedisTemplate redis;
    private final ShipmentRepository repo;
    private final ObjectMapper mapper;

    public ShipmentDTO find(String code) throws Exception {
        String version = redis.opsForValue().get("shipment:version:" + code);
        if (version == null) version = "1";

        String key = "shipment:" + code + ":v" + version;
        String cached = redis.opsForValue().get(key);
        if (cached != null) {
            return mapper.readValue(cached, ShipmentDTO.class);
        }

        ShipmentDTO dto = repo.findByCode(code);
        redis.opsForValue().set(key,
            mapper.writeValueAsString(dto), Duration.ofMinutes(10));
        return dto;
    }

    public void invalidate(String code) {
        redis.opsForValue().increment("shipment:version:" + code);
        // Old versioned key expires via TTL
    }
}
```

Old versions expire naturally. No explicit deletion needed. Useful when you can't guarantee all consumers see a DELETE.

## Strategy 5: Database-Triggered Invalidation

Use Postgres LISTEN/NOTIFY or a CDC (Change Data Capture) tool to trigger cache invalidation from the database itself.

```java
// Using Spring's @TransactionalEventListener
@Component
public class ShipmentEventHandler {
    private final RedisCacheManager cacheManager;

    @TransactionalEventListener(phase = TransactionPhase.AFTER_COMMIT)
    public void onShipmentUpdated(ShipmentUpdatedEvent event) {
        Cache cache = cacheManager.getCache("shipments");
        if (cache != null) {
            cache.evict(event.trackingCode());
        }
    }
}

// In the service
@Service
public class ShipmentService {
    private final ApplicationEventPublisher events;

    @Transactional
    public ShipmentDTO update(ShipmentDTO dto) {
        repo.save(dto);
        events.publishEvent(new ShipmentUpdatedEvent(dto.trackingCode()));
        return dto;
    }
}
```

`AFTER_COMMIT` ensures the cache is only evicted after the DB transaction succeeds. No stale cache from a rolled-back transaction.

## Choosing a Strategy

| Strategy | Consistency | Complexity | Multi-Service |
|---|---|---|---|
| TTL-only | Eventual | Low | ✅ |
| Explicit eviction | Strong (single service) | Low | ❌ |
| Event-driven (Pub/Sub) | Near-real-time | Medium | ✅ |
| Versioned keys | Strong | Medium | ✅ |
| DB-triggered | Strong | High | ✅ |

For ShipFast: event-driven invalidation with TTL as a safety net. If the event is missed, the TTL ensures staleness is bounded.

## What You Learned

- **TTL-only** — simple but stale
- **Explicit eviction** — @CacheEvict on write
- **Event-driven** — Pub/Sub for cross-service invalidation
- **Versioned keys** — bump version instead of deleting
- **DB-triggered** — @TransactionalEventListener for consistency
- **Combine strategies** — events for speed, TTL for safety

The address bug is fixed. But CTO Raj announces: "We're deploying to 3 regions. Each region has its own app servers." Now you have 6 app servers, all caching the same data in one Redis instance. Or should each region have its own Redis?

---

[← Chapter 9: Pipelines](chapter-09-pipelines.md) | [Chapter 11: Distributed Caching →](chapter-11-distributed.md)
