// Arquivos privados: logo, fotos, imagens de produto e anexos (notas, boletos, comprovantes, contratos).
// Só quem tem acesso à empresa (e ao módulo do anexo) consegue abrir.
//   GET  /api/file?id=...
//   POST /api/file?action=attach&entity=supplier|entry|purchase|product&id=...   (FormData "file")
//   POST /api/file?action=detach   { id }
import { getContext, requireUser } from "./_lib/auth.js";
import { owned } from "./_lib/biz.js";
import { audit, one, tx } from "./_lib/db.js";
import { HttpError, isUuid, json, notFoundAction, readJson, requireUuid, route } from "./_lib/http.js";
import { can, round2 } from "../src/shared.js";

const notFound = () => new Response("Não encontrado", { status: 404 });

const ENTITY = {
  supplier: { table: "suppliers", module: "fornecedores", label: "Fornecedor" },
  entry: { table: "financial_entries", module: "financeiro", label: "Lançamento" },
  purchase: { table: "purchase_orders", module: "compras", label: "Compra" },
  product: { table: "products", module: "produtos", label: "Produto" },
};

async function readDocument(request) {
  const form = await request.formData();
  const file = form.get("file");
  if (!file || typeof file === "string") throw new HttpError(400, "Selecione um arquivo.");
  if (file.size === 0) throw new HttpError(400, "Arquivo vazio.");
  if (file.size > 3 * 1024 * 1024) throw new HttpError(400, "O arquivo precisa ter até 3 MB.");
  const data = Buffer.from(await file.arrayBuffer());
  const pdf = data.toString("ascii", 0, 5) === "%PDF-";
  const png = data.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]));
  const jpg = data[0] === 0xff && data[1] === 0xd8 && data[2] === 0xff;
  const webp = data.toString("ascii", 0, 4) === "RIFF" && data.toString("ascii", 8, 12) === "WEBP";
  const mimeType = pdf ? "application/pdf" : png ? "image/png" : jpg ? "image/jpeg" : webp ? "image/webp" : null;
  if (!mimeType) throw new HttpError(400, "Envie PDF, PNG, JPG ou WEBP.");
  const name = String(file.name || "arquivo").replace(/[^\p{L}\p{N} ._-]/gu, "").slice(0, 120) || "arquivo";
  return { data, mimeType, name };
}

export const { GET, POST } = route({
  async GET(request, { url }) {
    const id = url.searchParams.get("id");
    if (!isUuid(id)) return notFound();
    const user = await requireUser(request);
    const file = await one(
      `select f.mime_type, f.data, f.purpose, f.company_id, m.role, a.entity, a.name
         from files f
         left join memberships m on m.company_id = f.company_id and m.user_id = $2 and m.status = 'active'
         left join attachments a on a.file_id = f.id
        where f.id = $1 and (
          (f.company_id is not null and m.id is not null)
          or (f.company_id is null and f.owner_user_id = $2)
          or (f.company_id is null and exists (
             select 1 from memberships x join memberships y on x.company_id = y.company_id
              where x.user_id = $2 and x.status = 'active' and y.user_id = f.owner_user_id))
        )`,
      [id, user.id],
    );
    if (!file) return notFound();
    if (file.entity && !can(file.role, ENTITY[file.entity].module)) return notFound();
    const headers = {
      "Content-Type": file.mime_type,
      "Cache-Control": "private, max-age=86400, immutable",
      "X-Content-Type-Options": "nosniff",
      "Content-Security-Policy": "default-src 'none'; style-src 'unsafe-inline'",
    };
    if (file.name) headers["Content-Disposition"] = `inline; filename*=UTF-8''${encodeURIComponent(file.name)}`;
    return new Response(file.data, { headers });
  },

  async POST(request, { url, action }) {
    if (action === "attach") {
      const entity = url.searchParams.get("entity");
      const def = ENTITY[entity];
      if (!def) throw new HttpError(400, "Tipo de anexo inválido.");
      const ctx = await getContext(request, def.module, "write");
      const entityId = requireUuid(url.searchParams.get("id"), def.label);
      const doc = await readDocument(request);
      await tx(async (db) => {
        await owned(db, def.table, entityId, ctx.companyId, def.label);
        const count = await db.one("select count(*)::int as n from attachments where company_id = $1 and entity = $2 and entity_id = $3", [ctx.companyId, entity, entityId]);
        if (count.n >= 20) throw new HttpError(409, "Limite de 20 anexos por registro.");
        const f = await db.one(
          "insert into files (company_id, owner_user_id, purpose, mime_type, size_bytes, data) values ($1,$2,'attachment',$3,$4,$5) returning id",
          [ctx.companyId, ctx.userId, doc.mimeType, doc.data.length, doc.data],
        );
        await db.query("insert into attachments (company_id, entity, entity_id, file_id, name, created_by) values ($1,$2,$3,$4,$5,$6)", [
          ctx.companyId,
          entity,
          entityId,
          f.id,
          doc.name,
          ctx.userId,
        ]);
        await audit(db, ctx, "attach", entity, entityId, { name: doc.name, kb: round2(doc.data.length / 1024) });
      });
      return json({ ok: true, message: "Anexo enviado." });
    }

    if (action === "detach") {
      const body = await readJson(request);
      const id = requireUuid(body.id, "Anexo");
      const a = await one("select entity from attachments where id = $1", [id]);
      if (!a) throw new HttpError(404, "Anexo não encontrado.");
      const ctx = await getContext(request, ENTITY[a.entity].module, "write");
      await tx(async (db) => {
        const row = await db.one("select * from attachments where id = $1 and company_id = $2", [id, ctx.companyId]);
        if (!row) throw new HttpError(404, "Anexo não encontrado.");
        await db.query("delete from attachments where id = $1", [id]);
        await db.query("delete from files where id = $1 and company_id = $2", [row.file_id, ctx.companyId]);
        await audit(db, ctx, "detach", row.entity, row.entity_id, { name: row.name });
      });
      return json({ ok: true, message: "Anexo removido." });
    }

    return notFoundAction();
  },
});
