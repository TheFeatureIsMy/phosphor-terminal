"""In-process pub/sub for manipulation events. Fires WS push notifications."""
from __future__ import annotations

import asyncio
import logging

logger = logging.getLogger(__name__)

_subscribers: list[tuple[asyncio.Queue, asyncio.AbstractEventLoop | None]] = []
_QUEUE_MAXSIZE = 256


def subscribe() -> asyncio.Queue:
    q: asyncio.Queue = asyncio.Queue(maxsize=_QUEUE_MAXSIZE)
    try:
        loop = asyncio.get_running_loop()
    except RuntimeError:
        loop = None
    _subscribers.append((q, loop))
    return q


def unsubscribe(q: asyncio.Queue) -> None:
    _subscribers[:] = [(item_q, item_loop) for item_q, item_loop in _subscribers if item_q is not q]


def _enqueue_safe(q: asyncio.Queue, event: dict) -> None:
    try:
        q.put_nowait(event)
    except asyncio.QueueFull:
        logger.warning("Manipulation pubsub queue full; dropping event")
    except Exception as exc:
        logger.warning("Manipulation pubsub enqueue failed: %s", exc)


def publish_event(event: dict) -> None:
    """Broadcast event to all subscribers safely from async loops or worker threads."""
    try:
        current_loop = asyncio.get_running_loop()
    except RuntimeError:
        current_loop = None

    for q, sub_loop in list(_subscribers):
        try:
            if sub_loop is not None and sub_loop.is_running() and current_loop is not sub_loop:
                sub_loop.call_soon_threadsafe(_enqueue_safe, q, event)
            else:
                _enqueue_safe(q, event)
        except Exception as exc:
            logger.warning("Manipulation pubsub publish failed: %s", exc)
