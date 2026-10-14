import { parsePhoneNumberFromString } from "libphonenumber-js"
import { badRequest } from "./errors.js"

/** "0532 123 45 67", "532-1234567", "+90 532…" → "+905321234567". Default region TR. */
export function normalizePhone(input: string | null | undefined): string | null {
  if (!input?.trim()) return null
  const parsed = parsePhoneNumberFromString(input, "TR")
  if (!parsed?.isValid()) throw badRequest("INVALID_PHONE")
  return parsed.number
}
