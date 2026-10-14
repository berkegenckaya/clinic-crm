/** Postgres error fields, unwrapped from Drizzle's DrizzleQueryError.cause chain. */
export type PgErrorInfo = { code: string; constraint?: string }

export function pgError(e: unknown): PgErrorInfo | undefined {
  for (let cur = e, depth = 0; cur && depth < 5; depth++) {
    const c = cur as { code?: unknown; constraint?: string; cause?: unknown }
    if (typeof c.code === "string" && /^[0-9A-Z]{5}$/.test(c.code))
      return { code: c.code, constraint: c.constraint }
    cur = c.cause
  }
  return undefined
}

export const isUniqueViolation = (e: unknown, constraint: string) => {
  const pg = pgError(e)
  return pg?.code === "23505" && pg.constraint === constraint
}

export const isForeignKeyViolation = (e: unknown, constraint: string) => {
  const pg = pgError(e)
  return pg?.code === "23503" && pg.constraint === constraint
}
