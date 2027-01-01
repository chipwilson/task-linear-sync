# Story 1.1: Checkout Retry Hardening

Status: ready-for-dev

## Story

As the checkout service, I want bounded retries so payment storms cannot cascade.

## Acceptance Criteria

- [ ] Define the checkout retry budget
- [ ] Implement bounded exponential backoff for checkout calls
- [ ] Add jitter to the checkout backoff schedule
- [ ] Record retry attempts on the checkout span
- [ ] Emit a checkout retry-exhausted alert
- [ ] Cover the checkout retry path with integration tests
- [ ] Document the checkout retry budget in the runbook
- [ ] Wire the checkout retry flag into the deploy config
