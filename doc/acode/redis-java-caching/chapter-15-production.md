# Chapter 15: Production Checklist — Launch Day

[← Chapter 14: Multi-Layer Caching](chapter-14-multi-layer.md)

---

## The Story

It's Friday. ShipFast's caching layer has been running in staging for two weeks. Zero incidents. Hit rate: 94%. P95 latency: 8ms (down from 3,200ms). CTO Raj wants to go live Monday.

Priya hands you a checklist: "Go through every item. If anything is red, we don't ship."

## The Checklist

### 1. Redis Configuration

```
# redis.conf — production settings
maxmemory 12gb                    # 75% of 16GB instance
maxmemory-policy allkeys-lfu      # evict least frequently used
timeout 300                       # close idle connections after 5min
tcp-keepalive 60                  # detect dead connections
tcp-backlog 511                   # handle connection bursts

# Persistence (if needed)
save ""                           # disable RDB for pure cache
appendonly no                     # disable AOF for pure cache

# Security
requirepass <strong-password>
rename-command FLUSHALL ""        # disable dangerous commands
rename-command FLUSHDB ""
rename-command KEYS ""
rename-command DEBUG ""
```

**Pure cache = no persistence.** If Redis restarts, the cache rebuilds from the database. Persistence adds disk I/O and memory overhead for no benefit in a caching-only setup.

### 2. Spring Boot Configuration

```yaml
spring:
  data:
    redis:
      host: ${REDIS_HOST}
      port: ${REDIS_PORT}
      password: ${REDIS_PASSWORD}
      timeout: 2000ms
      connect-timeout: 1000ms
      lettuce:
        pool:
          enabled: true
          max-active: 16
          max-idle: 8
          min-idle: 4
          max-wait: 2000ms
        shutdown-timeout: 200ms
```

### 3. Security

- [ ] Redis bound to private network (not 0.0.0.0)
- [ ] `requirepass` set with a strong password
- [ ] TLS enabled for cross-network connections
- [ ] Dangerous commands renamed/disabled
- [ ] No credentials in source code (use environment variables)

```yaml
# TLS configuration
spring:
  data:
    redis:
      ssl:
        enabled: true
```

### 4. Serialization

- [ ] Jackson with `FAIL_ON_UNKNOWN_PROPERTIES = false`
- [ ] Cache key prefix includes version (`v2:shipments::`)
- [ ] No JDK serialization anywhere
- [ ] Tested: deploy new code → old cached objects still deserialize

### 5. Resilience

- [ ] `CacheErrorHandler` configured — cache failures don't crash the app
- [ ] Circuit breaker on Redis calls
- [ ] Connection timeouts set (2s command, 1s connect)
- [ ] Tested: stop Redis → app still serves requests from DB
- [ ] Tested: restart Redis → cache warms up without stampede

### 6. Memory

- [ ] `maxmemory` set to 75% of available RAM
- [ ] Eviction policy: `allkeys-lfu`
- [ ] Alert on memory > 85%
- [ ] Alert on eviction rate > 100/sec
- [ ] Tested: filled cache to maxmemory → eviction works, no OOM

### 7. Monitoring

- [ ] Micrometer metrics: hit rate, miss rate, latency
- [ ] Redis INFO metrics exported to Prometheus/CloudWatch
- [ ] SLOWLOG threshold set to 5ms
- [ ] Grafana dashboard with: hit rate, memory, connections, latency, evictions
- [ ] Alerts configured for all thresholds

### 8. Cache Design

- [ ] TTL set per data type (not one TTL for everything)
- [ ] TTL jitter to prevent synchronized expiration
- [ ] Negative caching for "not found" results
- [ ] Stampede lock for popular keys
- [ ] Key naming convention documented and enforced

### 9. Operations

- [ ] Runbook: "Redis is down" → app degrades gracefully, page ops
- [ ] Runbook: "Cache hit rate dropped" → check evictions, memory, key patterns
- [ ] Runbook: "Redis OOM" → increase maxmemory or reduce cached data
- [ ] Cache can be flushed safely (app recovers automatically)
- [ ] Redis version matches staging and production

### 10. Performance Baseline

Record these numbers before launch. Compare weekly.

| Metric | Staging Value | Production Target |
|---|---|---|
| Cache hit rate | 94% | > 90% |
| P50 latency | 3ms | < 10ms |
| P95 latency | 8ms | < 50ms |
| P99 latency | 15ms | < 100ms |
| Redis memory | 2.1GB | < 75% maxmemory |
| Evictions/sec | 0 | < 10/sec |
| DB queries/sec | 1,200 | < 5,000 |

## The Architecture (Final)

```
                    ┌─────────────┐
                    │  Load       │
                    │  Balancer   │
                    └──────┬──────┘
                           │
              ┌────────────┼────────────┐
              │            │            │
        ┌─────┴─────┐ ┌───┴───┐ ┌─────┴─────┐
        │  App Srv 1 │ │ Srv 2 │ │  App Srv 3 │
        │            │ │       │ │            │
        │ ┌────────┐ │ │ ┌───┐ │ │ ┌────────┐ │
        │ │Caffeine│ │ │ │L1 │ │ │ │Caffeine│ │
        │ │  (L1)  │ │ │ │   │ │ │ │  (L1)  │ │
        │ └───┬────┘ │ │ └─┬─┘ │ │ └───┬────┘ │
        └─────┼──────┘ └───┼───┘ └─────┼──────┘
              │            │            │
              └────────────┼────────────┘
                           │
                    ┌──────┴──────┐
                    │    Redis    │
                    │  Sentinel   │
                    │    (L2)     │
                    └──────┬──────┘
                           │
                    ┌──────┴──────┐
                    │  PostgreSQL │
                    │  (source)   │
                    └─────────────┘
```

## What You Built Over 15 Chapters

| Chapter | What Broke | What You Built |
|---|---|---|
| 1 | 3.2s page loads | Jedis cache-aside, 4ms response |
| 2 | Read-modify-write on GPS updates | Hash-based partial updates |
| 3 | Boilerplate everywhere | Spring Data Redis, @Cacheable |
| 4 | ClassCastException after deploy | Jackson serialization, versioned keys |
| 5 | Thundering herd kills DB | Stampede locks, write-behind |
| 6 | Stale prices, growing cache | Per-type TTLs, jitter, negative caching |
| 7 | Redis OOM at 3 AM | maxmemory, LFU eviction |
| 8 | Connection pool exhaustion | Lettuce, pool tuning |
| 9 | 47 round-trips per request | Pipelines, MGET, Lua scripts |
| 10 | Stale addresses after update | Event-driven invalidation |
| 11 | Single point of failure | Sentinel, Cluster, multi-region |
| 12 | Redis down = app down | Circuit breakers, graceful degradation |
| 13 | Unknown hit rate | Micrometer metrics, SLOWLOG |
| 14 | 1ms still too slow for hot keys | Caffeine L1 + Redis L2 |
| 15 | Launch day | Production checklist |

## Monday Morning

The deploy goes out. Traffic ramps up. Nadia watches the dashboards:

- Cache hit rate: 93.7%
- P95 latency: 9ms
- Redis memory: 34%
- Evictions: 0/sec
- DB queries: down 87%

Priya sends a one-word Slack message: "Ship it." ✅

---

[← Chapter 14: Multi-Layer Caching](chapter-14-multi-layer.md)
