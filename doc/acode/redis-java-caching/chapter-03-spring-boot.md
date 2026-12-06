# Chapter 3: Spring Boot + Redis

[← Chapter 2: Hashes](chapter-02-hashes.md) | [Chapter 4: Serialization →](chapter-04-serialization.md)

---

## The Problem

You have 12 services. Each one has hand-rolled Jedis code, its own connection management, its own serialization. When someone changes the Redis host, they update 12 config files. When someone finds a bug in the caching logic, they fix it in one service and forget the other 11.

Priya: "Standardize. Spring Data Redis. One configuration. One abstraction."

## Dependencies

```xml
<parent>
    <groupId>org.springframework.boot</groupId>
    <artifactId>spring-boot-starter-parent</artifactId>
    <version>3.3.0</version>
</parent>

<dependencies>
    <dependency>
        <groupId>org.springframework.boot</groupId>
        <artifactId>spring-boot-starter-data-redis</artifactId>
    </dependency>
    <dependency>
        <groupId>org.springframework.boot</groupId>
        <artifactId>spring-boot-starter-web</artifactId>
    </dependency>
</dependencies>
```

Spring Boot auto-configures a Lettuce-based Redis connection. No manual Jedis setup.

## Configuration

```yaml
# application.yml
spring:
  data:
    redis:
      host: localhost
      port: 6379
      timeout: 2000ms
```

That's it. Spring creates a `RedisConnectionFactory` and a `RedisTemplate` bean automatically.

## RedisTemplate

The core abstraction. Type-safe operations on Redis data structures.

```java
@Service
public class ShipmentCacheService {
    private final RedisTemplate<String, ShipmentDTO> redisTemplate;
    private static final Duration TTL = Duration.ofMinutes(5);

    public ShipmentCacheService(RedisTemplate<String, ShipmentDTO> redisTemplate) {
        this.redisTemplate = redisTemplate;
    }

    public void cache(ShipmentDTO shipment) {
        String key = "shipment:" + shipment.trackingCode();
        redisTemplate.opsForValue().set(key, shipment, TTL);
    }

    public ShipmentDTO get(String trackingCode) {
        return redisTemplate.opsForValue().get("shipment:" + trackingCode);
    }

    public void evict(String trackingCode) {
        redisTemplate.delete("shipment:" + trackingCode);
    }
}
```

### Operations by Data Structure

```java
// Strings
redisTemplate.opsForValue().set(key, value);
redisTemplate.opsForValue().get(key);

// Hashes
redisTemplate.opsForHash().put(key, field, value);
redisTemplate.opsForHash().get(key, field);

// Lists
redisTemplate.opsForList().rightPush(key, value);
redisTemplate.opsForList().leftPop(key);

// Sets
redisTemplate.opsForSet().add(key, value);
redisTemplate.opsForSet().members(key);
```

## RedisTemplate Configuration

The default `RedisTemplate<Object, Object>` uses Java serialization (JDK serializer). It produces unreadable binary keys. Configure it properly:

```java
@Configuration
public class RedisConfig {

    @Bean
    public RedisTemplate<String, Object> redisTemplate(RedisConnectionFactory factory) {
        var template = new RedisTemplate<String, Object>();
        template.setConnectionFactory(factory);
        template.setKeySerializer(new StringRedisSerializer());
        template.setValueSerializer(new GenericJackson2JsonRedisSerializer());
        template.setHashKeySerializer(new StringRedisSerializer());
        template.setHashValueSerializer(new GenericJackson2JsonRedisSerializer());
        return template;
    }
}
```

Now keys are readable strings and values are JSON. You can inspect them in redis-cli:

```redis
GET shipment:SF-2024-ABC123
# {"trackingCode":"SF-2024-ABC123","status":"IN_TRANSIT",...}
```

## @Cacheable: Declarative Caching

The real power. Annotate a method, Spring handles the cache automatically.

### Enable Caching

```java
@SpringBootApplication
@EnableCaching
public class ShipFastApplication {
    public static void main(String[] args) {
        SpringApplication.run(ShipFastApplication.class, args);
    }
}
```

### Configure the Cache Manager

```java
@Configuration
@EnableCaching
public class CacheConfig {

    @Bean
    public RedisCacheManager cacheManager(RedisConnectionFactory factory) {
        var defaultConfig = RedisCacheConfiguration.defaultCacheConfig()
            .entryTtl(Duration.ofMinutes(5))
            .serializeKeysWith(
                SerializationPair.fromSerializer(new StringRedisSerializer()))
            .serializeValuesWith(
                SerializationPair.fromSerializer(new GenericJackson2JsonRedisSerializer()))
            .disableCachingNullValues();

        return RedisCacheManager.builder(factory)
            .cacheDefaults(defaultConfig)
            .withCacheConfiguration("shipments",
                defaultConfig.entryTtl(Duration.ofMinutes(1)))
            .withCacheConfiguration("customers",
                defaultConfig.entryTtl(Duration.ofMinutes(30)))
            .build();
    }
}
```

### Use It

```java
@Service
public class ShipmentService {
    private final ShipmentRepository repo;

    @Cacheable(value = "shipments", key = "#trackingCode")
    public ShipmentDTO findByTrackingCode(String trackingCode) {
        // This only runs on cache miss
        return repo.findByTrackingCode(trackingCode);
    }

    @CachePut(value = "shipments", key = "#dto.trackingCode()")
    public ShipmentDTO update(ShipmentDTO dto) {
        repo.save(dto);
        return dto; // Return value is cached
    }

    @CacheEvict(value = "shipments", key = "#trackingCode")
    public void delete(String trackingCode) {
        repo.deleteByTrackingCode(trackingCode);
    }

    @CacheEvict(value = "shipments", allEntries = true)
    public void clearCache() {
        // Evicts all entries in the "shipments" cache
    }
}
```

### How It Works

1. First call to `findByTrackingCode("SF-2024-ABC123")` → cache miss → runs the method → stores result in Redis under key `shipments::SF-2024-ABC123`
2. Second call → cache hit → returns cached value → method body never executes
3. `update()` with `@CachePut` → always runs the method → updates the cache with the return value
4. `delete()` with `@CacheEvict` → removes the key from cache

### SpEL Key Expressions

```java
// Simple parameter
@Cacheable(value = "shipments", key = "#trackingCode")

// Object property
@Cacheable(value = "shipments", key = "#request.trackingCode")

// Multiple parameters
@Cacheable(value = "shipments", key = "#origin + ':' + #destination")

// Conditional caching
@Cacheable(value = "shipments", key = "#trackingCode",
           condition = "#trackingCode.startsWith('SF')")

// Don't cache null results
@Cacheable(value = "shipments", key = "#trackingCode",
           unless = "#result == null")
```

## StringRedisTemplate

For simple string operations, use the pre-configured `StringRedisTemplate`:

```java
@Service
public class StatsService {
    private final StringRedisTemplate redis;

    public void recordHit() {
        redis.opsForValue().increment("stats:cache:hits");
    }

    public long getHits() {
        String val = redis.opsForValue().get("stats:cache:hits");
        return val != null ? Long.parseLong(val) : 0;
    }
}
```

## What You Learned

- **spring-boot-starter-data-redis** — auto-configured Lettuce connection
- **RedisTemplate** — type-safe Redis operations
- **Serializer configuration** — JSON instead of JDK serialization
- **@Cacheable/@CachePut/@CacheEvict** — declarative caching
- **RedisCacheManager** — per-cache TTL configuration
- **SpEL expressions** — dynamic cache keys

The boilerplate is gone. 12 services now share one caching configuration. But Marcus reports a bug: "Some shipments show garbled data after the last deploy." You check Redis and find old cached objects serialized with the previous DTO format. The new code can't deserialize them.

Welcome to serialization hell.

---

[← Chapter 2: Hashes](chapter-02-hashes.md) | [Chapter 4: Serialization →](chapter-04-serialization.md)
