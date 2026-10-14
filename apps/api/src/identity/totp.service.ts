import { Inject, Injectable } from "@nestjs/common"
import { generateSecret, generateURI, verify } from "otplib"
import { decrypt, encrypt } from "../common/crypto.js"
import { ENV, type Env } from "../config/env.js"

const ISSUER = "Clinic CRM"

/** TOTP (RFC 6238) secrets are stored only encrypted (DATA_ENCRYPTION_KEY). */
@Injectable()
export class TotpService {
  private readonly key: Buffer

  constructor(@Inject(ENV) env: Env) {
    this.key = Buffer.from(env.DATA_ENCRYPTION_KEY, "base64")
  }

  createSecret(accountLabel: string): { secret: string; secretEnc: Buffer; uri: string } {
    const secret = generateSecret()
    return {
      secret,
      secretEnc: encrypt(this.key, secret),
      uri: generateURI({ issuer: ISSUER, label: accountLabel, secret }),
    }
  }

  async check(secretEnc: Buffer, code: string): Promise<boolean> {
    const result = await verify({ secret: decrypt(this.key, secretEnc), token: code })
    return result.valid
  }
}
