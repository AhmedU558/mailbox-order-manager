import { z } from "zod";
import { ORDER_STATUSES } from "./orderStateMachine";

export const PROVIDERS = ["GOOGLE", "MICROSOFT"] as const;
export type ProviderName = (typeof PROVIDERS)[number];

export const MIN_MAILBOXES = 1;
export const MAX_MAILBOXES = 50;

// RFC 1035-ish hostname: labels of letters/digits/hyphens, a TLD of 2+ letters.
const DOMAIN_RE = /^(?=.{4,253}$)(?!-)(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$/;

/** Accepts "google"/"GOOGLE"/"Microsoft"; the API spec uses lower case. */
const providerSchema = z
  .string()
  .trim()
  .transform((v) => v.toUpperCase())
  .pipe(z.enum(PROVIDERS, { message: "provider must be google or microsoft" }));

export const createOrderSchema = z.object({
  domain: z
    .string()
    .trim()
    .toLowerCase()
    .regex(DOMAIN_RE, "domain must be a valid domain name, e.g. example.com"),
  provider: providerSchema,
  mailboxCount: z.coerce
    .number()
    .int("mailboxCount must be a whole number")
    .min(MIN_MAILBOXES, `mailboxCount must be at least ${MIN_MAILBOXES}`)
    .max(MAX_MAILBOXES, `mailboxCount must be at most ${MAX_MAILBOXES}`),
});
export type CreateOrderInput = z.infer<typeof createOrderSchema>;

export const idempotencyKeySchema = z
  .string({ message: "Idempotency-Key header is required" })
  .trim()
  .min(8, "Idempotency-Key must be 8-128 characters")
  .max(128, "Idempotency-Key must be 8-128 characters")
  .regex(/^[A-Za-z0-9_\-:.]+$/, "Idempotency-Key may only contain letters, digits and - _ : .");

const emptyToUndefined = (v: unknown) => (v === "" || v === null ? undefined : v);

export const listOrdersQuerySchema = z.object({
  status: z.preprocess(emptyToUndefined, z.enum(ORDER_STATUSES).optional()),
  provider: z.preprocess(
    emptyToUndefined,
    z
      .string()
      .transform((v) => v.toUpperCase())
      .pipe(z.enum(PROVIDERS))
      .optional(),
  ),
  page: z.preprocess(emptyToUndefined, z.coerce.number().int().min(1).default(1)),
  pageSize: z.preprocess(emptyToUndefined, z.coerce.number().int().min(1).max(100).default(10)),
});
export type ListOrdersQuery = z.infer<typeof listOrdersQuerySchema>;

export const loginSchema = z.object({
  email: z.string().trim().toLowerCase().email("Enter a valid email"),
  password: z.string().min(1, "Password is required"),
});

export const uuidSchema = z.string().uuid("Invalid id");
