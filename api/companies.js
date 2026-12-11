// Empresas: criar (onboarding), dados, logo, troca da empresa ativa e resumo do início.
//   GET  /api/companies?action=get | overview | demo-status
//   POST /api/companies?action=update | settings | brand | login-brand | login-logo | login-logo-remove | browser-title | favicon | favicon-remove | switch | logo | remove-logo | demo-create | demo-remove
import { getContext, requireUser, userCompanies } from "./_lib/auth.js";
import { audit, one, query, tx } from "./_lib/db.js";
import { fileUrl, HttpError, imageSize, isSquare, json, notFoundAction, readImage, readJson, requireUuid, route } from "./_lib/http.js";
import { companySchema, fieldErrors, todayISO } from "../src/shared.js";
import { createDemo, DEMO_DOMAIN, DEMO_PASSWORD, DEMO_USERS, removeDemo } from "./_lib/demo.js";

const demoLogins = () => DEMO_USERS.map((u) => ({ name: u.name, role: u.role, email: `${u.key}@${DEMO_DOMAIN}` }));

/** Só o proprietário de uma empresa real (não a própria demonstração) mexe na demonstração. */
async function demoContext(request) {
  const ctx = await getContext(request, "usuarios", "write");
  if (ctx.role !== "proprietario") throw new HttpError(403, "Só o proprietário pode gerenciar a demonstração.");
  if (ctx.user.email.toLowerCase().endsWith(`@${DEMO_DOMAIN}`)) throw new HttpError(403, "Entre com a sua conta para gerenciar a demonstração.");
  if (ctx.company.settings?.demo) throw new HttpError(409, "Volte para a sua empresa (menu do perfil) para gerenciar a demonstração.");
  return ctx;
}

const COLUMNS = {
  tradeName: "trade_name",
  legalName: "legal_name",
  document: "document",
  stateRegistration: "state_registration",
  segment: "segment",
  email: "email",
  phone: "phone",
  whatsapp: "whatsapp",
  postalCode: "postal_code",
  street: "street",
  number: "number",
  complement: "complement",
  district: "district",
  city: "city",
  state: "state",
  taxRegime: "tax_regime",
};

function parseCompany(body) {
  const parsed = companySchema.safeParse(body);
  if (!parsed.success) throw new HttpError(400, "Revise os campos destacados.", { fields: fieldErrors(parsed.error) });
  return parsed.data;
}

const toClient = (c) => ({
  ...Object.fromEntries(Object.entries(COLUMNS).map(([k, col]) => [k, c[col] ?? ""])),
  id: c.id,
  logoUrl: fileUrl(c.logo_file_id),
  timezone: c.timezone,
  settings: { remindDays: [0, 1, 3], allowNegativeStock: false, ...(c.settings ?? {}) },
});

export const { GET, POST } = route({
  async GET(request, { action }) {
    if (action === "get") {
      const ctx = await getContext(request, "empresa", "read");
      const c = await one("select * from companies where id = $1", [ctx.companyId]);
      return json({ company: toClient(c) });
    }
    if (action === "demo-status") {
      await demoContext(request);
      const c = await one("select id, trade_name, created_at from companies where settings->>'demo' = 'true' limit 1");
      if (!c) return json({ exists: false, logins: demoLogins(), password: DEMO_PASSWORD });
      const n = await one(
        `select (select count(*) from stock_movements where company_id = $1)::int as movimentos,
                (select count(*) from financial_entries where company_id = $1)::int as lancamentos,
                (select count(*) from settlements where company_id = $1)::int as baixas,
                (select count(*) from purchase_orders where company_id = $1)::int as compras,
                (select count(*) from products where company_id = $1)::int as produtos,
                (select count(*) from suppliers where company_id = $1)::int as fornecedores`,
        [c.id],
      );
      return json({ exists: true, company: { id: c.id, name: c.trade_name, createdAt: c.created_at }, counts: n, logins: demoLogins(), password: DEMO_PASSWORD });
    }
    if (action === "overview") {
      const ctx = await getContext(request);
      const c = await one("select * from companies where id = $1", [ctx.companyId]);
      const members = await one("select count(*)::int as n from memberships where company_id = $1 and status = 'active'", [ctx.companyId]);
      const pending = await one(
        "select count(*)::int as n from invitations where company_id = $1 and accepted_at is null and revoked_at is null and expires_at > now()",
        [ctx.companyId],
      );
      const cats = await one("select count(*)::int as n from categories where company_id = $1 and is_active", [ctx.companyId]);
      return json({ company: toClient(c), members: members.n, pending: pending.n, categories: cats.n });
    }
    return notFoundAction();
  },

  async POST(request, { action }) {
    // Tela de login (vale para todo o sistema, antes de entrar): cores e logo. Só o administrador.
    if (action === "login-brand" || action === "login-logo" || action === "login-logo-remove") {
      const ctx = await getContext(request, "empresa", "write");
      if (ctx.role !== "proprietario") throw new HttpError(403, "Só o administrador pode mudar a tela de login.");
      let message;
      await tx(async (db) => {
        await db.query("insert into app_settings (key) values ('login') on conflict (key) do nothing");
        if (action === "login-brand") {
          const body = await readJson(request);
          const hex = (v, label) => {
            if (v === null || v === undefined || v === "") return null;
            if (typeof v !== "string" || !/^#[0-9a-f]{6}$/i.test(v)) throw new HttpError(400, `${label}: use uma cor no formato #RRGGBB.`);
            return v.toLowerCase();
          };
          const value = Object.fromEntries(Object.entries({ primary: hex(body.primary, "Cor principal"), background: hex(body.background, "Cor de fundo") }).filter(([, v]) => v));
          await db.query("update app_settings set value = $1::jsonb, updated_at = now() where key = 'login'", [value]);
          message = Object.keys(value).length ? "Cores da tela de login salvas." : "Cores da tela de login restauradas.";
        } else if (action === "login-logo") {
          const image = await readImage(request, { svg: true });
          await db.query("update app_settings set data = $1, mime = $2, updated_at = now() where key = 'login'", [image.data, image.mimeType]);
          message = "Logo da tela de login atualizado.";
        } else {
          await db.query("update app_settings set data = null, mime = null, updated_at = now() where key = 'login'");
          message = "Logo da tela de login removido: volta o logo Mokka.";
        }
        await audit(db, ctx, "update", "login_branding", null, { action });
      });
      return json({ ok: true, message });
    }

    // Aba do navegador (vale para todo o sistema, inclusive antes de entrar): favicon e título. Só o administrador.
    if (action === "browser-title" || action === "favicon" || action === "favicon-remove") {
      const ctx = await getContext(request, "empresa", "write");
      if (ctx.role !== "proprietario") throw new HttpError(403, "Só o administrador pode mudar a aba do navegador.");
      let message;
      await tx(async (db) => {
        await db.query("insert into app_settings (key) values ('browser') on conflict (key) do nothing");
        if (action === "browser-title") {
          const body = await readJson(request);
          const title = typeof body.title === "string" ? body.title.replace(/\s+/g, " ").trim() : "";
          if (title.length > 70) throw new HttpError(400, "O texto da aba pode ter até 70 caracteres.");
          await db.query("update app_settings set value = $1::jsonb, updated_at = now() where key = 'browser'", [title ? { title } : {}]);
          message = title ? "Texto da aba salvo." : "Texto da aba restaurado.";
        } else if (action === "favicon") {
          const image = await readImage(request, { svg: true });
          if (!isSquare(imageSize(image.data, image.mimeType))) throw new HttpError(400, "O favicon precisa ser quadrado (mesma largura e altura), por exemplo 512 × 512 px.");
          await db.query("update app_settings set data = $1, mime = $2, updated_at = now() where key = 'browser'", [image.data, image.mimeType]);
          message = "Favicon atualizado.";
        } else {
          await db.query("update app_settings set data = null, mime = null, updated_at = now() where key = 'browser'");
          message = "Favicon removido: volta o do Mokka.";
        }
        await audit(db, ctx, "update", "browser_branding", null, { action });
      });
      return json({ ok: true, message });
    }

    if (action === "brand") {
      // Cores da marca (Configurações › Aparência). null volta para o padrão Mokka.
      const ctx = await getContext(request, "empresa", "write");
      const body = await readJson(request);
      const hex = (v, label) => {
        if (v === null || v === undefined || v === "") return null;
        if (typeof v !== "string" || !/^#[0-9a-f]{6}$/i.test(v)) throw new HttpError(400, `${label}: use uma cor no formato #RRGGBB.`);
        return v.toLowerCase();
      };
      const brand = {
        primary: hex(body.primary, "Cor principal"),
        background: hex(body.background, "Cor de fundo"),
        darkPrimary: hex(body.darkPrimary, "Cor principal no modo escuro"),
      };
      const clean = Object.fromEntries(Object.entries(brand).filter(([, v]) => v));
      await tx(async (db) => {
        await db.query("update companies set settings = coalesce(settings, '{}'::jsonb) || jsonb_build_object('brand', $2::jsonb), updated_at = now() where id = $1", [ctx.companyId, clean]);
        await audit(db, ctx, "update", "company_brand", ctx.companyId, clean);
      });
      return json({ ok: true, brand: clean, message: Object.keys(clean).length ? "Cores salvas." : "Cores do Mokka restauradas." });
    }

    if (action === "logo" || action === "remove-logo") {
      const ctx = await getContext(request, "empresa", "write");
      const image = action === "logo" ? await readImage(request, { svg: true }) : null;
      // O logo aparece sempre num quadrado: só aceita imagem quadrada.
      if (image && !isSquare(imageSize(image.data, image.mimeType))) throw new HttpError(400, "O logo precisa ser quadrado (mesma largura e altura), por exemplo 512 × 512 px.");
      await tx(async (db) => {
        const current = await db.one("select logo_file_id from companies where id = $1 for update", [ctx.companyId]);
        let newId = null;
        if (image) {
          const f = await db.one(
            "insert into files (company_id, owner_user_id, purpose, mime_type, size_bytes, data) values ($1,$2,'logo',$3,$4,$5) returning id",
            [ctx.companyId, ctx.userId, image.mimeType, image.data.length, image.data],
          );
          newId = f.id;
        }
        await db.query("update companies set logo_file_id = $2, updated_at = now() where id = $1", [ctx.companyId, newId]);
        if (current?.logo_file_id) await db.query("delete from files where id = $1 and company_id = $2", [current.logo_file_id, ctx.companyId]);
        await audit(db, ctx, image ? "update" : "delete", "company_logo", ctx.companyId);
      });
      return json({ ok: true, message: image ? "Logo atualizado." : "Logo removido." });
    }

    if (action === "demo-create" || action === "demo-remove") {
      const ctx = await demoContext(request);
      const result = await tx(async (db) => {
        await db.query("select pg_advisory_xact_lock(727003)");
        if (action === "demo-remove") {
          await removeDemo(db);
          return null;
        }
        const demo = await createDemo(db, todayISO("America/Sao_Paulo"));
        // Quem criou também entra na demonstração como proprietário, para alternar pelo menu do perfil.
        await db.query("insert into memberships (company_id, user_id, role) values ($1,$2,'proprietario') on conflict do nothing", [demo.companyId, ctx.userId]);
        await audit(db, ctx, "create", "demo_company", demo.companyId, demo.counts);
        return demo;
      });
      if (!result) return json({ ok: true, message: "Demonstração apagada." });
      const total = Object.values(result.counts).reduce((a, b) => a + b, 0);
      return json({ ok: true, message: `Demonstração criada com ${total.toLocaleString("pt-BR")} registros.`, counts: result.counts, logins: demoLogins(), password: DEMO_PASSWORD });
    }

    const body = await readJson(request);

    if (action === "settings") {
      const ctx = await getContext(request, "empresa", "write");
      const days = Array.isArray(body.remindDays) ? [...new Set(body.remindDays.map(Number))].filter((d) => [0, 1, 3, 7, 15].includes(d)) : [0, 1, 3];
      const timezone = typeof body.timezone === "string" && /^[A-Za-z_]+\/[A-Za-z_\/]+$/.test(body.timezone) ? body.timezone : "America/Sao_Paulo";
      const settings = { remindDays: days.sort((a, b) => a - b), allowNegativeStock: body.allowNegativeStock === true };
      await tx(async (db) => {
        await db.query("update companies set settings = coalesce(settings, '{}'::jsonb) || $2::jsonb, timezone = $3, updated_at = now() where id = $1", [ctx.companyId, settings, timezone]);
        await audit(db, ctx, "update", "company_settings", ctx.companyId, settings);
      });
      return json({ ok: true, message: "Preferências salvas." });
    }

    if (action === "update") {
      const ctx = await getContext(request, "empresa", "write");
      const data = parseCompany(body);
      await tx(async (db) => {
        const sets = Object.values(COLUMNS).map((col, i) => `${col} = $${i + 2}`);
        await db.query(`update companies set ${sets.join(", ")}, updated_at = now() where id = $1`, [
          ctx.companyId,
          ...Object.keys(COLUMNS).map((k) => data[k] ?? null),
        ]);
        await audit(db, ctx, "update", "company", ctx.companyId, { fields: Object.keys(body) });
      });
      return json({ ok: true, message: "Dados da empresa salvos." });
    }

    if (action === "switch") {
      const user = await requireUser(request);
      const id = requireUuid(body.companyId, "Empresa");
      const list = await userCompanies(user.id);
      if (!list.some((c) => c.id === id)) throw new HttpError(404, "Empresa não encontrada.");
      await query("update users set last_company_id = $2 where id = $1", [user.id, id]);
      return json({ ok: true });
    }

    return notFoundAction();
  },
});

