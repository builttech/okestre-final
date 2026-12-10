"""Local operational budgets, separate from provider quota and tool authorization."""
from dataclasses import dataclass, asdict
from hashlib import sha256
import json
from time import monotonic

@dataclass(frozen=True)
class Limits:
    idle_seconds: int
    hard_seconds: int
    max_tools: int
    max_discoveries: int
    max_turns: int
    observed_tokens: int = 60000

# A hard ceiling is a last resort, not the normal inactivity watchdog.
PROFILES = {
    "builder": Limits(180, 1800, 100, 150, 200, 500000),
    "agent": Limits(180, 1200, 60, 0, 100, 500000),
    "page": Limits(120, 600, 20, 0, 40, 200000),
    "workflow": Limits(180, 1200, 40, 0, 80, 500000),
    "completion": Limits(120, 300, 8, 0, 8, 60000),
}
BOUNDS = {"idle_seconds": (30, 600), "hard_seconds": (60, 3600),
          "max_tools": (1, 300), "max_discoveries": (0, 500), "max_turns": (1, 500),
          "observed_tokens": (10000, 2000000)}


def validate_overrides(overrides):
    from .gateway import GatewayError
    if overrides is None:
        return {}
    if not isinstance(overrides, dict) or set(overrides) - PROFILES.keys():
        raise GatewayError("invalid_limits", "Contexto de execução inválido.")
    result = {}
    for name, values in overrides.items():
        if not isinstance(values, dict) or set(values) - BOUNDS.keys():
            raise GatewayError("invalid_limits", "Campos de execução inválidos.")
        for key, value in values.items():
            low, high = BOUNDS[key]
            if type(value) is not int or not low <= value <= high:
                raise GatewayError("invalid_limits", "Limite fora da faixa permitida.")
            if key == "max_discoveries" and name != "builder" and value != 0:
                raise GatewayError("invalid_limits", "Descoberta separada exclusiva do Builder.")
        merged = {**asdict(PROFILES[name]), **values}
        if merged["idle_seconds"] > merged["hard_seconds"]:
            raise GatewayError("invalid_limits", "Inatividade não pode exceder o teto de segurança.")
        result[name] = dict(values)
    return result


def resolve(operation, config):
    overrides = validate_overrides(config.get("execution_policies"))
    return Limits(**{**asdict(PROFILES[operation]), **overrides.get(operation, {})})


def public_profiles(config):
    return {name: asdict(resolve(name, config)) for name in PROFILES}


class RepeatGuard:
    """Stop consecutive identical calls with identical results, not changed results.

    Store digests only, within the current run. Does not retry any operation.
    """
    def __init__(self, threshold=4):
        self.threshold = threshold
        self.previous = None
        self.result = None
        self.repeats = 0

    @staticmethod
    def digest(value):
        return sha256(json.dumps(value, sort_keys=True, ensure_ascii=False,
                                 separators=(",", ":"), default=str).encode("utf-8")).digest()

    def before(self, name, args):
        from .gateway import GatewayError
        key = self.digest([name, args])
        if key == self.previous and self.repeats >= self.threshold:
            raise GatewayError("repeated_tool", "Ferramenta repetida sem progresso. Confira as alterações antes de continuar.")
        return key

    def after(self, key, result):
        digest = self.digest(result)
        self.repeats = self.repeats + 1 if self.previous == key and self.result == digest else 1
        self.previous, self.result = key, digest


class InactivityDeadline:
    """One absolute safety ceiling and a movable inactivity deadline."""
    def __init__(self, hard_seconds, idle_seconds=None):
        import asyncio
        self.loop = asyncio.get_running_loop()
        self.hard_at = self.loop.time() + hard_seconds
        self.idle = idle_seconds
        self.timeout = asyncio.timeout_at(self._next())
        self.active = False

    def _next(self):
        idle_at = self.loop.time() + self.idle if self.idle is not None else float("inf")
        self.reason = "timeout" if self.hard_at <= idle_at else "idle_timeout"
        return min(self.hard_at, idle_at)

    async def __aenter__(self):
        await self.timeout.__aenter__()
        self.active = True
        return self

    async def __aexit__(self, *args):
        self.active = False
        return await self.timeout.__aexit__(*args)

    def touch(self):
        if self.active and not self.timeout.expired():
            self.timeout.reschedule(self._next())

    def code(self):
        # Event loops may fire timers slightly early (Windows clock granularity).
        # Use the deadline that was actually armed, not a clock comparison later.
        return self.reason
