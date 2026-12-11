// Conta: cadastro, login, sessão, confirmação de e-mail e senha.
//   GET  /api/auth?action=me | sessions | status | branding | login-logo | favicon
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
import { databaseUrl, one, query, tx } from "./_lib/db.js";
import { isEmailConfigured, requireEmailVerification, sendActionEmail } from "./_lib/email.js";
import { fileUrl, HttpError, json, notFoundAction, originOf, readJson, requireUuid, route } from "./_lib/http.js";
import { emailSchema, todayISO } from "../src/shared.js";
import { bootstrapCompany, runDailyJobs } from "./_lib/biz.js";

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
  if (!user) {
    const any = await one("select exists(select 1 from users) as any");
    return json({ user: null, emailConfigured: isEmailConfigured(), signupOpen: !any.any });
  }
  const companies = await userCompanies(user.id);
  const active = companies.find((c) => c.id === user.last_company_id) ?? companies[0] ?? null;
  let notifications = { items: [], unread: 0 };
  if (active) {
    // Uma vez por dia: gera recorrências e alertas de vencimentos, entregas, estoque e validade.
    await runDailyJobs({
      companyId: active.id,
      today: todayISO(active.timezone || "America/Sao_Paulo"),
      settings: { remindDays: [0, 1, 3], ...(active.settings ?? {}) },
    }).catch((error) => console.error("[jobs]", error));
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
  const shape = (c) => ({
    id: c.id,
    tradeName: c.trade_name,
    role: c.role,
    logoUrl: fileUrl(c.logo_file_id),
    timezone: c.timezone,
    settings: { remindDays: [0, 1, 3], allowNegativeStock: false, ...(c.settings ?? {}) },
  });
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
    today: todayISO(active?.timezone || "America/Sao_Paulo"),
    notifications,
    emailConfigured: isEmailConfigured(),
  });
}

export const { GET, POST } = route({
  async GET(request, { action }) {
    if (action === "me") return me(request);
    // Diagnóstico da instalação (sem expor segredos): banco, e-mail e IA.
    // Público (antes do login): cores e logo da tela de login, definidos em Configurações › Aparência › Tela de login.
    if (action === "branding") {
      const { rows } = await query("select key, value, data is not null as has_data, floor(extract(epoch from updated_at))::bigint as v from app_settings where key in ('login', 'browser')").catch(() => ({ rows: [] }));
      const row = rows.find((r) => r.key === "login");
      const tab = rows.find((r) => r.key === "browser");
      const value = row?.value ?? {};
      return json({
        primary: value.primary ?? null,
        background: value.background ?? null,
        logoUrl: row?.has_data ? `/api/auth?action=login-logo&v=${row.v}` : null,
        title: tab?.value?.title ?? null,
        faviconUrl: tab?.has_data ? `/api/auth?action=favicon&v=${tab.v}` : null,
      });
    }
    if (action === "login-logo" || action === "favicon") {
      const key = action === "favicon" ? "browser" : "login";
      const row = await one("select data, mime from app_settings where key = $1 and data is not null", [key]).catch(() => null);
      if (!row) return new Response("Não encontrado", { status: 404 });
      return new Response(row.data, {
        headers: {
          "Content-Type": row.mime,
          "Cache-Control": "public, max-age=86400",
          "X-Content-Type-Options": "nosniff",
          "Content-Security-Policy": "default-src 'none'; style-src 'unsafe-inline'",
        },
      });
    }
    if (action === "status") {
      const email = isEmailConfigured();
      const ai = Boolean(process.env.ANTHROPIC_API_KEY);
      if (!databaseUrl()) return json({ database: "missing", email, ai }, 503);
      try {
        const r = await one("select version from app_schema limit 1");
        return json({ database: "ok", schema: r?.version ?? 0, email, ai });
      } catch (error) {
        console.error("[status]", error);
        return json({ database: "error", detail: String(error.message || error).slice(0, 300), email, ai }, 503);
      }
    }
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
      const next = safeNext(body.next, "/inicio");
      const exists = await one("select id from users where lower(email) = $1", [email.data]);
      if (exists) throw new HttpError(409, "Já existe uma conta com este e-mail.", { field: "email" });
      const mustVerify = requireEmailVerification();
      const passwordHash = await hashPassword(body.password);
      // Sistema de uma empresa só: a primeira conta é a do dono (já com a empresa pronta);
      // depois disso, só entra quem tiver convite.
      const user = await tx(async (db) => {
        await db.query("select pg_advisory_xact_lock(727002)");
        const first = !(await db.one("select exists(select 1 from users) as any")).any;
        if (!first) {
          const invite = await db.one(
            "select 1 from invitations where lower(email) = $1 and accepted_at is null and revoked_at is null and expires_at > now() limit 1",
            [email.data],
          );
          if (!invite) throw new HttpError(403, "O cadastro é feito por convite. Peça ao responsável para convidar este e-mail.", { field: "email" });
        }
        const u = await db.one(
          "insert into users (name, email, password_hash, email_verified) values ($1,$2,$3,$4) returning id, name, email",
          [name.slice(0, 120), email.data, passwordHash, !mustVerify],
        );
        if (first) await bootstrapCompany(db, u.id);
        return u;
      });
      if (mustVerify) {
        await sendVerification(request, user, next);
        return json({ verify: true, email: user.email });
      }
      return json({ ok: true, next }, 200, await createSession(request, user.id, true));
    }

    if (action === "login") {
      const email = String(body.email ?? "").trim().toLowerCase();
      await rateLimit(`login:${email}`, 10, 15);
      const user = await one("select id, name, email, password_hash, email_verified, blocked_at from users where lower(email) = $1", [email]);
      if (!user || !(await verifyPassword(String(body.password ?? ""), user.password_hash))) {
        throw new HttpError(401, "E-mail ou senha incorretos.");
      }
      if (user.blocked_at) throw new HttpError(403, "Esta conta está bloqueada. Fale com o administrador.", { code: "BLOCKED" });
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
