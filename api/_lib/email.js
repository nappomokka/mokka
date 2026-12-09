// E-mail transacional pelo Resend. Sem configuração, o app funciona sem e-mail
// (cadastro sem confirmação, convites por link copiado).

export const isEmailConfigured = () => Boolean(process.env.RESEND_API_KEY && process.env.EMAIL_FROM);

/** Confirmação de e-mail: ligada quando há e-mail configurado (ou forçada por AUTH_REQUIRE_EMAIL_VERIFICATION). */
export function requireEmailVerification() {
  const flag = process.env.AUTH_REQUIRE_EMAIL_VERIFICATION;
  if (flag === "true") return true;
  if (flag === "false") return false;
  return isEmailConfigured();
}

const appName = () => process.env.APP_NAME || "Gestão";

const escapeHtml = (s) =>
  String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);

/** Envia um e-mail com um botão. Em desenvolvimento sem Resend, mostra o link no terminal. */
export async function sendActionEmail({ to, subject, title, body, cta, url }) {
  const text = `${title}\n\n${body}\n\n${cta}: ${url}`;
  if (!isEmailConfigured()) {
    if (process.env.NODE_ENV !== "production" && !process.env.VERCEL) {
      console.info(`\n[email:dev] Para: ${to}\n[email:dev] Assunto: ${subject}\n${text}\n`);
      return { delivered: false };
    }
    return { delivered: false };
  }
  const html = `<!doctype html><html lang="pt-BR"><body style="margin:0;background:#f4f6f5;font-family:Arial,Helvetica,sans-serif;color:#17201d">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr><td align="center" style="padding:32px 16px">
<table role="presentation" width="100%" style="max-width:520px;background:#ffffff;border-radius:16px" cellpadding="0" cellspacing="0"><tr><td style="padding:32px">
<p style="margin:0 0 24px;font-weight:700;font-size:16px">${escapeHtml(appName())}</p>
<h1 style="margin:0 0 12px;font-size:22px">${escapeHtml(title)}</h1>
<p style="margin:0 0 24px;font-size:15px;line-height:1.5">${escapeHtml(body)}</p>
<a href="${url}" style="display:inline-block;background:#1b6b5a;color:#ffffff;text-decoration:none;padding:12px 24px;border-radius:24px;font-weight:700">${escapeHtml(cta)}</a>
<p style="margin:24px 0 0;font-size:12px;color:#5b6863">Se o botão não funcionar, copie este link: ${url}</p>
</td></tr></table></td></tr></table></body></html>`;
  const response = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: { Authorization: `Bearer ${process.env.RESEND_API_KEY}`, "Content-Type": "application/json" },
    body: JSON.stringify({ from: process.env.EMAIL_FROM, to: [to], subject: `${subject} · ${appName()}`, html, text }),
  });
  if (!response.ok) {
    console.error("[email] falha no envio", response.status, (await response.text().catch(() => "")).slice(0, 300));
    throw new Error("Não foi possível enviar o e-mail agora.");
  }
  return { delivered: true };
}
