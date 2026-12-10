// Cotação mágica: lê catálogos de fornecedores com a IA e compara com a lista de compras.
import { round2, round4 } from "../../src/shared.js";
import { claudeTool } from "./claude.js";
import { HttpError } from "./http.js";

/* ---------- Leitura do catálogo ---------- */

const EXTRACT_TOOL = {
  name: "registrar_itens",
  description: "Registra todos os produtos com preço encontrados no catálogo/lista de preços.",
  input_schema: {
    type: "object",
    properties: {
      fornecedor: { type: ["string", "null"], description: "Nome da empresa/fornecedor que emitiu a tabela (nome fantasia), como aparece no documento" },
      validade: { type: ["string", "null"], description: "Data de validade da tabela no formato aaaa-mm-dd, se aparecer" },
      itens: {
        type: "array",
        items: {
          type: "object",
          properties: {
            nome: { type: "string", description: "Nome do produto como no catálogo, sem o preço" },
            marca: { type: ["string", "null"] },
            codigo: { type: ["string", "null"], description: "Código do fornecedor ou EAN, se houver" },
            embalagem: { type: ["string", "null"], description: "Como é vendido, ex.: 'Caixa 12 x 350 ml', 'Fardo 6 un', 'kg'" },
            unidade_base: { type: "string", enum: ["un", "kg", "g", "L", "ml"], description: "Unidade básica para comparar preços" },
            quantidade_por_embalagem: { type: "number", description: "Quantas unidades_base vêm no item vendido (ex.: caixa 12 latas = 12 un; saco 5 kg = 5 kg; garrafa 750 ml = 750 ml)" },
            preco: { type: "number", description: "Preço do item como vendido (da embalagem), em reais" },
          },
          required: ["nome", "unidade_base", "quantidade_por_embalagem", "preco"],
        },
      },
    },
    required: ["itens"],
  },
};

/** Normaliza g→kg e ml→L para comparar preço por unidade. */
function normalizeItem(x) {
  let unit = x.unidade_base;
  let qty = Number(x.quantidade_por_embalagem) || 1;
  if (unit === "g") {
    unit = "kg";
    qty /= 1000;
  } else if (unit === "ml") {
    unit = "L";
    qty /= 1000;
  }
  const price = Number(x.preco);
  return {
    name: String(x.nome ?? "").trim().slice(0, 200),
    brand: x.marca ? String(x.marca).slice(0, 80) : null,
    code: x.codigo ? String(x.codigo).slice(0, 40) : null,
    pack: x.embalagem ? String(x.embalagem).slice(0, 80) : null,
    unit,
    packQty: round4(qty),
    price: round4(price),
    unitPrice: qty > 0 ? round4(price / qty) : null,
  };
}

/**
 * source: { pdf: Buffer } | { image: { data: Buffer, mimeType } } | { text: string }
 */
export async function extractCatalog(source, supplierName) {
  const content = [];
  if (source.pdf) content.push({ type: "document", source: { type: "base64", media_type: "application/pdf", data: source.pdf.toString("base64") } });
  if (source.image) content.push({ type: "image", source: { type: "base64", media_type: source.image.mimeType, data: source.image.data.toString("base64") } });
  if (source.text) content.push({ type: "text", text: `Conteúdo do catálogo${source.fileName ? ` (arquivo "${source.fileName}")` : ""}:\n\n${source.text.slice(0, 350_000)}` });
  content.push({
    type: "text",
    text: `${supplierName ? `Este é o catálogo / tabela de preços do fornecedor "${supplierName}".` : `Este é o catálogo / tabela de preços de um fornecedor${source.fileName ? ` (arquivo "${source.fileName}")` : ""}. Identifique o nome do fornecedor pelo documento.`} Extraia TODOS os produtos com preço, sem pular nenhum, e chame registrar_itens uma vez.
Regras: preço é o valor da embalagem como vendida (se houver preço por unidade e por caixa, use o da caixa e informe a quantidade). Ignore promoções vencidas e itens sem preço. Não invente produtos.`,
  });
  const out = await claudeTool({
    system: "Você extrai listas de preços de fornecedores de bares e restaurantes no Brasil com precisão. Valores em reais.",
    messages: [{ role: "user", content }],
    tool: EXTRACT_TOOL,
    maxTokens: 32000,
  });
  const items = (Array.isArray(out.itens) ? out.itens : []).map(normalizeItem).filter((x) => x.name && x.price > 0).slice(0, 3000);
  if (!items.length) throw new HttpError(422, "Não encontrei produtos com preço neste catálogo. Confira se o arquivo tem a tabela de preços.");
  const validUntil = typeof out.validade === "string" && /^\d{4}-\d{2}-\d{2}$/.test(out.validade) ? out.validade : null;
  const supplier = typeof out.fornecedor === "string" && out.fornecedor.trim() ? out.fornecedor.trim().slice(0, 120) : null;
  return { items, validUntil, supplier };
}

/* ---------- Comparação com a lista de compras ---------- */

const fold = (t) =>
  String(t ?? "")
    .toLowerCase()
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "");
const STOP = new Set(["de", "da", "do", "das", "dos", "com", "sem", "para", "tipo", "und", "un", "kg", "cx", "pct", "ml", "lt", "gr", "fardo", "caixa"]);
const tokens = (t) =>
  fold(t)
    .split(/[^a-z0-9]+/)
    .filter((w) => w.length >= 3 && !STOP.has(w) && !/^\d+$/.test(w))
    .map((w) => (w.length > 4 && w.endsWith("s") ? w.slice(0, -1) : w));

function score(listTokens, name) {
  const nt = new Set(tokens(name));
  let s = 0;
  for (const t of listTokens) {
    if (nt.has(t)) s += 2;
    else if ([...nt].some((x) => x.startsWith(t.slice(0, 5)) || t.startsWith(x.slice(0, 5)))) s += 1;
  }
  return s;
}

const RESULT_TOOL = {
  name: "resultado_cotacao",
  description: "Para cada item da lista, escolhe a melhor oferta entre os candidatos e quantas embalagens pedir.",
  input_schema: {
    type: "object",
    properties: {
      itens: {
        type: "array",
        items: {
          type: "object",
          properties: {
            indice: { type: "integer", description: "Índice do item na lista" },
            melhor: { type: ["string", "null"], description: "id do candidato mais barato que realmente corresponde ao item (mesmo produto, qualidade equivalente); null se nenhum serve" },
            alternativas: { type: "array", items: { type: "string" }, description: "ids de outras ofertas válidas, da mais barata para a mais cara (até 3)" },
            embalagens: { type: ["number", "null"], description: "Quantas embalagens do melhor pedir para atender a quantidade pedida (arredonde para cima)" },
            observacao: { type: ["string", "null"], description: "Observação curta (ex.: marca diferente, embalagem maior, conferir qualidade)" },
          },
          required: ["indice", "melhor"],
        },
      },
      resumo: { type: "string", description: "2 ou 3 frases: quanto economiza no total e o que conferir" },
    },
    required: ["itens", "resumo"],
  },
};

/**
 * list: [{ text, qty, unit, productId }]
 * offers: [{ id, supplierId, supplierName, source, name, brand, pack, unit, packQty, price, unitPrice, date }]
 */
export async function compareList(list, offers) {
  const candidates = new Map();
  const perItem = list.map((item, index) => {
    const lt = tokens(item.text);
    const scored = offers
      .map((o) => ({ o, s: score(lt, `${o.name} ${o.brand ?? ""}`) }))
      .filter((x) => x.s >= Math.max(1, Math.min(2, lt.length)))
      .sort((a, b) => b.s - a.s || (a.o.unitPrice ?? 1e9) - (b.o.unitPrice ?? 1e9));
    const bySupplier = new Map();
    const picked = [];
    for (const x of scored) {
      const n = bySupplier.get(x.o.supplierId) ?? 0;
      if (n >= 4) continue;
      bySupplier.set(x.o.supplierId, n + 1);
      picked.push(x.o);
      candidates.set(x.o.id, x.o);
      if (picked.length >= 16) break;
    }
    return { index, item, picked };
  });
  const payload = perItem.map((p) => ({
    indice: p.index,
    item: p.item.text,
    quantidade: p.item.qty ? `${p.item.qty} ${p.item.unit ?? ""}`.trim() : "não informada",
    candidatos: p.picked.map((o) => ({
      id: o.id,
      fornecedor: o.supplierName,
      origem: o.source === "catalogo" ? `catálogo de ${o.date}` : `última compra em ${o.date}`,
      produto: o.name + (o.brand ? ` (${o.brand})` : ""),
      embalagem: o.pack,
      preco_embalagem: o.price,
      unidade_base: o.unit,
      quantidade_por_embalagem: o.packQty,
      preco_por_unidade_base: o.unitPrice,
    })),
  }));
  const out = await claudeTool({
    system: "Você é comprador experiente de bares e restaurantes. Compara ofertas pelo preço por unidade base, só entre produtos realmente equivalentes. Responda em português do Brasil.",
    messages: [
      {
        role: "user",
        content: `Lista de compras com os candidatos encontrados nos catálogos e nas últimas compras:\n${JSON.stringify(payload)}\n\nPara cada item, escolha o candidato mais barato por unidade base que seja o mesmo produto (atenção a tamanho, tipo e marca quando importar). Calcule quantas embalagens pedir para a quantidade pedida. Chame resultado_cotacao uma vez com todos os itens.`,
      },
    ],
    tool: RESULT_TOOL,
    maxTokens: 16000,
  });
  const byIndex = new Map((out.itens ?? []).map((x) => [Number(x.indice), x]));
  const rows = perItem.map(({ index, item }) => {
    const r = byIndex.get(index);
    const best = r?.melhor ? candidates.get(r.melhor) : null;
    const alts = (r?.alternativas ?? []).map((id) => candidates.get(id)).filter((o) => o && o.id !== best?.id).slice(0, 3);
    const packs = best ? Math.max(1, Math.ceil(Number(r.embalagens) || 1)) : null;
    const second = alts.find((o) => o.unitPrice !== null && best?.unitPrice !== null);
    const saving = best && second && best.unitPrice !== null ? round2((second.unitPrice - best.unitPrice) * best.packQty * packs) : null;
    return {
      index,
      item,
      best: best ? { ...best, packs, total: round2(best.price * packs) } : null,
      alternatives: alts,
      saving: saving && saving > 0 ? saving : null,
      note: r?.observacao ?? null,
    };
  });
  const groups = new Map();
  for (const r of rows) {
    if (!r.best) continue;
    const g = groups.get(r.best.supplierId) ?? { supplierId: r.best.supplierId, supplierName: r.best.supplierName, lines: [], total: 0 };
    g.lines.push(r);
    g.total = round2(g.total + r.best.total);
    groups.set(r.best.supplierId, g);
  }
  return {
    rows,
    orders: [...groups.values()].sort((a, b) => b.total - a.total),
    missing: rows.filter((r) => !r.best).map((r) => r.item.text),
    total: round2(rows.reduce((a, r) => a + (r.best?.total ?? 0), 0)),
    saving: round2(rows.reduce((a, r) => a + (r.saving ?? 0), 0)),
    summary: String(out.resumo ?? "").slice(0, 800),
  };
}
