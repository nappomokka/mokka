// Utilitários das funções da pasta /api (Request/Response padrão da web).
import { DbNotConfigured } from "./db.js";

export class HttpError extends Error {
  constructor(status, message, extra = {}) {
    super(message);
    this.status = status;
    this.extra = extra;
  }
}

export const json = (data, status = 200, headers = {}) =>
  new Response(JSON.stringify(data), {
    status,
    headers: { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store", ...headers },
  });

export async function readJson(request) {
  const text = await request.text();
  if (text.length > 200_000) throw new HttpError(413, "Dados grandes demais.");
  if (!text) return {};
  try {
    return JSON.parse(text);
  } catch {
    throw new HttpError(400, "Requisição inválida.");
  }
}

export function getCookie(request, name) {
  const header = request.headers.get("cookie") || "";
  for (const part of header.split(";")) {
    const [k, ...v] = part.trim().split("=");
    if (k === name) return decodeURIComponent(v.join("="));
  }
  return null;
}

export function isHttps(request) {
  const proto = request.headers.get("x-forwarded-proto") || new URL(request.url).protocol.replace(":", "");
  return proto === "https";
}

/** Endereço público do app a partir da própria requisição (links de e-mail e convite). */
export function originOf(request) {
  if (process.env.APP_URL) return process.env.APP_URL.replace(/\/$/, "");
  const host = request.headers.get("x-forwarded-host") || request.headers.get("host");
  return `${isHttps(request) ? "https" : "http"}://${host}`;
}

/**
 * Envolve um handler: trata erros e protege POSTs contra outros sites
 * (o app sempre envia o cabeçalho X-App, que um formulário de outro site não consegue enviar).
 */
export function route(handlers) {
  const wrap = (method, fn) => async (request) => {
    try {
      if (method === "POST" && request.headers.get("x-app") !== "1") throw new HttpError(403, "Origem não permitida.");
      const url = new URL(request.url);
      const action = url.searchParams.get("action") || "";
      return await fn(request, { url, action });
    } catch (error) {
      if (error instanceof HttpError) return json({ error: error.message, ...error.extra }, error.status);
      if (error instanceof DbNotConfigured) return json({ error: error.message, code: error.code }, 503);
      console.error("[api]", request.method, request.url, error);
      return json({ error: "Erro no servidor. Tente de novo em instantes." }, 500);
    }
  };
  const out = {};
  if (handlers.GET) out.GET = wrap("GET", handlers.GET);
  if (handlers.POST) out.POST = wrap("POST", handlers.POST);
  return out;
}

export const notFoundAction = () => {
  throw new HttpError(404, "Ação não encontrada.");
};

/** Lê uma imagem enviada (FormData "file") e confere o tipo real pela assinatura. */
/** Imagem enviada por FormData ("file"). Com { svg: true } também aceita SVG (usado no logo; servido com CSP que bloqueia scripts). */
export async function readImage(request, { svg = false } = {}) {
  const form = await request.formData();
  const file = form.get("file");
  if (!file || typeof file === "string") throw new HttpError(400, "Selecione uma imagem.");
  if (file.size === 0) throw new HttpError(400, "Arquivo vazio.");
  if (file.size > 1024 * 1024) throw new HttpError(400, "A imagem precisa ter até 1 MB.");
  const data = Buffer.from(await file.arrayBuffer());
  const png = data.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]));
  const jpg = data[0] === 0xff && data[1] === 0xd8 && data[2] === 0xff;
  const webp = data.toString("ascii", 0, 4) === "RIFF" && data.toString("ascii", 8, 12) === "WEBP";
  const head = svg ? data.toString("utf8", 0, Math.min(data.length, 2048)).replace(/^\uFEFF/, "").trimStart() : "";
  const isSvg = svg && (head.startsWith("<svg") || (head.startsWith("<?xml") && head.includes("<svg")));
  const mimeType = png ? "image/png" : jpg ? "image/jpeg" : webp ? "image/webp" : isSvg ? "image/svg+xml" : null;
  if (!mimeType) throw new HttpError(400, svg ? "Use uma imagem SVG, PNG, JPG ou WEBP." : "Use uma imagem PNG, JPG ou WEBP.");
  return { data, mimeType };
}

/** Largura e altura de uma imagem PNG, JPG, WEBP ou SVG (null se não der para ler). */
export function imageSize(data, mimeType) {
  try {
    if (mimeType === "image/png") return { width: data.readUInt32BE(16), height: data.readUInt32BE(20) };
    if (mimeType === "image/jpeg") {
      let i = 2;
      while (i < data.length - 9) {
        if (data[i] !== 0xff) return null;
        const marker = data[i + 1];
        const len = data.readUInt16BE(i + 2);
        if (marker >= 0xc0 && marker <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(marker)) return { width: data.readUInt16BE(i + 7), height: data.readUInt16BE(i + 5) };
        i += 2 + len;
      }
      return null;
    }
    if (mimeType === "image/webp") {
      const kind = data.toString("ascii", 12, 16);
      if (kind === "VP8X") return { width: 1 + data.readUIntLE(24, 3), height: 1 + data.readUIntLE(27, 3) };
      if (kind === "VP8 ") return { width: data.readUInt16LE(26) & 0x3fff, height: data.readUInt16LE(28) & 0x3fff };
      if (kind === "VP8L") {
        const b = data.readUInt32LE(21);
        return { width: (b & 0x3fff) + 1, height: ((b >> 14) & 0x3fff) + 1 };
      }
      return null;
    }
    if (mimeType === "image/svg+xml") {
      const tag = data.toString("utf8", 0, Math.min(data.length, 4096)).match(/<svg\b[^>]*>/i)?.[0] ?? "";
      const vb = tag.match(/viewBox\s*=\s*["']\s*[-\d.]+[\s,]+[-\d.]+[\s,]+([\d.]+)[\s,]+([\d.]+)/i);
      if (vb) return { width: Number(vb[1]), height: Number(vb[2]) };
      const w = tag.match(/\bwidth\s*=\s*["']([\d.]+)/i);
      const h = tag.match(/\bheight\s*=\s*["']([\d.]+)/i);
      return w && h ? { width: Number(w[1]), height: Number(h[1]) } : null;
    }
  } catch {
    return null;
  }
  return null;
}

/** Imagem quadrada: largura e altura iguais (tolera 1% de arredondamento). */
export const isSquare = (size) => Boolean(size && size.width > 0 && size.height > 0 && Math.abs(size.width - size.height) <= Math.max(1, size.width * 0.01));

export const fileUrl = (id) => (id ? `/api/file?id=${id}` : null);

export const isUuid = (v) => typeof v === "string" && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(v);

export function requireUuid(v, label = "Registro") {
  if (!isUuid(v)) throw new HttpError(400, `${label} inválido.`);
  return v;
}
