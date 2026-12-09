// Chamada à API da Anthropic (Claude) por fetch, sem SDK.
// Configure ANTHROPIC_API_KEY na Vercel. ANTHROPIC_MODEL é opcional.
import { HttpError } from "./http.js";

export const aiConfigured = () => Boolean(process.env.ANTHROPIC_API_KEY);
export const aiModel = () => process.env.ANTHROPIC_MODEL || "claude-sonnet-5-5";

export async function claude({ system, messages, tools, toolChoice, maxTokens = 2048, temperature }) {
  if (!aiConfigured()) throw new HttpError(503, "A IA ainda não foi configurada: falta a chave ANTHROPIC_API_KEY na Vercel.", { code: "AI_NOT_CONFIGURED" });
  const body = { model: aiModel(), max_tokens: maxTokens, system, messages };
  if (tools?.length) body.tools = tools;
  if (toolChoice) body.tool_choice = toolChoice;
  if (temperature !== undefined) body.temperature = temperature;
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
    throw new HttpError(502, "Não foi possível falar com a IA agora. Tente de novo em instantes.");
  }
  if (!response.ok) {
    const text = await response.text().catch(() => "");
    console.error("[claude]", response.status, text.slice(0, 500));
    if (response.status === 401) throw new HttpError(503, "A chave da IA (ANTHROPIC_API_KEY) foi recusada. Confira na Vercel.", { code: "AI_KEY" });
    if (response.status === 429 || response.status === 529) throw new HttpError(503, "A IA está ocupada agora. Tente de novo em um minuto.");
    if (response.status === 400 && /credit|billing/i.test(text)) throw new HttpError(503, "A conta da Anthropic está sem créditos. Adicione créditos no console.");
    throw new HttpError(502, "A IA não conseguiu responder. Tente de novo.");
  }
  return response.json();
}

/** Primeiro bloco de ferramenta com o nome pedido (respostas estruturadas). */
export function toolInput(result, name) {
  const block = result?.content?.find((b) => b.type === "tool_use" && b.name === name);
  if (!block) throw new HttpError(502, "A IA respondeu fora do formato esperado. Tente de novo.");
  return block.input;
}

export const textOf = (result) =>
  (result?.content ?? [])
    .filter((b) => b.type === "text")
    .map((b) => b.text)
    .join("\n")
    .trim();
