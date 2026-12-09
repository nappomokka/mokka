// Conexão com o Postgres da Vercel (Neon) e criação automática das tabelas.
// Não é preciso rodar SQL à mão: na primeira chamada o servidor cria o que faltar.
import pg from "pg";

/**
 * Aceita os nomes de variável que a integração Neon/Postgres da Vercel cria.
 * Prefere a conexão direta (sem pooler), que mantém o search_path da sessão.
 */
export function databaseUrl() {
  const names = ["DATABASE_URL_UNPOOLED", "POSTGRES_URL_NON_POOLING", "DATABASE_URL", "POSTGRES_URL", "POSTGRES_PRISMA_URL"];
  for (const n of names) if (process.env[n]) return process.env[n];
  const found = Object.entries(process.env).filter(
    ([key, value]) => value && /(_DATABASE_URL|_POSTGRES_URL)(_UNPOOLED|_NON_POOLING)?$/.test(key) && /^postgres(ql)?:\/\//.test(value),
  );
  const direct = found.find(([key]) => /(_UNPOOLED|_NON_POOLING)$/.test(key));
  return (direct ?? found[0])?.[1] ?? null;
}

/**
 * Todas as tabelas ficam no esquema próprio "gestao", separadas de qualquer outra coisa
 * que já exista no mesmo banco (por exemplo, tabelas de versões antigas do app).
 */
const APP_SCHEMA = "gestao";

let pool = null;
function getPool() {
  if (!pool) {
    pool = new pg.Pool({ connectionString: databaseUrl(), max: 3, idleTimeoutMillis: 10_000, connectionTimeoutMillis: 20_000 });
    pool.on("connect", (client) => {
      client.query(`set search_path to ${APP_SCHEMA}`).catch(() => {});
    });
    // Conexão ociosa derrubada pelo Neon: descarta sem derrubar a função.
    pool.on("error", (error) => console.error("[db] conexão encerrada:", error.message));
  }
  return pool;
}

export class DbNotConfigured extends Error {
  constructor() {
    super("O banco de dados ainda não foi conectado. Na Vercel: Storage → Neon → Connect Project e depois Redeploy.");
    this.status = 503;
    this.code = "DATABASE_NOT_CONFIGURED";
  }
}

// Versão do esquema. Ao mudar o SQL abaixo, some 1 e escreva a alteração em MIGRATIONS.
const SCHEMA_VERSION = 1;

const SCHEMA = `
create table if not exists users (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  email text not null,
  password_hash text not null,
  email_verified boolean not null default false,
  phone text,
  theme text not null default 'system' check (theme in ('system','light','dark')),
  avatar_file_id uuid,
  last_company_id uuid,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create unique index if not exists users_email_uq on users (lower(email));

create table if not exists sessions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references users(id) on delete cascade,
  token_hash text not null unique,
  user_agent text,
  ip text,
  created_at timestamptz not null default now(),
  last_seen_at timestamptz not null default now(),
  expires_at timestamptz not null
);
create index if not exists sessions_user_idx on sessions (user_id);

create table if not exists auth_tokens (
  token_hash text primary key,
  user_id uuid not null references users(id) on delete cascade,
  purpose text not null check (purpose in ('verify','reset')),
  expires_at timestamptz not null,
  used_at timestamptz,
  created_at timestamptz not null default now()
);

create table if not exists login_attempts (
  id bigserial primary key,
  key text not null,
  created_at timestamptz not null default now()
);
create index if not exists login_attempts_key_idx on login_attempts (key, created_at);

create table if not exists companies (
  id uuid primary key default gen_random_uuid(),
  trade_name text not null,
  legal_name text,
  document text,
  state_registration text,
  segment text not null,
  email text,
  phone text,
  whatsapp text,
  postal_code text,
  street text,
  number text,
  complement text,
  district text,
  city text,
  state text,
  tax_regime text,
  logo_file_id uuid,
  currency text not null default 'BRL',
  timezone text not null default 'America/Sao_Paulo',
  created_by uuid references users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists memberships (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references companies(id) on delete cascade,
  user_id uuid not null references users(id) on delete cascade,
  role text not null check (role in ('proprietario','gerente','financeiro','estoque')),
  status text not null default 'active' check (status in ('active','disabled')),
  created_at timestamptz not null default now(),
  unique (company_id, user_id)
);
create index if not exists memberships_user_idx on memberships (user_id);

create table if not exists invitations (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references companies(id) on delete cascade,
  email text not null,
  role text not null check (role in ('proprietario','gerente','financeiro','estoque')),
  token_hash text not null unique,
  invited_by uuid references users(id) on delete set null,
  expires_at timestamptz not null,
  accepted_at timestamptz,
  accepted_by uuid references users(id) on delete set null,
  revoked_at timestamptz,
  created_at timestamptz not null default now()
);
create unique index if not exists invitations_pending_uq on invitations (company_id, lower(email))
  where accepted_at is null and revoked_at is null;

create table if not exists categories (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references companies(id) on delete cascade,
  kind text not null check (kind in ('fornecedor','despesa','receita','produto')),
  name text not null,
  parent_id uuid references categories(id) on delete cascade,
  dre_line text,
  is_active boolean not null default true,
  sort_order int not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists categories_company_idx on categories (company_id, kind);
create unique index if not exists categories_name_uq on categories
  (company_id, kind, coalesce(parent_id, '00000000-0000-0000-0000-000000000000'::uuid), lower(name));

create table if not exists files (
  id uuid primary key default gen_random_uuid(),
  company_id uuid references companies(id) on delete cascade,
  owner_user_id uuid references users(id) on delete set null,
  purpose text not null,
  mime_type text not null,
  size_bytes int not null check (size_bytes > 0 and size_bytes <= 1048576),
  data bytea not null,
  created_at timestamptz not null default now()
);

create table if not exists notifications (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references companies(id) on delete cascade,
  user_id uuid not null references users(id) on delete cascade,
  type text not null,
  title text not null,
  body text,
  link text,
  dedupe_key text,
  read_at timestamptz,
  created_at timestamptz not null default now(),
  unique (user_id, dedupe_key)
);
create index if not exists notifications_user_idx on notifications (company_id, user_id, created_at desc);

create table if not exists audit_logs (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references companies(id) on delete cascade,
  user_id uuid references users(id) on delete set null,
  action text not null,
  entity text not null,
  entity_id text,
  data jsonb,
  created_at timestamptz not null default now()
);
create index if not exists audit_logs_company_idx on audit_logs (company_id, created_at desc);

-- A trilha de auditoria não pode ser alterada nem apagada.
create or replace function audit_logs_readonly() returns trigger language plpgsql as $$
begin
  raise exception 'audit_logs é somente inclusão';
end $$;
drop trigger if exists audit_logs_no_change on audit_logs;
create trigger audit_logs_no_change before update or delete on audit_logs
  for each row when (pg_trigger_depth() = 0) execute function audit_logs_readonly();

create table if not exists app_schema (version int not null);
`;

// Alterações futuras do esquema: { 2: "alter table ...", 3: "..." }
const MIGRATIONS = {};

let ready = null;

async function ensureSchema() {
  const client = await getPool().connect();
  try {
    // Lock dentro da transação: funciona também pelo pooler do Neon.
    await client.query("begin");
    await client.query("select pg_advisory_xact_lock(727001)");
    await client.query(`create schema if not exists ${APP_SCHEMA}`);
    await client.query(`set local search_path to ${APP_SCHEMA}`);
    const exists = await client.query(`select to_regclass('${APP_SCHEMA}.app_schema') is not null as ok`);
    let version = 0;
    if (exists.rows[0].ok) {
      const r = await client.query("select version from app_schema limit 1");
      version = r.rows[0]?.version ?? 0;
    }
    if (version === 0) {
      await client.query(SCHEMA);
      await client.query("delete from app_schema");
      await client.query("insert into app_schema (version) values ($1)", [SCHEMA_VERSION]);
    } else if (version < SCHEMA_VERSION) {
      for (let v = version + 1; v <= SCHEMA_VERSION; v++) if (MIGRATIONS[v]) await client.query(MIGRATIONS[v]);
      await client.query("update app_schema set version = $1", [SCHEMA_VERSION]);
    }
    await client.query("commit");
  } catch (error) {
    await client.query("rollback").catch(() => {});
    throw error;
  } finally {
    client.release();
  }
}

async function init() {
  if (!databaseUrl()) throw new DbNotConfigured();
  ready ??= ensureSchema().catch((error) => {
    ready = null;
    throw error;
  });
  await ready;
  return getPool();
}

/** Consulta simples. */
export async function query(text, params = []) {
  const p = await init();
  return p.query(text, params);
}

/** Uma linha (ou null). */
export async function one(text, params = []) {
  const r = await query(text, params);
  return r.rows[0] ?? null;
}

/** Executa várias consultas numa transação. */
export async function tx(fn) {
  const p = await init();
  const client = await p.connect();
  try {
    await client.query("begin");
    const result = await fn({
      query: (text, params = []) => client.query(text, params),
      one: async (text, params = []) => (await client.query(text, params)).rows[0] ?? null,
    });
    await client.query("commit");
    return result;
  } catch (error) {
    await client.query("rollback").catch(() => {});
    throw error;
  } finally {
    client.release();
  }
}

/** Registra uma alteração na auditoria (sem dados sensíveis). */
export function audit(db, ctx, action, entity, entityId = null, data = null) {
  return db.query(
    "insert into audit_logs (company_id, user_id, action, entity, entity_id, data) values ($1,$2,$3,$4,$5,$6)",
    [ctx.companyId, ctx.userId, action, entity, entityId, data ? JSON.stringify(data) : null],
  );
}
