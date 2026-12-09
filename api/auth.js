// Conta: cadastro, login, sessão, confirmação de e-mail e senha.
//   GET  /api/auth?action=me | sessions
//   POST /api/auth?action=signup | login | logout | verify | resend | forgot | reset | change-password | revoke-session | revoke-others
import {
  clearSessionCookie,
  clientIp,
  createSession,
  getUser,
  hashPassword,
  hashToken,
  newToken,
  rateLimit,
  requireUser,
  sessionTokenHash,
  userCompanies,
  validatePassword,
  verifyPassword,
} from "./_lib/auth.js";
import { one, query, tx } from "./_lib/db.js";
import { isEmailConfigured, requireEmailVerification, sendActionEmail } from "./_lib/email.js";
import { fileUrl, HttpError, json, notFoundAction, originOf, readJson, requireUuid, route } from "./_lib/http.js";
import { emailSchema } from "../src/shared.js";

const safeNext = (next, fallback) => (typeof next === "string" && next.startsWith("/") && !next.startsWith("//") ? next : fallback);

async function sendVerification(request, user, next) {
  const token = newToken();
  await query("insert into auth_tokens (token_hash, user_id, purpose, expires_at) values ($1,$2,'verify', now() + interval '24 hours')", [
    hashToken(token),
    user.id,
  ]);
  const url = `${originOf(request)}/verificar?token=${token}&next=${encodeURIComponent(next)}`;
  await sendActionEmail({
    to: user.email,
    subject: "Confirme seu e-mail",
    title: `Boas-vindas, ${user.name.split(" ")[0]}!`,
    body: "Confirme seu e-mail para ativar sua conta. O link vale por 24 horas.",
    cta: "Confirmar e-mail",
    url,
  });
}

/** Tudo o que o app precisa ao abrir: usuário, empresas, empresa ativa e notificações. */
async function me(request) {
  const user = await getUser(request);
  if (!user) return json({ user: null, emailConfigured: isEmailConfigured() });
  const companies = await userCompanies(user.id);
  const active = companies.find((c) => c.id === user.last_company_id) ?? companies[0] ?? null;
  let notifications = { items: [], unread: 0 };
  if (active) {
    const items = await query(
      `select id, title, body, link, read_at, created_at from notifications
        where company_id = $1 and user_id = $2 order by created_at desc limit 20`,
      [active.id, user.id],
    );
    const unread = await one("select count(*)::int as n from notifications where company_id = $1 and user_id = $2 and read_at is null", [
      active.id,
      user.id,
    ]);
    notifications = { items: items.rows, unread: unread.n };
  }
  const shape = (c) => ({ id: c.id, tradeName: c.trade_name, role: c.role, logoUrl: fileUrl(c.logo_file_id), timezone: c.timezone });
  return json({
    user: {
      id: user.id,
      name: user.name,
      email: user.email,
      phone: user.phone,
      theme: user.theme,
      image: fileUrl(user.avatar_file_id),
      emailVerified: user.email_verified,
    },
    companies: companies.map(shape),
    company: active ? shape(active) : null,
    role: active?.role ?? null,
    notifications,
    emailConfigured: isEmailConfigured(),
  });
}

export const { GET, POST } = route({
  async GET(request, { action }) {
    if (action === "me") return me(request);
    if (action === "sessions") {
      const user = await requireUser(request);
      const current = sessionTokenHash(request);
      const r = await query(
        "select id, user_agent, ip, created_at, last_seen_at, token_hash = $2 as current from sessions where user_id = $1 and expires_at > now() order by last_seen_at desc",
        [user.id, current],
      );
      return json({ sessions: r.rows });
    }
    return notFoundAction();
  },

  async POST(request, { action }) {
    const body = await readJson(request);

    if (action === "signup") {
      const name = String(body.name ?? "").trim();
      const email = emailSchema.safeParse(body.email ?? "");
      if (name.length < 2) throw new HttpError(400, "Informe seu nome.", { field: "name" });
      if (!email.success) throw new HttpError(400, "E-mail inválido.", { field: "email" });
      validatePassword(body.password);
      await rateLimit(`signup:${clientIp(request)}`, 10, 10);
      const next = safeNext(body.next, "/onboarding");
      const exists = await one("select id from users where lower(email) = $1", [email.data]);
      if (exists) throw new HttpError(409, "Já existe uma conta com este e-mail.", { field: "email" });
      const mustVerify = requireEmailVerification();
      const user = await one(
        "insert into users (name, email, password_hash, email_verified) values ($1,$2,$3,$4) returning id, name, email",
        [name.slice(0, 120), email.data, await hashPassword(body.password), !mustVerify],
      );
      if (mustVerify) {
        await sendVerification(request, user, next);
        return json({ verify: true, email: user.email });
      }
      return json({ ok: true, next }, 200, await createSession(request, user.id, true));
    }

    if (action === "login") {
      const email = String(body.email ?? "").trim().toLowerCase();
      await rateLimit(`login:${email}`, 10, 15);
      const user = await one("select id, name, email, password_hash, email_verified from users where lower(email) = $1", [email]);
      if (!user || !(await verifyPassword(String(body.password ?? ""), user.password_hash))) {
        throw new HttpError(401, "E-mail ou senha incorretos.");
      }
      if (!user.email_verified && requireEmailVerification()) {
        await sendVerification(request, user, safeNext(body.next, "/inicio"));
        throw new HttpError(403, "Confirme seu e-mail antes de entrar. Enviamos um novo link.", { code: "EMAIL_NOT_VERIFIED" });
      }
      return json({ ok: true }, 200, await createSession(request, user.id, body.remember !== false));
    }

    if (action === "logout") {
      const tokenHash = sessionTokenHash(request);
      if (tokenHash) await query("delete from sessions where token_hash = $1", [tokenHash]);
      return json({ ok: true }, 200, clearSessionCookie(request));
    }

    if (action === "verify") {
      const userId = await tx(async (db) => {
        const t = await db.one(
          "select user_id from auth_tokens where token_hash = $1 and purpose = 'verify' and used_at is null and expires_at > now() for update",
          [hashToken(body.token ?? "")],
        );
        if (!t) return null;
        await db.query("update auth_tokens set used_at = now() where token_hash = $1", [hashToken(body.token)]);
        await db.query("update users set email_verified = true, updated_at = now() where id = $1", [t.user_id]);
        return t.user_id;
      });
      if (!userId) throw new HttpError(400, "Link inválido ou expirado. Peça um novo.");
      return json({ ok: true }, 200, await createSession(request, userId, true));
    }

    if (action === "resend") {
      const email = String(body.email ?? "").trim().toLowerCase();
      await rateLimit(`resend:${email}`, 3, 10);
      const user = await one("select id, name, email, email_verified from users where lower(email) = $1", [email]);
      if (user && !user.email_verified) await sendVerification(request, user, safeNext(body.next, "/onboarding"));
      return json({ ok: true });
    }

    if (action === "forgot") {
      if (!isEmailConfigured()) {
        throw new HttpError(503, "A recuperação de senha por e-mail ainda não foi configurada (RESEND_API_KEY e EMAIL_FROM na Vercel).");
      }
      const email = String(body.email ?? "").trim().toLowerCase();
      await rateLimit(`forgot:${email}`, 3, 15);
      const user = await one("select id, name, email from users where lower(email) = $1", [email]);
      if (user) {
        const token = newToken();
        await query("insert into auth_tokens (token_hash, user_id, purpose, expires_at) values ($1,$2,'reset', now() + interval '1 hour')", [
          hashToken(token),
          user.id,
        ]);
        await sendActionEmail({
          to: user.email,
          subject: "Redefinir senha",
          title: "Redefinição de senha",
          body: "Recebemos um pedido para redefinir sua senha. O link vale por 1 hora. Se não foi você, ignore este e-mail.",
          cta: "Criar nova senha",
          url: `${originOf(request)}/redefinir-senha?token=${token}`,
        });
      }
      return json({ ok: true });
    }

    if (action === "reset") {
      validatePassword(body.password);
      const hash = await hashPassword(body.password);
      const ok = await tx(async (db) => {
        const t = await db.one(
          "select user_id from auth_tokens where token_hash = $1 and purpose = 'reset' and used_at is null and expires_at > now() for update",
          [hashToken(body.token ?? "")],
        );
        if (!t) return false;
        await db.query("update auth_tokens set used_at = now() where token_hash = $1", [hashToken(body.token)]);
        await db.query("update users set password_hash = $2, email_verified = true, updated_at = now() where id = $1", [t.user_id, hash]);
        await db.query("delete from sessions where user_id = $1", [t.user_id]);
        return true;
      });
      if (!ok) throw new HttpError(400, "Link inválido ou expirado. Peça um novo.");
      return json({ ok: true });
    }

    const user = await requireUser(request);
    const current = sessionTokenHash(request);

    if (action === "change-password") {
      const row = await one("select password_hash from users where id = $1", [user.id]);
      if (!(await verifyPassword(String(body.currentPassword ?? ""), row.password_hash))) {
        throw new HttpError(400, "Senha atual incorreta.", { field: "currentPassword" });
      }
      validatePassword(body.newPassword);
      await query("update users set password_hash = $2, updated_at = now() where id = $1", [user.id, await hashPassword(body.newPassword)]);
      await query("delete from sessions where user_id = $1 and token_hash <> $2", [user.id, current]);
      return json({ ok: true });
    }

    if (action === "revoke-session") {
      await query("delete from sessions where id = $1 and user_id = $2 and token_hash <> $3", [requireUuid(body.id, "Sessão"), user.id, current]);
      return json({ ok: true });
    }

    if (action === "revoke-others") {
      await query("delete from sessions where user_id = $1 and token_hash <> $2", [user.id, current]);
      return json({ ok: true });
    }

    return notFoundAction();
  },
});
