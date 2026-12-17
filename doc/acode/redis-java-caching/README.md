# Redis Caching with Java — From First GET to Production Cluster

A narrative-driven guide to Redis caching in Java applications. You're a backend developer at **ShipFast**, a logistics platform drowning in database queries. Over 15 chapters, you'll build a production-grade caching layer — one outage at a time.

## Episodes

| # | Title | The Problem | What You Learn |
|---|---|---|---|
| 00 | [Before You Start](chapter-00-overview.md) | — | Setup, prerequisites, the story |
| 01 | [Your First Cache Hit](chapter-01-first-cache.md) | Shipment lookup takes 3 seconds | Jedis, SET/GET, cache-aside in Java |
| 02 | [Structured Data](chapter-02-hashes.md) | Serializing entire objects is wasteful | Hashes, HSET/HGET, partial updates |
| 03 | [Spring Boot + Redis](chapter-03-spring-boot.md) | Too much boilerplate | Spring Data Redis, RedisTemplate, @Cacheable |
| 04 | [Serialization](chapter-04-serialization.md) | ClassCastException in production | Jackson, Kryo, Protobuf, choosing a serializer |
| 05 | [Cache Patterns](chapter-05-patterns.md) | Stale data, thundering herds | Cache-aside, write-through, write-behind, stampede locks |
| 06 | [TTL Strategies](chapter-06-ttl.md) | Cache grows forever, stale prices | TTL design, sliding expiration, refresh-ahead |
| 07 | [Eviction & Memory](chapter-07-eviction.md) | Redis OOM at 3 AM | maxmemory, eviction policies, memory analysis |
| 08 | [Connection Pooling](chapter-08-connection-pool.md) | "Cannot get Jedis connection" | Lettuce vs Jedis, pool tuning, reactive clients |
| 09 | [Pipelines & Batching](chapter-09-pipelines.md) | 200 cache calls per request | Pipelines, MGET, Lua scripts |
| 10 | [Cache Invalidation](chapter-10-invalidation.md) | Users see yesterday's prices | Event-driven invalidation, pub/sub, versioned keys |
| 11 | [Distributed Caching](chapter-11-distributed.md) | Two app servers, two caches | Consistent hashing, Redis Cluster, client-side caching |
| 12 | [Resilience](chapter-12-resilience.md) | Redis is down, app is down | Circuit breakers, fallbacks, graceful degradation |
| 13 | [Monitoring & Debugging](chapter-13-monitoring.md) | "Why is the cache miss rate 80%?" | INFO, SLOWLOG, metrics, Micrometer integration |
| 14 | [Multi-Layer Caching](chapter-14-multi-layer.md) | Redis latency is still 1ms | Caffeine L1 + Redis L2, near-cache, tiered caching |
| 15 | [Production Checklist](chapter-15-production.md) | Launch day | Security, sizing, backup, the full checklist |

## Prerequisites

- Java 17+
- Docker
- Maven or Gradle
- Basic Spring Boot knowledge (helpful, not required)

## Quick Start

```bash
docker run -d --name redis-dev -p 6379:6379 redis:7-alpine
docker exec -it redis-dev redis-cli PING
# PONG
```

## Philosophy

Every concept is introduced because something broke. No theory without a problem to solve first.
