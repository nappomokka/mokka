// Ferramentas de leitura que o assistente de IA usa para responder com os dados reais da empresa.
// Só leitura, sempre filtradas pela empresa ativa e pelas permissões da função de quem pergunta.
import {
  addDays,
  can,
  ENTRY_STATUS,
  entryStatus,
  isIsoDate,
  LOSS_TYPES,
  monthEnd,
  monthStart,
  MOVEMENT_TYPES,
  PURCHASE_STATUS,
  ROLE_LABELS,
  round2,
  TASK_CATEGORIES,
  TASK_STATUS,
  WEEKDAYS_LONG,
} from "../../src/shared.js";
import { PAID_JOIN } from "./biz.js";
import { query } from "./db.js";
import { dreData } from "../reports.js";

const period = (ctx, i) => {
  const from = isIsoDate(i?.de) ? i.de : monthStart(ctx.today);
  let to = isIsoDate(i?.ate) ? i.ate : monthEnd(from);
  if (to < from) to = from;
  if (Date.parse(to) - Date.parse(from) > 800 * 86400000) to = addDays(from, 800);
  return { from, to };
};
const like = (t) => `%${String(t ?? "").trim().toLowerCase().replace(/[%_]/g, "")}%`;
const lim = (n, d = 50, max = 200) => Math.min(max, Math.max(1, Number(n) || d));
const DATE_PROPS = {
  de: { type: "string", description: "Data inicial aaaa-mm-dd (padrão: início do mês atual)" },
  ate: { type: "string", description: "Data final aaaa-mm-dd (padrão: fim do mês da data inicial)" },
};

const TOOLS = [
  {
    name: "resumo_periodo",
    module: "relatorios",
    description: "DRE gerencial do período: receita bruta, deduções, CMV, despesas por linha, EBITDA, resultado e margens. Use para lucro, resultado, margem, CMV.",
    input_schema: { type: "object", properties: { ...DATE_PROPS } },
    async run(ctx, i) {
      const { from, to } = period(ctx, i);
      const d = await dreData(ctx, from, to);
      return {
        periodo: { de: from, ate: to },
        linhas: d.rows.map((r) => ({ linha: r.label, valor: r.value })),
        indicadores: d.indicators,
        cmv: d.cmvDetail,
        sem_categoria: d.unclassified,
      };
    },
  },
  {
    name: "contas",
    module: "financeiro",
    description: "Lançamentos (contas a pagar/receber) com situação, valor, valor em aberto, vencimento, fornecedor e categoria. Filtra por tipo, situação, período de vencimento e texto.",
    input_schema: {
      type: "object",
      properties: {
        tipo: { type: "string", enum: ["pagar", "receber", "todas"] },
        situacao: { type: "string", enum: ["abertas", "atrasadas", "pagas", "todas"] },
        ...DATE_PROPS,
        texto: { type: "string", description: "Parte da descrição, fornecedor ou categoria" },
        limite: { type: "integer" },
      },
    },
    async run(ctx, i) {
      const { from, to } = period(ctx, i);
      const kind = i?.tipo === "pagar" ? "despesa" : i?.tipo === "receber" ? "receita" : "";
      const late = i?.situacao === "atrasadas";
      const r = await query(
        `select e.description, e.kind, e.amount, coalesce(pay.paid,0) as paid, e.due_date, e.competence_date, e.canceled_at, e.scheduled,
                s.trade_name as supplier, c.name as category
           from financial_entries e ${PAID_JOIN} left join suppliers s on s.id = e.supplier_id left join categories c on c.id = e.category_id
          where e.company_id = $1 and e.canceled_at is null and ($2 = '' or e.kind = $2)
            and (($7 and e.due_date < $5::date) or (not $7 and e.due_date between $3::date and $4::date))
            and ($6 = '%%' or lower(e.description) like $6 or lower(coalesce(s.trade_name,'')) like $6 or lower(coalesce(c.name,'')) like $6)
          order by e.due_date limit 2000`,
        [ctx.companyId, kind, from, to, ctx.today, like(i?.texto), late],
      );
      let rows = r.rows.map((e) => ({
        descricao: e.description,
        tipo: e.kind === "despesa" ? "pagar" : "receber",
        valor: e.amount,
        em_aberto: round2(e.amount - e.paid),
        vencimento: e.due_date,
        situacao: ENTRY_STATUS[entryStatus({ canceledAt: e.canceled_at, amount: e.amount, paid: e.paid, dueDate: e.due_date, scheduled: e.scheduled }, ctx.today)]?.label,
        fornecedor: e.supplier,
        categoria: e.category,
      }));
      if (i?.situacao === "abertas") rows = rows.filter((x) => x.em_aberto > 0.004);
      if (late) rows = rows.filter((x) => x.em_aberto > 0.004);
      if (i?.situacao === "pagas") rows = rows.filter((x) => x.em_aberto <= 0.004);
      const total = round2(rows.reduce((a, x) => a + x.valor, 0));
      const aberto = round2(rows.reduce((a, x) => a + x.em_aberto, 0));
      return { periodo: late ? { ate: ctx.today } : { de: from, ate: to }, quantidade: rows.length, total, em_aberto: aberto, itens: rows.slice(0, lim(i?.limite, 60)) };
    },
  },
  {
    name: "saldos",
    module: "financeiro",
    description: "Saldo atual de cada conta (banco, caixa).",
    input_schema: { type: "object", properties: {} },
    async run(ctx) {
      const r = await query(
        `select a.name, a.kind, a.opening_balance + coalesce((
            select sum(case when e.kind = 'receita' then 1 else -1 end * (st.amount + st.interest + st.fine - st.discount))
              from settlements st join financial_entries e on e.id = st.entry_id
             where st.account_id = a.id and st.reversed_at is null and st.paid_at >= a.opening_date and st.paid_at <= $2), 0) as saldo
           from financial_accounts a where a.company_id = $1 and a.is_active order by a.name`,
        [ctx.companyId, ctx.today],
      );
      return { data: ctx.today, contas: r.rows.map((x) => ({ conta: x.name, saldo: round2(x.saldo) })) };
    },
  },
  {
    name: "receitas_e_despesas",
    module: "financeiro",
    description: "Totais por competência agrupados por dia, semana ou mês e por categoria. Use para faturamento, gastos por categoria e comparações entre períodos.",
    input_schema: {
      type: "object",
      properties: { ...DATE_PROPS, agrupar: { type: "string", enum: ["dia", "semana", "mes", "categoria"] }, tipo: { type: "string", enum: ["receita", "despesa", "ambos"] } },
    },
    async run(ctx, i) {
      const { from, to } = period(ctx, i);
      const g = i?.agrupar ?? "categoria";
      const kind = i?.tipo === "receita" || i?.tipo === "despesa" ? i.tipo : "";
      const key =
        g === "dia" ? "e.competence_date::text" : g === "semana" ? "to_char(date_trunc('week', e.competence_date), 'YYYY-MM-DD')" : g === "mes" ? "to_char(e.competence_date, 'YYYY-MM')" : "coalesce(pc.name || ' › ', '') || coalesce(c.name, 'Sem categoria')";
      const r = await query(
        `select ${key} as grupo, e.kind, sum(e.amount) as total, count(*)::int as n
           from financial_entries e left join categories c on c.id = e.category_id left join categories pc on pc.id = c.parent_id
          where e.company_id = $1 and e.canceled_at is null and e.purchase_id is null and e.competence_date between $2 and $3 and ($4 = '' or e.kind = $4)
          group by 1, 2 order by 1`,
        [ctx.companyId, from, to, kind],
      );
      const compras = await query(
        `select ${g === "categoria" ? "'Compras de mercadoria'" : key.replace(/e\.competence_date/g, "o.order_date")} as grupo,
                sum((select coalesce(sum(i.qty * i.unit_price), 0) from purchase_items i where i.order_id = o.id) - o.discount + o.freight) as total
           from purchase_orders o where o.company_id = $1 and o.status not in ('rascunho','cancelado') and o.order_date between $2 and $3 group by 1 order by 1`,
        [ctx.companyId, from, to],
      );
      return {
        periodo: { de: from, ate: to },
        observacao: "Despesas não incluem compras de mercadoria (elas entram no CMV); veja 'compras_de_mercadoria'.",
        linhas: r.rows.map((x) => ({ grupo: x.grupo, tipo: x.kind, total: round2(x.total), lancamentos: x.n })),
        compras_de_mercadoria: kind === "receita" ? [] : compras.rows.map((x) => ({ grupo: x.grupo, total: round2(x.total) })),
      };
    },
  },
  {
    name: "estoque",
    module: "estoque",
    description: "Posição de estoque: saldo, mínimo, ideal, custo médio, valor e locais. Filtra por texto e alerta (abaixo do mínimo, zerado, lotes vencendo em 7 dias).",
    input_schema: { type: "object", properties: { texto: { type: "string" }, alerta: { type: "string", enum: ["todos", "minimo", "zerado", "validade"] }, limite: { type: "integer" } } },
    async run(ctx, i) {
      const r = await query(
        `select p.name, p.unit, p.min_qty, p.ideal_qty, p.avg_cost, p.type, c.name as category,
                coalesce((select sum(m.qty) from stock_movements m where m.product_id = p.id), 0) as qty,
                (select string_agg(l.name || ': ' || round(x.q::numeric, 2), ', ') from (select location_id, sum(qty) q from stock_movements m where m.product_id = p.id group by 1 having abs(sum(qty)) > 0.0005) x join stock_locations l on l.id = x.location_id) as locais,
                (select min(b.expires_on) from stock_batches b where b.product_id = p.id and (select coalesce(sum(m.qty),0) from stock_movements m where m.batch_id = b.id) > 0) as validade
           from products p left join categories c on c.id = p.category_id
          where p.company_id = $1 and p.status = 'ativo' and ($2 = '%%' or lower(p.name) like $2 or lower(coalesce(c.name,'')) like $2)
          order by p.name`,
        [ctx.companyId, like(i?.texto)],
      );
      let rows = r.rows.map((p) => ({
        produto: p.name,
        categoria: p.category,
        saldo: round2(p.qty),
        unidade: p.unit,
        minimo: p.min_qty,
        ideal: p.ideal_qty,
        custo_medio: round2(p.avg_cost),
        valor: round2(p.qty * p.avg_cost),
        locais: p.locais,
        proxima_validade: p.validade,
      }));
      if (i?.alerta === "minimo") rows = rows.filter((x) => x.minimo !== null && x.saldo < x.minimo);
      if (i?.alerta === "zerado") rows = rows.filter((x) => x.saldo <= 0);
      if (i?.alerta === "validade") rows = rows.filter((x) => x.proxima_validade && x.proxima_validade <= addDays(ctx.today, 7));
      return { quantidade: rows.length, valor_total: round2(rows.reduce((a, x) => a + x.valor, 0)), itens: rows.slice(0, lim(i?.limite, 80)) };
    },
  },
  {
    name: "movimentacoes",
    module: "estoque",
    description: "Movimentações de estoque somadas por produto e tipo no período (compra, consumo, venda, perdas, desperdício, vencimento, ajustes). Use para consumo, giro e perdas.",
    input_schema: { type: "object", properties: { ...DATE_PROPS, texto: { type: "string", description: "Parte do nome do produto" }, tipo: { type: "string", enum: Object.keys(MOVEMENT_TYPES) }, limite: { type: "integer" } } },
    async run(ctx, i) {
      const { from, to } = period(ctx, i);
      const r = await query(
        `select p.name, p.unit, m.type, sum(m.qty) as qty, sum(m.total_cost) as cost, count(*)::int as n
           from stock_movements m join products p on p.id = m.product_id
          where m.company_id = $1 and (m.occurred_at at time zone $5)::date between $2 and $3 and ($4 = '%%' or lower(p.name) like $4) and ($6 = '' or m.type = $6)
          group by 1, 2, 3 order by abs(sum(m.total_cost)) desc limit 400`,
        [ctx.companyId, from, to, like(i?.texto), ctx.timezone, i?.tipo ?? ""],
      );
      return {
        periodo: { de: from, ate: to },
        itens: r.rows.slice(0, lim(i?.limite, 80, 400)).map((x) => ({ produto: x.name, tipo: MOVEMENT_TYPES[x.type]?.label ?? x.type, quantidade: round2(x.qty), unidade: x.unit, custo: round2(x.cost), registros: x.n })),
        perdas_total: round2(-r.rows.filter((x) => LOSS_TYPES.includes(x.type)).reduce((a, x) => a + Number(x.cost), 0)),
      };
    },
  },
  {
    name: "compras",
    module: "compras",
    description: "Pedidos de compra com fornecedor, data, situação, total e (opcional) itens. Filtra por fornecedor, situação e período.",
    input_schema: { type: "object", properties: { ...DATE_PROPS, fornecedor: { type: "string" }, situacao: { type: "string", enum: Object.keys(PURCHASE_STATUS) }, com_itens: { type: "boolean" }, limite: { type: "integer" } } },
    async run(ctx, i) {
      const { from, to } = period(ctx, i);
      const r = await query(
        `select o.id, o.number, o.status, o.order_date, o.expected_date, s.trade_name,
                (select coalesce(sum(it.qty * it.unit_price), 0) from purchase_items it where it.order_id = o.id) - o.discount + o.freight as total
           from purchase_orders o join suppliers s on s.id = o.supplier_id
          where o.company_id = $1 and o.order_date between $2 and $3 and ($4 = '%%' or lower(s.trade_name) like $4) and ($5 = '' or o.status = $5)
          order by o.order_date desc limit 300`,
        [ctx.companyId, from, to, like(i?.fornecedor), i?.situacao ?? ""],
      );
      const rows = r.rows.slice(0, lim(i?.limite, 40));
      const out = [];
      for (const o of rows) {
        const item = { numero: o.number, fornecedor: o.trade_name, data: o.order_date, entrega: o.expected_date, situacao: PURCHASE_STATUS[o.status]?.label, total: round2(o.total) };
        if (i?.com_itens) {
          const it = await query(
            `select p.name, i.qty, i.unit_label, i.unit_price, i.factor, p.unit from purchase_items i join products p on p.id = i.product_id where i.order_id = $1 order by i.sort_order`,
            [o.id],
          );
          item.itens = it.rows.map((x) => ({ produto: x.name, quantidade: Number(x.qty), embalagem: x.unit_label, fator: Number(x.factor), unidade_base: x.unit, preco: round2(x.unit_price) }));
        }
        out.push(item);
      }
      return { periodo: { de: from, ate: to }, quantidade: r.rows.length, total: round2(r.rows.reduce((a, x) => a + Number(x.total), 0)), pedidos: out };
    },
  },
  {
    name: "precos",
    module: "compras",
    description: "Histórico de preço de um produto por fornecedor (compras e catálogos), com preço por unidade base. Use para saber quem vende mais barato ou se o preço subiu.",
    input_schema: { type: "object", properties: { produto: { type: "string" } }, required: ["produto"] },
    async run(ctx, i) {
      const r = await query(
        `select p.name, p.unit, s.trade_name, o.order_date, it.unit_price, it.factor, it.unit_label
           from purchase_items it join purchase_orders o on o.id = it.order_id join suppliers s on s.id = o.supplier_id join products p on p.id = it.product_id
          where it.company_id = $1 and o.status not in ('rascunho','cancelado') and lower(p.name) like $2
          order by o.order_date desc limit 120`,
        [ctx.companyId, like(i?.produto)],
      );
      const cat = await query(
        `select ci.name, ci.pack, ci.unit, ci.price, ci.unit_price, s.trade_name, sc.created_at
           from catalog_items ci join supplier_catalogs sc on sc.id = ci.catalog_id join suppliers s on s.id = sc.supplier_id
          where ci.company_id = $1 and lower(ci.name) like $2
            and sc.id in (select distinct on (supplier_id) id from supplier_catalogs where company_id = $1 and status = 'pronto' order by supplier_id, created_at desc)
          order by ci.unit_price nulls last limit 40`,
        [ctx.companyId, like(i?.produto)],
      );
      return {
        compras: r.rows.map((x) => ({ produto: x.name, fornecedor: x.trade_name, data: x.order_date, preco: round2(x.unit_price), embalagem: x.unit_label, preco_por_unidade_base: round2(x.unit_price / x.factor), unidade_base: x.unit })),
        catalogos_atuais: cat.rows.map((x) => ({ item: x.name, fornecedor: x.trade_name, embalagem: x.pack, preco: round2(x.price), preco_por_unidade: x.unit_price === null ? null : round2(x.unit_price), unidade: x.unit, catalogo_de: x.created_at })),
      };
    },
  },
  {
    name: "fornecedores",
    module: "fornecedores",
    description: "Fornecedores com contato, dias de pedido e entrega, prazo, condição de pagamento, avaliação e total comprado nos últimos 90 dias.",
    input_schema: { type: "object", properties: { texto: { type: "string" } } },
    async run(ctx, i) {
      const r = await query(
        `select s.trade_name, s.status, s.contact_name, s.phone, s.whatsapp, s.order_days, s.delivery_days, s.order_cutoff, s.lead_time_days, s.min_order,
                s.payment_terms, s.payment_methods, s.rating_quality, s.rating_price, s.rating_punctuality, c.name as category,
                (select coalesce(sum((select coalesce(sum(it.qty * it.unit_price), 0) from purchase_items it where it.order_id = o.id) - o.discount + o.freight), 0)
                   from purchase_orders o where o.supplier_id = s.id and o.status not in ('rascunho','cancelado') and o.order_date >= $3) as comprado_90d
           from suppliers s left join categories c on c.id = s.category_id
          where s.company_id = $1 and ($2 = '%%' or lower(s.trade_name) like $2 or lower(coalesce(c.name,'')) like $2) order by s.trade_name limit 60`,
        [ctx.companyId, like(i?.texto), addDays(ctx.today, -90)],
      );
      const days = (a) => (a ?? []).map((d) => WEEKDAYS_LONG[d]).join(", ") || null;
      return {
        fornecedores: r.rows.map((s) => ({
          nome: s.trade_name,
          situacao: s.status,
          categoria: s.category,
          contato: [s.contact_name, s.whatsapp || s.phone].filter(Boolean).join(" · ") || null,
          dias_de_pedido: days(s.order_days),
          dias_de_entrega: days(s.delivery_days),
          horario_limite: s.order_cutoff,
          prazo_dias: s.lead_time_days,
          pedido_minimo: s.min_order,
          condicao: s.payment_terms,
          formas: s.payment_methods,
          notas: { qualidade: s.rating_quality, preco: s.rating_price, pontualidade: s.rating_punctuality },
          comprado_90_dias: round2(s.comprado_90d),
        })),
      };
    },
  },
  {
    name: "tarefas",
    module: "tarefas",
    description: "Tarefas da equipe que a pessoa pode ver (enviadas, recebidas; o administrador vê todas).",
    input_schema: { type: "object", properties: { situacao: { type: "string", enum: ["abertas", "concluidas", "todas"] }, pessoa: { type: "string" } } },
    async run(ctx, i) {
      const all = ctx.role === "proprietario";
      const r = await query(
        `select t.title, t.category, t.priority, t.status, t.due_date, a.name as para, c.name as de
           from tasks t left join users a on a.id = t.assigned_to left join users c on c.id = t.created_by
          where t.company_id = $1 and ($2 or t.assigned_to = $3 or t.created_by = $3)
            and ($4 = 'todas' or ($4 = 'abertas' and t.status in ('aberta','andamento')) or ($4 = 'concluidas' and t.status in ('concluida','cancelada')))
            and ($5 = '%%' or lower(coalesce(a.name,'')) like $5)
          order by t.due_date nulls last limit 100`,
        [ctx.companyId, all, ctx.userId, i?.situacao ?? "abertas", like(i?.pessoa)],
      );
      return {
        tarefas: r.rows.map((t) => ({ titulo: t.title, assunto: TASK_CATEGORIES[t.category], prioridade: t.priority, situacao: TASK_STATUS[t.status]?.label, prazo: t.due_date, para: t.para, de: t.de, atrasada: Boolean(t.due_date && t.due_date < ctx.today && ["aberta", "andamento"].includes(t.status)) })),
      };
    },
  },
];

export function assistantTools(role) {
  return TOOLS.filter((t) => can(role, t.module)).map(({ name, description, input_schema }) => ({ name, description, input_schema }));
}

export async function runTool(ctx, name, input) {
  const tool = TOOLS.find((t) => t.name === name);
  if (!tool) return { erro: "Ferramenta desconhecida." };
  if (!can(ctx.role, tool.module)) return { erro: `A função ${ROLE_LABELS[ctx.role]} não tem acesso a esta área.` };
  try {
    return await tool.run(ctx, input ?? {});
  } catch (error) {
    console.error("[assistant tool]", name, error);
    return { erro: "Não foi possível consultar estes dados agora." };
  }
}

export function systemPrompt(ctx, companyName) {
  const blocked = TOOLS.filter((t) => !can(ctx.role, t.module)).map((t) => t.name);
  return `Você é o assistente de gestão do ${companyName}, um bar e restaurante. Responda sempre em português do Brasil.
Hoje é ${WEEKDAYS_LONG[new Date(`${ctx.today}T12:00:00Z`).getUTCDay()].toLowerCase()}, ${ctx.today.split("-").reverse().join("/")}. Quem pergunta: ${ctx.user.name}, função ${ROLE_LABELS[ctx.role]}.

Como responder:
- Use as ferramentas para buscar os números reais antes de responder. Nunca invente valores, datas ou nomes.
- Seja direto: comece pela resposta, depois no máximo alguns pontos de apoio. Frases curtas.
- Valores em reais no formato R$ 1.234,56. Datas em dd/mm/aaaa. Não mostre datas no formato aaaa-mm-dd.
- Não use tabelas nem títulos com #. Use listas curtas com "-" quando ajudar, e **negrito** só para o número principal.
- Se a pergunta for ambígua quanto ao período, use o mês atual e diga qual período usou.
- Se faltar dado no sistema, diga o que falta e como registrar.
- Compras de mercadoria não aparecem como despesa na DRE: entram pelo CMV (estoque inicial + compras − estoque final).
${blocked.length ? `- Esta função não tem acesso a: ${blocked.join(", ")}. Se perguntarem sobre isso, explique que a função não permite.` : ""}`;
}
