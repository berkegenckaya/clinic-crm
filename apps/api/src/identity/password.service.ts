import { Injectable } from "@nestjs/common"
import argon2 from "argon2"

// OWASP 2024+ minimum for argon2id: 19 MiB memory, 2 iterations.
const OPTIONS = { type: argon2.argon2id, memoryCost: 19_456, timeCost: 2, parallelism: 1 } as const

export const MAX_FAILED_LOGINS = 5
export const LOCK_MINUTES = 15

@Injectable()
export class PasswordService {
  private dummyHash: Promise<string> | undefined

  hash(password: string): Promise<string> {
    return argon2.hash(password, OPTIONS)
  }

  async verify(hash: string, password: string): Promise<boolean> {
    try {
      return await argon2.verify(hash, password)
    } catch {
      return false
    }
  }

  /** Same cost as a real check, so response time does not reveal unknown e-mails. */
  async verifyAgainstDummy(password: string): Promise<false> {
    this.dummyHash ??= this.hash("dummy-password-for-timing")
    await this.verify(await this.dummyHash, password)
    return false
  }
}
