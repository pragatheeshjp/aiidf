---
paths:
  - "repos/**/Dockerfile*"
  - "repos/**/docker-compose*.yml"
  - "repos/**/compose*.yml"
  - "repos/*/.github/workflows/**"
---

# Docker, Compose & CI standards
- Pin base image versions (no `latest`); use multi-stage builds; run as a non-root user; add a `.dockerignore`.
- No secrets in images, Dockerfiles, compose files or workflow files. Use env files that are git-ignored locally and GitHub Actions secrets in CI.
- Compose is for local development only. Expose ports on `127.0.0.1` where possible.
- GitHub Actions: pin third-party actions to a commit SHA, set minimal `permissions:` per job, never echo secrets, no `pull_request_target` with untrusted checkout.
- CI must run lint, typecheck, tests, dependency and secret scanning before merge is allowed.
