// Diagnóstico da instalação (sem expor segredos): banco e e-mail.
//   GET /api/status
import { databaseUrl, one } from "./_lib/db.js";
import { isEmailConfigured } from "./_lib/email.js";
import { json, route } from "./_lib/http.js";

export const { GET } = route({
  async GET() {
    const email = isEmailConfigured();
    if (!databaseUrl()) return json({ database: "missing", email }, 503);
    try {
      const r = await one("select version from app_schema limit 1");
      return json({ database: "ok", schema: r?.version ?? 0, email });
    } catch (error) {
      console.error("[status]", error);
      return json({ database: "error", detail: String(error.message || error).slice(0, 300), email }, 503);
    }
  },
});
