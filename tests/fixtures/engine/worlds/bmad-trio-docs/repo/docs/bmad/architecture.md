# Architecture: Payments Hardening

## Overview

Keep the existing payments service; add a retry-policy module and an append-only audit log.

## Components

- `retry-policy`: bounded exponential backoff with jitter.
- `audit-log`: append-only event journal for refund operations.

## Decisions

- The audit journal is append-only; corrections are new events (no mutable state).
- Retry bounds are configuration, not code constants.
