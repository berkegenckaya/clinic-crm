import { MFA_REQUIRED_ROLES, type ClinicRole } from "@clinic/contracts"
import { z } from "zod"

const key32 = z
  .string()
  .refine((v) => Buffer.from(v, "base64").length === 32, "must be 32 bytes, base64 encoded")

const envSchema = z.object({
  NODE_ENV: z.enum(["development", "test", "staging", "production"]).default("development"),
  PORT: z.coerce.number().int().default(4000),
  /** Runtime connection as clinic_app (NOBYPASSRLS). */
  DATABASE_URL: z.url(),
  DATABASE_POOL_MAX: z.coerce.number().int().min(1).max(50).default(10),
  VALKEY_URL: z.url(),
  /** HMAC key for access / MFA JWTs. */
  JWT_SECRET: key32,
  /** AES-256-GCM key for TOTP secrets and national ids. Moves to KMS later. */
  DATA_ENCRYPTION_KEY: key32,
  /** HMAC key for searchable hashes (national id). Never rotate without re-hashing. */
  LOOKUP_HMAC_KEY: key32,
  /**
   * Proxies in front of the API whose X-Forwarded-For entries are trusted:
   * Cloudflare + kamal-proxy = 2 in AWS. Unset = trust every entry (local
   * development and tests only: a client could otherwise spoof its IP and
   * slip past per-IP login limits).
   */
  TRUST_PROXY_HOPS: z.coerce.number().int().min(1).max(5).optional(),
  /** Public origin of the web app, used in e-mail links. */
  APP_ORIGIN: z.url().default("http://localhost:3000"),
  /** Swagger UI + openapi.json at /api/docs. Defaults to off in production. */
  SWAGGER_ENABLED: z.enum(["true", "false"]).optional(),
  /** Secure cookies everywhere except plain-http local development. */
  COOKIE_SECURE: z
    .enum(["true", "false"])
    .default("true")
    .transform((v) => v === "true"),
  /**
   * AI assistant (K-026). Without a key the assistant is unavailable; SSM
   * cannot hold an empty value, so AWS stores "disabled" instead.
   */
  OPENAI_API_KEY: z
    .string()
    .optional()
    .transform((v) => (v && v !== "disabled" ? v : undefined)),
  ASSISTANT_MODEL: z.string().min(1).default("gpt-5.4-mini"),
  /** Cheaper model for single-shot text (patient summary), K-029. */
  ASSISTANT_LIGHT_MODEL: z.string().min(1).default("gpt-5.4-nano"),
  /** Billable tokens per clinic per month (cached input counts 1/10); 0 = no limit. */
  ASSISTANT_MONTHLY_TOKENS: z.coerce.number().int().min(0).default(10_000_000),
  /** Patient files (K-035): the private bucket in AWS. Without it files go to STORAGE_DIR. */
  S3_BUCKET: z
    .string()
    .optional()
    .transform((v) => v || undefined),
  AWS_REGION: z.string().min(1).default("eu-central-1"),
  /**
   * Sender of transactional e-mail via Amazon SES (K-040), e.g.
   * "Klinik CRM <no-reply@example.com>"; the domain is the SES identity.
   * Without it mails are only logged (development).
   */
  MAIL_FROM: z
    .string()
    .optional()
    .transform((v) => v || undefined),
  /** Optional SES configuration set (bounce / complaint events). */
  SES_CONFIGURATION_SET: z
    .string()
    .optional()
    .transform((v) => v || undefined),
  /** Netgsm REST API (K-041); tests point it at a local fake. */
  NETGSM_API_URL: z.url().default("https://api.netgsm.com.tr"),
  /**
   * Public demo server only (K-043): clinic users are not made to enrol 2FA,
   * so visitors can log in with the shared demo password. Super Admin still
   * needs 2FA. Refused in staging and production.
   */
  DEMO_MODE: z
    .enum(["true", "false"])
    .default("false")
    .transform((v) => v === "true"),
  /** Local file store for development and tests (relative to the working directory). */
  STORAGE_DIR: z.string().min(1).default(".storage"),
})

export type Env = z.infer<typeof envSchema>

export const swaggerEnabled = (env: Env) =>
  env.SWAGGER_ENABLED ? env.SWAGGER_ENABLED === "true" : env.NODE_ENV !== "production"

export function loadEnv(source: NodeJS.ProcessEnv = process.env): Env {
  const parsed = envSchema.safeParse(source)
  if (!parsed.success) {
    // Names only: never print values, they are secrets.
    const fields = parsed.error.issues.map((i) => i.path.join(".")).join(", ")
    throw new Error(`Invalid environment: ${fields}`)
  }
  // A local folder is lost on every deploy: never store patient files there in AWS.
  if (["staging", "production"].includes(parsed.data.NODE_ENV) && !parsed.data.S3_BUCKET)
    throw new Error("Invalid environment: S3_BUCKET")
  // Invitations and password resets must reach people outside development.
  if (["staging", "production"].includes(parsed.data.NODE_ENV) && !parsed.data.MAIL_FROM)
    throw new Error("Invalid environment: MAIL_FROM")
  if (["staging", "production"].includes(parsed.data.NODE_ENV) && parsed.data.DEMO_MODE)
    throw new Error("Invalid environment: DEMO_MODE")
  return parsed.data
}

/** Whether a clinic role must have passed 2FA (K-007; not on the demo server, K-043). */
export const mfaRequiredFor = (env: Env, role: ClinicRole | null | undefined) =>
  !env.DEMO_MODE && !!role && MFA_REQUIRED_ROLES.has(role)

export const ENV = Symbol("ENV")
