import time
import json
import datetime
from typing import Optional, Any
from sqlalchemy.orm import Session
from app.models import GeoCache

class InMemoryTTLCache:
    def __init__(self, max_entries: int = 2048):
        self._cache: dict[str, tuple[float, Any]] = {}
        self._max_entries = max_entries

    def get(self, key: str) -> Optional[Any]:
        if key in self._cache:
            expires_at, val = self._cache[key]
            if time.time() < expires_at:
                return val
            else:
                del self._cache[key]
        return None

    def set(self, key: str, value: Any, ttl_seconds: int):
        now = time.time()
        if len(self._cache) >= self._max_entries and key not in self._cache:
            # Evict expired entries first, then oldest entries to bound memory
            expired_keys = [k for k, (exp, _) in self._cache.items() if exp <= now]
            for k in expired_keys:
                del self._cache[k]
            if len(self._cache) >= self._max_entries:
                oldest_key = next(iter(self._cache), None)
                if oldest_key is not None:
                    del self._cache[oldest_key]
        self._cache[key] = (now + ttl_seconds, value)

    def clear(self):
        self._cache.clear()

memory_cache = InMemoryTTLCache()

class RateLimiter:
    def __init__(self, max_buckets: int = 4096):
        # key (int api_key.id or str ip/scope) -> list of timestamps
        self._requests: dict[int | str, list[float]] = {}
        self._max_buckets = max_buckets

    def _prune_stale(self, window_start: float):
        stale = [k for k, ts in self._requests.items() if not ts or ts[-1] <= window_start]
        for k in stale:
            del self._requests[k]
        while len(self._requests) > self._max_buckets:
            oldest_key = next(iter(self._requests), None)
            if oldest_key is None:
                break
            del self._requests[oldest_key]

    def is_allowed(self, key: int | str, max_requests: int = 300, window_seconds: float = 60.0) -> bool:
        now = time.time()
        window_start = now - window_seconds
        timestamps = self._requests.get(key, [])
        active = [t for t in timestamps if t > window_start]
        if len(active) >= max_requests:
            self._requests[key] = active
            return False
        active.append(now)
        self._requests[key] = active
        if len(self._requests) > self._max_buckets:
            self._prune_stale(window_start)
        return True

    def record_event(self, key: int | str, window_seconds: float = 900.0) -> int:
        now = time.time()
        window_start = now - window_seconds
        active = [t for t in self._requests.get(key, []) if t > window_start]
        active.append(now)
        self._requests[key] = active
        if len(self._requests) > self._max_buckets:
            self._prune_stale(window_start)
        return len(active)

    def count_events(self, key: int | str, window_seconds: float = 900.0) -> int:
        now = time.time()
        window_start = now - window_seconds
        active = [t for t in self._requests.get(key, []) if t > window_start]
        if active:
            self._requests[key] = active
        else:
            self._requests.pop(key, None)
        return len(active)

    def clear_key(self, key: int | str):
        self._requests.pop(key, None)

rate_limiter = RateLimiter()
ip_auth_rate_limiter = RateLimiter()
admin_failure_limiter = RateLimiter()

_tomtom_quota_tracker = {"date": None, "count": 0}


def check_and_increment_tomtom_quota(max_requests_per_day: int) -> None:
    from fastapi import HTTPException, status

    today = datetime.date.today().isoformat()
    if _tomtom_quota_tracker["date"] != today:
        _tomtom_quota_tracker["date"] = today
        _tomtom_quota_tracker["count"] = 0
    if _tomtom_quota_tracker["count"] >= max_requests_per_day:
        raise HTTPException(
            status_code=status.HTTP_429_TOO_MANY_REQUESTS,
            detail="Daily external traffic API quota reached. Please try again tomorrow."
        )
    _tomtom_quota_tracker["count"] += 1

def get_cached_response(db: Session, cache_key: str) -> Optional[Any]:
    # 1. Check in-memory cache first
    cached = memory_cache.get(cache_key)
    if cached is not None:
        return cached

    # 2. Check SQLite cache
    now = datetime.datetime.now(datetime.timezone.utc)
    entry = db.query(GeoCache).filter(GeoCache.cache_key == cache_key).first()
    if entry:
        entry_expires = entry.expires_at
        if entry_expires.tzinfo is None:
            entry_expires = entry_expires.replace(tzinfo=datetime.timezone.utc)
        if entry_expires > now:
            try:
                data = json.loads(entry.response_json)
                ttl = int((entry_expires - now).total_seconds())
                if ttl > 0:
                    memory_cache.set(cache_key, data, min(ttl, 3600))
                return data
            except Exception:
                pass
        else:
            db.delete(entry)
            db.commit()
    return None

def set_cached_response(db: Session, cache_key: str, cache_type: str, data: Any, ttl_seconds: int):
    # Set in memory
    memory_cache.set(cache_key, data, min(ttl_seconds, 3600))

    # Persist in DB
    now = datetime.datetime.now(datetime.timezone.utc)
    expires = now + datetime.timedelta(seconds=ttl_seconds)
    json_str = json.dumps(data)

    existing = db.query(GeoCache).filter(GeoCache.cache_key == cache_key).first()
    if existing:
        existing.response_json = json_str
        existing.expires_at = expires
    else:
        new_entry = GeoCache(
            cache_key=cache_key,
            cache_type=cache_type,
            response_json=json_str,
            expires_at=expires,
            created_at=now
        )
        db.add(new_entry)
    try:
        db.commit()
    except Exception:
        db.rollback()

