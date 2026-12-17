# Chapter 11: Distributed Caching — Multiple Servers, One Truth

[← Chapter 10: Invalidation](chapter-10-invalidation.md) | [Chapter 12: Resilience →](chapter-12-resilience.md)

---

## The Problem

ShipFast now runs 6 app servers behind a load balancer. All 6 connect to one Redis instance. It works — until that Redis instance dies. 100% cache miss. Database melts.

CTO Raj: "We need high availability. And we're expanding to EU. Latency to a US Redis from Frankfurt is 120ms."

## Redis Sentinel: Automatic Failover

Sentinel monitors your Redis primary and promotes a replica if it fails.

```yaml
# application.yml
spring:
  data:
    redis:
      sentinel:
        master: mymaster
        nodes:
          - sentinel-1:26379
          - sentinel-2:26379
          - sentinel-3:26379
```

Spring Data Redis auto-discovers the current primary through Sentinel. If the primary fails, Sentinel promotes a replica, and the client reconnects automatically.

### Docker Compose for Local Testing

```yaml
services:
  redis-primary:
    image: redis:7-alpine
    ports: ["6379:6379"]

  redis-replica:
    image: redis:7-alpine
    command: redis-server --replicaof redis-primary 6379

  sentinel:
    image: redis:7-alpine
    command: >
      redis-sentinel /etc/redis/sentinel.conf
    volumes:
      - ./sentinel.conf:/etc/redis/sentinel.conf
```

```
# sentinel.conf
sentinel monitor mymaster redis-primary 6379 2
sentinel down-after-milliseconds mymaster 5000
sentinel failover-timeout mymaster 10000
```

## Redis Cluster: Horizontal Scaling

When one node can't hold all your data, Redis Cluster shards across multiple nodes.

```yaml
spring:
  data:
    redis:
      cluster:
        nodes:
          - redis-1:6379
          - redis-2:6379
          - redis-3:6379
          - redis-4:6379
          - redis-5:6379
          - redis-6:6379
        max-redirects: 3
```

### Cluster Constraints for Java Developers

```java
// ❌ MGET across different hash slots — fails in cluster
redis.opsForValue().multiGet(List.of("shipment:A", "shipment:B"));
// These keys may live on different nodes

// ✅ Use hash tags to force keys to the same slot
// {shipment}:A and {shipment}:B → same slot
redis.opsForValue().multiGet(List.of("{shipment}:A", "{shipment}:B"));
```

Hash tags: the part inside `{}` determines the slot. Use them when you need multi-key operations.

```java
// All keys for order 123 go to the same slot
String orderKey = "{order:123}:details";
String itemsKey = "{order:123}:items";
String statusKey = "{order:123}:status";
```

## Client-Side Caching (Redis 6+)

Redis 6 introduced server-assisted client-side caching. The client keeps a local cache and Redis notifies it when keys change.

With Lettuce:

```java
@Configuration
public class ClientSideCacheConfig {

    @Bean
    public RedisClient redisClient() {
        RedisClient client = RedisClient.create("redis://localhost:6379");
        // Enable client-side caching with tracking
        return client;
    }
}
```

This is an advanced optimization. Redis tracks which keys each client has cached and sends invalidation messages when those keys change. Eliminates network round-trips for frequently-read keys.

## Read Replicas for Read-Heavy Workloads

Route cache reads to replicas, writes to the primary:

```yaml
spring:
  data:
    redis:
      sentinel:
        master: mymaster
        nodes:
          - sentinel-1:26379
          - sentinel-2:26379
          - sentinel-3:26379
      lettuce:
        read-from: replica-preferred  # read from replicas when available
```

Options:
- `master` — always read from primary (default)
- `replica-preferred` — read from replica, fallback to primary
- `replica` — always read from replica (may serve stale data during replication lag)

For caching, `replica-preferred` is ideal. Cache reads are already tolerant of slight staleness.

## Multi-Region Architecture

For EU expansion, two approaches:

### Option A: Single Cluster, Accept Latency

All regions connect to one Redis cluster in US. EU requests pay 120ms latency.

### Option B: Regional Redis with Invalidation

Each region has its own Redis. A message broker (Kafka, SNS) propagates invalidation events.

```java
// US service writes
public void updateShipment(ShipmentDTO dto) {
    repo.save(dto);
    localRedis.delete("shipment:" + dto.trackingCode());
    // Publish to cross-region topic
    kafkaTemplate.send("cache-invalidation",
        new InvalidationEvent("shipment", dto.trackingCode()));
}

// EU service listens
@KafkaListener(topics = "cache-invalidation")
public void onInvalidation(InvalidationEvent event) {
    localRedis.delete(event.type() + ":" + event.key());
}
```

**ShipFast chose Option B.** Latency matters for tracking pages. Eventual consistency across regions is acceptable — a 2-second delay in cache invalidation is fine.

## What You Learned

- **Sentinel** — automatic failover for high availability
- **Cluster** — horizontal scaling with hash slots
- **Hash tags** — force related keys to the same slot
- **Client-side caching** — eliminate round-trips for hot keys
- **Read replicas** — offload reads from the primary
- **Multi-region** — regional Redis with cross-region invalidation

The distributed setup is running. But what happens when Redis itself goes down? Right now, the app throws 500 errors. Priya: "Redis is a cache, not a database. If it's down, the app should still work — just slower."

---

[← Chapter 10: Invalidation](chapter-10-invalidation.md) | [Chapter 12: Resilience →](chapter-12-resilience.md)
