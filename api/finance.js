// Financeiro: lançamentos (pagar/receber), parcelas, recorrências, baixas, contas, fluxo de caixa, calendário e lembretes.
//   GET  /api/finance?action=entries | entry | summary | cashflow | calendar | accounts | recurrences
//   POST /api/finance?action=entry-save | entry-update | entry-cancel | entry-schedule | settle | settlement-reverse |
//                            daily-revenue | recurrence-stop | account-save | reminder-save | reminder-done | reminder-delete
import { getContext } from "./_lib/auth.js";
import {
  addDays,
  addMonthsKeepingDay,
  can,
  entryStatus,
  isIsoDate,
  monthEnd,
  monthStart,
  PAYMENT_METHODS,
  RECURRENCE_FREQUENCIES,
  round2,
  splitAmount,
  weekdayOf,
  WEEKDAYS_LONG,
} from "../src/shared.js";
import { Fields, generateRecurrences, owned, ownedCategory, PAID_JOIN } from "./_lib/biz.js";
import { audit, one, query, tx } from "./_lib/db.js";
import { fileUrl, HttpError, json, notFoundAction, readJson, requireUuid, route } from "./_lib/http.js";

const ENTRY_SELECT = `
  select e.*, coalesce(pay.paid, 0) as paid, pay.last_paid_at, s.trade_name as supplier_name, c.name as category_name,
         a.name as account_name, o.number as purchase_number,
         exists (select 1 from marks mk where mk.company_id = e.company_id and mk.entity = 'entry' and mk.entity_id = e.id) as special,
         (select count(*)::int from comments k where k.company_id = e.company_id and k.entity = 'entry' and k.entity_id = e.id and k.deleted_at is null) as comment_count
    from financial_entries e ${PAID_JOIN}
    left join suppliers s on s.id = e.supplier_id
    left join categories c on c.id = e.category_id
    left join financial_accounts a on a.id = e.account_id
    left join purchase_orders o on o.id = e.purchase_id`;

const toClient = (e, today) => ({
  id: e.id,
  kind: e.kind,
  description: e.description,
  supplierId: e.supplier_id,
  supplierName: e.supplier_name,
  categoryId: e.category_id,
  categoryName: e.category_name,
  accountId: e.account_id,
  accountName: e.account_name,
  paymentMethod: e.payment_method,
  amount: e.amount,
  paid: e.paid,
  remaining: round2(e.amount - e.paid),
  competenceDate: e.competence_date,
  dueDate: e.due_date,
  scheduled: e.scheduled,
  documentNumber: e.document_number,
  notes: e.notes,
  installmentNumber: e.installment_number,
  installmentCount: e.installment_count,
  groupId: e.group_id,
  recurrenceId: e.recurrence_id,
  purchaseId: e.purchase_id,
  purchaseNumber: e.purchase_number,
  canceledAt: e.canceled_at,
  lastPaidAt: e.last_paid_at,
  special: Boolean(e.special),
  commentCount: e.comment_count ?? 0,
  status: entryStatus({ canceledAt: e.canceled_at, amount: e.amount, paid: e.paid, dueDate: e.due_date, scheduled: e.scheduled }, today),
});

async function checkRefs(db, ctx, kind, refs) {
  if (refs.supplierId) await owned(db, "suppliers", refs.supplierId, ctx.companyId, "Fornecedor");
  if (refs.categoryId) await ownedCategory(db, refs.categoryId, ctx.companyId, kind);
  if (refs.accountId) await owned(db, "financial_accounts", refs.accountId, ctx.companyId, "Conta");
}

function parseEntry(body, { creating }) {
  const f = new Fields(body);
  const d = {
    kind: f.oneOf("kind", ["despesa", "receita"], { required: true, label: "Tipo" }),
    description: f.text("description", { required: true, max: 160, min: 2, label: "a descrição" }),
    supplierId: f.id("supplierId", { label: "Fornecedor" }),
    categoryId: f.id("categoryId", { label: "Categoria" }),
    accountId: f.id("accountId", { label: "Conta" }),
    paymentMethod: f.oneOf("paymentMethod", Object.keys(PAYMENT_METHODS), { label: "Forma de pagamento" }),
    amount: f.number("amount", { required: true, positive: true, max: 999999999, label: "O valor" }),
    competenceDate: f.date("competenceDate", { label: "Competência" }),
    dueDate: f.date("dueDate", { required: true, label: "O vencimento" }),
    scheduled: f.bool("scheduled"),
    documentNumber: f.text("documentNumber", { max: 60 }),
    notes: f.text("notes", { max: 2000 }),
  };
  if (creating) {
    d.mode = f.oneOf("mode", ["unica", "parcelada", "recorrente"], { fallback: "unica" });
    if (d.mode === "parcelada") d.installments = f.int("installments", { required: true, min: 2, max: 120, label: "Número de parcelas" });
    if (d.mode === "recorrente") {
      d.frequency = f.oneOf("frequency", Object.keys(RECURRENCE_FREQUENCIES), { required: true, label: "Frequência" });
      if (d.frequency === "dias") d.intervalDays = f.int("intervalDays", { required: true, min: 1, max: 365, label: "Intervalo" });
      d.endDate = f.date("endDate", { label: "Término" });
      d.maxOccurrences = f.int("maxOccurrences", { min: 1, max: 500, label: "Repetições" });
      d.variableAmount = f.bool("variableAmount");
      if (d.endDate && d.dueDate && d.endDate < d.dueDate) f.fail("endDate", "Término antes do início");
    }
    d.paidNow = f.bool("paidNow");
    if (d.paidNow) d.paidAt = f.date("paidAt", { required: true, label: "Data do pagamento" });
    d.requestKey = typeof body.requestKey === "string" ? body.requestKey.slice(0, 64) : null;
  }
  if (!d.competenceDate) d.competenceDate = d.dueDate;
  f.check();
  return d;
}

async function insertEntry(db, ctx, d, extra = {}) {
  return db.one(
    `insert into financial_entries
       (company_id, kind, description, supplier_id, category_id, account_id, payment_method, amount, competence_date, due_date,
        scheduled, document_number, notes, group_id, installment_number, installment_count, request_key, created_by)
     values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18) returning id`,
    [
      ctx.companyId,
      d.kind,
      d.description,
      d.supplierId,
      d.categoryId,
      d.accountId,
      d.paymentMethod,
      extra.amount ?? d.amount,
      d.competenceDate,
      extra.dueDate ?? d.dueDate,
      d.scheduled,
      d.documentNumber,
      d.notes,
      extra.groupId ?? null,
      extra.installmentNumber ?? null,
      extra.installmentCount ?? null,
      extra.requestKey ?? null,
      ctx.userId,
    ],
  );
}

async function settleEntry(db, ctx, entryId, s) {
  const e = await db.one(
    `select e.*, coalesce(pay.paid, 0) as paid from financial_entries e ${PAID_JOIN} where e.id = $1 and e.company_id = $2 for update of e`,
    [entryId, ctx.companyId],
  );
  if (!e) throw new HttpError(404, "Lançamento não encontrado.");
  if (e.canceled_at) throw new HttpError(409, "Lançamento cancelado.");
  const remaining = round2(e.amount - e.paid);
  if (remaining <= 0) throw new HttpError(409, "Este lançamento já está quitado.");
  if (s.amount - remaining > 0.004) throw new HttpError(400, "Revise os campos destacados.", { fields: { amount: `Máximo em aberto: ${remaining.toFixed(2).replace(".", ",")}` } });
  if (s.accountId) await owned(db, "financial_accounts", s.accountId, ctx.companyId, "Conta");
  // Toda baixa cai numa conta, para o saldo e o fluxo de caixa baterem.
  let accountId = s.accountId ?? e.account_id;
  if (!accountId) {
    const acc = await db.one(
      "select id from financial_accounts where company_id = $1 and is_active order by (kind = 'caixa') desc, created_at limit 1",
      [ctx.companyId],
    );
    accountId = acc?.id ?? (await db.one("insert into financial_accounts (company_id, name, kind) values ($1,'Caixa','caixa') returning id", [ctx.companyId])).id;
  }
  const r = await db.one(
    `insert into settlements (company_id, entry_id, paid_at, amount, interest, fine, discount, account_id, payment_method, notes, request_key, created_by)
     values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12) returning id`,
    [
      ctx.companyId,
      entryId,
      s.paidAt,
      s.amount,
      s.interest ?? 0,
      s.fine ?? 0,
      s.discount ?? 0,
      accountId,
      s.paymentMethod ?? e.payment_method,
      s.notes ?? null,
      s.requestKey ?? null,
      ctx.userId,
    ],
  );
  await audit(db, ctx, "settle", "entry", entryId, { amount: s.amount, paidAt: s.paidAt });
  return r.id;
}

/** Saldo de cada conta até uma data (inclusive). */
async function accountBalances(ctx, until) {
  const r = await query(
    `select a.id, a.name, a.kind, a.is_active, a.opening_balance, a.opening_date,
            a.opening_balance + coalesce((
              select sum(case when e.kind = 'receita' then 1 else -1 end * (st.amount + st.interest + st.fine - st.discount))
                from settlements st join financial_entries e on e.id = st.entry_id
               where st.account_id = a.id and st.reversed_at is null and st.paid_at >= a.opening_date and st.paid_at <= $2), 0) as balance
       from financial_accounts a where a.company_id = $1 order by a.name`,
    [ctx.companyId, until],
  );
  return r.rows;
}

export const { GET, POST } = route({
  async GET(request, { url, action }) {
    const p = (k) => url.searchParams.get(k) || "";

    if (action === "entries") {
      const ctx = await getContext(request, "financeiro");
      const from = isIsoDate(p("de")) ? p("de") : monthStart(ctx.today);
      const to = isIsoDate(p("ate")) ? p("ate") : monthEnd(ctx.today);
      const dateCol = p("data") === "competencia" ? "e.competence_date" : "e.due_date";
      const status = p("status");
      const q = p("q").trim().toLowerCase().replace(/[%_]/g, "");
      const r = await query(
        `${ENTRY_SELECT}
          where e.company_id = $1
            and ($4 <> '' or ${dateCol} between $2 and $3
                 or ($9 and e.canceled_at is null and e.due_date < $2 and e.amount > coalesce(pay.paid, 0)))
            and ($4 = '' or lower(e.description) like '%' || $4 || '%' or lower(coalesce(s.trade_name,'')) like '%' || $4 || '%'
                 or coalesce(e.document_number,'') like '%' || $4 || '%')
            and ($5 = '' or e.kind = $5)
            and ($6 = '' or e.supplier_id::text = $6)
            and ($7 = '' or e.category_id::text = $7 or c.parent_id::text = $7)
            and ($8 = '' or e.account_id::text = $8)
          order by e.due_date, e.created_at limit 2000`,
        [ctx.companyId, from, to, q, p("tipo"), p("fornecedor"), p("categoria"), p("conta"), status === "abertos" || status === "atrasado"],
      );
      let rows = r.rows.map((e) => toClient(e, ctx.today));
      if (status === "abertos") rows = rows.filter((e) => !["pago", "cancelado"].includes(e.status));
      else if (status) rows = rows.filter((e) => e.status === status);
      else rows = rows.filter((e) => e.status !== "cancelado");
      const sum = (list, k) => round2(list.reduce((a, e) => a + e[k], 0));
      const open = rows.filter((e) => e.status !== "cancelado");
      return json({
        from,
        to,
        entries: rows,
        totals: {
          despesas: sum(open.filter((e) => e.kind === "despesa"), "amount"),
          receitas: sum(open.filter((e) => e.kind === "receita"), "amount"),
          aPagar: sum(open.filter((e) => e.kind === "despesa"), "remaining"),
          aReceber: sum(open.filter((e) => e.kind === "receita"), "remaining"),
          atrasado: sum(open.filter((e) => e.status === "atrasado"), "remaining"),
        },
      });
    }

    if (action === "entry") {
      const ctx = await getContext(request, "financeiro");
      const id = requireUuid(p("id"), "Lançamento");
      const e = await one(`${ENTRY_SELECT} where e.id = $1 and e.company_id = $2`, [id, ctx.companyId]);
      if (!e) throw new HttpError(404, "Lançamento não encontrado.");
      const [settlements, siblings, attachments, rule] = await Promise.all([
        query(
          `select st.*, a.name as account_name, u.name as user_name, ru.name as reversed_by_name from settlements st
             left join financial_accounts a on a.id = st.account_id left join users u on u.id = st.created_by
             left join users ru on ru.id = st.reversed_by
            where st.entry_id = $1 and st.company_id = $2 order by st.paid_at, st.created_at`,
          [id, ctx.companyId],
        ),
        e.group_id || e.purchase_id
          ? query(`${ENTRY_SELECT} where e.company_id = $1 and (e.group_id = $2 or e.purchase_id = $3) order by e.installment_number`, [
              ctx.companyId,
              e.group_id,
              e.purchase_id,
            ])
          : { rows: [] },
        query(
          "select id, name, file_id, created_at from attachments where company_id = $1 and entity = 'entry' and entity_id = $2 order by created_at desc",
          [ctx.companyId, id],
        ),
        e.recurrence_id ? one("select * from recurrence_rules where id = $1 and company_id = $2", [e.recurrence_id, ctx.companyId]) : null,
      ]);
      const history = await query(
        `select l.action, l.data, l.created_at, u.name from audit_logs l left join users u on u.id = l.user_id
          where l.company_id = $1 and l.entity = 'entry' and l.entity_id = $2 order by l.created_at desc limit 30`,
        [ctx.companyId, id],
      );
      return json({
        entry: toClient(e, ctx.today),
        settlements: settlements.rows,
        installments: siblings.rows.map((x) => toClient(x, ctx.today)),
        attachments: attachments.rows.map((a) => ({ ...a, url: fileUrl(a.file_id) })),
        recurrence: rule && {
          id: rule.id,
          frequency: rule.frequency,
          intervalDays: rule.interval_days,
          startDate: rule.start_date,
          endDate: rule.end_date,
          maxOccurrences: rule.max_occurrences,
          isActive: rule.is_active,
          variableAmount: rule.variable_amount,
        },
        history: history.rows,
      });
    }

    if (action === "summary") {
      const ctx = await getContext(request, "financeiro");
      const r = await one(
        `select
           coalesce(sum(e.amount - coalesce(pay.paid,0)) filter (where e.kind = 'despesa'), 0) as a_pagar,
           coalesce(sum(e.amount - coalesce(pay.paid,0)) filter (where e.kind = 'receita'), 0) as a_receber,
           coalesce(sum(e.amount - coalesce(pay.paid,0)) filter (where e.kind = 'despesa' and e.due_date < $2), 0) as atrasado,
           coalesce(sum(e.amount - coalesce(pay.paid,0)) filter (where e.kind = 'despesa' and e.due_date between $2 and $3), 0) as semana
         from financial_entries e ${PAID_JOIN}
        where e.company_id = $1 and e.canceled_at is null and e.amount - coalesce(pay.paid,0) > 0`,
        [ctx.companyId, ctx.today, addDays(ctx.today, 7)],
      );
      const balances = await accountBalances(ctx, ctx.today);
      return json({
        aPagar: r.a_pagar,
        aReceber: r.a_receber,
        atrasado: r.atrasado,
        semana: r.semana,
        saldo: round2(balances.filter((b) => b.is_active).reduce((a, b) => a + b.balance, 0)),
        accounts: balances,
      });
    }

    if (action === "accounts") {
      const ctx = await getContext(request, "financeiro");
      return json({ accounts: await accountBalances(ctx, ctx.today) });
    }

    if (action === "recurrences") {
      const ctx = await getContext(request, "financeiro");
      const r = await query(
        `select r.*, c.name as category_name, s.trade_name as supplier_name,
                (select min(e.due_date) from financial_entries e ${PAID_JOIN}
                  where e.recurrence_id = r.id and e.canceled_at is null and e.amount > coalesce(pay.paid,0)) as next_due,
                (select count(*) from financial_entries e where e.recurrence_id = r.id) as generated
           from recurrence_rules r left join categories c on c.id = r.category_id left join suppliers s on s.id = r.supplier_id
          where r.company_id = $1 order by r.is_active desc, r.description`,
        [ctx.companyId],
      );
      return json({ recurrences: r.rows });
    }

    if (action === "cashflow") {
      const ctx = await getContext(request, "financeiro");
      const from = isIsoDate(p("de")) ? p("de") : monthStart(ctx.today);
      const to = isIsoDate(p("ate")) && p("ate") >= from ? p("ate") : monthEnd(ctx.today);
      const account = p("conta");
      const accFilter = "and ($4 = '' or st.account_id::text = $4)";
      const accounts = await accountBalances(ctx, addDays(from, -1));
      const opening = round2(accounts.filter((a) => !account || a.id === account).reduce((s, a) => s + (a.opening_date < from ? a.balance : 0), 0));
      const startingLater = accounts.filter((a) => (!account || a.id === account) && a.opening_date >= from && a.opening_date <= to);
      const realized = await query(
        `select st.paid_at as date,
                sum(st.amount + st.interest + st.fine - st.discount) filter (where e.kind = 'receita') as inflow,
                sum(st.amount + st.interest + st.fine - st.discount) filter (where e.kind = 'despesa') as outflow
           from settlements st join financial_entries e on e.id = st.entry_id
          where st.company_id = $1 and st.reversed_at is null and st.paid_at between $2 and $3 ${accFilter}
          group by st.paid_at`,
        [ctx.companyId, from, to, account],
      );
      const projected = await query(
        `select greatest(e.due_date, $3::date) as date,
                sum(e.amount - coalesce(pay.paid,0)) filter (where e.kind = 'receita') as inflow,
                sum(e.amount - coalesce(pay.paid,0)) filter (where e.kind = 'despesa') as outflow
           from financial_entries e ${PAID_JOIN}
          where e.company_id = $1 and e.canceled_at is null and e.amount - coalesce(pay.paid,0) > 0
            and e.due_date <= $2 and ($4 = '' or e.account_id::text = $4)
          group by 1`,
        [ctx.companyId, to, ctx.today, account],
      );
      const rMap = new Map(realized.rows.map((r) => [r.date, r]));
      const pMap = new Map(projected.rows.map((r) => [r.date, r]));
      const days = [];
      let real = opening;
      let proj = null;
      for (let d = from; d <= to; d = addDays(d, 1)) {
        for (const a of startingLater) if (a.opening_date === d) real = round2(real + a.opening_balance);
        const r = rMap.get(d);
        const inflow = round2(r?.inflow ?? 0);
        const outflow = round2(r?.outflow ?? 0);
        if (d <= ctx.today) real = round2(real + inflow - outflow);
        const pr = d >= ctx.today ? pMap.get(d) : null;
        const pIn = round2(pr?.inflow ?? 0);
        const pOut = round2(pr?.outflow ?? 0);
        if (d >= ctx.today) proj = round2((proj ?? real) + pIn - pOut);
        days.push({ date: d, inflow, outflow, balance: d <= ctx.today ? real : null, projIn: pIn, projOut: pOut, projBalance: d >= ctx.today ? proj : null });
      }
      const sum = (k) => round2(days.reduce((a, x) => a + x[k], 0));
      return json({
        from,
        to,
        today: ctx.today,
        opening,
        days,
        totals: { inflow: sum("inflow"), outflow: sum("outflow"), projIn: sum("projIn"), projOut: sum("projOut") },
        closingRealized: days.filter((x) => x.balance !== null).at(-1)?.balance ?? opening,
        closingProjected: days.at(-1)?.projBalance ?? null,
        accounts: await accountBalances(ctx, ctx.today),
      });
    }

    if (action === "calendar") {
      const ctx = await getContext(request, "calendario");
      const from = isIsoDate(p("de")) ? p("de") : monthStart(ctx.today);
      const to = isIsoDate(p("ate")) && p("ate") >= from && p("ate") <= addDays(from, 62) ? p("ate") : monthEnd(from);
      const events = [];
      if (can(ctx.role, "financeiro")) {
        const r = await query(`${ENTRY_SELECT} where e.company_id = $1 and e.canceled_at is null and e.due_date between $2 and $3`, [ctx.companyId, from, to]);
        for (const e of r.rows) {
          const c = toClient(e, ctx.today);
          events.push({
            id: `e:${c.id}`,
            date: c.dueDate,
            type: c.kind === "despesa" ? "pagamento" : "recebimento",
            title: c.description,
            subtitle: c.supplierName,
            amount: c.status === "pago" ? c.amount : c.remaining,
            status: c.status,
            link: `/financeiro/${c.id}`,
          });
        }
      }
      if (can(ctx.role, "compras")) {
        const r = await query(
          `select o.id, o.number, o.expected_date, o.status, s.trade_name from purchase_orders o join suppliers s on s.id = o.supplier_id
            where o.company_id = $1 and o.status in ('pedido','parcial','recebido') and o.expected_date between $2 and $3`,
          [ctx.companyId, from, to],
        );
        for (const o of r.rows)
          events.push({
            id: `o:${o.id}`,
            date: o.expected_date,
            type: "entrega",
            title: `Entrega · pedido #${o.number}`,
            subtitle: o.trade_name,
            status: o.status === "recebido" ? "recebido" : o.expected_date < ctx.today ? "atrasado" : "entrega",
            link: `/compras/${o.id}`,
          });
      }
      if (can(ctx.role, "fornecedores") && p("fornecedores") === "1") {
        const r = await query(
          "select id, trade_name, order_days, delivery_days, order_cutoff from suppliers where company_id = $1 and status = 'ativo'",
          [ctx.companyId],
        );
        for (let d = from; d <= to; d = addDays(d, 1)) {
          const wd = weekdayOf(d);
          for (const s of r.rows) {
            if (s.order_days.includes(wd))
              events.push({ id: `so:${s.id}:${d}`, date: d, type: "pedido", title: `Dia de pedido · ${s.trade_name}`, time: s.order_cutoff ? `até ${s.order_cutoff}` : null, link: `/fornecedores/${s.id}` });
            if (s.delivery_days.includes(wd))
              events.push({ id: `sd:${s.id}:${d}`, date: d, type: "entrega_fixa", title: `Dia de entrega · ${s.trade_name}`, subtitle: WEEKDAYS_LONG[wd], link: `/fornecedores/${s.id}` });
          }
        }
      }
      if (can(ctx.role, "estoque")) {
        const r = await query(
          `select b.id, b.code, b.expires_on, p.name, p.id as product_id from stock_batches b join products p on p.id = b.product_id
            where b.company_id = $1 and b.expires_on between $2 and $3
              and (select coalesce(sum(m.qty),0) from stock_movements m where m.batch_id = b.id) > 0`,
          [ctx.companyId, from, to],
        );
        for (const b of r.rows)
          events.push({ id: `b:${b.id}`, date: b.expires_on, type: "validade", title: `Vence: ${b.name}`, subtitle: `Lote ${b.code}`, link: `/produtos/${b.product_id}` });
      }
      const rem = await query("select * from reminders where company_id = $1 and date between $2 and $3", [ctx.companyId, from, to]);
      for (const r of rem.rows)
        events.push({
          id: `r:${r.id}`,
          reminderId: r.id,
          date: r.date,
          time: r.time,
          type: r.kind,
          title: r.title,
          subtitle: r.notes,
          status: r.done_at ? "feito" : r.date < ctx.today ? "atrasado" : "lembrete",
          done: Boolean(r.done_at),
        });
      events.sort((a, b) => (a.date + (a.time ?? "")).localeCompare(b.date + (b.time ?? "")));
      return json({ from, to, today: ctx.today, events });
    }

    return notFoundAction();
  },

  async POST(request, { action }) {
    const body = await readJson(request);

    if (action === "entry-save") {
      const ctx = await getContext(request, "financeiro", "write");
      const d = parseEntry(body, { creating: true });
      if (d.requestKey) {
        const dup = await one("select id from financial_entries where company_id = $1 and request_key = $2 limit 1", [ctx.companyId, d.requestKey]);
        if (dup) return json({ ok: true, id: dup.id, message: "Lançamento já registrado." });
      }
      const ids = await tx(async (db) => {
        await checkRefs(db, ctx, d.kind, d);
        if (d.mode === "recorrente") {
          const rule = await db.one(
            `insert into recurrence_rules (company_id, kind, description, supplier_id, category_id, account_id, payment_method, amount,
               variable_amount, frequency, interval_days, start_date, end_date, max_occurrences, created_by)
             values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15) returning id`,
            [
              ctx.companyId,
              d.kind,
              d.description,
              d.supplierId,
              d.categoryId,
              d.accountId,
              d.paymentMethod,
              d.amount,
              d.variableAmount,
              d.frequency,
              d.intervalDays ?? null,
              d.dueDate,
              d.endDate,
              d.maxOccurrences,
              ctx.userId,
            ],
          );
          await generateRecurrences(db, ctx.companyId, addDays(ctx.today > d.dueDate ? ctx.today : d.dueDate, 60), rule.id);
          const first = await db.one("select id from financial_entries where recurrence_id = $1 order by recurrence_date limit 1", [rule.id]);
          await db.query("update financial_entries set request_key = $2, notes = $3, document_number = $4, scheduled = $5 where id = $1", [
            first.id,
            d.requestKey,
            d.notes,
            d.documentNumber,
            d.scheduled,
          ]);
          await audit(db, ctx, "create", "recurrence", rule.id, { description: d.description, frequency: d.frequency, amount: d.amount });
          if (d.paidNow) await settleEntry(db, ctx, first.id, { paidAt: d.paidAt, amount: d.amount });
          return [first.id];
        }
        if (d.mode === "parcelada") {
          const groupId = crypto.randomUUID();
          const parts = splitAmount(d.amount, d.installments);
          const anchor = Number(d.dueDate.slice(8, 10));
          const out = [];
          for (let i = 0; i < d.installments; i++) {
            const r = await insertEntry(
              db,
              ctx,
              { ...d, description: d.description },
              {
                amount: parts[i],
                dueDate: addMonthsKeepingDay(d.dueDate, i, anchor),
                groupId,
                installmentNumber: i + 1,
                installmentCount: d.installments,
                requestKey: i === 0 ? d.requestKey : null,
              },
            );
            out.push(r.id);
          }
          await audit(db, ctx, "create", "entry", out[0], { description: d.description, amount: d.amount, installments: d.installments });
          if (d.paidNow) await settleEntry(db, ctx, out[0], { paidAt: d.paidAt, amount: parts[0] });
          return out;
        }
        const r = await insertEntry(db, ctx, d, { requestKey: d.requestKey });
        await audit(db, ctx, "create", "entry", r.id, { description: d.description, amount: d.amount });
        if (d.paidNow) await settleEntry(db, ctx, r.id, { paidAt: d.paidAt, amount: d.amount, accountId: d.accountId });
        return [r.id];
      });
      const label = d.kind === "despesa" ? "Despesa" : "Receita";
      return json({
        ok: true,
        id: ids[0],
        message: d.mode === "parcelada" ? `${label} lançada em ${ids.length} parcelas.` : d.mode === "recorrente" ? `${label} recorrente criada.` : `${label} lançada.`,
      });
    }

    if (action === "entry-update") {
      const ctx = await getContext(request, "financeiro", "write");
      const id = requireUuid(body.id, "Lançamento");
      const d = parseEntry(body, { creating: false });
      const scope = body.scope === "future" ? "future" : "this";
      await tx(async (db) => {
        const e = await db.one(
          `select e.*, coalesce(pay.paid, 0) as paid from financial_entries e ${PAID_JOIN} where e.id = $1 and e.company_id = $2 for update of e`,
          [id, ctx.companyId],
        );
        if (!e) throw new HttpError(404, "Lançamento não encontrado.");
        if (e.canceled_at) throw new HttpError(409, "Lançamento cancelado não pode ser editado.");
        if (d.kind !== e.kind) throw new HttpError(400, "Não é possível trocar o tipo do lançamento.");
        if (d.amount + 0.004 < e.paid) throw new HttpError(400, "Revise os campos destacados.", { fields: { amount: "Menor do que o valor já pago" } });
        if (e.purchase_id && Math.abs(d.amount - e.amount) > 0.004) throw new HttpError(400, "Revise os campos destacados.", { fields: { amount: "Valor vem da compra: ajuste no pedido" } });
        await checkRefs(db, ctx, e.kind, d);
        await db.query(
          `update financial_entries set description = $3, supplier_id = $4, category_id = $5, account_id = $6, payment_method = $7,
             amount = $8, competence_date = $9, due_date = $10, scheduled = $11, document_number = $12, notes = $13,
             detached = case when recurrence_id is not null and $14 = 'this' then true else detached end, updated_at = now()
           where id = $1 and company_id = $2`,
          [id, ctx.companyId, d.description, d.supplierId, d.categoryId, d.accountId, d.paymentMethod, d.amount, d.competenceDate, d.dueDate, d.scheduled, d.documentNumber, d.notes, scope],
        );
        let affected = 0;
        if (scope === "future" && e.recurrence_id) {
          await db.query(
            `update recurrence_rules set description = $3, supplier_id = $4, category_id = $5, account_id = $6, payment_method = $7, amount = $8, updated_at = now()
              where id = $1 and company_id = $2`,
            [e.recurrence_id, ctx.companyId, d.description, d.supplierId, d.categoryId, d.accountId, d.paymentMethod, d.amount],
          );
          const r = await db.query(
            `update financial_entries f set description = $4, supplier_id = $5, category_id = $6, account_id = $7, payment_method = $8, amount = $9, updated_at = now()
              where f.company_id = $1 and f.recurrence_id = $2 and f.recurrence_date > $3 and not f.detached and f.canceled_at is null
                and not exists (select 1 from settlements st where st.entry_id = f.id and st.reversed_at is null)`,
            [ctx.companyId, e.recurrence_id, e.recurrence_date, d.description, d.supplierId, d.categoryId, d.accountId, d.paymentMethod, d.amount],
          );
          affected = r.rowCount;
        }
        await audit(db, ctx, "update", "entry", id, { amount: d.amount, dueDate: d.dueDate, scope, futureUpdated: affected });
      });
      return json({ ok: true, message: scope === "future" ? "Lançamento e próximas ocorrências atualizados." : "Lançamento atualizado." });
    }

    if (action === "entry-cancel") {
      const ctx = await getContext(request, "financeiro", "write");
      const id = requireUuid(body.id, "Lançamento");
      const scope = body.scope === "future" ? "future" : "this";
      const n = await tx(async (db) => {
        const e = await db.one(
          `select e.*, coalesce(pay.paid, 0) as paid from financial_entries e ${PAID_JOIN} where e.id = $1 and e.company_id = $2 for update of e`,
          [id, ctx.companyId],
        );
        if (!e) throw new HttpError(404, "Lançamento não encontrado.");
        if (e.canceled_at) throw new HttpError(409, "Já está cancelado.");
        if (e.paid > 0) throw new HttpError(409, "Há pagamentos registrados. Estorne as baixas antes de cancelar.");
        if (e.purchase_id) {
          const o = await db.one("select status from purchase_orders where id = $1", [e.purchase_id]);
          if (o && o.status !== "cancelado") throw new HttpError(409, "Esta conta vem de uma compra. Cancele pelo pedido de compra.");
        }
        let count = 0;
        if (scope === "future" && e.recurrence_id) {
          await db.query("update recurrence_rules set is_active = false, end_date = $3, updated_at = now() where id = $1 and company_id = $2", [
            e.recurrence_id,
            ctx.companyId,
            addDays(e.recurrence_date, -1),
          ]);
          const r = await db.query(
            `update financial_entries f set canceled_at = now(), canceled_by = $4
              where f.company_id = $1 and f.recurrence_id = $2 and f.recurrence_date >= $3 and f.canceled_at is null
                and not exists (select 1 from settlements st where st.entry_id = f.id and st.reversed_at is null)`,
            [ctx.companyId, e.recurrence_id, e.recurrence_date, ctx.userId],
          );
          count = r.rowCount;
        } else {
          await db.query("update financial_entries set canceled_at = now(), canceled_by = $3 where id = $1 and company_id = $2", [id, ctx.companyId, ctx.userId]);
          count = 1;
        }
        await audit(db, ctx, "cancel", "entry", id, { scope, count });
        return count;
      });
      return json({ ok: true, message: n > 1 ? `${n} lançamentos cancelados e recorrência encerrada.` : "Lançamento cancelado." });
    }

    if (action === "entry-schedule") {
      const ctx = await getContext(request, "financeiro", "write");
      const id = requireUuid(body.id, "Lançamento");
      await tx(async (db) => {
        await owned(db, "financial_entries", id, ctx.companyId, "Lançamento");
        await db.query("update financial_entries set scheduled = $3, updated_at = now() where id = $1 and company_id = $2", [id, ctx.companyId, body.scheduled === true]);
        await audit(db, ctx, body.scheduled ? "schedule" : "unschedule", "entry", id);
      });
      return json({ ok: true, message: body.scheduled ? "Marcado como agendado no banco." : "Agendamento removido." });
    }

    if (action === "settle") {
      const ctx = await getContext(request, "financeiro", "write");
      const f = new Fields(body);
      const entryId = f.id("entryId", { required: true, label: "Lançamento" });
      const s = {
        paidAt: f.date("paidAt", { required: true, label: "A data" }),
        amount: f.number("amount", { required: true, positive: true, label: "O valor" }),
        interest: f.number("interest", { min: 0, label: "Juros" }) ?? 0,
        fine: f.number("fine", { min: 0, label: "Multa" }) ?? 0,
        discount: f.number("discount", { min: 0, label: "Desconto" }) ?? 0,
        accountId: f.id("accountId", { label: "Conta" }),
        paymentMethod: f.oneOf("paymentMethod", Object.keys(PAYMENT_METHODS), { label: "Forma" }),
        notes: f.text("notes", { max: 500 }),
        requestKey: typeof body.requestKey === "string" ? body.requestKey.slice(0, 64) : null,
      };
      f.check();
      if (s.requestKey) {
        const dup = await one("select id from settlements where company_id = $1 and request_key = $2", [ctx.companyId, s.requestKey]);
        if (dup) return json({ ok: true, message: "Pagamento já registrado." });
      }
      await tx((db) => settleEntry(db, ctx, entryId, s));
      return json({ ok: true, message: "Baixa registrada." });
    }

    if (action === "settlement-reverse") {
      const ctx = await getContext(request, "financeiro", "write");
      const id = requireUuid(body.id, "Baixa");
      const reason = String(body.reason ?? "").trim().slice(0, 300);
      if (reason.length < 3) throw new HttpError(400, "Revise os campos destacados.", { fields: { reason: "Informe o motivo do estorno" } });
      await tx(async (db) => {
        const st = await owned(db, "settlements", id, ctx.companyId, "Baixa");
        if (st.reversed_at) throw new HttpError(409, "Esta baixa já foi estornada.");
        await db.query("update settlements set reversed_at = now(), reversed_by = $3, reverse_reason = $4 where id = $1 and company_id = $2", [
          id,
          ctx.companyId,
          ctx.userId,
          reason,
        ]);
        await audit(db, ctx, "reverse_settlement", "entry", st.entry_id, { settlementId: id, amount: st.amount, reason });
      });
      return json({ ok: true, message: "Baixa estornada." });
    }

    if (action === "daily-revenue") {
      const ctx = await getContext(request, "financeiro", "write");
      const f = new Fields(body);
      const date = f.date("date", { required: true, label: "A data" });
      const amount = f.number("amount", { required: true, positive: true, label: "O faturamento" });
      const categoryId = f.id("categoryId", { required: true, label: "A categoria" });
      const accountId = f.id("accountId", { label: "Conta" });
      const fees = f.number("fees", { min: 0, label: "Taxas" }) ?? 0;
      const feeCategoryId = fees > 0 ? f.id("feeCategoryId", { required: true, label: "A categoria das taxas" }) : null;
      const channel = f.text("channel", { max: 60 });
      const paymentMethod = f.oneOf("paymentMethod", Object.keys(PAYMENT_METHODS), { label: "Forma" });
      const received = body.received !== false;
      const dueDate = received ? date : f.date("dueDate", { required: true, label: "A data de recebimento" }) ?? date;
      f.check();
      const requestKey = typeof body.requestKey === "string" ? body.requestKey.slice(0, 64) : null;
      if (requestKey) {
        const dup = await one("select id from financial_entries where company_id = $1 and request_key = $2", [ctx.companyId, requestKey]);
        if (dup) return json({ ok: true, message: "Faturamento já registrado." });
      }
      await tx(async (db) => {
        await ownedCategory(db, categoryId, ctx.companyId, "receita");
        if (feeCategoryId) await ownedCategory(db, feeCategoryId, ctx.companyId, "despesa");
        if (accountId) await owned(db, "financial_accounts", accountId, ctx.companyId, "Conta");
        const label = `Faturamento ${date.slice(8, 10)}/${date.slice(5, 7)}${channel ? ` · ${channel}` : ""}`;
        const base = { supplierId: null, accountId, paymentMethod, competenceDate: date, scheduled: false, documentNumber: null, notes: null };
        const rec = await insertEntry(db, ctx, { ...base, kind: "receita", description: label, categoryId, amount, dueDate }, { requestKey });
        if (received) await settleEntry(db, ctx, rec.id, { paidAt: date, amount, accountId });
        if (fees > 0) {
          const fee = await insertEntry(db, ctx, { ...base, kind: "despesa", description: `Taxas · ${label}`, categoryId: feeCategoryId, amount: fees, dueDate });
          if (received) await settleEntry(db, ctx, fee.id, { paidAt: date, amount: fees, accountId });
        }
        await audit(db, ctx, "daily_revenue", "entry", rec.id, { date, amount, fees });
      });
      return json({ ok: true, message: "Faturamento registrado." });
    }

    if (action === "recurrence-stop") {
      const ctx = await getContext(request, "financeiro", "write");
      const id = requireUuid(body.id, "Recorrência");
      await tx(async (db) => {
        await owned(db, "recurrence_rules", id, ctx.companyId, "Recorrência");
        await db.query("update recurrence_rules set is_active = false, end_date = coalesce(end_date, $3), updated_at = now() where id = $1 and company_id = $2", [
          id,
          ctx.companyId,
          ctx.today,
        ]);
        await db.query(
          `update financial_entries f set canceled_at = now(), canceled_by = $4
            where f.company_id = $1 and f.recurrence_id = $2 and f.due_date > $3 and f.canceled_at is null
              and not exists (select 1 from settlements st where st.entry_id = f.id and st.reversed_at is null)`,
          [ctx.companyId, id, ctx.today, ctx.userId],
        );
        await audit(db, ctx, "stop", "recurrence", id);
      });
      return json({ ok: true, message: "Recorrência encerrada. Lançamentos futuros em aberto foram cancelados." });
    }

    if (action === "account-save") {
      const ctx = await getContext(request, "financeiro", "write");
      const f = new Fields(body);
      const name = f.text("name", { required: true, max: 60, min: 2, label: "o nome" });
      const kind = f.oneOf("kind", ["caixa", "banco", "cartao", "outro"], { fallback: "banco" });
      const openingBalance = f.number("openingBalance", { label: "Saldo inicial" }) ?? 0;
      const openingDate = f.date("openingDate", { label: "Data do saldo" }) ?? ctx.today;
      const isActive = body.isActive !== false;
      f.check();
      const id = body.id ? requireUuid(body.id, "Conta") : null;
      await tx(async (db) => {
        if (id) {
          await owned(db, "financial_accounts", id, ctx.companyId, "Conta");
          await db.query(
            "update financial_accounts set name = $3, kind = $4, opening_balance = $5, opening_date = $6, is_active = $7 where id = $1 and company_id = $2",
            [id, ctx.companyId, name, kind, openingBalance, openingDate, isActive],
          );
        } else {
          await db.query("insert into financial_accounts (company_id, name, kind, opening_balance, opening_date) values ($1,$2,$3,$4,$5)", [
            ctx.companyId,
            name,
            kind,
            openingBalance,
            openingDate,
          ]);
        }
        await audit(db, ctx, id ? "update" : "create", "account", id, { name, openingBalance });
      });
      return json({ ok: true, message: id ? "Conta atualizada." : "Conta criada." });
    }

    if (action === "reminder-save") {
      const ctx = await getContext(request, "calendario", "write");
      const f = new Fields(body);
      const title = f.text("title", { required: true, max: 120, min: 2, label: "o título" });
      const kind = f.oneOf("kind", ["lembrete", "contrato", "manutencao", "pedido", "outro"], { fallback: "lembrete" });
      const date = f.date("date", { required: true, label: "A data" });
      const time = f.text("time", { max: 5 });
      if (time && !/^\d{2}:\d{2}$/.test(time)) f.fail("time", "Use 14:30");
      const notes = f.text("notes", { max: 500 });
      f.check();
      const id = body.id ? requireUuid(body.id, "Lembrete") : null;
      await tx(async (db) => {
        if (id) {
          await owned(db, "reminders", id, ctx.companyId, "Lembrete");
          await db.query("update reminders set title = $3, kind = $4, date = $5, time = $6, notes = $7 where id = $1 and company_id = $2", [
            id,
            ctx.companyId,
            title,
            kind,
            date,
            time,
            notes,
          ]);
        } else {
          await db.query("insert into reminders (company_id, title, kind, date, time, notes, created_by) values ($1,$2,$3,$4,$5,$6,$7)", [
            ctx.companyId,
            title,
            kind,
            date,
            time,
            notes,
            ctx.userId,
          ]);
        }
      });
      return json({ ok: true, message: id ? "Lembrete atualizado." : "Lembrete criado." });
    }

    if (action === "reminder-done" || action === "reminder-delete") {
      const ctx = await getContext(request, "calendario", "write");
      const id = requireUuid(body.id, "Lembrete");
      await tx(async (db) => {
        await owned(db, "reminders", id, ctx.companyId, "Lembrete");
        if (action === "reminder-delete") await db.query("delete from reminders where id = $1 and company_id = $2", [id, ctx.companyId]);
        else await db.query("update reminders set done_at = case when $3 then now() else null end where id = $1 and company_id = $2", [id, ctx.companyId, body.done !== false]);
      });
      return json({ ok: true, message: action === "reminder-delete" ? "Lembrete excluído." : body.done !== false ? "Marcado como feito." : "Reaberto." });
    }

    return notFoundAction();
  },
});
