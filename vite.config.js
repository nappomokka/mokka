import { defineConfig, loadEnv } from "vite";
import react from "@vitejs/plugin-react";

/**
 * Em desenvolvimento (npm run dev), as funções da pasta /api rodam dentro do próprio Vite,
 * do mesmo jeito que rodam na Vercel. Assim basta um comando para testar tudo.
 */
function apiDevServer() {
  return {
    name: "api-dev-server",
    configureServer(server) {
      server.middlewares.use(async (req, res, next) => {
        const match = req.url?.match(/^\/api\/([a-z-]+)(\?.*)?$/);
        if (!match) return next();
        try {
          const mod = await server.ssrLoadModule(`/api/${match[1]}.js`);
          const handler = mod[req.method];
          if (!handler) {
            res.statusCode = 405;
            return res.end();
          }
          const chunks = [];
          for await (const chunk of req) chunks.push(chunk);
          const headers = new Headers();
          for (const [key, value] of Object.entries(req.headers)) {
            if (["connection", "keep-alive", "transfer-encoding", "upgrade", "content-length"].includes(key)) continue;
            if (value !== undefined) headers.set(key, Array.isArray(value) ? value.join(", ") : value);
          }
          const request = new Request(`http://${req.headers.host}${req.url}`, {
            method: req.method,
            headers,
            body: ["GET", "HEAD"].includes(req.method) ? undefined : Buffer.concat(chunks),
          });
          const response = await handler(request);
          res.statusCode = response.status;
          response.headers.forEach((value, key) => res.setHeader(key, value));
          const setCookie = response.headers.getSetCookie?.();
          if (setCookie?.length) res.setHeader("set-cookie", setCookie);
          res.end(Buffer.from(await response.arrayBuffer()));
        } catch (error) {
          console.error(error);
          res.statusCode = 500;
          res.end("Erro no servidor de desenvolvimento");
        }
      });
    },
  };
}

export default defineConfig(({ mode }) => {
  Object.assign(process.env, loadEnv(mode, process.cwd(), ""));
  return {
    plugins: [react(), apiDevServer()],
    server: { port: 3000 },
    appType: "spa",
  };
});
