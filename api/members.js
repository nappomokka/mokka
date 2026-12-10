// Equipe: membros, convites e funções.
//   GET  /api/members?action=list | invite-info&token= | pending
//   POST /api/members?action=invite | revoke | update | remove | accept | block | unblock | delete-account | change-email
import { getContext, getUser, hashToken, newToken, rateLimit, requireUser, verifyPassword } from "./_lib/auth.js";
import { audit, one, query, tx } from "./_lib/db.js";
import { isEmailConfigured, requireEmailVerification, sendActionEmail } from "./_lib/email.js";
import { fileUrl, HttpError, json, notFoundAction, originOf, readJson, requireUuid, route } from "./_lib/http.js";
import { emailSchema, isRole, ROLE_LABELS } from "../src/shared.js";

const INVITE_DAYS = 7;

/** A empresa precisa ficar com pelo menos um proprietário ativo. */
async function assertOwnerRemains(db, companyId) {
  const r = await db.one(
    "select count(*)::int as n from memberships where company_id = $1 and role = 'proprietario' and status = 'active'",
    [companyId],
  );
  if (r.n < 1) throw new HttpError(400, "A empresa precisa ter pelo menos um proprietário ativo.");
}

export const { GET, POST } = route({
  async GET(request, { action, url }) {
    if (action === "list") {
      const ctx = await getContext(request, "usuarios", "write");
      const members = await query(
        `select m.id, m.role, m.status, m.created_at, u.id as user_id, u.name, u.email, u.avatar_file_id, u.blocked_at,
                (select max(s.last_seen_at) from sessions s where s.user_id = u.id) as last_seen_at
           from memberships m join users u on u.id = m.user_id
          where m.company_id = $1 order by u.name`,
        [ctx.companyId],
      );
      const invites = await query(
        `select id, email, role, expires_at, expires_at < now() as expired from invitations
          where company_id = $1 and accepted_at is null and revoked_at is null order by created_at`,
        [ctx.companyId],
      );
      return json({
        members: members.rows.map((m) => ({
          id: m.id,
          name: m.name,
          email: m.email,
          role: m.role,
          status: m.status,
          blocked: Boolean(m.blocked_at),
          lastSeenAt: m.last_seen_at,
          since: m.created_at,
          image: fileUrl(m.avatar_file_id),
          isMe: m.user_id === ctx.userId,
        })),
        invites: invites.rows,
      });
    }

    if (action === "invite-info") {
      const token = url.searchParams.get("token") || "";
      const invite = await one(
        `select i.email, i.role, i.expires_at, i.accepted_at, i.revoked_at, c.trade_name as company, u.name as inviter
           from invitations i join companies c on c.id = i.company_id left join users u on u.id = i.invited_by
          where i.token_hash = $1`,
        [hashToken(token)],
      );
      const user = await getUser(request);
      if (!invite || invite.revoked_at || invite.accepted_at || new Date(invite.expires_at) < new Date()) {
        return json({ valid: false, used: Boolean(invite?.accepted_at) });
      }
      return json({
        valid: true,
        email: invite.email,
        role: invite.role,
        company: invite.company,
        inviter: invite.inviter,
        loggedEmail: user?.email ?? null,
      });
    }

    if (action === "pending") {
      const user = await requireUser(request);
      const r = await query(
        `select i.id, i.role, c.trade_name as company from invitations i join companies c on c.id = i.company_id
          where lower(i.email) = lower($1) and i.accepted_at is null and i.revoked_at is null and i.expires_at > now()`,
        [user.email],
      );
      return json({ invites: r.rows });
    }

    return notFoundAction();
  },

  async POST(request, { action }) {
    const body = await readJson(request);

    if (action === "accept") {
      const user = await requireUser(request);
      if (!user.email_verified && requireEmailVerification()) throw new HttpError(403, "Confirme seu e-mail antes de aceitar o convite.");
      const byToken = typeof body.token === "string" && body.token.length > 10;
      const ref = byToken ? hashToken(body.token) : requireUuid(body.id, "Convite");
      const companyId = await tx(async (db) => {
        const invite = await db.one(
          `select * from invitations where ${byToken ? "token_hash" : "id"} = $1
             and accepted_at is null and revoked_at is null and expires_at > now() for update`,
          [ref],
        );
        if (!invite) throw new HttpError(400, "Convite inválido, expirado ou já utilizado.");
        if (invite.email.toLowerCase() !== user.email.toLowerCase()) {
          throw new HttpError(403, `Este convite foi enviado para ${invite.email}. Entre com essa conta para aceitar.`);
        }
        await db.query(
          `insert into memberships (company_id, user_id, role) values ($1,$2,$3)
           on conflict (company_id, user_id) do update set role = excluded.role, status = 'active'`,
          [invite.company_id, user.id, invite.role],
        );
        await db.query("update invitations set accepted_at = now(), accepted_by = $2 where id = $1", [invite.id, user.id]);
        await db.query(
          `insert into notifications (company_id, user_id, type, title, body, link, dedupe_key)
           select $1, m.user_id, 'invitation_accepted', $2, $3, '/configuracoes/usuarios', $4
             from memberships m where m.company_id = $1 and m.role = 'proprietario' and m.status = 'active' and m.user_id <> $5
           on conflict (user_id, dedupe_key) do nothing`,
          [invite.company_id, `${user.name} entrou na equipe`, `Convite aceito por ${user.email}.`, `invite:${invite.id}`, user.id],
        );
        await db.query("update users set last_company_id = $2 where id = $1", [user.id, invite.company_id]);
        await audit(db, { companyId: invite.company_id, userId: user.id }, "accept", "invitation", invite.id, { role: invite.role });
        return invite.company_id;
      });
      return json({ ok: true, companyId });
    }

    const ctx = await getContext(request, "usuarios", "write");

    if (action === "invite") {
      const email = emailSchema.safeParse(body.email ?? "");
      if (!email.success) throw new HttpError(400, "E-mail inválido.", { fields: { email: "E-mail inválido" } });
      if (!isRole(body.role)) throw new HttpError(400, "Escolha a função.", { fields: { role: "Escolha a função" } });
      const member = await one(
        "select 1 from memberships m join users u on u.id = m.user_id where m.company_id = $1 and lower(u.email) = $2",
        [ctx.companyId, email.data],
      );
      if (member) throw new HttpError(409, "Esta pessoa já faz parte da equipe.", { fields: { email: "Já é membro" } });
      const token = newToken();
      await tx(async (db) => {
        const inv = await db.one(
          `insert into invitations (company_id, email, role, token_hash, invited_by, expires_at)
           values ($1,$2,$3,$4,$5, now() + make_interval(days => $6))
           on conflict (company_id, lower(email)) where accepted_at is null and revoked_at is null
           do update set role = excluded.role, token_hash = excluded.token_hash, invited_by = excluded.invited_by, expires_at = excluded.expires_at
           returning id`,
          [ctx.companyId, email.data, body.role, hashToken(token), ctx.userId, INVITE_DAYS],
        );
        await audit(db, ctx, "create", "invitation", inv.id, { role: body.role });
      });
      const link = `${originOf(request)}/convite/${token}`;
      let message = "Convite enviado por e-mail.";
      try {
        const { delivered } = await sendActionEmail({
          to: email.data,
          subject: `Convite para ${ctx.company.trade_name}`,
          title: `Você foi convidado para ${ctx.company.trade_name}`,
          body: `${ctx.user.name} convidou você como ${ROLE_LABELS[body.role]}. O convite vale por ${INVITE_DAYS} dias.`,
          cta: "Aceitar convite",
          url: link,
        });
        if (!delivered) message = "E-mail não configurado: copie o link e envie para a pessoa.";
      } catch {
        message = isEmailConfigured()
          ? "Não foi possível enviar o e-mail agora. Copie o link e envie para a pessoa."
          : "E-mail não configurado: copie o link e envie para a pessoa.";
      }
      return json({ ok: true, message, link });
    }

    if (action === "revoke") {
      const id = requireUuid(body.id, "Convite");
      await tx(async (db) => {
        await db.query("update invitations set revoked_at = now() where id = $1 and company_id = $2 and accepted_at is null", [id, ctx.companyId]);
        await audit(db, ctx, "revoke", "invitation", id);
      });
      return json({ ok: true, message: "Convite cancelado." });
    }

    // Admin: troca o e-mail de login (o próprio ou o de alguém da equipe). Pede a senha do administrador.
    if (action === "change-email") {
      if (ctx.role !== "proprietario") throw new HttpError(403, "Só o administrador pode trocar e-mails de login.");
      const id = requireUuid(body.id, "Membro");
      const email = emailSchema.safeParse(body.email ?? "");
      if (!email.success) throw new HttpError(400, "E-mail inválido.", { fields: { email: "E-mail inválido" } });
      await rateLimit(`email-change:${ctx.userId}`, 10, 15);
      const admin = await one("select password_hash from users where id = $1", [ctx.userId]);
      if (!admin?.password_hash || !(await verifyPassword(String(body.password ?? ""), admin.password_hash))) {
        throw new HttpError(400, "Senha incorreta.", { fields: { password: "Senha incorreta" } });
      }
      const result = await tx(async (db) => {
        const target = await db.one(
          "select m.user_id, u.name, u.email from memberships m join users u on u.id = m.user_id where m.id = $1 and m.company_id = $2 for update of u",
          [id, ctx.companyId],
        );
        if (!target) throw new HttpError(404, "Conta não encontrada.");
        const newEmail = email.data;
        if (newEmail.toLowerCase() === target.email.toLowerCase()) throw new HttpError(400, "Esse já é o e-mail de login.", { fields: { email: "É o mesmo e-mail" } });
        // Quem também usa outra empresa (que você não administra) troca o próprio e-mail.
        if (target.user_id !== ctx.userId) {
          const other = await db.one(
            `select count(*)::int as n from memberships m
              where m.user_id = $1 and m.company_id <> $2
                and not exists (select 1 from memberships a where a.company_id = m.company_id and a.user_id = $3 and a.role = 'proprietario' and a.status = 'active')`,
            [target.user_id, ctx.companyId, ctx.userId],
          );
          if (other.n > 0) throw new HttpError(403, `${target.name} também usa outra empresa no sistema. Só a própria pessoa pode trocar o e-mail.`);
        }
        const taken = await db.one("select 1 as x from users where lower(email) = lower($1) and id <> $2", [newEmail, target.user_id]);
        if (taken) throw new HttpError(409, "Já existe uma conta com esse e-mail.", { fields: { email: "E-mail já usado" } });
        await db.query("update users set email = $2, email_verified = true, updated_at = now() where id = $1", [target.user_id, newEmail]);
        // Convites e links de senha antigos deixam de valer; a pessoa continua logada nos aparelhos atuais.
        await db.query("delete from auth_tokens where user_id = $1", [target.user_id]);
        await audit(db, ctx, "update", "account_email", target.user_id, { from: target.email, to: newEmail });
        return { ...target, newEmail };
      });
      // Avisa o e-mail antigo (segurança), se o envio de e-mail estiver configurado.
      await sendActionEmail({
        to: result.email,
        subject: "Seu e-mail de login foi alterado",
        title: "E-mail de login alterado",
        body: `O e-mail de login da sua conta foi trocado para ${result.newEmail}${result.user_id === ctx.userId ? "" : " pelo administrador da empresa"}. Se você não reconhece essa mudança, fale com o administrador.`,
        cta: "Entrar",
        url: `${originOf(request)}/entrar`,
      }).catch(() => {});
      return json({ ok: true, message: `E-mail de ${result.name} trocado para ${result.newEmail}. O próximo login já usa o novo e-mail.` });
    }

    // Admin: bloquear (sem login), desbloquear e excluir a conta da pessoa.
    if (action === "block" || action === "unblock" || action === "delete-account") {
      const id = requireUuid(body.id, "Membro");
      const msg = await tx(async (db) => {
        const target = await db.one(
          "select m.*, u.name, u.email from memberships m join users u on u.id = m.user_id where m.id = $1 and m.company_id = $2 for update",
          [id, ctx.companyId],
        );
        if (!target) throw new HttpError(404, "Conta não encontrada.");
        if (target.user_id === ctx.userId) throw new HttpError(400, "Você não pode bloquear nem excluir a própria conta.");
        if (action === "block") {
          await db.query("update memberships set status = 'disabled' where id = $1", [id]);
          await db.query("update users set blocked_at = now() where id = $1", [target.user_id]);
          await db.query("delete from sessions where user_id = $1", [target.user_id]);
        } else if (action === "unblock") {
          await db.query("update memberships set status = 'active' where id = $1", [id]);
          await db.query("update users set blocked_at = null where id = $1", [target.user_id]);
        } else {
          await db.query("delete from memberships where id = $1", [id]);
          const other = await db.one("select count(*)::int as n from memberships where user_id = $1", [target.user_id]);
          if (other.n === 0) await db.query("delete from users where id = $1", [target.user_id]);
          else await db.query("delete from sessions where user_id = $1", [target.user_id]);
        }
        await assertOwnerRemains(db, ctx.companyId);
        await audit(db, ctx, action, "account", target.user_id, { name: target.name });
        return action === "block" ? `${target.name} bloqueado(a): não consegue mais entrar.` : action === "unblock" ? `${target.name} desbloqueado(a).` : `Conta de ${target.name} excluída.`;
      });
      return json({ ok: true, message: msg });
    }

    if (action === "update" || action === "remove") {
      const id = requireUuid(body.id, "Membro");
      if (action === "update") {
        if (body.role !== undefined && !isRole(body.role)) throw new HttpError(400, "Função inválida.");
        if (body.status !== undefined && !["active", "disabled"].includes(body.status)) throw new HttpError(400, "Situação inválida.");
      }
      await tx(async (db) => {
        const target = await db.one("select * from memberships where id = $1 and company_id = $2 for update", [id, ctx.companyId]);
        if (!target) throw new HttpError(404, "Membro não encontrado.");
        if (target.user_id === ctx.userId) throw new HttpError(400, "Você não pode alterar o próprio acesso.");
        if (action === "remove") {
          await db.query("delete from memberships where id = $1", [id]);
        } else {
          await db.query("update memberships set role = coalesce($2, role), status = coalesce($3, status) where id = $1", [
            id,
            body.role ?? null,
            body.status ?? null,
          ]);
        }
        await assertOwnerRemains(db, ctx.companyId);
        await audit(db, ctx, action === "remove" ? "delete" : "update", "membership", id, action === "update" ? { role: body.role, status: body.status } : null);
      });
      return json({ ok: true, message: action === "remove" ? "Membro removido da empresa." : "Acesso atualizado." });
    }

    return notFoundAction();
  },
});
