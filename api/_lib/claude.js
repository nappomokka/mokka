// Chamada à API da Anthropic (Claude) por fetch, sem SDK.
// Configure ANTHROPIC_API_KEY na Vercel. ANTHROPIC_MODEL é opcional.
// Os modelos atuais (Sonnet 5.5 em diante) recusam tool_choice forçado ("tool"/"any") e temperature:
// por isso as respostas estruturadas usam tool_choice automático + instrução + uma nova tentativa.
import { HttpError } from "./http.js";

export const aiConfigured = () => Boolean(process.env.ANTHROPIC_API_KEY);
export const aiModel = () => process.env.ANTHROPIC_MODEL || "claude-sonnet-5-5";

/** Mensagem de erro que a Anthropic devolve (para mostrar o motivo real). */
function errorMessage(text) {
  try {
    return JSON.parse(text)?.error?.message ?? "";
  } catch {
    return String(text ?? "").slice(0, 200);
  }
}

export async function claude({ system, messages, tools, maxTokens = 8000 }) {
  if (!aiConfigured()) throw new HttpError(503, "A IA ainda não foi configurada: falta a chave ANTHROPIC_API_KEY na Vercel.", { code: "AI_NOT_CONFIGURED" });
  const body = { model: aiModel(), max_tokens: maxTokens, system, messages };
  if (tools?.length) body.tools = tools;
  let response;
  try {
    response = await fetch(`${process.env.ANTHROPIC_BASE_URL || "https://api.anthropic.com"}/v1/messages`, {
      method: "POST",
      headers: {
        "x-api-key": process.env.ANTHROPIC_API_KEY,
        "anthropic-version": "2023-06-01",
        "content-type": "application/json",
      },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(270_000),
    });
  } catch (error) {
    console.error("[claude] rede", error?.message);
    if (error?.name === "TimeoutError") throw new HttpError(504, "A IA demorou demais para responder. Tente com um arquivo menor ou divida o catálogo.");
    throw new HttpError(502, "Não foi possível falar com a IA agora. Tente de novo em instantes.");
  }
  if (!response.ok) {
    const text = await response.text().catch(() => "");
    const detail = errorMessage(text);
    console.error("[claude]", response.status, text.slice(0, 800));
    if (response.status === 401) throw new HttpError(503, "A chave da IA (ANTHROPIC_API_KEY) foi recusada. Confira na Vercel.", { code: "AI_KEY" });
    if (response.status === 403) throw new HttpError(503, `A chave da IA não tem permissão para este pedido. ${detail}`.trim(), { code: "AI_KEY" });
    if (response.status === 404) throw new HttpError(503, `O modelo "${aiModel()}" não está disponível para esta chave. Ajuste ANTHROPIC_MODEL na Vercel ou deixe em branco.`, { code: "AI_MODEL" });
    if (response.status === 413) throw new HttpError(413, "O arquivo ficou grande demais para a IA. Divida o catálogo em partes menores.");
    if (response.status === 429 || response.status === 529) throw new HttpError(503, "A IA está ocupada agora. Tente de novo em um minuto.");
    if (/credit|billing|balance/i.test(text)) throw new HttpError(503, "A conta da Anthropic está sem créditos. Adicione créditos no console da Anthropic.");
    throw new HttpError(502, `A IA recusou o pedido (erro ${response.status}${detail ? `: ${detail}` : ""}).`);
  }
  return response.json();
}

/** Primeiro bloco de ferramenta com o nome pedido. */
const findTool = (result, name) => result?.content?.find((b) => b.type === "tool_use" && b.name === name);

/** Primeiro bloco de ferramenta com o nome pedido (respostas estruturadas). */
export function toolInput(result, name) {
  const block = findTool(result, name);
  if (!block) throw new HttpError(502, "A IA respondeu fora do formato esperado. Tente de novo.");
  return block.input;
}

/**
 * Resposta estruturada: pede para a IA chamar a ferramenta `tool` e devolve o input dela.
 * Se a IA responder só com texto, pede de novo uma vez.
 */
export async function claudeTool({ system, messages, tool, maxTokens = 16000 }) {
  const sys = `${system}\n\nResponda SEMPRE chamando a ferramenta ${tool.name} uma única vez com o resultado completo. Não escreva o resultado em texto.`;
  let result = await claude({ system: sys, messages, tools: [tool], maxTokens });
  if (findTool(result, tool.name)) return toolInput(result, tool.name);
  if (result.stop_reason === "max_tokens") throw new HttpError(502, "A resposta da IA ficou longa demais. Divida o catálogo ou a lista em partes menores.");
  result = await claude({
    system: sys,
    messages: [...messages, { role: "assistant", content: result.content }, { role: "user", content: `Chame agora a ferramenta ${tool.name} com o resultado completo.` }],
    tools: [tool],
    maxTokens,
  });
  return toolInput(result, tool.name);
}

export const textOf = (result) =>
  (result?.content ?? [])
    .filter((b) => b.type === "text")
    .map((b) => b.text)
    .join("\n")
    .trim();
