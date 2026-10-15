"""Time-ordered sensor observations; reference labels stay outside this stream."""
from dataclasses import dataclass, field
from typing import Any


@dataclass(frozen=True)
class Event:
    t: float
    kind: str
    values: dict[str, Any]
    source: str
    native_time: float | None = None
    received_time: float | None = None
    event_id: str = ""
    raw: Any = field(default=None, repr=False, compare=False)


@dataclass(frozen=True)
class Reference:
    t: float
    x: float | None
    y: float | None
    floor: int | None


@dataclass
class Recording:
    events: list[Event]
    references: list[Reference]
    metadata: dict[str, Any]
