import { SESv2Client, SendEmailCommand } from "@aws-sdk/client-sesv2"
import { Inject, Injectable, Logger } from "@nestjs/common"
import * as Sentry from "@sentry/nestjs"
import { ENV, type Env } from "../config/env.js"

export type MailKind = "verify_email" | "reset_password" | "invitation"
export type Mail = { kind: MailKind; to: string; subject: string; text: string; html?: string }

/**
 * Transactional e-mail (K-040). Amazon SES when MAIL_FROM is set (always in
 * staging/production); otherwise mails are logged in development and kept in
 * memory in tests. Logs and errors carry only the mail kind, never the
 * address or the link (both are personal / secret).
 */
@Injectable()
export class MailService {
  private readonly logger = new Logger(MailService.name)
  private readonly ses: SESv2Client | null
  /** Test environment only: delivered mails, read by the integration tests. */
  readonly sent: Mail[] = []

  constructor(@Inject(ENV) private readonly env: Env) {
    this.ses =
      env.MAIL_FROM && env.NODE_ENV !== "test" ? new SESv2Client({ region: env.AWS_REGION }) : null
  }

  /** Never throws: a lost mail can be requested again; the request itself must not fail. */
  async send(mail: Mail): Promise<void> {
    if (this.env.NODE_ENV === "test") {
      this.sent.push(mail)
      return
    }
    if (!this.ses) {
      if (this.env.NODE_ENV === "development")
        this.logger.warn(`[dev mail] to=${mail.to} subject="${mail.subject}"\n${mail.text}`)
      return
    }
    try {
      await this.ses.send(
        new SendEmailCommand({
          FromEmailAddress: this.env.MAIL_FROM,
          Destination: { ToAddresses: [mail.to] },
          ConfigurationSetName: this.env.SES_CONFIGURATION_SET,
          Content: {
            Simple: {
              Subject: { Data: mail.subject, Charset: "UTF-8" },
              Body: {
                Text: { Data: mail.text, Charset: "UTF-8" },
                ...(mail.html ? { Html: { Data: mail.html, Charset: "UTF-8" } } : {}),
              },
            },
          },
        }),
      )
    } catch (e) {
      const name = e instanceof Error ? e.name : "UnknownError"
      this.logger.error(`mail delivery failed kind=${mail.kind} error=${name}`)
      Sentry.captureMessage(`mail delivery failed: ${name}`, {
        level: "error",
        tags: { mailKind: mail.kind },
      })
    }
  }
}
