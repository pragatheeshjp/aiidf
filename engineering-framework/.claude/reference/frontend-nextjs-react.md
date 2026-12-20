# Next.js / React / TypeScript standards
_Applies to: `repos/*/apps/web`_
- TypeScript `strict: true`. No `any` (use `unknown` + narrowing); no `@ts-ignore` without a linked ticket.
- Components: PascalCase files and names; hooks `useXxx`; one exported component per file; props typed with an explicit interface.
- Server components by default. Fetch data on the server; pass plain serialisable props to client components.
- Server-side mutations via Server Actions or route handlers that validate input with zod and check authorisation.
- Never expose secrets to the client: only `NEXT_PUBLIC_*` env vars are browser-visible.
- State: local state first, then context; add a state library only with team agreement.
- Accessibility: semantic HTML, labelled form controls, keyboard operable, sufficient contrast. Images need `alt`.
- Use `next/image` and `next/link`. No `dangerouslySetInnerHTML` without sanitisation.
- Component tests with React Testing Library: query by role/label, assert behaviour, not implementation.
