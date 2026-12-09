// Imagens privadas (logo e foto de perfil), entregues só a quem tem acesso:
// logo → membros da empresa; foto → o próprio usuário ou colegas de empresa.
//   GET /api/file?id=...
import { requireUser } from "./_lib/auth.js";
import { one } from "./_lib/db.js";
import { isUuid, route } from "./_lib/http.js";

const notFound = () => new Response("Não encontrado", { status: 404 });

export const { GET } = route({
  async GET(request, { url }) {
    const id = url.searchParams.get("id");
    if (!isUuid(id)) return notFound();
    const user = await requireUser(request);
    const file = await one(
      `select f.mime_type, f.data from files f
        where f.id = $1 and (
          (f.company_id is not null and exists (
             select 1 from memberships m where m.company_id = f.company_id and m.user_id = $2 and m.status = 'active'))
          or (f.company_id is null and f.owner_user_id = $2)
          or (f.company_id is null and exists (
             select 1 from memberships a join memberships b on a.company_id = b.company_id
              where a.user_id = $2 and a.status = 'active' and b.user_id = f.owner_user_id))
        )`,
      [id, user.id],
    );
    if (!file) return notFound();
    return new Response(file.data, {
      headers: {
        "Content-Type": file.mime_type,
        "Cache-Control": "private, max-age=86400, immutable",
        "X-Content-Type-Options": "nosniff",
        "Content-Security-Policy": "default-src 'none'",
      },
    });
  },
});
