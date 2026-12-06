"""Tiny in-memory sliding-window limiter (single process). Swap for Redis when scaling out."""
import time
from collections import defaultdict, deque

from core.config import settings


class RateLimiter:
    def __init__(self, max_events: int, window_seconds: int):
        self.max_events = max_events
        self.window = window_seconds
        self._events: dict[str, deque[float]] = defaultdict(deque)

    def _prune(self, key: str) -> deque[float]:
        q = self._events[key]
        cutoff = time.monotonic() - self.window
        while q and q[0] < cutoff:
            q.popleft()
        return q

    def is_limited(self, key: str) -> bool:
        return len(self._prune(key)) >= self.max_events

    def hit(self, key: str) -> None:
        self._prune(key).append(time.monotonic())

    def reset(self, key: str) -> None:
        self._events.pop(key, None)


login_failures = RateLimiter(max_events=5, window_seconds=15 * 60)
admin_login_failures = RateLimiter(max_events=5, window_seconds=15 * 60)
registrations = RateLimiter(max_events=settings.REGISTRATION_LIMIT_PER_HOUR, window_seconds=60 * 60)
forgot_password_requests = RateLimiter(max_events=3, window_seconds=15 * 60)
