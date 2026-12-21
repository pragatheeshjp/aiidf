---
paths:
  - "repos/*/apps/api/**/*.ts"
  - "repos/*/packages/**/*.ts"
---

# Error handling & logging
- Throw typed domain errors (`NotFoundError`, `ConflictError`, ...); translate to HTTP only in the error middleware. Never swallow exceptions.
- Catch only what you can handle; otherwise let it propagate with context attached (`cause`).
- Use the project logger (structured JSON, levels error/warn/info/debug), never `console.log`.
- Every request gets a correlation id; include it in all log lines and error responses.
- Never log secrets, tokens, passwords, full card numbers or personal data; mask identifiers.
- Retry only idempotent operations, with backoff and a cap.
