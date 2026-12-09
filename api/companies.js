// Empresas: criar (onboarding), dados, logo, troca da empresa ativa e resumo do início.
//   GET  /api/companies?action=get | overview
//   POST /api/companies?action=create | update | switch | logo | remove-logo
import { getContext, requireUser, userCompanies } from "./_lib/auth.js";
import { audit, one, query, tx } from "./_lib/db.js";
import { fileUrl, HttpError, json, notFoundAction, readImage, readJson, requireUuid, route } from "./_lib/http.js";
import { companySchema, DEFAULT_CATEGORIES, fieldErrors, phoneSchema } from "../src/shared.js";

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
});

async function insertDefaultCategories(db, companyId) {
  for (const kind of Object.keys(DEFAULT_CATEGORIES)) {
    let order = 0;
    for (const item of DEFAULT_CATEGORIES[kind]) {
      const parent = await db.one(
        "insert into categories (company_id, kind, name, dre_line, sort_order) values ($1,$2,$3,$4,$5) returning id",
        [companyId, kind, item.name, item.dreLine ?? null, order++],
      );
      let i = 0;
      for (const child of item.children ?? []) {
        await db.query(
          "insert into categories (company_id, kind, name, parent_id, dre_line, sort_order) values ($1,$2,$3,$4,$5,$6)",
          [companyId, kind, child, parent.id, item.dreLine ?? null, i++],
        );
      }
    }
  }
}

export const { GET, POST } = route({
  async GET(request, { action }) {
    if (action === "get") {
      const ctx = await getContext(request, "empresa", "read");
      const c = await one("select * from companies where id = $1", [ctx.companyId]);
      return json({ company: toClient(c) });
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
    if (action === "logo" || action === "remove-logo") {
      const ctx = await getContext(request, "empresa", "write");
      const image = action === "logo" ? await readImage(request) : null;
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

    const body = await readJson(request);

    if (action === "create") {
      const user = await requireUser(request);
      const data = parseCompany(body);
      const fields = {};
      const personName = body.personName === undefined ? null : String(body.personName).trim();
      if (personName !== null && personName.length < 2) fields.personName = "Informe seu nome";
      const phone = phoneSchema.safeParse(body.personPhone ?? "");
      if (!phone.success) fields.personPhone = phone.error.issues[0].message;
      if (Object.keys(fields).length) throw new HttpError(400, "Revise os campos destacados.", { fields });

      const companyId = await tx(async (db) => {
        const cols = Object.values(COLUMNS);
        const values = Object.keys(COLUMNS).map((k) => data[k] ?? null);
        const c = await db.one(
          `insert into companies (${cols.join(",")}, created_by) values (${cols.map((_, i) => `$${i + 1}`).join(",")}, $${cols.length + 1}) returning id`,
          [...values, user.id],
        );
        await db.query("insert into memberships (company_id, user_id, role) values ($1,$2,'proprietario')", [c.id, user.id]);
        if (body.defaultCategories !== false) await insertDefaultCategories(db, c.id);
        await db.query(
          "update users set last_company_id = $2, name = coalesce($3, name), phone = case when $4 then $5 else phone end, updated_at = now() where id = $1",
          [user.id, c.id, personName, body.personPhone !== undefined, phone.data],
        );
        await audit(db, { companyId: c.id, userId: user.id }, "create", "company", c.id, {
          tradeName: data.tradeName,
          defaultCategories: body.defaultCategories !== false,
        });
        return c.id;
      });
      return json({ ok: true, companyId });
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

