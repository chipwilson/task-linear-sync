# PRD: Payments Hardening

## Problem

The payments service retries too aggressively and lacks an audit trail for refunds.

## Goals

- Predictable retry behavior with a bounded policy.
- Full refund audit trail.

## Non-goals

- Multi-currency support.
- New payment providers.

## Success measures

- Retry storms eliminated; refund operations auditable end to end.
