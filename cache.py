"""
tse_service/cache.py
────────────────────────────────────────────────────────────────────────────────
کش ساده in-memory با TTL
برای داده‌های real-time: TTL = 30 ثانیه
برای تاریخچه قیمت:      TTL = 5 دقیقه
برای مارکت واچ:          TTL = 15 ثانیه
────────────────────────────────────────────────────────────────────────────────
"""
import time
import asyncio
from typing import Any, Dict, Optional, Tuple

class Cache:
    def __init__(self):
        self._store: Dict[str, Tuple[Any, float]] = {}

    def get(self, key: str) -> Optional[Any]:
        if key in self._store:
            value, expires_at = self._store[key]
            if time.time() < expires_at:
                return value
            del self._store[key]
        return None

    def set(self, key: str, value: Any, ttl: int = 30):
        self._store[key] = (value, time.time() + ttl)

    def delete(self, key: str):
        self._store.pop(key, None)

    def clear(self):
        self._store.clear()

    def size(self) -> int:
        now = time.time()
        # clean expired
        expired = [k for k, (_, exp) in self._store.items() if now >= exp]
        for k in expired:
            del self._store[k]
        return len(self._store)

    def stats(self) -> Dict:
        now = time.time()
        total   = len(self._store)
        valid   = sum(1 for _, (_, exp) in self._store.items() if now < exp)
        expired = total - valid
        return {"total": total, "valid": valid, "expired": expired}


# TTL constants (seconds)
TTL_REALTIME    = 20    # قیمت لحظه‌ای
TTL_CLIENT_TYPE = 30    # تابلوخوانی
TTL_HISTORY     = 300   # تاریخچه (5 دقیقه)
TTL_MARKET      = 15    # مارکت واچ
TTL_INDEX       = 20    # شاخص
TTL_FULL        = 20    # داده کامل نماد

# Singleton
cache = Cache()
