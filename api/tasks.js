// Trabalho em equipe: tarefas entre contas, comentários e registros especiais (admin).
//   GET  /api/tasks?action=list | get | people | comments | specials | activity
//   POST /api/tasks?action=save | status | delete | comment | comment-delete | mark
import { getContext } from "./_lib/auth.js";
import { Fields } from "./_lib/biz.js";
import { audit, one, query, tx } from "./_lib/db.js";
import { isEmailConfigured, sendActionEmail } from "./_lib/email.js";
import { fileUrl, HttpError, json, notFoundAction, originOf, readJson, requireUuid, route } from "./_lib/http.js";
import { can, formatDate, formatMoney, NOTE_ENTITIES, TASK_CATEGORIES, TASK_PRIORITIES, TASK_STATUS } from "../src/shared.js";

const TASK_SELECT = `
  select t.*, a.name as assigned_name, a.avatar_file_id as assigned_avatar, c.name as created_name,
         (select count(*)::int from comments k where k.entity = 'task' and k.entity_id = t.id and k.deleted_at is null) as comment_count
    from tasks t
    left join users a on a.id = t.assigned_to
    left join users c on c.id = t.created_by`;

const shapeTask = (t, ctx) => ({
  id: t.id,
  title: t.title,
  description: t.description,
  category: t.category,
  priority: t.priority,
  status: t.status,
  dueDate: t.due_date,
  dueTime: t.due_time,
  entity: t.entity,
  entityId: t.entity_id,
  assignedTo: t.assigned_to,
  assignedName: t.assigned_name,
  assignedImage: fileUrl(t.assigned_avatar),
  createdBy: t.created_by,
  createdName: t.created_name,
  createdAt: t.created_at,
  completedAt: t.completed_at,
  commentCount: t.comment_count,
  late: Boolean(t.due_date && t.due_date < ctx.today && ["aberta", "andamento"].includes(t.status)),
  mine: t.assigned_to === ctx.userId,
  sentByMe: t.created_by === ctx.userId,
  canEdit: t.created_by === ctx.userId || ctx.role === "proprietario",
});

/** Quem vê uma tarefa: quem enviou, o responsável e o administrador. */
const canSee = (t, ctx) => ctx.role === "proprietario" || t.created_by === ctx.userId || t.assigned_to === ctx.userId;

async function notify(db, ctx, userId, { title, body, link, key }) {
  if (!userId || userId === ctx.userId) return;
  await db.query(
    `insert into notifications (company_id, user_id, type, title, body, link, dedupe_key) values ($1,$2,'tarefa',$3,$4,$5,$6)
     on conflict (user_id, dedupe_key) do nothing`,
    [ctx.companyId, userId, title.slice(0, 160), body ? body.slice(0, 300) : null, link, key],
  );
}

/** Rótulo do registro ligado (compra #12, fornecedor X…), conferindo que é da empresa. */
async function entityLabel(db, companyId, entity, id) {
  if (!entity || !id) return null;
  if (entity === "purchase") {
    const r = await db.one("select o.number, s.trade_name from purchase_orders o join suppliers s on s.id = o.supplier_id where o.id = $1 and o.company_id = $2", [id, companyId]);
    return r ? { label: `Compra #${r.number} · ${r.trade_name}`, href: `/compras/${id}` } : null;
  }
  if (entity === "entry") {
    const r = await db.one("select description, amount, due_date from financial_entries where id = $1 and company_id = $2", [id, companyId]);
    return r ? { label: `${r.description} · ${formatMoney(r.amount)} · ${formatDate(r.due_date)}`, href: `/financeiro/${id}` } : null;
  }
  if (entity === "supplier") {
    const r = await db.one("select trade_name from suppliers where id = $1 and company_id = $2", [id, companyId]);
    return r ? { label: r.trade_name, href: `/fornecedores/${id}` } : null;
  }
  if (entity === "product") {
    const r = await db.one("select name from products where id = $1 and company_id = $2", [id, companyId]);
    return r ? { label: r.name, href: `/produtos/${id}` } : null;
  }
  return null;
}

/** Acesso a comentários/especiais de um registro: mesmo módulo do registro. */
async function entityAccess(db, ctx, entity, id, level = "read") {
  const def = NOTE_ENTITIES[entity];
  if (!def) throw new HttpError(400, "Tipo de registro inválido.");
  requireUuid(id, def.label);
  if (!can(ctx.role, def.module, level === "write" && entity !== "task" ? "read" : level)) throw new HttpError(403, "Você não tem acesso a este registro.");
  const row = await db.one(`select * from ${def.table} where id = $1 and company_id = $2`, [id, ctx.companyId]);
  if (!row) throw new HttpError(404, `${def.label} não encontrado.`);
  if (entity === "task" && !canSee(row, ctx)) throw new HttpError(403, "Esta tarefa é de outras pessoas.");
  return row;
}

const db0 = { one, query };

export const { GET, POST } = route({
  async GET(request, { action, url }) {
    const p = (k) => url.searchParams.get(k) || "";

    if (action === "people") {
      const ctx = await getContext(request, "tarefas");
      const r = await query(
        `select u.id, u.name, u.avatar_file_id, m.role from memberships m join users u on u.id = m.user_id
          where m.company_id = $1 and m.status = 'active' and u.blocked_at is null order by u.name`,
        [ctx.companyId],
      );
      return json({ people: r.rows.map((x) => ({ id: x.id, name: x.name, role: x.role, image: fileUrl(x.avatar_file_id), me: x.id === ctx.userId })) });
    }

    if (action === "list") {
      const ctx = await getContext(request, "tarefas");
      const box = p("caixa") || "minhas"; // minhas | enviadas | todas
      const status = p("status"); // abertas | concluidas | (vazio = todas)
      if (box === "todas" && ctx.role !== "proprietario") throw new HttpError(403, "Só o administrador vê todas as tarefas.");
      const r = await query(
        `${TASK_SELECT}
          where t.company_id = $1
            and ($2 <> 'minhas' or t.assigned_to = $3)
            and ($2 <> 'enviadas' or t.created_by = $3)
            and ($4 = '' or ($4 = 'abertas' and t.status in ('aberta','andamento')) or ($4 = 'concluidas' and t.status in ('concluida','cancelada')))
            and ($5 = '' or t.category = $5)
            and ($6 = '' or t.assigned_to::text = $6)
          order by case when t.status in ('aberta','andamento') then 0 else 1 end,
                   case t.priority when 'urgente' then 0 when 'alta' then 1 when 'normal' then 2 else 3 end,
                   t.due_date nulls last, t.created_at desc
          limit 500`,
        [ctx.companyId, box, ctx.userId, status, p("categoria"), p("pessoa")],
      );
      const counts = await one(
        `select count(*) filter (where assigned_to = $2 and status in ('aberta','andamento'))::int as minhas,
                count(*) filter (where created_by = $2 and status in ('aberta','andamento'))::int as enviadas,
                count(*) filter (where assigned_to = $2 and status in ('aberta','andamento') and due_date < $3)::int as atrasadas
           from tasks where company_id = $1`,
        [ctx.companyId, ctx.userId, ctx.today],
      );
      return json({ tasks: r.rows.map((t) => shapeTask(t, ctx)), counts });
    }

    if (action === "get") {
      const ctx = await getContext(request, "tarefas");
      const id = requireUuid(p("id"), "Tarefa");
      const t = await one(`${TASK_SELECT} where t.id = $1 and t.company_id = $2`, [id, ctx.companyId]);
      if (!t) throw new HttpError(404, "Tarefa não encontrada.");
      if (!canSee(t, ctx)) throw new HttpError(403, "Esta tarefa é de outras pessoas.");
      const link = await entityLabel(db0, ctx.companyId, t.entity, t.entity_id);
      return json({ task: { ...shapeTask(t, ctx), link } });
    }

    if (action === "comments") {
      const ctx = await getContext(request);
      const entity = p("entity");
      const id = p("id");
      await entityAccess(db0, ctx, entity, id);
      const [r, mark] = await Promise.all([
        query(
          `select k.id, k.body, k.created_at, k.created_by, u.name, u.avatar_file_id from comments k left join users u on u.id = k.created_by
            where k.company_id = $1 and k.entity = $2 and k.entity_id = $3 and k.deleted_at is null order by k.created_at`,
          [ctx.companyId, entity, id],
        ),
        one("select note, created_at from marks where company_id = $1 and entity = $2 and entity_id = $3", [ctx.companyId, entity, id]),
      ]);
      return json({
        comments: r.rows.map((c) => ({
          id: c.id,
          body: c.body,
          createdAt: c.created_at,
          name: c.name ?? "Conta excluída",
          image: fileUrl(c.avatar_file_id),
          mine: c.created_by === ctx.userId,
          canDelete: c.created_by === ctx.userId || ctx.role === "proprietario",
        })),
        special: Boolean(mark),
        specialNote: mark?.note ?? null,
        canMark: ctx.role === "proprietario",
      });
    }

    // Admin: tudo o que foi marcado como especial.
    if (action === "specials") {
      const ctx = await getContext(request, "admin");
      const r = await query(
        `select m.entity, m.entity_id, m.note, m.created_at, u.name as marked_by,
                (select count(*)::int from comments k where k.entity = m.entity and k.entity_id = m.entity_id and k.deleted_at is null) as comments,
                case m.entity
                  when 'entry' then (select e.kind || '|' || e.description || '|' || e.amount || '|' || e.due_date from financial_entries e where e.id = m.entity_id)
                  when 'purchase' then (select 'compra|Compra #' || o.number || ' · ' || s.trade_name || '|' ||
                      ((select coalesce(sum(i.qty * i.unit_price), 0) from purchase_items i where i.order_id = o.id) - o.discount + o.freight) || '|' || o.order_date
                      from purchase_orders o join suppliers s on s.id = o.supplier_id where o.id = m.entity_id)
                  when 'supplier' then (select 'fornecedor|' || s.trade_name || '||' from suppliers s where s.id = m.entity_id)
                  when 'product' then (select 'produto|' || p.name || '||' from products p where p.id = m.entity_id)
                end as info
           from marks m left join users u on u.id = m.created_by
          where m.company_id = $1 order by m.created_at desc limit 300`,
        [ctx.companyId],
      );
      const HREF = { entry: "/financeiro/", purchase: "/compras/", supplier: "/fornecedores/", product: "/produtos/" };
      return json({
        specials: r.rows
          .filter((x) => x.info)
          .map((x) => {
            const [kind, title, amount, date] = x.info.split("|");
            return { entity: x.entity, id: x.entity_id, kind, title, amount: amount ? Number(amount) : null, date: date || null, note: x.note, markedAt: x.created_at, markedBy: x.marked_by, comments: x.comments, href: HREF[x.entity] + x.entity_id };
          }),
      });
    }

    // Admin: registro de atividades (auditoria).
    if (action === "activity") {
      const ctx = await getContext(request, "admin");
      const r = await query(
        `select a.id, a.action, a.entity, a.entity_id, a.data, a.created_at, u.name from audit_logs a left join users u on u.id = a.user_id
          where a.company_id = $1 and ($2 = '' or a.user_id::text = $2) and ($3 = '' or a.entity = $3)
          order by a.created_at desc limit 300`,
        [ctx.companyId, p("pessoa"), p("tipo")],
      );
      return json({ items: r.rows });
    }

    return notFoundAction();
  },

  async POST(request, { action }) {
    const body = await readJson(request);

    if (action === "save") {
      const ctx = await getContext(request, "tarefas", "write");
      const f = new Fields(body);
      const id = body.id ? requireUuid(body.id, "Tarefa") : null;
      const title = f.text("title", { required: true, max: 160, label: "O título" });
      const description = f.text("description", { max: 4000 });
      const category = f.oneOf("category", Object.keys(TASK_CATEGORIES), { required: true, label: "O assunto" });
      const priority = f.oneOf("priority", Object.keys(TASK_PRIORITIES), { fallback: "normal" });
      const assignedTo = f.id("assignedTo", { required: true, label: "Para quem" });
      const dueDate = f.date("dueDate", { label: "O prazo" });
      const dueTime = /^\d{2}:\d{2}$/.test(String(body.dueTime ?? "")) ? body.dueTime : null;
      const entity = body.entity && NOTE_ENTITIES[body.entity] && body.entity !== "task" ? body.entity : null;
      const entityId = entity ? f.id("entityId", { label: "O registro" }) : null;
      f.check();
      const result = await tx(async (db) => {
        const member = await db.one(
          "select u.id, u.name, u.email from memberships m join users u on u.id = m.user_id where m.company_id = $1 and m.user_id = $2 and m.status = 'active' and u.blocked_at is null",
          [ctx.companyId, assignedTo],
        );
        if (!member) throw new HttpError(400, "Escolha uma pessoa ativa da equipe.", { fields: { assignedTo: "Pessoa inválida" } });
        if (entity && entityId && !(await entityLabel(db, ctx.companyId, entity, entityId))) throw new HttpError(400, "Registro ligado não encontrado.");
        let taskId = id;
        let reassigned = false;
        if (id) {
          const t = await db.one("select * from tasks where id = $1 and company_id = $2 for update", [id, ctx.companyId]);
          if (!t) throw new HttpError(404, "Tarefa não encontrada.");
          if (t.created_by !== ctx.userId && ctx.role !== "proprietario") throw new HttpError(403, "Só quem enviou a tarefa pode editá-la.");
          reassigned = t.assigned_to !== assignedTo;
          await db.query(
            `update tasks set title = $3, description = $4, category = $5, priority = $6, assigned_to = $7, due_date = $8, due_time = $9,
               entity = $10, entity_id = $11, updated_at = now() where id = $1 and company_id = $2`,
            [id, ctx.companyId, title, description, category, priority, assignedTo, dueDate, dueTime, entity, entityId],
          );
        } else {
          const r = await db.one(
            `insert into tasks (company_id, title, description, category, priority, assigned_to, due_date, due_time, entity, entity_id, created_by)
             values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11) returning id`,
            [ctx.companyId, title, description, category, priority, assignedTo, dueDate, dueTime, entity, entityId, ctx.userId],
          );
          taskId = r.id;
          reassigned = true;
        }
        if (reassigned) {
          await notify(db, ctx, assignedTo, {
            title: `${priority === "urgente" ? "Urgente: " : ""}Nova tarefa: ${title}`,
            body: `${ctx.user.name} · ${TASK_CATEGORIES[category]}${dueDate ? ` · até ${formatDate(dueDate)}` : ""}`,
            link: `/tarefas/${taskId}`,
            key: `task:${taskId}:assign:${assignedTo}`,
          });
        }
        await audit(db, ctx, id ? "update" : "create", "task", taskId, { title, assignedTo });
        return { taskId, reassigned, member };
      });
      // E-mail opcional para o responsável (quando o e-mail estiver configurado).
      if (result.reassigned && isEmailConfigured() && result.member.id !== ctx.userId) {
        sendActionEmail({
          to: result.member.email,
          subject: "Nova tarefa",
          title: title,
          body: `${ctx.user.name} enviou uma tarefa para você (${TASK_CATEGORIES[category]})${dueDate ? `, com prazo em ${formatDate(dueDate)}` : ""}.`,
          cta: "Abrir tarefa",
          url: `${originOf(request)}/tarefas/${result.taskId}`,
        }).catch((e) => console.warn("[tasks] email", e?.message));
      }
      return json({ ok: true, id: result.taskId, message: id ? "Tarefa atualizada." : `Tarefa enviada para ${result.member.name}.` });
    }

    if (action === "status") {
      const ctx = await getContext(request, "tarefas", "write");
      const id = requireUuid(body.id, "Tarefa");
      const status = body.status;
      if (!TASK_STATUS[status]) throw new HttpError(400, "Situação inválida.");
      await tx(async (db) => {
        const t = await db.one("select * from tasks where id = $1 and company_id = $2 for update", [id, ctx.companyId]);
        if (!t) throw new HttpError(404, "Tarefa não encontrada.");
        if (!canSee(t, ctx)) throw new HttpError(403, "Esta tarefa é de outras pessoas.");
        if (status === "cancelada" && t.created_by !== ctx.userId && ctx.role !== "proprietario") throw new HttpError(403, "Só quem enviou pode cancelar.");
        const done = status === "concluida";
        await db.query(
          "update tasks set status = $3, completed_at = case when $4 then now() else null end, completed_by = case when $4 then $5::uuid else null end, updated_at = now() where id = $1 and company_id = $2",
          [id, ctx.companyId, status, done, ctx.userId],
        );
        const other = ctx.userId === t.assigned_to ? t.created_by : t.assigned_to;
        await notify(db, ctx, other, {
          title: `${TASK_STATUS[status].label}: ${t.title}`,
          body: `${ctx.user.name} mudou a situação da tarefa.`,
          link: `/tarefas/${id}`,
          key: `task:${id}:status:${status}:${Date.now()}`,
        });
        await audit(db, ctx, "status", "task", id, { status });
      });
      return json({ ok: true, message: status === "concluida" ? "Tarefa concluída." : `Tarefa: ${TASK_STATUS[status].label.toLowerCase()}.` });
    }

    if (action === "delete") {
      const ctx = await getContext(request, "tarefas", "write");
      const id = requireUuid(body.id, "Tarefa");
      await tx(async (db) => {
        const t = await db.one("select * from tasks where id = $1 and company_id = $2 for update", [id, ctx.companyId]);
        if (!t) throw new HttpError(404, "Tarefa não encontrada.");
        if (t.created_by !== ctx.userId && ctx.role !== "proprietario") throw new HttpError(403, "Só quem enviou pode excluir.");
        await db.query("delete from tasks where id = $1", [id]);
        await db.query("delete from comments where company_id = $1 and entity = 'task' and entity_id = $2", [ctx.companyId, id]);
        await audit(db, ctx, "delete", "task", id, { title: t.title });
      });
      return json({ ok: true, message: "Tarefa excluída." });
    }

    if (action === "comment") {
      const ctx = await getContext(request);
      const entity = body.entity;
      const text = String(body.body ?? "").trim().slice(0, 4000);
      if (!text) throw new HttpError(400, "Escreva o comentário.");
      await tx(async (db) => {
        const row = await entityAccess(db, ctx, entity, body.id, "write");
        await db.query("insert into comments (company_id, entity, entity_id, body, created_by) values ($1,$2,$3,$4,$5)", [ctx.companyId, entity, body.id, text, ctx.userId]);
        if (entity === "task") {
          for (const uid of new Set([row.created_by, row.assigned_to])) {
            await notify(db, ctx, uid, {
              title: `Comentário em: ${row.title}`,
              body: `${ctx.user.name}: ${text.slice(0, 140)}`,
              link: `/tarefas/${row.id}`,
              key: `task:${row.id}:comment:${Date.now()}:${uid}`,
            });
          }
        }
        await audit(db, ctx, "comment", entity, body.id);
      });
      return json({ ok: true, message: "Comentário adicionado." });
    }

    if (action === "comment-delete") {
      const ctx = await getContext(request);
      const id = requireUuid(body.id, "Comentário");
      await tx(async (db) => {
        const c = await db.one("select * from comments where id = $1 and company_id = $2 and deleted_at is null", [id, ctx.companyId]);
        if (!c) throw new HttpError(404, "Comentário não encontrado.");
        if (c.created_by !== ctx.userId && ctx.role !== "proprietario") throw new HttpError(403, "Só o autor ou o administrador podem apagar.");
        await db.query("update comments set deleted_at = now() where id = $1", [id]);
        await audit(db, ctx, "delete_comment", c.entity, c.entity_id);
      });
      return json({ ok: true, message: "Comentário apagado." });
    }

    // Admin: marca/desmarca um registro como especial (com observação opcional).
    if (action === "mark") {
      const ctx = await getContext(request, "admin", "write");
      const entity = body.entity;
      const on = body.special !== false;
      const note = String(body.note ?? "").trim().slice(0, 300) || null;
      await tx(async (db) => {
        await entityAccess(db, ctx, entity, body.id);
        if (on) {
          await db.query(
            `insert into marks (company_id, entity, entity_id, note, created_by) values ($1,$2,$3,$4,$5)
             on conflict (company_id, entity, entity_id) do update set note = excluded.note`,
            [ctx.companyId, entity, body.id, note, ctx.userId],
          );
        } else {
          await db.query("delete from marks where company_id = $1 and entity = $2 and entity_id = $3", [ctx.companyId, entity, body.id]);
        }
        await audit(db, ctx, on ? "mark" : "unmark", entity, body.id);
      });
      return json({ ok: true, message: on ? "Marcado como especial." : "Especial removido." });
    }

    return notFoundAction();
  },
});
