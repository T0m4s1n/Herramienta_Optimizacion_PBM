from django.core.cache import cache


def check_rate_limit(*, key: str, limit_per_minute: int) -> bool:
    cache_key = f"rl:{key}"
    created = cache.add(cache_key, 1, timeout=60)
    if created:
        return True
    try:
        current = cache.incr(cache_key)
    except ValueError:
        cache.set(cache_key, 1, timeout=60)
        return True
    return int(current) <= int(limit_per_minute)
