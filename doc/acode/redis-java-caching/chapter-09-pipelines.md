# Chapter 9: Pipelines & Batching — 47 Round-Trips to 1

[← Chapter 8: Connection Pool](chapter-08-connection-pool.md) | [Chapter 10: Cache Invalidation →](chapter-10-invalidation.md)

---

## The Problem

The order details page shows 47 items. Each item's cache is checked individually:

```java
public List<ItemDTO> getOrderItems(List<String> itemIds) {
    return itemIds.stream()
        .map(id -> redis.opsForValue().get("item:" + id))  // 47 round-trips!
        .filter(Objects::nonNull)
        .map(obj -> (ItemDTO) obj)
        .toList();
}
```

Each Redis call takes ~0.5ms over localhost. 47 calls = 23ms of pure network overhead. In production with Redis on a separate host, it's 47 × 2ms = 94ms just in round-trips.

## Pipelines

Send all commands at once, get all responses at once. One round-trip.

```java
public List<ItemDTO> getOrderItems(List<String> itemIds) {
    List<Object> results = redis.executePipelined((RedisCallback<Object>) connection -> {
        var serializer = redis.getValueSerializer();
        for (String id : itemIds) {
            connection.stringCommands().get(("item:" + id).getBytes());
        }
        return null; // must return null for pipelined
    });

    return results.stream()
        .filter(Objects::nonNull)
        .map(obj -> (ItemDTO) obj)
        .toList();
}
```

47 commands, 1 round-trip. 0.5ms instead of 23ms.

### Pipeline with RedisTemplate (Cleaner)

```java
public List<Object> getOrderItems(List<String> itemIds) {
    return redis.executePipelined(new SessionCallback<>() {
        @Override
        public Object execute(RedisOperations operations) {
            for (String id : itemIds) {
                operations.opsForValue().get("item:" + id);
            }
            return null;
        }
    });
}
```

## MGET: Built-in Batching for Strings

For simple string GET operations, MGET is even simpler:

```java
public List<ItemDTO> getOrderItems(List<String> itemIds) {
    List<String> keys = itemIds.stream()
        .map(id -> "item:" + id)
        .toList();

    List<Object> results = redis.opsForValue().multiGet(keys);
    // Returns list in same order as keys, null for misses
    return results.stream()
        .filter(Objects::nonNull)
        .map(obj -> (ItemDTO) obj)
        .toList();
}
```

## Pipeline Writes

Batch cache population after a DB query:

```java
public void cacheOrderItems(List<ItemDTO> items) {
    redis.executePipelined(new SessionCallback<>() {
        @Override
        public Object execute(RedisOperations operations) {
            for (ItemDTO item : items) {
                operations.opsForValue().set(
                    "item:" + item.id(), item, Duration.ofMinutes(10));
            }
            return null;
        }
    });
}
```

50 writes in 1 round-trip instead of 50.

## Lua Scripts: Atomic Multi-Step Operations

When you need multiple commands to execute atomically (not just batched), use Lua:

```java
// Atomic "get and refresh TTL" — no race condition between GET and EXPIRE
private static final RedisScript<String> GET_AND_REFRESH = RedisScript.of(
    """
    local val = redis.call('GET', KEYS[1])
    if val then
        redis.call('EXPIRE', KEYS[1], ARGV[1])
    end
    return val
    """,
    String.class
);

public String getAndRefreshTtl(String key, int ttlSeconds) {
    return redis.execute(GET_AND_REFRESH,
        List.of(key), String.valueOf(ttlSeconds));
}
```

### Rate-Limited Cache Rebuild

Only allow one rebuild per key per 5 seconds:

```java
private static final RedisScript<Long> CACHE_REBUILD_LOCK = RedisScript.of(
    """
    local locked = redis.call('SET', KEYS[1], '1', 'NX', 'EX', ARGV[1])
    if locked then return 1 else return 0 end
    """,
    Long.class
);

public boolean tryAcquireRebuildLock(String cacheKey) {
    Long result = redis.execute(CACHE_REBUILD_LOCK,
        List.of("lock:rebuild:" + cacheKey), "5");
    return result != null && result == 1;
}
```

Lua scripts execute atomically on the Redis server. No race conditions between commands.

## Pipeline Limits

Don't pipeline 1 million commands at once. Redis buffers all responses in memory before sending them back.

```java
// Good: batch in chunks
public void cacheAll(List<ItemDTO> items) {
    Lists.partition(items, 500).forEach(batch -> {
        redis.executePipelined(new SessionCallback<>() {
            @Override
            public Object execute(RedisOperations operations) {
                for (ItemDTO item : batch) {
                    operations.opsForValue().set(
                        "item:" + item.id(), item, Duration.ofMinutes(10));
                }
                return null;
            }
        });
    });
}
```

500-1000 commands per pipeline is a good batch size.

## What You Learned

- **Pipelines** — batch commands into one round-trip
- **MGET/multiGet** — built-in batching for string reads
- **Lua scripts** — atomic multi-command operations
- **Batch limits** — chunk large pipelines to avoid memory spikes

The order page loads in 5ms instead of 94ms. But a new bug report: "Customer updated their address 10 minutes ago. The shipment still shows the old address." The cache doesn't know the data changed.

---

[← Chapter 8: Connection Pool](chapter-08-connection-pool.md) | [Chapter 10: Cache Invalidation →](chapter-10-invalidation.md)
