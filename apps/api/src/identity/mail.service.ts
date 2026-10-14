import { Inject, Injectable, Logger } from "@nestjs/common"
import { ENV, type Env } from "../config/env.js"

export type Mail = { to: string; subject: string; text: string }

/**
 * Transactional e-mail. Amazon SES delivery is added with the infrastructure
 * (docs/BACKLOG.md); until then mails are only logged in development and
 * dropped elsewhere, so no personal data reaches logs outside a dev machine.
 */
@Injectable()
export class MailService {
  private readonly logger = new Logger(MailService.name)
  /** Test environment only: delivered mails, read by the integration tests. */
  readonly sent: Mail[] = []

  constructor(@Inject(ENV) private readonly env: Env) {}

  async send(mail: Mail): Promise<void> {
    if (this.env.NODE_ENV === "test") this.sent.push(mail)
    if (this.env.NODE_ENV === "development") {
      this.logger.warn(`[dev mail] to=${mail.to} subject="${mail.subject}"\n${mail.text}`)
    }
  }
}
