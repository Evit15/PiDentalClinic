#!/usr/bin/env python3
"""Read only this Codex thread's usage counters. Emit no session content."""

import json
import os
import re
from datetime import datetime, timezone
from pathlib import Path

MAX_AGE_SECONDS = 900
UTC = timezone.utc


def timestamp(value):
    try:
        if type(value) is int:
            return datetime.fromtimestamp(value, UTC)
        if isinstance(value, str):
            parsed = datetime.fromisoformat(value.replace("Z", "+00:00"))
            if parsed.tzinfo:
                return parsed.astimezone(UTC)
    except (ValueError, OverflowError, OSError):
        pass
    return None


def iso(value):
    return value.isoformat().replace("+00:00", "Z") if value else None


def mapping(value):
    return value if isinstance(value, dict) else {}


def counter(value):
    return type(value) is int and value >= 0


def context_remaining(info, previous):
    """Validate the latest full request against the session billing delta."""
    window = info.get("model_context_window")
    last = mapping(info.get("last_token_usage"))
    total = mapping(info.get("total_token_usage")).get("total_tokens")
    prior = mapping(previous.get("total_token_usage")).get("total_tokens")
    inputs = last.get("input_tokens")
    outputs = last.get("output_tokens")
    used = last.get("total_tokens")
    if not all(map(counter, (window, inputs, outputs, used, total))):
        return None
    if not window or not inputs or inputs + outputs != used or used > window:
        return None
    # Cached input and reasoning output are already included. Never sum
    # successive prompts, which repeatedly count the shared conversation.
    for name, bound in (("cached_input_tokens", inputs),
                        ("reasoning_output_tokens", outputs)):
        part = last.get(name, 0)
        if not counter(part) or part > bound:
            return None
    if info.get("last_usage_includes_reasoning") is False:
        return None
    if previous and not counter(prior):
        return None
    if total - (prior or 0) != used:
        return None
    return (window - used) * 100 / window


def mode(remaining):
    if remaining is None:
        return "MILESTONE_FALLBACK"
    if remaining <= 5:
        return "SAFE_STOP"
    if remaining <= 10:
        return "HANDOFF_PREPARATION"
    if remaining <= 20:
        return "CHECKPOINT_FREQUENT"
    return "NORMAL"


def events(path):
    # Rollouts are append-only. Keep just two distinct accounting snapshots.
    current, previous, recorded = {}, {}, None
    with path.open("rb") as stream:
        for line in stream:
            if b'"token_count"' not in line:
                continue
            try:
                event = mapping(json.loads(line))
            except (ValueError, RecursionError):
                continue  # A concurrent append may still be incomplete.
            payload = mapping(event.get("payload"))
            if event.get("type") != "event_msg" or payload.get("type") != "token_count":
                continue
            if current.get("info") != payload.get("info"):
                previous = mapping(current.get("info"))
            current = payload
            recorded = timestamp(event.get("timestamp"))
    return recorded, current, previous


def check(root, thread, now):
    result = dict(five_hour_remaining_percent=None, weekly_remaining_percent=None,
                  context_remaining_percent=None, five_hour_reset_at=None,
                  weekly_reset_at=None, metadata_timestamp=None,
                  metadata_age_seconds=None, effective_remaining_percent=None,
                  checkpoint_mode=mode(None))
    if not thread or not re.fullmatch(r"[A-Za-z0-9_-]{1,128}", thread):
        return result
    try:
        matches = [p for p in root.rglob(f"*{thread}.jsonl")
                   if (p.stem == thread or p.stem.endswith("-" + thread))
                   and p.is_file() and not p.is_symlink()]
        if len(matches) != 1:
            return result
        recorded, payload, previous = events(matches[0])
    except (OSError, ValueError, OverflowError):
        return result
    if not recorded or recorded > now:
        return result
    age = (now - recorded).total_seconds()
    result.update(metadata_timestamp=iso(recorded), metadata_age_seconds=age)
    if age > MAX_AGE_SECONDS:
        return result

    limits = mapping(payload.get("rate_limits"))
    if limits.get("limit_id") in (None, "codex"):
        for key, name, minutes in (("primary", "five_hour", 300),
                                   ("secondary", "weekly", 10080)):
            window = mapping(limits.get(key))
            if window.get("window_minutes") != minutes:
                continue
            reset = timestamp(window.get("resets_at"))
            if reset and reset <= now:
                continue
            result[name + "_reset_at"] = iso(reset)
            used = window.get("used_percent")
            if type(used) in (int, float) and 0 <= used <= 100:
                result[name + "_remaining_percent"] = 100 - used

    result["context_remaining_percent"] = context_remaining(
        mapping(payload.get("info")), previous)
    valid = [v for k, v in result.items()
             if k.endswith("_remaining_percent") and v is not None]
    effective = min(valid, default=None)
    result.update(effective_remaining_percent=effective, checkpoint_mode=mode(effective))
    return result


if __name__ == "__main__":
    from release_tracker import usage
    metrics = check(Path.home() / ".codex" / "sessions",
                           os.environ.get("CODEX_THREAD_ID"), datetime.now(UTC))
    usage(metrics)
    print(json.dumps(metrics, allow_nan=False))
