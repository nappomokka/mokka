// Categorias de despesas, receitas, fornecedores e produtos.
//   GET  /api/categories?action=list
//   POST /api/categories?action=save | set-active
import { getContext } from "./_lib/auth.js";
import { audit, query, tx } from "./_lib/db.js";
import { HttpError, json, notFoundAction, readJson, requireUuid, route } from "./_lib/http.js";
import { categorySchema, dreLinesFor, fieldErrors } from "../src/shared.js";

export const { GET, POST } = route({
  async GET(request, { action }) {
    if (action !== "list") return notFoundAction();
    const ctx = await getContext(request, "categorias", "read");
    const r = await query(
      `select id, kind, name, parent_id as "parentId", dre_line as "dreLine", is_active as "isActive"
         from categories where company_id = $1 order by sort_order, name`,
      [ctx.companyId],
    );
    return json({ categories: r.rows });
  },

  async POST(request, { action }) {
    const ctx = await getContext(request, "categorias", "write");
    const body = await readJson(request);

    if (action === "save") {
      const parsed = categorySchema.safeParse(body);
      if (!parsed.success) throw new HttpError(400, "Revise os campos.", { fields: fieldErrors(parsed.error) });
      const input = parsed.data;
      const id = body.id ? requireUuid(body.id, "Categoria") : null;
      const allowed = dreLinesFor(input.kind).map((l) => l.id);
      if (input.dreLine && !allowed.includes(input.dreLine)) throw new HttpError(400, "Linha da DRE inválida para este tipo.", { fields: { dreLine: "Linha inválida" } });
      if (allowed.length && !input.dreLine && !input.parentId) throw new HttpError(400, "Escolha a linha da DRE.", { fields: { dreLine: "Obrigatório para receitas e despesas" } });
      try {
        const message = await tx(async (db) => {
          let dreLine = input.dreLine;
          if (input.parentId) {
            const parent = await db.one(
              "select * from categories where id = $1 and company_id = $2 and kind = $3 and parent_id is null",
              [input.parentId, ctx.companyId, input.kind],
            );
            if (!parent || parent.id === id) throw new HttpError(400, "Categoria pai inválida.", { fields: { parentId: "Inválida" } });
            dreLine = dreLine ?? parent.dre_line;
            if (id) {
              const child = await db.one("select 1 from categories where parent_id = $1 limit 1", [id]);
              if (child) throw new HttpError(400, "Esta categoria tem subcategorias e não pode virar subcategoria.");
            }
          }
          if (id) {
            const r = await db.query(
              "update categories set name = $3, parent_id = $4, dre_line = $5, updated_at = now() where id = $1 and company_id = $2 and kind = $6",
              [id, ctx.companyId, input.name, input.parentId, dreLine, input.kind],
            );
            if (!r.rowCount) throw new HttpError(404, "Categoria não encontrada.");
            await audit(db, ctx, "update", "category", id, { name: input.name });
            return "Categoria atualizada.";
          }
          const row = await db.one(
            "insert into categories (company_id, kind, name, parent_id, dre_line) values ($1,$2,$3,$4,$5) returning id",
            [ctx.companyId, input.kind, input.name, input.parentId, dreLine],
          );
          await audit(db, ctx, "create", "category", row.id, { name: input.name, kind: input.kind });
          return "Categoria criada.";
        });
        return json({ ok: true, message });
      } catch (error) {
        if (error?.code === "23505") throw new HttpError(409, "Já existe uma categoria com esse nome.", { fields: { name: "Nome repetido" } });
        throw error;
      }
    }

    if (action === "set-active") {
      const id = requireUuid(body.id, "Categoria");
      const active = Boolean(body.isActive);
      await tx(async (db) => {
        await db.query("update categories set is_active = $3, updated_at = now() where company_id = $2 and (id = $1 or parent_id = $1)", [
          id,
          ctx.companyId,
          active,
        ]);
        await audit(db, ctx, active ? "activate" : "deactivate", "category", id);
      });
      return json({ ok: true, message: active ? "Categoria reativada." : "Categoria desativada." });
    }

    return notFoundAction();
  },
});
