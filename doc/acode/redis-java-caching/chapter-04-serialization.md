# Chapter 4: Serialization — The Silent Killer

[← Chapter 3: Spring Boot](chapter-03-spring-boot.md) | [Chapter 5: Cache Patterns →](chapter-05-patterns.md)

---

## The Problem

You added a `priority` field to ShipmentDTO. Deployed. Immediately, 30% of requests throw:

```
com.fasterxml.jackson.databind.exc.UnrecognizedPropertyException:
  Unrecognized field "priority" (class io.shipfast.ShipmentDTO)
```

Old cached objects don't have the field. New code expects it. Every cached shipment is now a ticking bomb.

## The Serialization Landscape

| Serializer | Format | Human Readable | Speed | Size | Schema Evolution |
|---|---|---|---|---|---|
| JDK (default) | Binary | ❌ | Slow | Large | ❌ Fragile |
| Jackson JSON | JSON | ✅ | Medium | Medium | ⚠️ Needs config |
| Kryo | Binary | ❌ | Fast | Small | ⚠️ Manual |
| Protobuf | Binary | ❌ | Fastest | Smallest | ✅ Built-in |

## JDK Serialization: Never Use It

Spring's default `RedisTemplate` uses `JdkSerializationRedisSerializer`. Problems:

- Keys look like `\xac\xed\x00\x05t\x00\x0fshipment:ABC` — unreadable in redis-cli
- Tied to Java class structure — rename a field, everything breaks
- 3-5x larger than JSON
- Slow

If you see binary garbage in redis-cli, this is why.

## Jackson JSON: The Practical Choice

What most teams use. Human-readable, debuggable, good enough performance.

### Handle Unknown Fields Gracefully

```java
@Configuration
public class RedisConfig {

    @Bean
    public RedisTemplate<String, Object> redisTemplate(RedisConnectionFactory factory) {
        var mapper = new ObjectMapper();
        mapper.configure(DeserializationFeature.FAIL_ON_UNKNOWN_PROPERTIES, false);
        mapper.setSerializationInclusion(JsonInclude.Include.NON_NULL);
        mapper.activateDefaultTyping(
            mapper.getPolymorphicTypeValidator(),
            ObjectMapper.DefaultTyping.NON_FINAL,
            JsonTypeInfo.As.PROPERTY
        );

        var serializer = new GenericJackson2JsonRedisSerializer(mapper);

        var template = new RedisTemplate<String, Object>();
        template.setConnectionFactory(factory);
        template.setKeySerializer(new StringRedisSerializer());
        template.setValueSerializer(serializer);
        template.setHashKeySerializer(new StringRedisSerializer());
        template.setHashValueSerializer(serializer);
        return template;
    }
}
```

`FAIL_ON_UNKNOWN_PROPERTIES = false` — old cached objects with missing fields deserialize with defaults instead of throwing. New fields get `null` or their default value.

### Default Values for New Fields

```java
public record ShipmentDTO(
    String trackingCode,
    String status,
    String origin,
    String destination,
    String eta,
    String customerName,
    String driverName,
    double currentLat,
    double currentLng,
    @JsonProperty(defaultValue = "NORMAL") String priority  // new field
) {}
```

Old cached objects without `priority` will deserialize with `"NORMAL"`.

## Versioned Cache Keys

The nuclear option for breaking schema changes: include a version in the cache key prefix.

```java
@Configuration
public class CacheConfig {
    private static final String CACHE_VERSION = "v2";

    @Bean
    public RedisCacheManager cacheManager(RedisConnectionFactory factory) {
        var config = RedisCacheConfiguration.defaultCacheConfig()
            .prefixCacheNameWith(CACHE_VERSION + ":")
            .entryTtl(Duration.ofMinutes(5))
            .serializeValuesWith(
                SerializationPair.fromSerializer(new GenericJackson2JsonRedisSerializer()));

        return RedisCacheManager.builder(factory)
            .cacheDefaults(config)
            .build();
    }
}
```

Keys become `v2:shipments::SF-2024-ABC123`. Bump the version on breaking changes. Old keys expire naturally via TTL.

## Kryo: When Speed Matters

Binary serializer. 2-10x faster than Jackson. 2-5x smaller payloads. But not human-readable.

```xml
<dependency>
    <groupId>com.esotericsoftware</groupId>
    <artifactId>kryo</artifactId>
    <version>5.6.0</version>
</dependency>
```

```java
public class KryoRedisSerializer<T> implements RedisSerializer<T> {
    private static final ThreadLocal<Kryo> KRYO = ThreadLocal.withInitial(() -> {
        var kryo = new Kryo();
        kryo.setRegistrationRequired(false);
        return kryo;
    });
    private final Class<T> type;

    public KryoRedisSerializer(Class<T> type) { this.type = type; }

    @Override
    public byte[] serialize(T value) {
        if (value == null) return new byte[0];
        var output = new Output(1024, -1);
        KRYO.get().writeObject(output, value);
        return output.toBytes();
    }

    @Override
    public T deserialize(byte[] bytes) {
        if (bytes == null || bytes.length == 0) return null;
        return KRYO.get().readObject(new Input(bytes), type);
    }
}
```

Use Kryo when you cache millions of objects and JSON overhead is measurable. Otherwise, stick with Jackson.

## Protobuf: When You Need Schema Evolution

Best for cross-service caching where schema changes are frequent.

```protobuf
// shipment.proto
syntax = "proto3";
message ShipmentProto {
    string tracking_code = 1;
    string status = 2;
    string origin = 3;
    string destination = 4;
    double current_lat = 8;
    double current_lng = 9;
    string priority = 10; // added later — old messages still parse fine
}
```

Protobuf handles forward and backward compatibility by design. New fields are ignored by old consumers. Missing fields get default values.

## Choosing a Serializer

| Scenario | Recommendation |
|---|---|
| Most applications | Jackson JSON |
| Debugging in redis-cli | Jackson JSON |
| High-throughput, large objects | Kryo |
| Cross-service, evolving schemas | Protobuf |
| Never | JDK Serialization |

## Deployment Strategy for Schema Changes

1. **Additive changes** (new optional field): deploy freely. `FAIL_ON_UNKNOWN_PROPERTIES = false` handles it.
2. **Rename/remove field**: bump cache version prefix. Old keys expire via TTL.
3. **Type change** (String → int): bump cache version prefix. Or flush the cache during deploy.

```java
// Safe deployment script
@EventListener(ApplicationReadyEvent.class)
public void warmCache() {
    // Old v1 keys expire naturally
    // New v2 keys populate on first access
    log.info("Cache version: v2. Old entries will expire via TTL.");
}
```

## What You Learned

- **JDK serialization** — never use it
- **Jackson JSON** — practical default, configure FAIL_ON_UNKNOWN_PROPERTIES
- **Kryo** — fast binary, for high-throughput scenarios
- **Protobuf** — schema evolution built in
- **Versioned keys** — nuclear option for breaking changes
- **Default values** — graceful handling of new fields

The serialization crisis is resolved. But Nadia from ops reports a new issue: "The database is still getting hammered. Your cache-aside pattern has a thundering herd problem. When a popular shipment's cache expires, 500 requests all hit the DB simultaneously."

Time to learn the caching patterns properly.

---

[← Chapter 3: Spring Boot](chapter-03-spring-boot.md) | [Chapter 5: Cache Patterns →](chapter-05-patterns.md)
