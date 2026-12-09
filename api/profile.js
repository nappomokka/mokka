// Perfil do usuário e notificações.
//   POST /api/profile?action=update | theme | avatar | remove-avatar | notifications-read
import { getContext, requireUser } from "./_lib/auth.js";
import { query, tx } from "./_lib/db.js";
import { HttpError, json, notFoundAction, readImage, readJson, requireUuid, route } from "./_lib/http.js";
import { phoneSchema } from "../src/shared.js";

export const { POST } = route({
  async POST(request, { action }) {
    const user = await requireUser(request);

    if (action === "avatar" || action === "remove-avatar") {
      const image = action === "avatar" ? await readImage(request) : null;
      await tx(async (db) => {
        const current = await db.one("select avatar_file_id from users where id = $1 for update", [user.id]);
        let newId = null;
        if (image) {
          const f = await db.one(
            "insert into files (owner_user_id, purpose, mime_type, size_bytes, data) values ($1,'avatar',$2,$3,$4) returning id",
            [user.id, image.mimeType, image.data.length, image.data],
          );
          newId = f.id;
        }
        await db.query("update users set avatar_file_id = $2, updated_at = now() where id = $1", [user.id, newId]);
        if (current?.avatar_file_id) {
          await db.query("delete from files where id = $1 and owner_user_id = $2 and company_id is null", [current.avatar_file_id, user.id]);
        }
      });
      return json({ ok: true, message: image ? "Foto atualizada." : "Foto removida." });
    }

    const body = await readJson(request);

    if (action === "update") {
      const name = String(body.name ?? "").trim();
      const phone = phoneSchema.safeParse(body.phone ?? "");
      const fields = {};
      if (name.length < 2) fields.name = "Informe seu nome";
      if (!phone.success) fields.phone = phone.error.issues[0].message;
      if (Object.keys(fields).length) throw new HttpError(400, "Revise os campos.", { fields });
      await query("update users set name = $2, phone = $3, updated_at = now() where id = $1", [user.id, name.slice(0, 120), phone.data]);
      return json({ ok: true, message: "Perfil atualizado." });
    }

    if (action === "theme") {
      if (!["system", "light", "dark"].includes(body.theme)) throw new HttpError(400, "Tema inválido.");
      await query("update users set theme = $2 where id = $1", [user.id, body.theme]);
      return json({ ok: true });
    }

    if (action === "notifications-read") {
      const ctx = await getContext(request);
      if (body.id) {
        await query("update notifications set read_at = now() where id = $1 and user_id = $2 and company_id = $3", [
          requireUuid(body.id, "Notificação"),
          ctx.userId,
          ctx.companyId,
        ]);
      } else {
        await query("update notifications set read_at = now() where user_id = $1 and company_id = $2 and read_at is null", [ctx.userId, ctx.companyId]);
      }
      return json({ ok: true });
    }

    return notFoundAction();
  },
});
