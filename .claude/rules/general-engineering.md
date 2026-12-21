---
paths:
  - "repos/*/apps/**/*.{ts,tsx}"
  - "repos/*/packages/**/*.{ts,tsx}"
  - "repos/*/src/**/*.{ts,tsx}"
---

# General engineering standards

- **Layering:** transport → domain → infrastructure, dependencies inward only. API: route → controller → service → repository. No business logic in controllers, routes or pages; no SQL outside repositories.
- **SOLID, practically:** one reason to change per module; extend with strategies/handlers instead of growing `if` chains; small role-specific interfaces; inject dependencies, wire concrete ones only at the composition root.
- **Patterns only when they pay:** repository, service layer, adapter, strategy, factory, DI, typed results. Avoid global singletons, deep inheritance, premature abstraction. Abstract on the third real duplicate.
- **Reuse:** shared types and zod schemas live in `packages/shared`; search for an existing module before writing a new one.
- **Size and complexity:** functions under 40 lines (lint limit 60), nesting max 3, cyclomatic complexity max 10, files under ~400 lines; no dead or commented-out code; no TODO without a ticket key.
- **TypeScript:** `strict`, no `any` (use `unknown` and narrow), no `@ts-ignore` (`@ts-expect-error` with reason and ticket), string-literal unions over `enum`, immutability by default, `async/await` with no floating promises, `===` only, money as integer minor units, dates as UTC ISO strings.
- **Naming:** files kebab-case (component files PascalCase); camelCase variables/functions; PascalCase types, classes, components (no `I` prefix); UPPER_SNAKE constants; booleans `is/has/can/should`; hooks `useX`; REST paths plural kebab-case under `/v1`; JSON camelCase; DB snake_case, tables plural.
- **Config:** environment variables read and validated once at startup; `.env.example` lists keys without values; no secrets in code, images or logs.
- **Reject in review:** business logic in controllers or components, swallowed errors, `console.log`, unvalidated input, unauthenticated routes, `select *`, N+1 and unbounded lists, copy-pasted types, tests asserting implementation details, skipped or weakened tests, unrelated refactors.
- Refactoring never changes behaviour and is never mixed with a feature or fix in the same commit; add characterization tests first if coverage is missing.
