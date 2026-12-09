// Contas, senhas, sessões e contexto da empresa ativa.
import { createHash, randomBytes, scrypt as scryptCb, timingSafeEqual } from "node:crypto";
import { promisify } from "node:util";
import { can, isRole, todayISO } from "../../src/shared.js";
import { one, query } from "./db.js";
import { getCookie, HttpError, isHttps } from "./http.js";

const scrypt = promisify(scryptCb);
const COOKIE = "gestao_sessao";
const SESSION_DAYS = 30;

export const newToken = () => randomBytes(32).toString("base64url");
export const hashToken = (token) => createHash("sha256").update(String(token)).digest("hex");

export async function hashPassword(password) {
  const salt = randomBytes(16);
  const key = await scrypt(password, salt, 64, { N: 16384, r: 8, p: 1 });
  return `scrypt$${salt.toString("base64")}$${key.toString("base64")}`;
}

export async function verifyPassword(password, stored) {
  const [kind, saltB64, keyB64] = String(stored).split("$");
  if (kind !== "scrypt" || !saltB64 || !keyB64) return false;
  const expected = Buffer.from(keyB64, "base64");
  const key = await scrypt(password, Buffer.from(saltB64, "base64"), expected.length, { N: 16384, r: 8, p: 1 });
  return timingSafeEqual(key, expected);
}

export function validatePassword(password) {
  if (typeof password !== "string" || password.length < 8) throw new HttpError(400, "A senha precisa ter pelo menos 8 caracteres.", { field: "password" });
  if (password.length > 200) throw new HttpError(400, "A senha é longa demais.", { field: "password" });
}

/** Limite simples de tentativas (ex.: login), guardado no banco. */
export async function rateLimit(key, max, minutes) {
  const r = await one(
    "select count(*)::int as n from login_attempts where key = $1 and created_at > now() - make_interval(mins => $2)",
    [key, minutes],
  );
  if (r.n >= max) throw new HttpError(429, "Muitas tentativas. Aguarde alguns minutos e tente de novo.");
  await query("insert into login_attempts (key) values ($1)", [key]);
  if (Math.random() < 0.05) await query("delete from login_attempts where created_at < now() - interval '1 day'");
}

export const clientIp = (request) => (request.headers.get("x-forwarded-for") || "").split(",")[0].trim() || null;

function cookieHeader(request, value, maxAge) {
  return [
    `${COOKIE}=${value}`,
    "Path=/",
    "HttpOnly",
    "SameSite=Lax",
    isHttps(request) ? "Secure" : null,
    maxAge !== undefined ? `Max-Age=${maxAge}` : null,
  ]
    .filter(Boolean)
    .join("; ");
}

/** Cria a sessão e devolve o cabeçalho Set-Cookie. */
export async function createSession(request, userId, remember = true) {
  const token = newToken();
  const days = remember ? SESSION_DAYS : 1;
  await query(
    "insert into sessions (user_id, token_hash, user_agent, ip, expires_at) values ($1,$2,$3,$4, now() + make_interval(days => $5))",
    [userId, hashToken(token), request.headers.get("user-agent")?.slice(0, 300) ?? null, clientIp(request), days],
  );
  return { "Set-Cookie": cookieHeader(request, token, remember ? days * 86400 : undefined) };
}

export const clearSessionCookie = (request) => ({ "Set-Cookie": cookieHeader(request, "", 0) });

export function sessionTokenHash(request) {
  const token = getCookie(request, COOKIE);
  return token ? hashToken(token) : null;
}

/** Usuário logado (ou null). */
export async function getUser(request) {
  const tokenHash = sessionTokenHash(request);
  if (!tokenHash) return null;
  const row = await one(
    `select s.id as session_id, s.last_seen_at, u.id, u.name, u.email, u.email_verified, u.phone, u.theme,
            u.avatar_file_id, u.last_company_id
       from sessions s join users u on u.id = s.user_id
      where s.token_hash = $1 and s.expires_at > now() and u.blocked_at is null`,
    [tokenHash],
  );
  if (!row) return null;
  if (Date.now() - new Date(row.last_seen_at).getTime() > 10 * 60_000) {
    await query("update sessions set last_seen_at = now() where id = $1", [row.session_id]);
  }
  return row;
}

export async function requireUser(request) {
  const user = await getUser(request);
  if (!user) throw new HttpError(401, "Faça login para continuar.", { code: "UNAUTHENTICATED" });
  return user;
}

/** Empresas em que o usuário tem vínculo ativo. */
export async function userCompanies(userId) {
  const r = await query(
    `select c.id, c.trade_name, c.logo_file_id, c.timezone, c.settings, m.role
       from memberships m join companies c on c.id = m.company_id
      where m.user_id = $1 and m.status = 'active'
      order by c.trade_name`,
    [userId],
  );
  return r.rows.filter((row) => isRole(row.role));
}

/**
 * Contexto da empresa ativa: só vale se houver vínculo ativo.
 * Todas as consultas de negócio usam ctx.companyId, que nunca vem do navegador.
 */
export async function getContext(request, module = null, level = "read") {
  const user = await requireUser(request);
  const companies = await userCompanies(user.id);
  if (companies.length === 0) throw new HttpError(409, "Crie ou entre numa empresa primeiro.", { code: "NO_COMPANY" });
  const active = companies.find((c) => c.id === user.last_company_id) ?? companies[0];
  if (module && !can(active.role, module, level)) throw new HttpError(403, "Você não tem permissão para esta ação.", { code: "FORBIDDEN" });
  const timezone = active.timezone || "America/Sao_Paulo";
  return {
    user,
    userId: user.id,
    companies,
    company: active,
    companyId: active.id,
    role: active.role,
    timezone,
    today: todayISO(timezone),
    settings: { remindDays: [0, 1, 3], allowNegativeStock: false, ...(active.settings ?? {}) },
  };
}
