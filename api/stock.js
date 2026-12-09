// Estoque, compras e inventário.
//   GET  /api/stock?action=overview | movements | batches | purchases | purchase | counts | count
//   POST /api/stock?action=movement | transfer | reverse | location-save | purchase-save | purchase-confirm |
//                          purchase-receive | purchase-cancel | count-create | count-save | count-complete | count-cancel
//                          | nfe-preview | nfe-import
import { getContext } from "./_lib/auth.js";
import {
  addDays,
  can,
  formatNumber,
  isIsoDate,
  MANUAL_IN,
  MANUAL_OUT,
  MOVEMENT_TYPES,
  nextAverageCost,
  PAYMENT_METHODS,
  parseTerms,
  round2,
  round4,
  splitAmount,
} from "../src/shared.js";
import { addMovement, ensureBatch, Fields, owned, PAID_JOIN, stockBalance } from "./_lib/biz.js";
import { audit, one, query, tx } from "./_lib/db.js";
import { importNote, normalizeNote, previewNote } from "./_lib/nfe.js";
import { fileUrl, HttpError, json, notFoundAction, readJson, requireUuid, route } from "./_lib/http.js";

const PURCHASE_TOTALS = `
  (select coalesce(sum(i.qty * i.unit_price), 0) from purchase_items i where i.order_id = o.id) as subtotal,
  (select coalesce(sum(i.qty * i.unit_price), 0) from purchase_items i where i.order_id = o.id) - o.discount + o.freight as total,
  (select coalesce(sum(i.received_qty * i.factor), 0) / nullif(sum(i.qty * i.factor), 0) from purchase_items i where i.order_id = o.id) as received_ratio`;

/** Quebra uma saída entre lotes (vence primeiro, sai primeiro). */
async function allocateOut(db, ctx, product, locationId, qty, batchId) {
  if (batchId || !product.track_batches) return [{ batchId: batchId ?? null, qty }];
  const r = await db.query(
    `select m.batch_id, sum(m.qty) as qty, b.expires_on from stock_movements m left join stock_batches b on b.id = m.batch_id
      where m.company_id = $1 and m.product_id = $2 and m.location_id = $3
      group by m.batch_id, b.expires_on having sum(m.qty) > 0
      order by b.expires_on nulls last, m.batch_id nulls last`,
    [ctx.companyId, product.id, locationId],
  );
  const parts = [];
  let left = qty;
  for (const row of r.rows) {
    if (left <= 0) break;
    const take = Math.min(left, Number(row.qty));
    parts.push({ batchId: row.batch_id, qty: round4(take) });
    left = round4(left - take);
  }
  if (left > 0.0005) {
    if (!ctx.settings.allowNegativeStock) {
      const available = round4(qty - left);
      throw new HttpError(409, `Saldo insuficiente de ${product.name}: disponível ${formatNumber(available)} ${product.unit}.`, { code: "NO_STOCK" });
    }
    parts.push({ batchId: null, qty: left });
  }
  return parts;
}

async function nextPurchaseNumber(db, companyId) {
  const r = await db.one("update companies set purchase_seq = purchase_seq + 1 where id = $1 returning purchase_seq", [companyId]);
  return r.purchase_seq;
}

/** Gera as contas a pagar da compra (uma vez só; o índice único impede duplicar). */
async function generatePayables(db, ctx, order) {
  if (!order.generate_payables || order.payables_generated) return 0;
  const t = await db.one(`select ${PURCHASE_TOTALS} from purchase_orders o where o.id = $1`, [order.id]);
  const total = round2(t.total);
  if (total <= 0) return 0;
  const supplier = await db.one("select trade_name, payment_terms from suppliers where id = $1", [order.supplier_id]);
  const days = parseTerms(order.payment_terms || supplier.payment_terms);
  const parts = splitAmount(total, days.length);
  for (let i = 0; i < days.length; i++) {
    await db.query(
      `insert into financial_entries (company_id, kind, description, supplier_id, payment_method, amount, competence_date, due_date,
         document_number, purchase_id, installment_number, installment_count, created_by)
       values ($1,'despesa',$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12)
       on conflict (purchase_id, installment_number) where purchase_id is not null do nothing`,
      [
        ctx.companyId,
        `Compra #${order.number} · ${supplier.trade_name}`,
        order.supplier_id,
        order.payment_method,
        parts[i],
        order.order_date,
        addDays(order.order_date, days[i]),
        order.invoice_number,
        order.id,
        i + 1,
        days.length,
        ctx.userId,
      ],
    );
  }
  await db.query("update purchase_orders set payables_generated = true where id = $1", [order.id]);
  return days.length;
}

async function purchaseDetail(ctx, id) {
  const o = await one(
    `select o.*, s.trade_name as supplier_name, s.payment_terms as supplier_terms, u.name as created_by_name, ${PURCHASE_TOTALS}
       from purchase_orders o join suppliers s on s.id = o.supplier_id left join users u on u.id = o.created_by
      where o.id = $1 and o.company_id = $2`,
    [id, ctx.companyId],
  );
  if (!o) throw new HttpError(404, "Compra não encontrada.");
  const [items, receipts, entries, attachments] = await Promise.all([
    query(
      `select i.*, p.name, p.unit, p.track_batches, p.default_location_id from purchase_items i join products p on p.id = i.product_id
        where i.order_id = $1 and i.company_id = $2 order by i.sort_order`,
      [id, ctx.companyId],
    ),
    query(
      `select r.id, r.received_at, r.notes, u.name as user_name,
              (select json_agg(json_build_object('product', p.name, 'qty', m.qty, 'unit', p.unit, 'location', l.name, 'batch', b.code, 'cost', m.unit_cost))
                 from stock_movements m join products p on p.id = m.product_id join stock_locations l on l.id = m.location_id
                 left join stock_batches b on b.id = m.batch_id
                where m.reference_type = 'receipt' and m.reference_id = r.id) as lines
         from receipts r left join users u on u.id = r.created_by where r.order_id = $1 and r.company_id = $2 order by r.created_at`,
      [id, ctx.companyId],
    ),
    can(ctx.role, "financeiro")
      ? query(
          `select e.id, e.description, e.amount, e.due_date, e.installment_number, e.installment_count, e.canceled_at, coalesce(pay.paid,0) as paid
             from financial_entries e ${PAID_JOIN} where e.purchase_id = $1 and e.company_id = $2 order by e.installment_number`,
          [id, ctx.companyId],
        )
      : { rows: [] },
    query("select id, name, file_id, created_at from attachments where company_id = $1 and entity = 'purchase' and entity_id = $2 order by created_at desc", [
      ctx.companyId,
      id,
    ]),
  ]);
  return {
    order: o,
    items: items.rows.map((i) => ({ ...i, remaining: round4(i.qty - i.received_qty) })),
    receipts: receipts.rows,
    entries: entries.rows,
    attachments: attachments.rows.map((a) => ({ ...a, url: fileUrl(a.file_id) })),
  };
}

function parsePurchase(body) {
  const f = new Fields(body);
  const d = {
    supplierId: f.id("supplierId", { required: true, label: "O fornecedor" }),
    orderDate: f.date("orderDate", { required: true, label: "A data do pedido" }),
    expectedDate: f.date("expectedDate", { label: "A previsão de entrega" }),
    freight: f.number("freight", { min: 0, label: "Frete" }) ?? 0,
    discount: f.number("discount", { min: 0, label: "Desconto" }) ?? 0,
    paymentTerms: f.text("paymentTerms", { max: 60 }),
    paymentMethod: f.oneOf("paymentMethod", Object.keys(PAYMENT_METHODS), { label: "Forma de pagamento" }),
    generatePayables: body.generatePayables !== false,
    invoiceNumber: f.text("invoiceNumber", { max: 60 }),
    notes: f.text("notes", { max: 2000 }),
  };
  const items = Array.isArray(body.items) ? body.items.slice(0, 200) : [];
  d.items = [];
  items.forEach((it, i) => {
    const g = new Fields(it);
    const productId = g.id("productId", { required: true, label: "O produto" });
    const qty = g.number("qty", { required: true, positive: true, label: "Quantidade" });
    const unitPrice = g.number("unitPrice", { required: true, min: 0, label: "Preço" });
    const factor = g.number("factor", { positive: true, label: "Conversão" }) ?? 1;
    if (Object.keys(g.errors).length) f.fail("items", `Item ${i + 1}: ${Object.values(g.errors)[0]}`);
    else d.items.push({ productId, qty, unitPrice, factor, unitLabel: String(it.unitLabel ?? "").slice(0, 20) || null });
  });
  if (!d.items.length) f.fail("items", "Adicione pelo menos um produto");
  if (d.expectedDate && d.orderDate && d.expectedDate < d.orderDate) f.fail("expectedDate", "Entrega antes do pedido");
  const subtotal = d.items.reduce((a, i) => a + i.qty * i.unitPrice, 0);
  if (d.discount > subtotal + d.freight) f.fail("discount", "Desconto maior que o total");
  f.check();
  return d;
}

export const { GET, POST } = route({
  async GET(request, { url, action }) {
    const p = (k) => url.searchParams.get(k) || "";

    if (action === "overview") {
      const ctx = await getContext(request, "estoque");
      const soon = addDays(ctx.today, 7);
      const rows = await query(
        `select p.id, p.name, p.unit, p.min_qty, p.ideal_qty, p.avg_cost, p.type, p.status, c.name as category_name,
                l.id as location_id, l.name as location, coalesce(sum(m.qty), 0) as qty
           from products p left join categories c on c.id = p.category_id
           left join stock_movements m on m.product_id = p.id
           left join stock_locations l on l.id = m.location_id
          where p.company_id = $1 and p.status = 'ativo'
            and ($2 = '' or m.location_id::text = $2)
            and ($3 = '' or lower(p.name) like '%' || $3 || '%')
          group by p.id, c.name, l.id, l.name order by lower(p.name), l.name`,
        [ctx.companyId, p("local"), p("q").toLowerCase()],
      );
      const byProduct = new Map();
      for (const r of rows.rows) {
        const cur = byProduct.get(r.id) ?? { ...r, qty: 0, locations: [] };
        if (r.location_id && Math.abs(r.qty) > 0.0005) {
          cur.locations.push({ id: r.location_id, name: r.location, qty: r.qty });
          cur.qty = round4(cur.qty + r.qty);
        }
        byProduct.set(r.id, cur);
      }
      const expiring = await query(
        `select b.product_id, min(b.expires_on) as expires_on from stock_batches b
          where b.company_id = $1 and b.expires_on is not null
            and (select coalesce(sum(m.qty),0) from stock_movements m where m.batch_id = b.id) > 0 group by b.product_id`,
        [ctx.companyId],
      );
      const expMap = new Map(expiring.rows.map((r) => [r.product_id, r.expires_on]));
      let products = [...byProduct.values()].map((x) => ({
        id: x.id,
        name: x.name,
        unit: x.unit,
        type: x.type,
        categoryName: x.category_name,
        qty: x.qty,
        minQty: x.min_qty,
        idealQty: x.ideal_qty,
        avgCost: x.avg_cost,
        value: round2(x.qty * x.avg_cost),
        locations: x.locations,
        nextExpiry: expMap.get(x.id) ?? null,
        out: x.qty <= 0,
        low: x.min_qty !== null && x.qty < x.min_qty,
        expiring: Boolean(expMap.get(x.id) && expMap.get(x.id) <= soon),
      }));
      const totals = {
        value: round2(products.reduce((a, x) => a + Math.max(x.value, 0), 0)),
        products: products.length,
        out: products.filter((x) => x.out).length,
        low: products.filter((x) => x.low).length,
        expiring: products.filter((x) => x.expiring).length,
      };
      const alert = p("alerta");
      if (alert === "sem") products = products.filter((x) => x.out);
      if (alert === "minimo") products = products.filter((x) => x.low);
      if (alert === "validade") products = products.filter((x) => x.expiring);
      return json({ products, totals });
    }

    if (action === "movements") {
      const ctx = await getContext(request, "estoque");
      const from = isIsoDate(p("de")) ? p("de") : addDays(ctx.today, -30);
      const to = isIsoDate(p("ate")) ? p("ate") : ctx.today;
      const r = await query(
        `select m.id, m.type, m.qty, m.unit_cost, m.total_cost, m.reason, m.occurred_at, m.reference_type, m.reference_id, m.reversal_of,
                m.transfer_group, p.id as product_id, p.name as product, p.unit, l.name as location, b.code as batch, u.name as user_name,
                s.trade_name as supplier, exists(select 1 from stock_movements r where r.reversal_of = m.id) as reversed
           from stock_movements m join products p on p.id = m.product_id join stock_locations l on l.id = m.location_id
           left join stock_batches b on b.id = m.batch_id left join users u on u.id = m.created_by left join suppliers s on s.id = m.supplier_id
          where m.company_id = $1 and (m.occurred_at at time zone $4)::date between $2 and $3
            and ($5 = '' or m.type = $5) and ($6 = '' or m.product_id::text = $6) and ($7 = '' or m.location_id::text = $7)
          order by m.occurred_at desc, m.created_at desc limit 1000`,
        [ctx.companyId, from, to, ctx.timezone, p("tipo"), p("produto"), p("local")],
      );
      return json({ from, to, movements: r.rows });
    }

    if (action === "batches") {
      const ctx = await getContext(request, "estoque");
      const r = await query(
        `select b.id, b.code, b.expires_on, b.manufactured_on, p.id as product_id, p.name as product, p.unit,
                coalesce(sum(m.qty), 0) as qty
           from stock_batches b join products p on p.id = b.product_id left join stock_movements m on m.batch_id = b.id
          where b.company_id = $1 group by b.id, p.id having coalesce(sum(m.qty), 0) > 0
          order by b.expires_on nulls last`,
        [ctx.companyId],
      );
      return json({ batches: r.rows, today: ctx.today });
    }

    if (action === "purchases") {
      const ctx = await getContext(request, "compras");
      const r = await query(
        `select o.id, o.number, o.status, o.order_date, o.expected_date, o.invoice_number, s.trade_name as supplier_name, ${PURCHASE_TOTALS},
                exists (select 1 from marks mk where mk.company_id = o.company_id and mk.entity = 'purchase' and mk.entity_id = o.id) as special,
                (select count(*)::int from comments k where k.company_id = o.company_id and k.entity = 'purchase' and k.entity_id = o.id and k.deleted_at is null) as comment_count
           from purchase_orders o join suppliers s on s.id = o.supplier_id
          where o.company_id = $1 and ($2 = '' or o.status = $2) and ($3 = '' or o.supplier_id::text = $3)
            and ($4 = '' or lower(s.trade_name) like '%' || $4 || '%' or o.number::text = $4 or coalesce(o.invoice_number,'') = $4)
          order by o.order_date desc, o.number desc limit 500`,
        [ctx.companyId, p("status"), p("fornecedor"), p("q").toLowerCase().replace("#", "")],
      );
      return json({ purchases: r.rows, today: ctx.today });
    }

    if (action === "purchase") {
      const ctx = await getContext(request, "compras");
      return json(await purchaseDetail(ctx, requireUuid(p("id"), "Compra")));
    }

    if (action === "counts") {
      const ctx = await getContext(request, "estoque");
      const r = await query(
        `select c.id, c.status, c.created_at, c.completed_at, l.name as location, u.name as user_name,
                (select count(*) from inventory_count_items i where i.count_id = c.id) as items,
                (select count(*) from inventory_count_items i where i.count_id = c.id and i.counted_qty is not null) as counted
           from inventory_counts c join stock_locations l on l.id = c.location_id left join users u on u.id = c.created_by
          where c.company_id = $1 order by c.created_at desc limit 100`,
        [ctx.companyId],
      );
      return json({ counts: r.rows });
    }

    if (action === "count") {
      const ctx = await getContext(request, "estoque");
      const id = requireUuid(p("id"), "Inventário");
      const c = await one(
        "select c.*, l.name as location from inventory_counts c join stock_locations l on l.id = c.location_id where c.id = $1 and c.company_id = $2",
        [id, ctx.companyId],
      );
      if (!c) throw new HttpError(404, "Inventário não encontrado.");
      const items = await query(
        `select i.product_id, i.counted_qty, i.system_qty, p.name, p.unit, p.avg_cost,
                (select coalesce(sum(m.qty),0) from stock_movements m where m.product_id = i.product_id and m.location_id = $3) as current_qty,
                (select string_agg(b.code, ',') from product_barcodes b where b.product_id = p.id) as codes
           from inventory_count_items i join products p on p.id = i.product_id where i.count_id = $1 and i.company_id = $2 order by lower(p.name)`,
        [id, ctx.companyId, c.location_id],
      );
      return json({ count: c, items: items.rows });
    }

    return notFoundAction();
  },

  async POST(request, { action }) {
    const body = await readJson(request);
    const requestKey = typeof body.requestKey === "string" && body.requestKey ? body.requestKey.slice(0, 64) : null;

    if (action === "movement") {
      const ctx = await getContext(request, "estoque", "write");
      const f = new Fields(body);
      const type = f.oneOf("type", [...MANUAL_IN, ...MANUAL_OUT], { required: true, label: "Tipo" });
      const productId = f.id("productId", { required: true, label: "O produto" });
      const locationId = f.id("locationId", { required: true, label: "O local" });
      const qtyIn = f.number("qty", { required: true, positive: true, label: "A quantidade" });
      const factor = f.number("factor", { positive: true, label: "Conversão" }) ?? 1;
      const unitCost = f.number("unitCost", { min: 0, label: "Custo" });
      const supplierId = f.id("supplierId", { label: "Fornecedor" });
      const reason = f.text("reason", { max: 300 });
      const batchCode = f.text("batchCode", { max: 60 });
      const expiresOn = f.date("expiresOn", { label: "Validade" });
      const batchId = f.id("batchId", { label: "Lote" });
      if (["perda", "desperdicio", "vencimento", "devolucao_fornecedor"].includes(type) && !reason) f.fail("reason", "Informe o motivo");
      f.check();
      if (requestKey) {
        const dup = await one("select id from stock_movements where company_id = $1 and request_key = $2 limit 1", [ctx.companyId, requestKey]);
        if (dup) return json({ ok: true, message: "Movimentação já registrada." });
      }
      const qty = round4(qtyIn * factor);
      const result = await tx(async (db) => {
        const product = await owned(db, "products", productId, ctx.companyId, "Produto");
        if (supplierId) await owned(db, "suppliers", supplierId, ctx.companyId, "Fornecedor");
        const sign = MOVEMENT_TYPES[type].sign;
        if (sign > 0) {
          const bId = await ensureBatch(db, ctx.companyId, productId, batchCode, expiresOn);
          if (product.track_batches && !bId) throw new HttpError(400, "Revise os campos destacados.", { fields: { batchCode: "Este produto controla lote: informe o lote" } });
          // Custo informado por unidade de compra vira custo por unidade base.
          const cost = unitCost !== null ? round4(unitCost / factor) : Number(product.last_cost ?? product.avg_cost ?? 0);
          await addMovement(db, ctx, { productId, locationId, batchId: bId, type, qty, unitCost: cost, reason, supplierId, requestKey, referenceType: "manual" });
        } else {
          const parts = await allocateOut(db, ctx, product, locationId, qty, batchId);
          for (const part of parts) await addMovement(db, ctx, { productId, locationId, batchId: part.batchId, type, qty: part.qty, reason, supplierId, requestKey, referenceType: "manual" });
        }
        await audit(db, ctx, "movement", "product", productId, { type, qty });
        return { balance: await stockBalance(db, ctx.companyId, productId), unit: product.unit, name: product.name };
      });
      return json({ ok: true, message: `${MOVEMENT_TYPES[type].label} registrada. Saldo de ${result.name}: ${formatNumber(result.balance)} ${result.unit}.`, balance: result.balance });
    }

    if (action === "transfer") {
      const ctx = await getContext(request, "estoque", "write");
      const f = new Fields(body);
      const productId = f.id("productId", { required: true, label: "O produto" });
      const fromId = f.id("fromLocationId", { required: true, label: "A origem" });
      const toId = f.id("toLocationId", { required: true, label: "O destino" });
      const qty = f.number("qty", { required: true, positive: true, label: "A quantidade" });
      if (fromId && fromId === toId) f.fail("toLocationId", "Escolha um destino diferente");
      f.check();
      if (requestKey) {
        const dup = await one("select id from stock_movements where company_id = $1 and request_key = $2 limit 1", [ctx.companyId, requestKey]);
        if (dup) return json({ ok: true, message: "Transferência já registrada." });
      }
      await tx(async (db) => {
        const product = await owned(db, "products", productId, ctx.companyId, "Produto");
        await owned(db, "stock_locations", toId, ctx.companyId, "Destino");
        const group = crypto.randomUUID();
        const parts = await allocateOut(db, ctx, product, fromId, round4(qty), null);
        for (const part of parts) {
          const out = await addMovement(db, ctx, {
            productId,
            locationId: fromId,
            batchId: part.batchId,
            type: "transferencia_saida",
            qty: part.qty,
            transferGroup: group,
            requestKey,
            referenceType: "transfer",
          });
          await addMovement(db, ctx, {
            productId,
            locationId: toId,
            batchId: part.batchId,
            type: "transferencia_entrada",
            qty: part.qty,
            unitCost: out.unit_cost,
            transferGroup: group,
            requestKey,
            referenceType: "transfer",
          });
        }
        await audit(db, ctx, "transfer", "product", productId, { qty, fromId, toId });
      });
      return json({ ok: true, message: "Transferência registrada." });
    }

    if (action === "reverse") {
      const ctx = await getContext(request, "estoque", "write");
      const id = requireUuid(body.id, "Movimentação");
      const reason = String(body.reason ?? "").trim().slice(0, 300);
      if (reason.length < 3) throw new HttpError(400, "Revise os campos destacados.", { fields: { reason: "Informe o motivo do estorno" } });
      await tx(async (db) => {
        const m = await owned(db, "stock_movements", id, ctx.companyId, "Movimentação");
        if (m.type === "estorno" || m.reversal_of) throw new HttpError(409, "Um estorno não pode ser estornado.");
        if (m.reference_type === "receipt") throw new HttpError(409, "Entrada de compra: registre uma devolução ao fornecedor.");
        if (m.reference_type === "inventory") throw new HttpError(409, "Ajuste de inventário: faça uma nova contagem.");
        const group = m.transfer_group
          ? (await db.query("select * from stock_movements where transfer_group = $1 and company_id = $2", [m.transfer_group, ctx.companyId])).rows
          : [m];
        for (const g of group) {
          const done = await db.one("select 1 from stock_movements where reversal_of = $1", [g.id]);
          if (done) throw new HttpError(409, "Esta movimentação já foi estornada.");
        }
        for (const g of group) {
          const product = await db.one("select * from products where id = $1 for update", [g.product_id]);
          const qty = -Number(g.qty);
          if (qty < 0) {
            const available = await stockBalance(db, ctx.companyId, g.product_id, g.location_id, g.batch_id);
            if (available + qty < -0.0005 && !ctx.settings.allowNegativeStock) throw new HttpError(409, `Saldo insuficiente para estornar ${product.name}.`);
          }
          if (!g.transfer_group) {
            const onHand = await stockBalance(db, ctx.companyId, g.product_id);
            let avg = Number(product.avg_cost);
            if (qty > 0) avg = nextAverageCost(Math.max(onHand, 0), avg, qty, g.unit_cost);
            else if (onHand + qty > 0.0005) avg = round4(Math.max(0, (onHand * avg + qty * Number(g.unit_cost)) / (onHand + qty)));
            await db.query("update products set avg_cost = $2, updated_at = now() where id = $1", [g.product_id, avg]);
          }
          await db.query(
            `insert into stock_movements (company_id, product_id, location_id, batch_id, type, qty, unit_cost, total_cost, reason,
               reference_type, reference_id, transfer_group, reversal_of, created_by)
             values ($1,$2,$3,$4,'estorno',$5,$6,$7,$8,'reversal',$9,$10,$9,$11)`,
            [ctx.companyId, g.product_id, g.location_id, g.batch_id, qty, g.unit_cost, round2(qty * g.unit_cost), reason, g.id, g.transfer_group, ctx.userId],
          );
        }
        await audit(db, ctx, "reverse_movement", "product", m.product_id, { movementId: id, reason });
      });
      return json({ ok: true, message: "Movimentação estornada." });
    }

    if (action === "location-save") {
      const ctx = await getContext(request, "estoque", "write");
      const f = new Fields(body);
      const name = f.text("name", { required: true, max: 60, min: 2, label: "o nome" });
      f.check();
      const id = body.id ? requireUuid(body.id, "Local") : null;
      await tx(async (db) => {
        const dup = await db.one("select id from stock_locations where company_id = $1 and lower(name) = lower($2) and id <> coalesce($3::uuid, gen_random_uuid())", [
          ctx.companyId,
          name,
          id,
        ]);
        if (dup) throw new HttpError(400, "Revise os campos destacados.", { fields: { name: "Já existe um local com este nome" } });
        if (id) {
          await owned(db, "stock_locations", id, ctx.companyId, "Local");
          await db.query("update stock_locations set name = $3, is_active = $4 where id = $1 and company_id = $2", [id, ctx.companyId, name, body.isActive !== false]);
        } else await db.query("insert into stock_locations (company_id, name) values ($1,$2)", [ctx.companyId, name]);
      });
      return json({ ok: true, message: id ? "Local atualizado." : "Local criado." });
    }

    if (action === "purchase-save") {
      const ctx = await getContext(request, "compras", "write");
      const d = parsePurchase(body);
      const id = body.id ? requireUuid(body.id, "Compra") : null;
      const confirm = body.confirm === true;
      const result = await tx(async (db) => {
        const supplier = await owned(db, "suppliers", d.supplierId, ctx.companyId, "Fornecedor");
        if (supplier.status === "bloqueado") throw new HttpError(409, "Fornecedor bloqueado: reative antes de comprar.");
        for (const it of d.items) await owned(db, "products", it.productId, ctx.companyId, "Produto");
        let orderId = id;
        let number;
        if (id) {
          const o = await db.one("select * from purchase_orders where id = $1 and company_id = $2 for update", [id, ctx.companyId]);
          if (!o) throw new HttpError(404, "Compra não encontrada.");
          if (o.status !== "rascunho") throw new HttpError(409, "Só rascunhos podem ter itens e valores alterados.");
          number = o.number;
          await db.query(
            `update purchase_orders set supplier_id = $3, order_date = $4, expected_date = $5, freight = $6, discount = $7, payment_terms = $8,
               payment_method = $9, generate_payables = $10, invoice_number = $11, notes = $12, updated_at = now() where id = $1 and company_id = $2`,
            [id, ctx.companyId, d.supplierId, d.orderDate, d.expectedDate, d.freight, d.discount, d.paymentTerms, d.paymentMethod, d.generatePayables, d.invoiceNumber, d.notes],
          );
          await db.query("delete from purchase_items where order_id = $1", [id]);
        } else {
          if (requestKey) {
            const dup = await db.one("select id, number from purchase_orders where company_id = $1 and request_key = $2", [ctx.companyId, requestKey]);
            if (dup) return { id: dup.id, number: dup.number, duplicate: true };
          }
          number = await nextPurchaseNumber(db, ctx.companyId);
          const r = await db.one(
            `insert into purchase_orders (company_id, number, supplier_id, order_date, expected_date, freight, discount, payment_terms, payment_method,
               generate_payables, invoice_number, notes, created_by, request_key)
             values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14) returning id`,
            [ctx.companyId, number, d.supplierId, d.orderDate, d.expectedDate, d.freight, d.discount, d.paymentTerms, d.paymentMethod, d.generatePayables, d.invoiceNumber, d.notes, ctx.userId, requestKey],
          );
          orderId = r.id;
        }
        let i = 0;
        for (const it of d.items) {
          await db.query(
            "insert into purchase_items (company_id, order_id, product_id, qty, factor, unit_label, unit_price, sort_order) values ($1,$2,$3,$4,$5,$6,$7,$8)",
            [ctx.companyId, orderId, it.productId, it.qty, it.factor, it.unitLabel, it.unitPrice, i++],
          );
        }
        let payables = 0;
        if (confirm) {
          await db.query("update purchase_orders set status = 'pedido', updated_at = now() where id = $1", [orderId]);
          const order = await db.one("select * from purchase_orders where id = $1", [orderId]);
          payables = await generatePayables(db, ctx, order);
        }
        await audit(db, ctx, id ? "update" : "create", "purchase", orderId, { number, confirm, items: d.items.length });
        return { id: orderId, number, payables };
      });
      return json({
        ok: true,
        id: result.id,
        message: confirm
          ? `Pedido #${result.number} confirmado${result.payables ? ` e ${result.payables === 1 ? "conta a pagar gerada" : `${result.payables} parcelas a pagar geradas`}` : ""}.`
          : `Rascunho #${result.number} salvo.`,
      });
    }

    if (action === "nfe-preview") {
      const ctx = await getContext(request, "compras", "write");
      const note = normalizeNote(body.note);
      const db = { one, query };
      return json(await previewNote(db, ctx, note));
    }

    if (action === "nfe-import") {
      const ctx = await getContext(request, "compras", "write");
      const note = normalizeNote(body.note);
      const mode = body.mode === "cadastrar" ? "cadastrar" : "receber";
      if (mode === "receber" && !can(ctx.role, "estoque", "write")) throw new HttpError(403, "Lançar a nota como recebida exige permissão de estoque.");
      if (!can(ctx.role, "produtos", "write")) throw new HttpError(403, "Cadastrar produtos da nota exige permissão de produtos.");
      try {
        const res = await tx((db) => importNote(db, ctx, note, { ...body, mode }, { nextPurchaseNumber, generatePayables }));
        return json({ ok: true, ...res });
      } catch (error) {
        if (error?.code === "23505") throw new HttpError(409, "Esta nota já foi importada.");
        throw error;
      }
    }

    if (action === "purchase-confirm") {
      const ctx = await getContext(request, "compras", "write");
      const id = requireUuid(body.id, "Compra");
      const n = await tx(async (db) => {
        const o = await db.one("select * from purchase_orders where id = $1 and company_id = $2 for update", [id, ctx.companyId]);
        if (!o) throw new HttpError(404, "Compra não encontrada.");
        if (o.status !== "rascunho") throw new HttpError(409, "Esta compra já foi confirmada.");
        await db.query("update purchase_orders set status = 'pedido', updated_at = now() where id = $1", [id]);
        const count = await generatePayables(db, ctx, o);
        await audit(db, ctx, "confirm", "purchase", id, { payables: count });
        return count;
      });
      return json({ ok: true, message: n ? `Pedido confirmado e ${n === 1 ? "conta a pagar gerada" : `${n} parcelas a pagar geradas`}.` : "Pedido confirmado." });
    }

    if (action === "purchase-receive") {
      const ctx = await getContext(request, "compras", "write");
      if (!can(ctx.role, "estoque", "write")) throw new HttpError(403, "Receber mercadoria exige permissão de estoque.");
      const f = new Fields(body);
      const orderId = f.id("orderId", { required: true, label: "A compra" });
      const receivedAt = f.date("receivedAt", { required: true, label: "A data" });
      const notes = f.text("notes", { max: 500 });
      if (receivedAt && receivedAt > ctx.today) f.fail("receivedAt", "Data no futuro");
      f.check();
      if (!requestKey) throw new HttpError(400, "Requisição sem identificador.");
      const lines = (Array.isArray(body.items) ? body.items : []).filter((l) => Number(String(l.qty ?? 0).replace(",", ".")) > 0);
      if (!lines.length) throw new HttpError(400, "Informe a quantidade recebida de pelo menos um item.");
      const res = await tx(async (db) => {
        const o = await db.one("select * from purchase_orders where id = $1 and company_id = $2 for update", [orderId, ctx.companyId]);
        if (!o) throw new HttpError(404, "Compra não encontrada.");
        const dup = await db.one("select id from receipts where company_id = $1 and request_key = $2", [ctx.companyId, requestKey]);
        if (dup) return { duplicate: true };
        if (["recebido", "cancelado"].includes(o.status)) throw new HttpError(409, o.status === "recebido" ? "Esta compra já foi recebida por completo." : "Compra cancelada.");
        if (o.status === "rascunho") {
          await db.query("update purchase_orders set status = 'pedido' where id = $1", [o.id]);
          await generatePayables(db, ctx, o);
        }
        const items = (await db.query("select i.*, p.track_batches, p.name from purchase_items i join products p on p.id = i.product_id where i.order_id = $1", [o.id])).rows;
        const subtotal = items.reduce((a, i) => a + i.qty * i.unit_price, 0);
        const allocation = subtotal > 0 ? 1 + (Number(o.freight) - Number(o.discount)) / subtotal : 1;
        const receipt = await db.one(
          "insert into receipts (company_id, order_id, received_at, notes, request_key, created_by) values ($1,$2,$3,$4,$5,$6) returning id",
          [ctx.companyId, o.id, receivedAt, notes, requestKey, ctx.userId],
        );
        for (const l of lines) {
          const it = items.find((x) => x.id === l.itemId);
          if (!it) throw new HttpError(400, "Item não pertence a esta compra.");
          const qty = round4(Number(String(l.qty).replace(",", ".")));
          const remaining = round4(it.qty - it.received_qty);
          if (qty - remaining > 0.0005) throw new HttpError(400, `${it.name}: recebendo ${formatNumber(qty)}, mas faltam só ${formatNumber(remaining)}.`);
          const locationId = l.locationId;
          await owned(db, "stock_locations", locationId, ctx.companyId, "Local");
          const expiresOn = isIsoDate(l.expiresOn) ? l.expiresOn : null;
          const batchId = await ensureBatch(db, ctx.companyId, it.product_id, l.batchCode, expiresOn);
          if (it.track_batches && !batchId) throw new HttpError(400, `${it.name} controla lote: informe o lote.`);
          const baseCost = round4((Number(it.unit_price) * allocation) / Number(it.factor));
          await addMovement(db, ctx, {
            productId: it.product_id,
            locationId,
            batchId,
            type: "compra",
            qty: round4(qty * Number(it.factor)),
            unitCost: baseCost,
            supplierId: o.supplier_id,
            referenceType: "receipt",
            referenceId: receipt.id,
            reason: `Pedido #${o.number}`,
            occurredAt: `${receivedAt}T12:00:00-03:00`,
          });
          await db.query("update purchase_items set received_qty = received_qty + $2 where id = $1", [it.id, qty]);
          await db.query(
            `insert into supplier_products (company_id, supplier_id, product_id, last_price) values ($1,$2,$3,$4)
             on conflict (supplier_id, product_id) do update set last_price = excluded.last_price`,
            [ctx.companyId, o.supplier_id, it.product_id, it.unit_price],
          );
        }
        const left = await db.one("select coalesce(sum(qty - received_qty), 0) as left from purchase_items where order_id = $1", [o.id]);
        const status = Number(left.left) <= 0.0005 ? "recebido" : "parcial";
        await db.query("update purchase_orders set status = $2, updated_at = now() where id = $1", [o.id, status]);
        await audit(db, ctx, "receive", "purchase", o.id, { receiptId: receipt.id, lines: lines.length, status });
        return { status };
      });
      if (res.duplicate) return json({ ok: true, message: "Recebimento já registrado." });
      return json({ ok: true, message: res.status === "recebido" ? "Mercadoria recebida e estoque atualizado." : "Recebimento parcial registrado." });
    }

    if (action === "purchase-cancel") {
      const ctx = await getContext(request, "compras", "write");
      const id = requireUuid(body.id, "Compra");
      await tx(async (db) => {
        const o = await db.one("select * from purchase_orders where id = $1 and company_id = $2 for update", [id, ctx.companyId]);
        if (!o) throw new HttpError(404, "Compra não encontrada.");
        if (o.status === "cancelado") throw new HttpError(409, "Já está cancelada.");
        const rec = await db.one("select count(*)::int as n from receipts where order_id = $1", [id]);
        if (rec.n > 0) throw new HttpError(409, "Já há mercadoria recebida. Registre uma devolução ao fornecedor em vez de cancelar.");
        const paid = await db.one(
          `select count(*)::int as n from settlements st join financial_entries e on e.id = st.entry_id where e.purchase_id = $1 and st.reversed_at is null`,
          [id],
        );
        if (paid.n > 0) throw new HttpError(409, "Há parcelas pagas desta compra. Estorne os pagamentos antes de cancelar.");
        await db.query("update financial_entries set canceled_at = now(), canceled_by = $2 where purchase_id = $1 and canceled_at is null", [id, ctx.userId]);
        await db.query("update purchase_orders set status = 'cancelado', updated_at = now() where id = $1", [id]);
        await audit(db, ctx, "cancel", "purchase", id);
      });
      return json({ ok: true, message: "Compra cancelada e contas a pagar canceladas." });
    }

    if (action === "count-create") {
      const ctx = await getContext(request, "estoque", "write");
      const locationId = requireUuid(body.locationId, "Local");
      const scope = body.scope === "todos" ? "todos" : "com_saldo";
      const id = await tx(async (db) => {
        await owned(db, "stock_locations", locationId, ctx.companyId, "Local");
        const open = await db.one("select id from inventory_counts where company_id = $1 and location_id = $2 and status = 'aberta'", [ctx.companyId, locationId]);
        if (open) throw new HttpError(409, "Já existe uma contagem aberta neste local.", { id: open.id });
        const c = await db.one("insert into inventory_counts (company_id, location_id, notes, created_by) values ($1,$2,$3,$4) returning id", [
          ctx.companyId,
          locationId,
          String(body.notes ?? "").slice(0, 300) || null,
          ctx.userId,
        ]);
        await db.query(
          `insert into inventory_count_items (company_id, count_id, product_id)
           select $1, $2, p.id from products p where p.company_id = $1 and p.status = 'ativo'
             and ($4 = 'todos' or p.default_location_id = $3
                  or exists (select 1 from stock_movements m where m.product_id = p.id and m.location_id = $3))`,
          [ctx.companyId, c.id, locationId, scope],
        );
        await audit(db, ctx, "create", "inventory", c.id);
        return c.id;
      });
      return json({ ok: true, id, message: "Contagem iniciada." });
    }

    if (action === "count-save" || action === "count-complete") {
      const ctx = await getContext(request, "estoque", "write");
      const id = requireUuid(body.id, "Inventário");
      const result = await tx(async (db) => {
        const c = await db.one("select * from inventory_counts where id = $1 and company_id = $2 for update", [id, ctx.companyId]);
        if (!c) throw new HttpError(404, "Inventário não encontrado.");
        if (c.status !== "aberta") throw new HttpError(409, "Esta contagem já foi encerrada.");
        for (const it of Array.isArray(body.items) ? body.items.slice(0, 2000) : []) {
          const productId = requireUuid(it.productId, "Produto");
          const raw = it.countedQty;
          const n = raw === "" || raw === null || raw === undefined ? null : Number(String(raw).replace(",", "."));
          if (n !== null && (!Number.isFinite(n) || n < 0)) throw new HttpError(400, "Quantidade contada inválida.");
          await owned(db, "products", productId, ctx.companyId, "Produto");
          await db.query(
            `insert into inventory_count_items (company_id, count_id, product_id, counted_qty) values ($1,$2,$3,$4)
             on conflict (count_id, product_id) do update set counted_qty = excluded.counted_qty`,
            [ctx.companyId, id, productId, n],
          );
        }
        if (action === "count-save") return { saved: true };
        const items = (await db.query("select * from inventory_count_items where count_id = $1 and counted_qty is not null", [id])).rows;
        let adjustments = 0;
        for (const it of items) {
          const system = await stockBalance(db, ctx.companyId, it.product_id, c.location_id);
          const diff = round4(Number(it.counted_qty) - system);
          await db.query("update inventory_count_items set system_qty = $2 where id = $1", [it.id, system]);
          if (Math.abs(diff) < 0.0005) continue;
          const product = await db.one("select * from products where id = $1", [it.product_id]);
          if (diff > 0) {
            await addMovement(db, { ...ctx, settings: { ...ctx.settings } }, {
              productId: it.product_id,
              locationId: c.location_id,
              type: "ajuste_entrada",
              qty: diff,
              unitCost: Number(product.avg_cost || product.last_cost || 0),
              reason: "Inventário",
              referenceType: "inventory",
              referenceId: id,
            });
          } else {
            const parts = await allocateOut(db, { ...ctx, settings: { ...ctx.settings, allowNegativeStock: true } }, product, c.location_id, -diff, null);
            for (const part of parts)
              await addMovement(db, { ...ctx, settings: { ...ctx.settings, allowNegativeStock: true } }, {
                productId: it.product_id,
                locationId: c.location_id,
                batchId: part.batchId,
                type: "ajuste_saida",
                qty: part.qty,
                reason: "Inventário",
                referenceType: "inventory",
                referenceId: id,
              });
          }
          adjustments++;
        }
        await db.query("update inventory_counts set status = 'concluida', completed_at = now(), completed_by = $2 where id = $1", [id, ctx.userId]);
        await audit(db, ctx, "complete", "inventory", id, { counted: items.length, adjustments });
        return { adjustments, counted: items.length };
      });
      if (result.saved) return json({ ok: true, message: "Contagem salva." });
      return json({ ok: true, message: `Inventário concluído: ${result.counted} itens contados, ${result.adjustments} ajustes de divergência.` });
    }

    if (action === "count-cancel") {
      const ctx = await getContext(request, "estoque", "write");
      const id = requireUuid(body.id, "Inventário");
      await tx(async (db) => {
        const c = await owned(db, "inventory_counts", id, ctx.companyId, "Inventário");
        if (c.status !== "aberta") throw new HttpError(409, "Esta contagem já foi encerrada.");
        await db.query("update inventory_counts set status = 'cancelada', completed_at = now(), completed_by = $2 where id = $1", [id, ctx.userId]);
        await audit(db, ctx, "cancel", "inventory", id);
      });
      return json({ ok: true, message: "Contagem cancelada sem ajustes." });
    }

    return notFoundAction();
  },
});
