// DRE gerencial, dashboard e relatórios (sempre calculados das fontes: lançamentos, baixas e movimentações).
//   GET /api/reports?action=dashboard | dre | report&tipo=...
import { getContext } from "./_lib/auth.js";
import {
  addDays,
  can,
  computeDre,
  ENTRY_STATUS,
  entryStatus,
  isIsoDate,
  LOSS_TYPES,
  MONTHS,
  monthEnd,
  monthStart,
  MOVEMENT_TYPES,
  PURCHASE_STATUS,
  round2,
} from "../src/shared.js";
import { PAID_JOIN } from "./_lib/biz.js";
import { query } from "./_lib/db.js";
import { HttpError, json, notFoundAction, route } from "./_lib/http.js";

/** Valor do estoque numa data (soma dos custos das movimentações até o fim do dia). */
async function stockValueAt(ctx, date) {
  const r = await query(
    `select coalesce(sum(total_cost), 0) as v from stock_movements where company_id = $1 and (occurred_at at time zone $3)::date <= $2`,
    [ctx.companyId, date, ctx.timezone],
  );
  return round2(r.rows[0].v);
}

async function cmvData(ctx, from, to) {
  const ei = await stockValueAt(ctx, addDays(from, -1));
  const ef = await stockValueAt(ctx, to);
  const r = await query(
    `select type, coalesce(sum(total_cost), 0) as v, count(*) as n from stock_movements
      where company_id = $1 and (occurred_at at time zone $4)::date between $2 and $3 group by type`,
    [ctx.companyId, from, to, ctx.timezone],
  );
  const by = Object.fromEntries(r.rows.map((x) => [x.type, Number(x.v)]));
  const compras = round2(by.compra ?? 0);
  const devolucoes = round2(-(by.devolucao_fornecedor ?? 0));
  const comprasLiquidas = round2(compras - devolucoes);
  const cmv = round2(ei + comprasLiquidas - ef);
  const perdas = round2(-LOSS_TYPES.reduce((a, t) => a + (by[t] ?? 0), 0));
  const consumo = round2(-((by.venda ?? 0) + (by.consumo ?? 0)));
  const ajustes = round2(-((by.ajuste_entrada ?? 0) + (by.ajuste_saida ?? 0) + (by.devolucao_cliente ?? 0) + (by.estorno ?? 0)));
  const any = r.rows.length > 0 || ei !== 0 || ef !== 0;
  return { estoqueInicial: ei, compras, devolucoes, comprasLiquidas, estoqueFinal: ef, cmv, perdas, consumo, ajustes, hasData: any };
}

/** Totais por linha da DRE no período (competência). Compras de estoque ficam de fora: entram pelo CMV. */
export async function dreData(ctx, from, to) {
  const entries = await query(
    `select e.kind, coalesce(c.dre_line, pc.dre_line) as line, sum(e.amount) as total, count(*) as n
       from financial_entries e left join categories c on c.id = e.category_id left join categories pc on pc.id = c.parent_id
      where e.company_id = $1 and e.canceled_at is null and e.purchase_id is null and e.competence_date between $2 and $3
      group by 1, 2`,
    [ctx.companyId, from, to],
  );
  const t = {};
  let unclassified = { total: 0, count: 0 };
  for (const r of entries.rows) {
    const total = Number(r.total);
    if (!r.line) {
      unclassified = { total: round2(unclassified.total + (r.kind === "receita" ? total : -total)), count: unclassified.count + Number(r.n) };
      continue;
    }
    if (r.line === "resultado_financeiro") t.resultado_financeiro = round2((t.resultado_financeiro ?? 0) + (r.kind === "receita" ? total : -total));
    else if (r.line === "receita_bruta") t.receita_bruta = round2((t.receita_bruta ?? 0) + (r.kind === "receita" ? total : -total));
    else t[r.line] = round2((t[r.line] ?? 0) + (r.kind === "despesa" ? total : -total));
  }
  // Juros, multas e descontos das baixas entram no resultado financeiro, na data do pagamento.
  const fin = await query(
    `select e.kind, coalesce(sum(st.interest + st.fine), 0) as charges, coalesce(sum(st.discount), 0) as discounts
       from settlements st join financial_entries e on e.id = st.entry_id
      where st.company_id = $1 and st.reversed_at is null and st.paid_at between $2 and $3 group by e.kind`,
    [ctx.companyId, from, to],
  );
  for (const r of fin.rows) {
    const sign = r.kind === "despesa" ? 1 : -1;
    t.resultado_financeiro = round2((t.resultado_financeiro ?? 0) - sign * Number(r.charges) + sign * Number(r.discounts));
  }
  const cmv = await cmvData(ctx, from, to);
  t.cmv = cmv.cmv;
  const dre = computeDre(t);
  return { ...dre, totals: t, cmvDetail: cmv, unclassified };
}

function periodOf(url, today) {
  const de = url.searchParams.get("de");
  const ate = url.searchParams.get("ate");
  const from = isIsoDate(de) ? de : monthStart(today);
  const to = isIsoDate(ate) && ate >= from ? ate : monthEnd(from);
  if (addDays(from, 732) < to) throw new HttpError(400, "Período máximo de 2 anos.");
  return { from, to };
}

const monthLabel = (iso) => `${MONTHS[Number(iso.slice(5, 7)) - 1].slice(0, 3)}/${iso.slice(2, 4)}`;

function lastMonths(today, n) {
  const out = [];
  let start = monthStart(today);
  for (let i = 0; i < n; i++) {
    out.unshift({ from: start, to: monthEnd(start), label: monthLabel(start) });
    start = monthStart(addDays(start, -1));
  }
  return out;
}

const col = (key, label, type = "text") => ({ key, label, type });

async function report(ctx, tipo, url) {
  const { from, to } = periodOf(url, ctx.today);
  const p = (k) => url.searchParams.get(k) || "";
  const stockOnly = ["posicao-estoque", "movimentacao-estoque", "perdas", "vencimentos", "estoque-minimo"].includes(tipo);
  if (stockOnly && !can(ctx.role, "estoque")) throw new HttpError(403, "Sem acesso ao estoque.");
  if (!stockOnly && !can(ctx.role, "relatorios")) throw new HttpError(403, "Sem acesso a relatórios financeiros.");

  if (tipo === "contas-pagar" || tipo === "contas-receber") {
    const kind = tipo === "contas-pagar" ? "despesa" : "receita";
    const r = await query(
      `select e.*, coalesce(pay.paid,0) as paid, s.trade_name as supplier, c.name as category from financial_entries e ${PAID_JOIN}
         left join suppliers s on s.id = e.supplier_id left join categories c on c.id = e.category_id
        where e.company_id = $1 and e.kind = $2 and e.canceled_at is null
          and (e.due_date between $3 and $4 or ($5 = 'abertos' and e.due_date < $3 and e.amount > coalesce(pay.paid,0)))
          and ($6 = '' or e.supplier_id::text = $6) and ($7 = '' or e.category_id::text = $7)
        order by e.due_date`,
      [ctx.companyId, kind, from, to, p("situacao") || "abertos", p("fornecedor"), p("categoria")],
    );
    let rows = r.rows.map((e) => {
      const status = entryStatus({ amount: e.amount, paid: e.paid, dueDate: e.due_date, scheduled: e.scheduled }, ctx.today);
      return {
        due: e.due_date,
        description: e.description + (e.installment_count ? ` (${e.installment_number}/${e.installment_count})` : ""),
        supplier: e.supplier ?? "",
        category: e.category ?? (e.purchase_id ? "Compra de mercadoria" : ""),
        amount: e.amount,
        paid: e.paid,
        remaining: round2(e.amount - e.paid),
        status: ENTRY_STATUS[status].label,
        _status: status,
        _link: `/financeiro/${e.id}`,
      };
    });
    if ((p("situacao") || "abertos") === "abertos") rows = rows.filter((x) => x._status !== "pago");
    return {
      title: kind === "despesa" ? "Contas a pagar" : "Contas a receber",
      columns: [col("due", "Vencimento", "date"), col("description", "Descrição"), col("supplier", "Fornecedor"), col("category", "Categoria"), col("amount", "Valor", "money"), col("paid", "Pago", "money"), col("remaining", "Em aberto", "money"), col("status", "Situação")],
      rows,
      totals: { amount: round2(rows.reduce((a, x) => a + x.amount, 0)), paid: round2(rows.reduce((a, x) => a + x.paid, 0)), remaining: round2(rows.reduce((a, x) => a + x.remaining, 0)) },
    };
  }

  if (tipo === "despesas-categoria") {
    const r = await query(
      `select coalesce(pc.name || ' › ' || c.name, c.name, case when e.purchase_id is not null then 'Compras de mercadoria (vira estoque)' else 'Sem categoria' end) as category,
              coalesce(c.dre_line, pc.dre_line) as line, count(*) as n, sum(e.amount) as total
         from financial_entries e left join categories c on c.id = e.category_id left join categories pc on pc.id = c.parent_id
        where e.company_id = $1 and e.kind = 'despesa' and e.canceled_at is null and e.competence_date between $2 and $3
        group by 1, 2 order by total desc`,
      [ctx.companyId, from, to],
    );
    const sum = round2(r.rows.reduce((a, x) => a + Number(x.total), 0));
    return {
      title: "Despesas por categoria",
      columns: [col("category", "Categoria"), col("n", "Lançamentos", "number"), col("total", "Total", "money"), col("share", "% do total", "percent")],
      rows: r.rows.map((x) => ({ category: x.category, n: Number(x.n), total: Number(x.total), share: sum ? Number(x.total) / sum : null })),
      totals: { total: sum },
      note: "Por competência. Compras de mercadoria aparecem à parte: na DRE elas entram pelo CMV, não como despesa.",
    };
  }

  if (tipo === "compras-fornecedor") {
    const r = await query(
      `select s.trade_name as supplier, count(*) as n,
              sum((select coalesce(sum(i.qty * i.unit_price), 0) from purchase_items i where i.order_id = o.id) - o.discount + o.freight) as total,
              max(o.order_date) as last
         from purchase_orders o join suppliers s on s.id = o.supplier_id
        where o.company_id = $1 and o.status <> 'cancelado' and o.status <> 'rascunho' and o.order_date between $2 and $3
          and ($4 = '' or o.supplier_id::text = $4)
        group by s.id, s.trade_name order by total desc`,
      [ctx.companyId, from, to, p("fornecedor")],
    );
    const sum = round2(r.rows.reduce((a, x) => a + Number(x.total), 0));
    return {
      title: "Compras por fornecedor",
      columns: [col("supplier", "Fornecedor"), col("n", "Pedidos", "number"), col("total", "Total comprado", "money"), col("share", "% do total", "percent"), col("last", "Última compra", "date")],
      rows: r.rows.map((x) => ({ ...x, n: Number(x.n), total: Number(x.total), share: sum ? Number(x.total) / sum : null })),
      totals: { total: sum },
    };
  }

  if (tipo === "precos") {
    const r = await query(
      `select o.order_date as date, p.name as product, s.trade_name as supplier, i.qty, i.unit_label, i.unit_price, p.unit,
              round(i.unit_price / i.factor, 4) as base_price, o.number
         from purchase_items i join purchase_orders o on o.id = i.order_id join products p on p.id = i.product_id join suppliers s on s.id = o.supplier_id
        where o.company_id = $1 and o.status <> 'cancelado' and o.order_date between $2 and $3
          and ($4 = '' or i.product_id::text = $4) and ($5 = '' or o.supplier_id::text = $5)
        order by p.name, o.order_date`,
      [ctx.companyId, from, to, p("produto"), p("fornecedor")],
    );
    return {
      title: "Histórico de preços",
      columns: [col("date", "Data", "date"), col("product", "Produto"), col("supplier", "Fornecedor"), col("pack", "Embalagem"), col("unit_price", "Preço pago", "money"), col("base", "Preço por unidade base", "money4"), col("number", "Pedido")],
      rows: r.rows.map((x) => ({ ...x, pack: x.unit_label || x.unit, base: x.base_price, number: `#${x.number}` })),
    };
  }

  if (tipo === "posicao-estoque" || tipo === "estoque-minimo") {
    const r = await query(
      `select p.name, p.unit, p.min_qty, p.ideal_qty, p.avg_cost, c.name as category, coalesce(sum(m.qty), 0) as qty
         from products p left join stock_movements m on m.product_id = p.id and ($2 = '' or m.location_id::text = $2)
         left join categories c on c.id = p.category_id
        where p.company_id = $1 and p.status = 'ativo' group by p.id, c.name order by lower(p.name)`,
      [ctx.companyId, p("local")],
    );
    let rows = r.rows.map((x) => ({
      product: x.name,
      category: x.category ?? "",
      unit: x.unit,
      qty: Number(x.qty),
      min: x.min_qty,
      ideal: x.ideal_qty,
      avg: x.avg_cost,
      value: round2(x.qty * x.avg_cost),
      suggest: x.min_qty !== null && x.qty < x.min_qty ? round2((x.ideal_qty ?? x.min_qty) - x.qty) : null,
    }));
    if (tipo === "estoque-minimo") {
      rows = rows.filter((x) => x.min !== null && x.qty < x.min);
      return {
        title: "Estoque abaixo do mínimo",
        columns: [col("product", "Produto"), col("unit", "Unidade"), col("qty", "Saldo", "number"), col("min", "Mínimo", "number"), col("ideal", "Ideal", "number"), col("suggest", "Sugestão de compra", "number")],
        rows,
      };
    }
    return {
      title: "Posição de estoque",
      columns: [col("product", "Produto"), col("category", "Categoria"), col("unit", "Unidade"), col("qty", "Saldo", "number"), col("avg", "Custo médio", "money4"), col("value", "Valor", "money"), col("min", "Mínimo", "number")],
      rows,
      totals: { value: round2(rows.reduce((a, x) => a + Math.max(x.value, 0), 0)) },
      note: "Saldo atual calculado pelas movimentações. Valor pelo custo médio ponderado.",
    };
  }

  if (tipo === "movimentacao-estoque" || tipo === "perdas") {
    const types = tipo === "perdas" ? LOSS_TYPES : null;
    const r = await query(
      `select m.occurred_at, m.type, m.qty, m.unit_cost, m.total_cost, m.reason, p.name as product, p.unit, l.name as location, u.name as user_name
         from stock_movements m join products p on p.id = m.product_id join stock_locations l on l.id = m.location_id left join users u on u.id = m.created_by
        where m.company_id = $1 and (m.occurred_at at time zone $4)::date between $2 and $3
          and ($5::text[] is null or m.type = any($5)) and ($6 = '' or m.product_id::text = $6) and ($7 = '' or m.type = $7)
        order by m.occurred_at`,
      [ctx.companyId, from, to, ctx.timezone, types, p("produto"), p("tipoMov")],
    );
    const rows = r.rows.map((x) => ({
      date: x.occurred_at,
      type: MOVEMENT_TYPES[x.type]?.label ?? x.type,
      product: x.product,
      qty: Number(x.qty),
      unit: x.unit,
      location: x.location,
      cost: Math.abs(Number(x.total_cost)),
      reason: x.reason ?? "",
      user: x.user_name ?? "",
    }));
    return {
      title: tipo === "perdas" ? "Perdas e desperdícios" : "Movimentação de estoque",
      columns: [col("date", "Data", "datetime"), col("type", "Tipo"), col("product", "Produto"), col("qty", "Quantidade", "number"), col("unit", "Un."), col("location", "Local"), col("cost", "Custo", "money"), col("reason", "Motivo"), col("user", "Responsável")],
      rows,
      totals: tipo === "perdas" ? { cost: round2(rows.reduce((a, x) => a + x.cost, 0)) } : undefined,
    };
  }

  if (tipo === "vencimentos") {
    const days = Math.min(Math.max(Number(p("dias")) || 30, 1), 365);
    const r = await query(
      `select b.code, b.expires_on, p.name as product, p.unit, p.avg_cost, coalesce(sum(m.qty), 0) as qty
         from stock_batches b join products p on p.id = b.product_id left join stock_movements m on m.batch_id = b.id
        where b.company_id = $1 and b.expires_on <= $2 group by b.id, p.id having coalesce(sum(m.qty), 0) > 0 order by b.expires_on`,
      [ctx.companyId, addDays(ctx.today, days)],
    );
    return {
      title: `Produtos a vencer (${days} dias)`,
      columns: [col("expires", "Validade", "date"), col("product", "Produto"), col("batch", "Lote"), col("qty", "Saldo", "number"), col("unit", "Un."), col("value", "Valor", "money"), col("situation", "Situação")],
      rows: r.rows.map((x) => ({
        expires: x.expires_on,
        product: x.product,
        batch: x.code,
        qty: Number(x.qty),
        unit: x.unit,
        value: round2(x.qty * x.avg_cost),
        situation: x.expires_on < ctx.today ? "Vencido" : x.expires_on === ctx.today ? "Vence hoje" : "A vencer",
      })),
    };
  }

  if (tipo === "fluxo-caixa") {
    const r = await query(
      `select st.paid_at as date, e.kind, e.description, s.trade_name as supplier, a.name as account,
              st.amount + st.interest + st.fine - st.discount as value
         from settlements st join financial_entries e on e.id = st.entry_id left join suppliers s on s.id = e.supplier_id
         left join financial_accounts a on a.id = st.account_id
        where st.company_id = $1 and st.reversed_at is null and st.paid_at between $2 and $3 order by st.paid_at, st.created_at`,
      [ctx.companyId, from, to],
    );
    const rows = r.rows.map((x) => ({
      date: x.date,
      description: x.description,
      supplier: x.supplier ?? "",
      account: x.account ?? "",
      inflow: x.kind === "receita" ? Number(x.value) : null,
      outflow: x.kind === "despesa" ? Number(x.value) : null,
    }));
    const inflow = round2(rows.reduce((a, x) => a + (x.inflow ?? 0), 0));
    const outflow = round2(rows.reduce((a, x) => a + (x.outflow ?? 0), 0));
    return {
      title: "Fluxo de caixa realizado",
      columns: [col("date", "Data", "date"), col("description", "Descrição"), col("supplier", "Fornecedor"), col("account", "Conta"), col("inflow", "Entrada", "money"), col("outflow", "Saída", "money")],
      rows,
      totals: { inflow, outflow, net: round2(inflow - outflow) },
      note: "Regime de caixa: pela data do pagamento ou recebimento. Para o projetado, veja Financeiro → Fluxo de caixa.",
    };
  }

  throw new HttpError(404, "Relatório não encontrado.");
}

export const { GET } = route({
  async GET(request, { url, action }) {
    if (action === "dre") {
      const ctx = await getContext(request, "relatorios");
      const { from, to } = periodOf(url, ctx.today);
      const current = await dreData(ctx, from, to);
      let previous = null;
      if (url.searchParams.get("comparar") === "1") {
        const days = (Date.parse(to) - Date.parse(from)) / 86_400_000;
        const pTo = addDays(from, -1);
        const pFrom = addDays(pTo, -days);
        previous = { from: pFrom, to: pTo, ...(await dreData(ctx, pFrom, pTo)) };
      }
      return json({ from, to, ...current, previous });
    }

    if (action === "dre-detail") {
      const ctx = await getContext(request, "relatorios");
      const { from, to } = periodOf(url, ctx.today);
      const line = url.searchParams.get("linha") || "";
      const r = await query(
        `select e.id, e.kind, e.description, e.amount, e.competence_date, s.trade_name as supplier, c.name as category
           from financial_entries e left join categories c on c.id = e.category_id left join categories pc on pc.id = c.parent_id
           left join suppliers s on s.id = e.supplier_id
          where e.company_id = $1 and e.canceled_at is null and e.purchase_id is null and e.competence_date between $2 and $3
            and (case when $4 = 'sem' then coalesce(c.dre_line, pc.dre_line) is null else coalesce(c.dre_line, pc.dre_line) = $4 end)
          order by e.competence_date`,
        [ctx.companyId, from, to, line],
      );
      return json({ entries: r.rows });
    }

    if (action === "dashboard") {
      const ctx = await getContext(request);
      const { from, to } = periodOf(url, ctx.today);
      const out = { from, to, today: ctx.today };
      if (can(ctx.role, "painel_financeiro")) {
        // No período em andamento o resultado vai só até hoje: custos com competência futura ainda não aconteceram.
        const resultTo = from <= ctx.today && to > ctx.today ? ctx.today : to;
        const dre = await dreData(ctx, from, resultTo);
        const totals = dre.totals;
        const despesas = round2(dre.receitaBruta - dre.resultadoLiquido);
        const open = await query(
          `select
             coalesce(sum(e.amount - coalesce(pay.paid,0)) filter (where e.kind = 'despesa'), 0) as a_pagar,
             coalesce(sum(e.amount - coalesce(pay.paid,0)) filter (where e.kind = 'receita'), 0) as a_receber,
             coalesce(sum(e.amount - coalesce(pay.paid,0)) filter (where e.kind = 'despesa' and e.due_date < $2), 0) as atrasado
           from financial_entries e ${PAID_JOIN}
          where e.company_id = $1 and e.canceled_at is null and e.amount - coalesce(pay.paid,0) > 0`,
          [ctx.companyId, ctx.today],
        );
        const saldo = await query(
          `select coalesce(sum(a.opening_balance), 0) + coalesce((
              select sum(case when e.kind = 'receita' then 1 else -1 end * (st.amount + st.interest + st.fine - st.discount))
                from settlements st join financial_entries e on e.id = st.entry_id join financial_accounts fa on fa.id = st.account_id
               where st.company_id = $1 and st.reversed_at is null and st.paid_at <= $2 and st.paid_at >= fa.opening_date and fa.is_active), 0) as saldo
             from financial_accounts a where a.company_id = $1 and a.is_active`,
          [ctx.companyId, ctx.today],
        );
        const months = lastMonths(to, 6);
        const series = [];
        for (const m of months) {
          const d = await dreData(ctx, m.from, m.to);
          series.push({ label: m.label, receita: d.receitaLiquida, despesas: round2(d.receitaLiquida - d.resultadoLiquido), resultado: d.resultadoLiquido });
        }
        const upcoming = await query(
          `select e.id, e.kind, e.description, e.due_date, e.amount - coalesce(pay.paid,0) as remaining, s.trade_name as supplier
             from financial_entries e ${PAID_JOIN} left join suppliers s on s.id = e.supplier_id
            where e.company_id = $1 and e.canceled_at is null and e.amount - coalesce(pay.paid,0) > 0 and e.due_date <= $2
            order by e.due_date limit 8`,
          [ctx.companyId, addDays(ctx.today, 7)],
        );
        out.finance = {
          resultTo,
          receitaBruta: dre.receitaBruta,
          receitaLiquida: dre.receitaLiquida,
          despesas,
          resultado: dre.resultadoLiquido,
          margem: dre.indicators.margemLiquida,
          cmv: totals.cmv ?? 0,
          custosFixos: dre.custosFixos,
          custosVariaveis: round2((totals.cmv ?? 0) + (totals.despesas_variaveis ?? 0) + (totals.deducoes ?? 0)),
          pontoEquilibrio: dre.indicators.pontoEquilibrio,
          aPagar: open.rows[0].a_pagar,
          aReceber: open.rows[0].a_receber,
          atrasado: open.rows[0].atrasado,
          saldo: round2(saldo.rows[0].saldo),
          unclassified: dre.unclassified,
          series,
          upcoming: upcoming.rows.map((u) => ({ ...u, late: u.due_date < ctx.today })),
        };
      }
      // Contas do período por situação (pelo vencimento).
      if (can(ctx.role, "financeiro")) {
        const r = await query(
          `select e.amount, e.due_date, e.scheduled, e.kind, coalesce(pay.paid,0) as paid from financial_entries e ${PAID_JOIN}
            where e.company_id = $1 and e.canceled_at is null and e.kind = 'despesa' and e.due_date between $2 and $3`,
          [ctx.companyId, from, to],
        );
        const by = {};
        for (const e of r.rows) {
          const st = entryStatus({ amount: e.amount, paid: e.paid, dueDate: e.due_date, scheduled: e.scheduled }, ctx.today);
          by[st] ??= { count: 0, amount: 0 };
          by[st].count += 1;
          by[st].amount = round2(by[st].amount + (st === "pago" ? e.amount : e.amount - e.paid));
        }
        out.byStatus = by;
      }

      // Agenda de hoje e amanhã: contas, entregas, lembretes e validades.
      const tomorrow = addDays(ctx.today, 1);
      const agenda = [];
      if (can(ctx.role, "financeiro")) {
        const r = await query(
          `select e.id, e.kind, e.description, e.due_date, e.amount - coalesce(pay.paid,0) as remaining, s.trade_name as supplier
             from financial_entries e ${PAID_JOIN} left join suppliers s on s.id = e.supplier_id
            where e.company_id = $1 and e.canceled_at is null and e.amount - coalesce(pay.paid,0) > 0 and e.due_date <= $2
            order by e.due_date, e.amount desc limit 40`,
          [ctx.companyId, tomorrow],
        );
        for (const e of r.rows)
          agenda.push({
            id: `e:${e.id}`,
            day: e.due_date === tomorrow ? "amanha" : "hoje",
            type: e.kind === "despesa" ? "pagar" : "receber",
            title: e.description,
            subtitle: `${e.kind === "despesa" ? "Pagar" : "Receber"} ${round2(e.remaining).toLocaleString("pt-BR", { style: "currency", currency: "BRL" })}${e.supplier ? ` · ${e.supplier}` : ""}`,
            late: e.due_date < ctx.today,
            link: `/financeiro/${e.id}`,
          });
      }
      if (can(ctx.role, "compras")) {
        const r = await query(
          `select o.id, o.number, o.expected_date, s.trade_name from purchase_orders o join suppliers s on s.id = o.supplier_id
            where o.company_id = $1 and o.status in ('pedido','parcial') and o.expected_date <= $2`,
          [ctx.companyId, tomorrow],
        );
        for (const o of r.rows)
          agenda.push({
            id: `o:${o.id}`,
            day: o.expected_date === tomorrow ? "amanha" : "hoje",
            type: "entrega",
            title: `Entrega · ${o.trade_name}`,
            subtitle: `Pedido #${o.number}${o.expected_date < ctx.today ? " · atrasada" : ""}`,
            late: o.expected_date < ctx.today,
            link: `/compras/${o.id}`,
          });
      }
      if (can(ctx.role, "calendario")) {
        const r = await query("select id, title, date, time, notes from reminders where company_id = $1 and done_at is null and date <= $2 and date >= $3", [
          ctx.companyId,
          tomorrow,
          addDays(ctx.today, -7),
        ]);
        for (const x of r.rows)
          agenda.push({
            id: `r:${x.id}`,
            day: x.date === tomorrow ? "amanha" : "hoje",
            type: "lembrete",
            title: x.title,
            subtitle: [x.time, x.notes].filter(Boolean).join(" · ") || "Lembrete",
            late: x.date < ctx.today,
            link: `/calendario?data=${x.date}`,
          });
      }
      out.agenda = agenda;

      if (can(ctx.role, "estoque")) {
        const value = await stockValueAt(ctx, ctx.today);
        const low = await query(
          `select p.id, p.name, p.unit, p.min_qty, coalesce(sum(m.qty), 0) as qty from products p left join stock_movements m on m.product_id = p.id
            where p.company_id = $1 and p.status = 'ativo' and p.min_qty is not null group by p.id having coalesce(sum(m.qty), 0) < p.min_qty
            order by coalesce(sum(m.qty), 0) / nullif(p.min_qty, 0) limit 8`,
          [ctx.companyId],
        );
        const expiring = await query(
          `select b.id, b.code, b.expires_on, p.id as product_id, p.name, p.unit, sum(m.qty) as qty from stock_batches b
             join products p on p.id = b.product_id join stock_movements m on m.batch_id = b.id
            where b.company_id = $1 and b.expires_on <= $2 group by b.id, p.id having sum(m.qty) > 0 order by b.expires_on limit 8`,
          [ctx.companyId, addDays(ctx.today, 15)],
        );
        const counts = await query(
          `select count(*) filter (where q <= 0) as out, count(*) as total from (
             select coalesce(sum(m.qty), 0) as q from products p left join stock_movements m on m.product_id = p.id
              where p.company_id = $1 and p.status = 'ativo' group by p.id) x`,
          [ctx.companyId],
        );
        out.stock = { value, low: low.rows, expiring: expiring.rows, products: Number(counts.rows[0].total), out: Number(counts.rows[0].out) };
      }
      if (can(ctx.role, "compras")) {
        const r = await query(
          `select o.id, o.number, o.expected_date, o.status, s.trade_name as supplier from purchase_orders o join suppliers s on s.id = o.supplier_id
            where o.company_id = $1 and o.status in ('pedido','parcial') and o.expected_date <= $2 order by o.expected_date limit 8`,
          [ctx.companyId, addDays(ctx.today, 7)],
        );
        out.deliveries = r.rows.map((o) => ({ ...o, statusLabel: PURCHASE_STATUS[o.status].label, late: o.expected_date < ctx.today }));
      }
      return json(out);
    }

    if (action === "report") {
      const ctx = await getContext(request);
      const { from, to } = periodOf(url, ctx.today);
      return json({ from, to, today: ctx.today, ...(await report(ctx, url.searchParams.get("tipo") || "", url)) });
    }

    return notFoundAction();
  },
});
