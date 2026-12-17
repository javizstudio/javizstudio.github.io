# Chapter 8: Connection Pooling — "Cannot Get Jedis Connection"

[← Chapter 7: Eviction](chapter-07-eviction.md) | [Chapter 9: Pipelines & Batching →](chapter-09-pipelines.md)

---

## The Problem

Traffic spike. The app logs fill with:

```
redis.clients.jedis.exceptions.JedisConnectionException:
  Cannot get a resource from the pool
```

The default Jedis pool has 8 connections. Your app has 200 Tomcat threads. 200 threads fighting over 8 connections. 192 threads block, timeout, and throw.

## Jedis vs Lettuce

Spring Boot uses **Lettuce** by default. Here's why it matters:

| Feature | Jedis | Lettuce |
|---|---|---|
| Threading | One connection per thread | Single connection, multiplexed |
| Pool required | Yes | No (but optional) |
| Reactive support | No | Yes (Project Reactor) |
| Cluster support | Basic | Full |
| Default in Spring Boot | No | **Yes** |

### Lettuce: Why It Doesn't Need a Pool

Lettuce uses a single connection shared across all threads via Netty's event loop. No pool exhaustion. No blocking. One TCP connection handles thousands of concurrent commands.

```yaml
# application.yml — Lettuce is the default, no pool config needed
spring:
  data:
    redis:
      host: localhost
      port: 6379
      lettuce:
        shutdown-timeout: 200ms
```

For most applications, Lettuce's default single connection is sufficient. Redis processes commands sequentially anyway — more connections don't make Redis faster.

### When You Need a Lettuce Pool

High-throughput scenarios where pipeline batching benefits from multiple connections:

```yaml
spring:
  data:
    redis:
      lettuce:
        pool:
          enabled: true
          max-active: 16
          max-idle: 8
          min-idle: 4
          max-wait: 2000ms
```

### If You Must Use Jedis

Switch from Lettuce to Jedis:

```xml
<dependency>
    <groupId>org.springframework.boot</groupId>
    <artifactId>spring-boot-starter-data-redis</artifactId>
    <exclusions>
        <exclusion>
            <groupId>io.lettuce</groupId>
            <artifactId>lettuce-core</artifactId>
        </exclusion>
    </exclusions>
</dependency>
<dependency>
    <groupId>redis.clients</groupId>
    <artifactId>jedis</artifactId>
</dependency>
```

```yaml
spring:
  data:
    redis:
      jedis:
        pool:
          max-active: 32
          max-idle: 16
          min-idle: 8
          max-wait: 2000ms
```

**Pool sizing rule:** `max-active` = number of Tomcat threads that concurrently access Redis. Usually 2-4x your expected concurrent Redis callers, not your total thread count.

## Connection Timeouts

```yaml
spring:
  data:
    redis:
      timeout: 2000ms          # command timeout
      connect-timeout: 1000ms  # connection establishment timeout
```

Without timeouts, a Redis outage causes threads to hang indefinitely. With timeouts, they fail fast and you can handle the error.

## Health Check

```java
@Component
public class RedisHealthIndicator implements HealthIndicator {
    private final StringRedisTemplate redis;

    public RedisHealthIndicator(StringRedisTemplate redis) {
        this.redis = redis;
    }

    @Override
    public Health health() {
        try {
            String pong = redis.getConnectionFactory()
                .getConnection().serverCommands().ping();
            return Health.up().withDetail("ping", pong).build();
        } catch (Exception e) {
            return Health.down(e).build();
        }
    }
}
```

Spring Boot Actuator includes a Redis health check automatically if `spring-boot-starter-actuator` is on the classpath.

## What You Learned

- **Lettuce vs Jedis** — Lettuce multiplexes, Jedis needs a pool
- **Pool sizing** — match concurrent Redis callers, not total threads
- **Timeouts** — always set them, fail fast on outage
- **Health checks** — monitor connection health

The connection errors are gone. But Priya reviews the code and frowns: "This endpoint makes 47 individual Redis calls. One for each item in the order. That's 47 round-trips."

---

[← Chapter 7: Eviction](chapter-07-eviction.md) | [Chapter 9: Pipelines & Batching →](chapter-09-pipelines.md)
