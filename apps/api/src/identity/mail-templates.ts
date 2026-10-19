import type { Mail } from "./mail.service.js"

const escape = (s: string) =>
  s.replace(
    /[&<>"']/g,
    (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!,
  )

/** One message: a few lines of text and a single button. Plain text first (K-040). */
function compose(
  kind: Mail["kind"],
  to: string,
  subject: string,
  lines: string[],
  action: { label: string; url: string },
  footer: string,
): Mail {
  const text = [...lines, "", `${action.label}: ${action.url}`, "", footer].join("\n")
  const html = `<!doctype html>
<html lang="tr"><body style="margin:0;padding:24px;background:#f5f5f4;font-family:-apple-system,Segoe UI,Roboto,Helvetica,Arial,sans-serif;color:#1c1917">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr><td align="center">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:480px;background:#ffffff;border-radius:12px;padding:28px">
<tr><td>
<h1 style="margin:0 0 16px;font-size:18px">${escape(subject)}</h1>
${lines.map((l) => `<p style="margin:0 0 12px;font-size:14px;line-height:1.5">${escape(l)}</p>`).join("\n")}
<p style="margin:20px 0"><a href="${escape(action.url)}" style="display:inline-block;background:#1c1917;color:#ffffff;text-decoration:none;padding:10px 18px;border-radius:8px;font-size:14px">${escape(action.label)}</a></p>
<p style="margin:0;font-size:12px;line-height:1.5;color:#78716c">${escape(footer)}</p>
</td></tr></table>
</td></tr></table>
</body></html>`
  return { kind, to, subject, text, html }
}

const IGNORE = "Bu isteği siz yapmadıysanız e-postayı yok sayabilirsiniz."

export const verifyEmailMail = (to: string, url: string) =>
  compose(
    "verify_email",
    to,
    "E-posta adresinizi doğrulayın",
    ["Klinik hesabınızı kullanmaya devam etmek için e-posta adresinizi doğrulayın."],
    { label: "E-postayı doğrula", url },
    IGNORE,
  )

export const resetPasswordMail = (to: string, url: string) =>
  compose(
    "reset_password",
    to,
    "Şifre sıfırlama",
    [
      "Hesabınız için şifre sıfırlama istendi. Bağlantı kısa süre geçerlidir ve bir kez kullanılabilir.",
    ],
    { label: "Yeni şifre belirle", url },
    IGNORE,
  )

export const invitationMail = (to: string, url: string, clinicName: string) =>
  compose(
    "invitation",
    to,
    "Kliniğe davet edildiniz",
    [`${clinicName} sizi klinik yönetim paneline davet etti.`],
    { label: "Daveti kabul et", url },
    "Daveti beklemiyorsanız bu e-postayı yok sayabilirsiniz.",
  )
