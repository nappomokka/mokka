// Tarefas entre as contas da equipe.
import AddRounded from "@mui/icons-material/AddRounded";
import AssignmentTurnedInOutlined from "@mui/icons-material/AssignmentTurnedInOutlined";
import ChatBubbleOutlineRounded from "@mui/icons-material/ChatBubbleOutlineRounded";
import CheckRounded from "@mui/icons-material/CheckRounded";
import EditRounded from "@mui/icons-material/EditRounded";
import PlayArrowRounded from "@mui/icons-material/PlayArrowRounded";
import Alert from "@mui/material/Alert";
import Avatar from "@mui/material/Avatar";
import Box from "@mui/material/Box";
import Button from "@mui/material/Button";
import ButtonBase from "@mui/material/ButtonBase";
import Card from "@mui/material/Card";
import Dialog from "@mui/material/Dialog";
import DialogActions from "@mui/material/DialogActions";
import DialogContent from "@mui/material/DialogContent";
import DialogTitle from "@mui/material/DialogTitle";
import Divider from "@mui/material/Divider";
import MenuItem from "@mui/material/MenuItem";
import Stack from "@mui/material/Stack";
import Tab from "@mui/material/Tab";
import Tabs from "@mui/material/Tabs";
import TextField from "@mui/material/TextField";
import Typography from "@mui/material/Typography";
import { Fragment, useState } from "react";
import { Link, Route, Routes, useNavigate, useParams, useSearchParams } from "react-router-dom";
import { api } from "./api";
import { useSession } from "./App";
import { NotesPanel } from "./Notes";
import { formatDate, formatDateTime, initials, ROLE_LABELS, TASK_CATEGORIES, TASK_PRIORITIES, TASK_STATUS } from "./shared";
import { ConfirmDialog, DateField, demoDate, DemoFill, demoInt, demoPick, EmptyState, FieldGrid, InfoGrid, Loading, PageHeader, Section, StatusChip, SubmitButton, useApi, useToast } from "./ui";

/* ---------- Formulário (também usado a partir de compras e lançamentos) ---------- */

const DEMO_TASKS = [
  { title: "Conferir a entrega do Frigorífico Boi Bom", category: "recebimento", description: "Pesar as peças de picanha e fraldinha e conferir a validade antes de assinar." },
  { title: "Trocar o filtro da coifa da cozinha", category: "manutencao", description: "O filtro está saturado. Chamar o técnico de sempre e pedir nota fiscal." },
  { title: "Pagar o boleto do Atacado Santista", category: "financeiro", description: "Vence na sexta. Conferir se o valor bate com o pedido." },
  { title: "Fazer o inventário do bar", category: "estoque", description: "Contar destilados, vinhos e cervejas long neck. Lançar no Mokka ao terminar." },
  { title: "Montar a escala do fim de semana", category: "equipe", description: "Sexta e sábado com reforço no salão a partir das 19h." },
  { title: "Postar o prato do dia no Instagram", category: "marketing", description: "Foto do risoto de camarão com luz natural, antes das 11h." },
  { title: "Renovar o alvará de funcionamento", category: "vistorias", description: "Separar os documentos e agendar com o despachante." },
  { title: "Pedir orçamento de gelo para o evento", category: "eventos", description: "Evento de 120 pessoas no sábado. Pedir 3 orçamentos." },
];

export function TaskDialog({ open, onClose, initial, preset, onSaved }) {
  const toast = useToast();
  const { data: people } = useApi("/api/tasks?action=people");
  const [v, setV] = useState(() => ({
    title: initial?.title ?? preset?.title ?? "",
    description: initial?.description ?? preset?.description ?? "",
    category: initial?.category ?? preset?.category ?? "",
    priority: initial?.priority ?? "normal",
    assignedTo: initial?.assignedTo ?? "",
    dueDate: initial?.dueDate ?? preset?.dueDate ?? "",
    dueTime: initial?.dueTime ?? "",
    entity: initial?.entity ?? preset?.entity ?? null,
    entityId: initial?.entityId ?? preset?.entityId ?? null,
  }));
  const [errors, setErrors] = useState({});
  const [pending, setPending] = useState(false);
  const set = (k) => (e) => setV((x) => ({ ...x, [k]: e?.target ? e.target.value : e }));
  const fillDemo = () => {
    const t = demoPick(DEMO_TASKS);
    const person = demoPick(people?.people ?? []);
    setV((x) => ({ ...x, title: t.title, category: t.category, description: t.description, assignedTo: person?.id ?? x.assignedTo, dueDate: demoDate(demoInt(1, 7)), priority: demoPick(Object.keys(TASK_PRIORITIES)) }));
    setErrors({});
  };

  async function submit(e) {
    e.preventDefault();
    setPending(true);
    setErrors({});
    try {
      const res = await api("/api/tasks?action=save", { body: { ...v, id: initial?.id } });
      toast({ message: res.message });
      onSaved?.(res.id);
      onClose();
    } catch (err) {
      setErrors(err.fields ?? {});
      toast({ message: err.message, severity: "error" });
    }
    setPending(false);
  }

  return (
    <Dialog open={open} onClose={onClose} fullWidth maxWidth="sm">
      <form onSubmit={submit} noValidate>
        <DialogTitle>{initial ? "Editar tarefa" : "Nova tarefa"}</DialogTitle>
        <DialogContent>
          <Stack spacing={2} sx={{ pt: 1 }}>
            {preset?.linkLabel && <Alert severity="info">Ligada a: {preset.linkLabel}</Alert>}
            {!initial && <DemoFill onFill={fillDemo} sx={{ mt: -1 }} />}
            <TextField label="O que precisa ser feito" required autoFocus value={v.title} onChange={set("title")} error={Boolean(errors.title)} helperText={errors.title} />
            <FieldGrid>
              <TextField select label="Assunto" required value={v.category} onChange={set("category")} error={Boolean(errors.category)} helperText={errors.category}>
                {Object.entries(TASK_CATEGORIES).map(([k, l]) => (
                  <MenuItem key={k} value={k}>
                    {l}
                  </MenuItem>
                ))}
              </TextField>
              <TextField select label="Para quem" required value={v.assignedTo} onChange={set("assignedTo")} error={Boolean(errors.assignedTo)} helperText={errors.assignedTo}>
                {(people?.people ?? []).map((p) => (
                  <MenuItem key={p.id} value={p.id}>
                    {p.name}
                    {p.me ? " (você)" : ""} · {ROLE_LABELS[p.role]}
                  </MenuItem>
                ))}
              </TextField>
              <DateField label="Prazo" value={v.dueDate} onChange={set("dueDate")} error={errors.dueDate} />
              <TextField select label="Prioridade" value={v.priority} onChange={set("priority")}>
                {Object.entries(TASK_PRIORITIES).map(([k, p]) => (
                  <MenuItem key={k} value={k}>
                    {p.label}
                  </MenuItem>
                ))}
              </TextField>
            </FieldGrid>
            <TextField label="Detalhes" multiline minRows={3} value={v.description} onChange={set("description")} placeholder="Explique o que esperar, quem procurar, valores…" />
          </Stack>
        </DialogContent>
        <DialogActions sx={{ px: 3, pb: 2 }}>
          <Button onClick={onClose}>Cancelar</Button>
          <SubmitButton loading={pending} loadingLabel="Enviando…">
            {initial ? "Salvar" : "Enviar tarefa"}
          </SubmitButton>
        </DialogActions>
      </form>
    </Dialog>
  );
}

/* ---------- Lista ---------- */

function TaskRow({ t, onOpen }) {
  return (
    <ButtonBase onClick={onOpen} sx={{ display: "block", width: "100%", textAlign: "left", px: { xs: 2, md: 2.5 }, py: 1.75 }}>
      <Stack direction="row" spacing={1.5} sx={{ alignItems: "flex-start" }}>
        <Avatar src={t.assignedImage ?? undefined} sx={{ width: 36, height: 36, fontSize: 14, bgcolor: "secondary.main", mt: 0.25 }}>
          {initials(t.assignedName ?? "?")}
        </Avatar>
        <Box sx={{ flex: 1, minWidth: 0 }}>
          <Typography sx={{ fontWeight: 600, textDecoration: t.status === "cancelada" ? "line-through" : undefined }}>{t.title}</Typography>
          <Typography variant="body2" color="text.secondary">
            {TASK_CATEGORIES[t.category]} · para {t.mine ? "você" : t.assignedName} · de {t.sentByMe ? "você" : t.createdName}
            {t.commentCount ? (
              <>
                {" · "}
                <ChatBubbleOutlineRounded sx={{ fontSize: 14, verticalAlign: "-2px" }} /> {t.commentCount}
              </>
            ) : null}
          </Typography>
        </Box>
        <Stack spacing={0.5} sx={{ alignItems: "flex-end", flexShrink: 0 }}>
          {t.dueDate && (
            <Typography variant="body2" sx={{ fontWeight: 600, whiteSpace: "nowrap" }} color={t.late ? "error" : "text.primary"}>
              {t.late ? "atrasada · " : ""}
              {formatDate(t.dueDate).slice(0, 5)}
            </Typography>
          )}
          <Stack direction="row" spacing={0.5}>
            {["alta", "urgente"].includes(t.priority) && <StatusChip status={t.priority} map={TASK_PRIORITIES} />}
            <StatusChip status={t.status} map={TASK_STATUS} />
          </Stack>
        </Stack>
      </Stack>
    </ButtonBase>
  );
}

function TaskList() {
  const { me } = useSession();
  const navigate = useNavigate();
  const [params, setParams] = useSearchParams();
  const box = params.get("caixa") ?? "minhas";
  const [status, setStatus] = useState("abertas");
  const [category, setCategory] = useState("");
  const [dialog, setDialog] = useState(params.get("nova") === "1");
  const { data, error, reload } = useApi(`/api/tasks?action=list&${new URLSearchParams({ caixa: box, status, categoria: category })}`);
  const admin = me.role === "proprietario";
  return (
    <>
      <PageHeader
        title="Tarefas"
        subtitle="Envie tarefas para a equipe, acompanhe o prazo e converse em cada uma."
        actions={
          <Button variant="contained" startIcon={<AddRounded />} onClick={() => setDialog(true)}>
            Nova tarefa
          </Button>
        }
      />
      <Tabs value={box} onChange={(_, v) => setParams({ caixa: v })} variant="scrollable" allowScrollButtonsMobile sx={{ mb: 2 }}>
        <Tab value="minhas" label={`Para mim${data?.counts?.minhas ? ` (${data.counts.minhas})` : ""}`} />
        <Tab value="enviadas" label={`Enviadas${data?.counts?.enviadas ? ` (${data.counts.enviadas})` : ""}`} />
        {admin && <Tab value="todas" label="Todas" />}
      </Tabs>
      <Stack direction={{ xs: "column", sm: "row" }} spacing={1.5} sx={{ mb: 2 }}>
        <TextField select size="small" label="Situação" value={status} onChange={(e) => setStatus(e.target.value)} sx={{ minWidth: 180 }}>
          <MenuItem value="abertas">A fazer e em andamento</MenuItem>
          <MenuItem value="concluidas">Concluídas e canceladas</MenuItem>
          <MenuItem value="">Todas</MenuItem>
        </TextField>
        <TextField select size="small" label="Assunto" value={category} onChange={(e) => setCategory(e.target.value)} sx={{ minWidth: 240 }}>
          <MenuItem value="">Todos</MenuItem>
          {Object.entries(TASK_CATEGORIES).map(([k, l]) => (
            <MenuItem key={k} value={k}>
              {l}
            </MenuItem>
          ))}
        </TextField>
      </Stack>
      {error && <Alert severity="error">{error.message}</Alert>}
      {!data ? (
        <Loading />
      ) : data.tasks.length === 0 ? (
        <Card>
          <EmptyState
            icon={<AssignmentTurnedInOutlined />}
            title={box === "minhas" ? "Nada para você agora" : "Nenhuma tarefa aqui"}
            description="Tarefas ligadas a compras, financeiro, manutenção e o que mais precisar. Quem recebe é avisado no sino."
            action={
              <Button variant="contained" onClick={() => setDialog(true)}>
                Enviar tarefa
              </Button>
            }
          />
        </Card>
      ) : (
        <Card>
          {data.tasks.map((t, i) => (
            <Fragment key={t.id}>
              {i > 0 && <Divider />}
              <TaskRow t={t} onOpen={() => navigate(`/tarefas/${t.id}`)} />
            </Fragment>
          ))}
        </Card>
      )}
      {dialog && <TaskDialog open onClose={() => setDialog(false)} onSaved={reload} />}
    </>
  );
}

/* ---------- Detalhe ---------- */

function TaskDetail() {
  const { id } = useParams();
  const navigate = useNavigate();
  const toast = useToast();
  const { data, error, reload } = useApi(`/api/tasks?action=get&id=${id}`);
  const [edit, setEdit] = useState(false);
  const [confirm, setConfirm] = useState(null);
  if (error) return <Alert severity="error">{error.message}</Alert>;
  if (!data) return <Loading />;
  const t = data.task;
  const open = ["aberta", "andamento"].includes(t.status);

  async function setStatus(status) {
    try {
      const res = await api("/api/tasks?action=status", { body: { id, status } });
      toast({ message: res.message });
      reload();
    } catch (e) {
      toast({ message: e.message, severity: "error" });
    }
  }
  async function remove() {
    try {
      const res = await api("/api/tasks?action=delete", { body: { id } });
      toast({ message: res.message });
      navigate("/tarefas");
    } catch (e) {
      toast({ message: e.message, severity: "error" });
    }
  }

  return (
    <>
      <PageHeader
        title={t.title}
        subtitle={`${TASK_CATEGORIES[t.category]} · enviada por ${t.sentByMe ? "você" : t.createdName} em ${formatDateTime(t.createdAt)}`}
        actions={
          <>
            {open && t.status === "aberta" && t.mine && (
              <Button variant="outlined" startIcon={<PlayArrowRounded />} onClick={() => setStatus("andamento")}>
                Comecei
              </Button>
            )}
            {open && (
              <Button variant="contained" startIcon={<CheckRounded />} onClick={() => setStatus("concluida")}>
                Concluir
              </Button>
            )}
            {!open && (
              <Button variant="outlined" onClick={() => setStatus("aberta")}>
                Reabrir
              </Button>
            )}
            {t.canEdit && (
              <Button variant="outlined" startIcon={<EditRounded />} onClick={() => setEdit(true)}>
                Editar
              </Button>
            )}
          </>
        }
      />
      <Stack spacing={2}>
        <Section title="Detalhes" action={<Stack direction="row" spacing={0.75}><StatusChip status={t.priority} map={TASK_PRIORITIES} /><StatusChip status={t.status} map={TASK_STATUS} /></Stack>}>
          <InfoGrid
            items={[
              { label: "Para", value: t.mine ? `${t.assignedName} (você)` : t.assignedName },
              { label: "Prazo", value: t.dueDate ? `${formatDate(t.dueDate)}${t.late ? " · atrasada" : ""}` : "Sem prazo" },
              { label: "Concluída em", value: t.completedAt ? formatDateTime(t.completedAt) : null },
              { label: "Ligada a", value: t.link ? <Link to={t.link.href}>{t.link.label}</Link> : null },
              { label: "Detalhes", value: t.description ? <span style={{ whiteSpace: "pre-wrap" }}>{t.description}</span> : null, wide: true },
            ]}
          />
        </Section>
        <NotesPanel entity="task" id={id} title="Conversa" hideSpecial />
        {t.canEdit && (
          <Stack direction="row" spacing={1.5}>
            {open && (
              <Button color="inherit" onClick={() => setConfirm("cancel")}>
                Cancelar tarefa
              </Button>
            )}
            <Button color="error" onClick={() => setConfirm("delete")}>
              Excluir
            </Button>
          </Stack>
        )}
      </Stack>
      {edit && <TaskDialog open initial={t} onClose={() => setEdit(false)} onSaved={reload} />}
      <ConfirmDialog
        open={Boolean(confirm)}
        title={confirm === "delete" ? "Excluir a tarefa?" : "Cancelar a tarefa?"}
        description={confirm === "delete" ? "A tarefa e a conversa somem. Não dá para desfazer." : "Fica no histórico como cancelada e a pessoa é avisada."}
        confirmLabel={confirm === "delete" ? "Excluir" : "Cancelar tarefa"}
        color="error"
        onClose={() => setConfirm(null)}
        onConfirm={() => {
          const c = confirm;
          setConfirm(null);
          if (c === "delete") remove();
          else setStatus("cancelada");
        }}
      />
    </>
  );
}

/** Botão "Criar tarefa" para telas de compra, lançamento, fornecedor e produto. */
export function TaskButton({ entity, entityId, label, category }) {
  const [open, setOpen] = useState(false);
  const navigate = useNavigate();
  return (
    <>
      <Button variant="outlined" startIcon={<AssignmentTurnedInOutlined />} onClick={() => setOpen(true)}>
        Criar tarefa
      </Button>
      {open && <TaskDialog open preset={{ entity, entityId, category, linkLabel: label }} onClose={() => setOpen(false)} onSaved={(id) => navigate(`/tarefas/${id}`)} />}
    </>
  );
}

export function Tasks() {
  return (
    <Routes>
      <Route index element={<TaskList />} />
      <Route path=":id" element={<TaskDetail />} />
    </Routes>
  );
}

