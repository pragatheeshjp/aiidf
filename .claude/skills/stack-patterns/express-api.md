# Express API patterns

## Layout
```
apps/api/src/
  app.ts            builds the app (no listen): middleware, routes, error handler. Tests import this.
  server.ts         loads config, calls app.listen
  config.ts         loadConfig(): validated env, called at startup, not at import
  http/             routes and controllers per resource, error middleware
  services/         business rules, no req/res
  repositories/     database access
  errors.ts         typed domain errors
```

## Config: validate at startup, never at import
```ts
import { z } from "zod";
const Env = z.object({
  NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
  PORT: z.coerce.number().int().positive().default(4000),
  SUPABASE_URL: z.string().url(),
  SUPABASE_SERVICE_ROLE_KEY: z.string().min(20),
});
export type Config = z.infer<typeof Env>;
export function loadConfig(env: NodeJS.ProcessEnv = process.env): Config {
  const r = Env.safeParse(env);
  if (!r.success) throw new Error(`Invalid configuration: ${r.error.issues.map(i => i.path.join(".")).join(", ")}`); // names only, never values
  return r.data;
}
```
Parsing at import time breaks builds and tests that do not have the variables; pass `Config` into the code that needs it.

## Route → controller → service
```ts
const CreateInvoice = z.object({ customerId: z.string().uuid(), amountCents: z.number().int().positive() }).strict();

router.post("/v1/invoices", requireAuth, async (req, res) => {   // Express 5 forwards rejected promises
  const input = CreateInvoice.parse(req.body);                    // ZodError -> 400 in the error middleware
  const invoice = await invoices.create(req.user.id, input);      // service: rules, no HTTP
  res.status(201).json(invoice);
});
```

## Errors: one shape, translated in one place
```ts
export class AppError extends Error { constructor(public code: string, public status: number, message: string, options?: ErrorOptions) { super(message, options); } }
export const notFound = (what: string) => new AppError("NOT_FOUND", 404, `${what} not found`);

export const errorHandler: ErrorRequestHandler = (err, req, res, _next) => {
  const requestId = req.id;
  if (err instanceof ZodError) return res.status(400).json({ error: { code: "VALIDATION", message: "Invalid request", details: err.flatten().fieldErrors, requestId } });
  if (err instanceof AppError) return res.status(err.status).json({ error: { code: err.code, message: err.message, requestId } });
  req.log.error({ err }, "unhandled error");
  res.status(500).json({ error: { code: "INTERNAL", message: "Something went wrong", requestId } });
};
```

## Logging and request ids
- `pino-http` with `genReqId` (reuse an incoming `x-request-id` or `crypto.randomUUID()`), `redact: ["req.headers.authorization", "req.headers.cookie", "*.password", "*.token"]`.
- Log events with context objects (`req.log.info({ invoiceId }, "invoice created")`), never string-concatenated personal data.

## Security middleware
- `helmet()`, `cors({ origin: allowList })`, `express.json({ limit: "100kb" })`, rate limit on auth and write routes, `app.disable("x-powered-by")`.
