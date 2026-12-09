// Regras de negócio do servidor: validação, estoque, recorrências e alertas.
import {
  addDays,
  can,
  DEFAULT_CATEGORIES,
  formatDate,
  formatMoney,
  formatNumber,
  isIsoDate,
  MOVEMENT_TYPES,
  nextAverageCost,
  parseDecimal,
  recurrenceDates,
  round2,
  round4,
} from "../../src/shared.js";
import { HttpError, isUuid } from "./http.js";
import { tx } from "./db.js";

/* ---------- Validação de entrada ---------- */

export class Fields {
  constructor(body) {
    this.body = body ?? {};
    this.errors = {};
  }
  fail(key, message) {
    if (!this.errors[key]) this.errors[key] = message;
    return null;
  }
  text(key, { required = false, max = 200, min = 0, label = "Campo" } = {}) {
    const v = String(this.body[key] ?? "").trim();
    if (!v) return required ? this.fail(key, `Informe ${label.toLowerCase()}`) : null;
    if (v.length < min) return this.fail(key, `${label}: mínimo de ${min} caracteres`);
    return v.slice(0, max);
  }
  number(key, { required = false, min = null, max = null, positive = false, label = "Valor" } = {}) {
    const raw = this.body[key];
    const n = parseDecimal(raw);
    if (n === null) return required ? this.fail(key, `Informe ${label.toLowerCase()}`) : null;
    if (positive && n <= 0) return this.fail(key, `${label} precisa ser maior que zero`);
    if (min !== null && n < min) return this.fail(key, `${label} mínimo: ${min}`);
    if (max !== null && n > max) return this.fail(key, `${label} máximo: ${max}`);
    return n;
  }
  int(key, opts = {}) {
    const n = this.number(key, opts);
    if (n === null) return null;
    if (!Number.isInteger(n)) return this.fail(key, `${opts.label ?? "Valor"} precisa ser um número inteiro`);
    return n;
  }
  date(key, { required = false, label = "Data" } = {}) {
    const v = this.body[key];
    if (!v) return required ? this.fail(key, `Informe ${label.toLowerCase()}`) : null;
    if (!isIsoDate(v)) return this.fail(key, `${label} inválida (use dd/mm/aaaa)`);
    return v;
  }
  oneOf(key, options, { required = false, label = "Opção", fallback = null } = {}) {
    const v = this.body[key];
    if (v === undefined || v === null || v === "") return required ? this.fail(key, `Escolha ${label.toLowerCase()}`) : fallback;
    if (!options.includes(v)) return this.fail(key, `${label} inválida`);
    return v;
  }
  id(key, { required = false, label = "Registro" } = {}) {
    const v = this.body[key];
    if (!v) return required ? this.fail(key, `Escolha ${label.toLowerCase()}`) : null;
    if (!isUuid(v)) return this.fail(key, `${label} inválido`);
    return v;
  }
  bool(key) {
    return this.body[key] === true;
  }
  check() {
    if (Object.keys(this.errors).length) throw new HttpError(400, "Revise os campos destacados.", { fields: this.errors });
  }
}

/** Confere que um registro pertence à empresa (evita misturar dados entre empresas). */
export async function owned(db, table, id, companyId, label = "Registro") {
  if (!id) return null;
  if (!isUuid(id)) throw new HttpError(400, `${label} inválido.`);
  const row = await db.one(`select * from ${table} where id = $1 and company_id = $2`, [id, companyId]);
  if (!row) throw new HttpError(404, `${label} não encontrado.`);
  return row;
}

/** Categoria do tipo certo e da mesma empresa. */
export async function ownedCategory(db, id, companyId, kind) {
  if (!id) return null;
  const row = await owned(db, "categories", id, companyId, "Categoria");
  if (row.kind !== kind) throw new HttpError(400, "Categoria de outro tipo.");
  return row;
}

export const requireWrite = (ctx, module) => {
  if (!can(ctx.role, module, "write")) throw new HttpError(403, "Sua função permite só consultar esta área.");
};

/* ---------- Estoque ---------- */

export async function stockBalance(db, companyId, productId, locationId = null, batchId = null) {
  const r = await db.one(
    `select coalesce(sum(qty), 0)::numeric as qty from stock_movements
      where company_id = $1 and product_id = $2 and ($3::uuid is null or location_id = $3) and ($4::uuid is null or batch_id = $4)`,
    [companyId, productId, locationId, batchId],
  );
  return Number(r.qty);
}

/**
 * Registra uma movimentação (sempre dentro de transação).
 * Entradas recalculam o custo médio; saídas usam o custo médio vigente e não deixam o saldo negativo.
 */
export async function addMovement(db, ctx, m) {
  const def = MOVEMENT_TYPES[m.type];
  if (!def || def.sign === 0) throw new HttpError(400, "Tipo de movimentação inválido.");
  const qty = round4(Number(m.qty));
  if (!(qty > 0)) throw new HttpError(400, "Quantidade precisa ser maior que zero.");
  const product = await db.one("select * from products where id = $1 and company_id = $2 for update", [m.productId, ctx.companyId]);
  if (!product) throw new HttpError(404, "Produto não encontrado.");
  const location = await db.one("select id from stock_locations where id = $1 and company_id = $2", [m.locationId, ctx.companyId]);
  if (!location) throw new HttpError(404, "Local de estoque não encontrado.");

  const onHandTotal = await stockBalance(db, ctx.companyId, product.id);
  let unitCost = Number(product.avg_cost);
  if (def.sign > 0) {
    if (m.unitCost !== undefined && m.unitCost !== null) unitCost = round4(Number(m.unitCost));
    const isTransfer = m.type === "transferencia_entrada";
    if (!isTransfer) {
      const avg = nextAverageCost(Math.max(onHandTotal, 0), product.avg_cost, qty, unitCost);
      await db.query(
        `update products set avg_cost = $2, last_cost = case when $3 then $4 else last_cost end, updated_at = now() where id = $1`,
        [product.id, avg, m.type === "compra", unitCost],
      );
    }
  } else {
    const available = await stockBalance(db, ctx.companyId, product.id, m.locationId, m.batchId ?? null);
    if (!ctx.settings?.allowNegativeStock && available - qty < -0.0005) {
      throw new HttpError(409, `Saldo insuficiente de ${product.name}: disponível ${formatNumber(available)} ${product.unit}.`, { code: "NO_STOCK" });
    }
  }
  const signed = def.sign * qty;
  const total = round2(signed * unitCost);
  return db.one(
    `insert into stock_movements
       (company_id, product_id, location_id, batch_id, type, qty, unit_cost, total_cost, reason, reference_type, reference_id,
        transfer_group, supplier_id, request_key, occurred_at, created_by)
     values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,coalesce($15::timestamptz, now()),$16) returning *`,
    [
      ctx.companyId,
      product.id,
      m.locationId,
      m.batchId ?? null,
      m.type,
      signed,
      unitCost,
      total,
      m.reason ?? null,
      m.referenceType ?? null,
      m.referenceId ?? null,
      m.transferGroup ?? null,
      m.supplierId ?? null,
      m.requestKey ?? null,
      m.occurredAt ?? null,
      ctx.userId,
    ],
  );
}

/** Lote: reaproveita pelo código ou cria. */
export async function ensureBatch(db, companyId, productId, code, expiresOn, manufacturedOn) {
  const c = String(code ?? "").trim().slice(0, 60);
  if (!c) return null;
  const row = await db.one(
    `insert into stock_batches (company_id, product_id, code, expires_on, manufactured_on) values ($1,$2,$3,$4,$5)
     on conflict (product_id, code) do update set
       expires_on = coalesce(excluded.expires_on, stock_batches.expires_on),
       manufactured_on = coalesce(excluded.manufactured_on, stock_batches.manufactured_on)
     returning id`,
    [companyId, productId, c, expiresOn || null, manufacturedOn || null],
  );
  return row.id;
}

/* ---------- Recorrências ---------- */

/** Gera as ocorrências até a data limite. Idempotente (regra + data é única). Nunca marca como pago. */
export async function generateRecurrences(db, companyId, until, ruleId = null) {
  const rules = await db.query(
    `select * from recurrence_rules where company_id = $1 and is_active and ($2::uuid is null or id = $2)`,
    [companyId, ruleId],
  );
  let created = 0;
  for (const r of rules.rows) {
    const dates = recurrenceDates(
      {
        frequency: r.frequency,
        startDate: r.start_date,
        endDate: r.end_date,
        maxOccurrences: r.max_occurrences,
        intervalDays: r.interval_days,
      },
      r.start_date,
      until,
    );
    for (const { index, date } of dates) {
      const res = await db.query(
        `insert into financial_entries
           (company_id, kind, description, supplier_id, category_id, account_id, payment_method, amount,
            competence_date, due_date, recurrence_id, recurrence_date, installment_number, created_by)
         values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$9,$10,$9,$11,$12)
         on conflict (recurrence_id, recurrence_date) where recurrence_id is not null do nothing`,
        [companyId, r.kind, r.description, r.supplier_id, r.category_id, r.account_id, r.payment_method, r.amount, date, r.id, index, r.created_by],
      );
      created += res.rowCount;
    }
  }
  return created;
}

/* ---------- Alertas diários (uma vez por dia por empresa) ---------- */

async function notifyMembers(db, companyId, module, items) {
  if (!items.length) return;
  const members = await db.query("select user_id, role from memberships where company_id = $1 and status = 'active'", [companyId]);
  for (const m of members.rows) {
    if (!can(m.role, module)) continue;
    for (const it of items) {
      await db.query(
        `insert into notifications (company_id, user_id, type, title, body, link, dedupe_key) values ($1,$2,$3,$4,$5,$6,$7)
         on conflict (company_id, user_id, dedupe_key) where dedupe_key is not null do nothing`,
        [companyId, m.user_id, it.type, it.title, it.body ?? null, it.link ?? null, it.key],
      );
    }
  }
}

export async function runDailyJobs(ctx) {
  const { companyId, today } = ctx;
  return tx(async (db) => {
    const claim = await db.one(
      `insert into company_jobs (company_id, last_run) values ($1, $2)
       on conflict (company_id) do update set last_run = excluded.last_run where company_jobs.last_run < excluded.last_run
       returning last_run`,
      [companyId, today],
    );
    if (!claim) return false;
    await generateRecurrences(db, companyId, addDays(today, 60));

    const remind = ctx.settings?.remindDays?.length ? ctx.settings.remindDays : [0, 1, 3];
    const targets = remind.map((d) => addDays(today, d));
    const due = await db.query(
      `select e.id, e.kind, e.description, e.due_date, e.amount - coalesce(p.paid, 0) as remaining
         from financial_entries e
         left join (select entry_id, sum(amount) as paid from settlements where reversed_at is null group by entry_id) p on p.entry_id = e.id
        where e.company_id = $1 and e.canceled_at is null and e.amount - coalesce(p.paid, 0) > 0
          and (e.due_date = any($2::date[]) or e.due_date = $3::date - 1)`,
      [companyId, targets, today],
    );
    await notifyMembers(
      db,
      companyId,
      "financeiro",
      due.rows.map((e) => {
        const late = e.due_date < today;
        const when = e.due_date === today ? "vence hoje" : late ? "venceu ontem" : `vence em ${formatDate(e.due_date)}`;
        return {
          type: late ? "atraso" : "vencimento",
          title: `${e.kind === "despesa" ? "Pagamento" : "Recebimento"} ${when}`,
          body: `${e.description} · ${formatMoney(e.remaining)}`,
          link: `/financeiro/${e.id}`,
          key: `entry:${e.id}:${late ? "late" : e.due_date}:${today}`,
        };
      }),
    );

    const deliveries = await db.query(
      `select o.id, o.number, o.expected_date, s.trade_name from purchase_orders o join suppliers s on s.id = o.supplier_id
        where o.company_id = $1 and o.status in ('pedido','parcial') and o.expected_date between $2 and $3`,
      [companyId, today, addDays(today, 1)],
    );
    await notifyMembers(
      db,
      companyId,
      "compras",
      deliveries.rows.map((o) => ({
        type: "entrega",
        title: `Entrega ${o.expected_date === today ? "prevista para hoje" : "prevista para amanhã"}`,
        body: `Pedido #${o.number} · ${o.trade_name}`,
        link: `/compras/${o.id}`,
        key: `delivery:${o.id}:${o.expected_date}`,
      })),
    );

    const low = await db.query(
      `select p.id, p.name, p.unit, p.min_qty, coalesce(sum(m.qty), 0) as qty from products p
         left join stock_movements m on m.product_id = p.id
        where p.company_id = $1 and p.status = 'ativo' and p.min_qty is not null
        group by p.id having coalesce(sum(m.qty), 0) < p.min_qty`,
      [companyId],
    );
    await notifyMembers(
      db,
      companyId,
      "estoque",
      low.rows.map((p) => ({
        type: "estoque_minimo",
        title: "Estoque abaixo do mínimo",
        body: `${p.name}: ${formatNumber(p.qty)} ${p.unit} (mínimo ${formatNumber(p.min_qty)})`,
        link: `/produtos/${p.id}`,
        key: `low:${p.id}:${today}`,
      })),
    );

    const expiring = await db.query(
      `select b.id, b.code, b.expires_on, p.name, sum(m.qty) as qty from stock_batches b
         join products p on p.id = b.product_id join stock_movements m on m.batch_id = b.id
        where b.company_id = $1 and b.expires_on between $2 and $3
        group by b.id, p.name having sum(m.qty) > 0`,
      [companyId, today, addDays(today, 7)],
    );
    await notifyMembers(
      db,
      companyId,
      "estoque",
      expiring.rows.map((b) => ({
        type: "validade",
        title: "Lote perto do vencimento",
        body: `${b.name} · lote ${b.code} vence em ${formatDate(b.expires_on)}`,
        link: `/estoque?aba=lotes`,
        key: `batch:${b.id}:${b.expires_on}`,
      })),
    );

    const reminders = await db.query(
      `select id, title, date, kind from reminders where company_id = $1 and done_at is null and date = any($2::date[])`,
      [companyId, targets],
    );
    await notifyMembers(
      db,
      companyId,
      "calendario",
      reminders.rows.map((r) => ({
        type: "lembrete",
        title: r.date === today ? `Hoje: ${r.title}` : `${r.title} em ${formatDate(r.date)}`,
        link: `/calendario?data=${r.date}`,
        key: `reminder:${r.id}:${r.date}:${today}`,
      })),
    );

    // Tarefas com prazo hoje ou atrasadas: aviso só para o responsável.
    const tasks = await db.query(
      `select id, title, due_date, assigned_to from tasks
        where company_id = $1 and status in ('aberta','andamento') and assigned_to is not null and due_date <= $2`,
      [companyId, today],
    );
    for (const t of tasks.rows) {
      await db.query(
        `insert into notifications (company_id, user_id, type, title, body, link, dedupe_key) values ($1,$2,'tarefa',$3,$4,$5,$6)
         on conflict (user_id, dedupe_key) do nothing`,
        [companyId, t.assigned_to, t.due_date === today ? `Tarefa para hoje: ${t.title}` : `Tarefa atrasada: ${t.title}`, t.due_date === today ? null : `Prazo era ${formatDate(t.due_date)}`, `/tarefas/${t.id}`, `taskdue:${t.id}:${today}`],
      );
    }
    return true;
  });
}

/** Soma o que já foi pago de cada lançamento (baixas não estornadas). */
export const PAID_JOIN = `left join (select entry_id, sum(amount) as paid, max(paid_at) as last_paid_at from settlements where reversed_at is null group by entry_id) pay on pay.entry_id = e.id`;

/* ---------- Empresa única ---------- */

/** Cria a empresa na primeira conta: categorias sugeridas, locais de estoque e o caixa. */
export async function bootstrapCompany(db, userId, tradeName = "Minha empresa") {
  const c = await db.one("insert into companies (trade_name, segment, created_by) values ($1, 'Bar', $2) returning id", [tradeName, userId]);
  await db.query("insert into memberships (company_id, user_id, role) values ($1,$2,'proprietario')", [c.id, userId]);
  for (const kind of Object.keys(DEFAULT_CATEGORIES)) {
    let order = 0;
    for (const item of DEFAULT_CATEGORIES[kind]) {
      const parent = await db.one(
        "insert into categories (company_id, kind, name, dre_line, sort_order) values ($1,$2,$3,$4,$5) returning id",
        [c.id, kind, item.name, item.dreLine ?? null, order++],
      );
      let i = 0;
      for (const child of item.children ?? []) {
        await db.query("insert into categories (company_id, kind, name, parent_id, dre_line, sort_order) values ($1,$2,$3,$4,$5,$6)", [
          c.id,
          kind,
          child,
          parent.id,
          item.dreLine ?? null,
          i++,
        ]);
      }
    }
  }
  await db.query("insert into stock_locations (company_id, name) values ($1,'Depósito'),($1,'Cozinha'),($1,'Bar')", [c.id]);
  await db.query("insert into financial_accounts (company_id, name, kind) values ($1,'Caixa','caixa')", [c.id]);
  await db.query("update users set last_company_id = $2 where id = $1", [userId, c.id]);
  await db.query(
    "insert into audit_logs (company_id, user_id, action, entity, entity_id) values ($1,$2,'create','company',$3)",
    [c.id, userId, c.id],
  );
  return c.id;
}
