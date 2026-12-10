// Calendário operacional e financeiro: mês, semana, dia e lista.
import AddRounded from "@mui/icons-material/AddRounded";
import ChevronLeftRounded from "@mui/icons-material/ChevronLeftRounded";
import ChevronRightRounded from "@mui/icons-material/ChevronRightRounded";
import Alert from "@mui/material/Alert";
import Box from "@mui/material/Box";
import Button from "@mui/material/Button";
import ButtonBase from "@mui/material/ButtonBase";
import Card from "@mui/material/Card";
import Checkbox from "@mui/material/Checkbox";
import Chip from "@mui/material/Chip";
import Dialog from "@mui/material/Dialog";
import DialogActions from "@mui/material/DialogActions";
import DialogContent from "@mui/material/DialogContent";
import DialogTitle from "@mui/material/DialogTitle";
import Divider from "@mui/material/Divider";
import FormControlLabel from "@mui/material/FormControlLabel";
import IconButton from "@mui/material/IconButton";
import MenuItem from "@mui/material/MenuItem";
import Stack from "@mui/material/Stack";
import TextField from "@mui/material/TextField";
import ToggleButton from "@mui/material/ToggleButton";
import ToggleButtonGroup from "@mui/material/ToggleButtonGroup";
import Typography from "@mui/material/Typography";
import { useMemo, useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { useSession } from "./App";
import { addDays, can, formatDate, formatMoney, monthEnd, monthStart, MONTHS, weekdayOf, WEEKDAYS, WEEKDAYS_LONG } from "./shared";
import { DateField, DemoFill, demoInt, demoPick, FieldGrid, Loading, NoAccess, PageHeader, SubmitButton, useAction, useApi } from "./ui";

/** Cores por tipo/situação (pago, pendente, atrasado, entrega…). */
const TONES = {
  pago: { bg: "success.main", label: "Pago / recebido" },
  pendente: { bg: "warning.main", label: "Pendente" },
  agendado: { bg: "info.main", label: "Agendado" },
  parcial: { bg: "secondary.main", label: "Parcial" },
  atrasado: { bg: "error.main", label: "Atrasado" },
  entrega: { bg: "#7b61ff", label: "Entrega" },
  recebido: { bg: "success.main", label: "Entregue" },
  pedido: { bg: "#00897b", label: "Dia de pedido" },
  entrega_fixa: { bg: "#9c8cff", label: "Dia de entrega" },
  validade: { bg: "#ef6c00", label: "Validade" },
  lembrete: { bg: "text.secondary", label: "Lembrete" },
  feito: { bg: "action.disabled", label: "Feito" },
};
const toneOf = (e) => TONES[e.status] ?? TONES[e.type] ?? TONES.lembrete;
const TYPE_LABELS = {
  pagamento: "Pagamento",
  recebimento: "Recebimento",
  entrega: "Entrega",
  pedido: "Dia de pedido",
  entrega_fixa: "Dia de entrega",
  validade: "Validade",
  lembrete: "Lembrete",
  contrato: "Contrato",
  manutencao: "Manutenção",
  outro: "Outro",
};
const REMINDER_KINDS = { lembrete: "Lembrete", contrato: "Vencimento de contrato", manutencao: "Manutenção", pedido: "Pedido a fazer", outro: "Outro" };

function Dot({ e, size = 8 }) {
  return <Box sx={{ width: size, height: size, borderRadius: "50%", bgcolor: toneOf(e).bg, flexShrink: 0 }} />;
}

function EventRow({ e, onReminder }) {
  const navigate = useNavigate();
  const clickable = e.link || e.reminderId;
  return (
    <ButtonBase
      component="div"
      disabled={!clickable}
      onClick={() => (e.link ? navigate(e.link) : onReminder?.(e))}
      sx={{ display: "flex", width: "100%", textAlign: "left", gap: 1.5, px: 2, py: 1.25, alignItems: "center", justifyContent: "flex-start" }}
    >
      <Dot e={e} size={10} />
      <Box sx={{ flex: 1, minWidth: 0 }}>
        <Typography noWrap sx={{ fontWeight: 600, textDecoration: e.done ? "line-through" : undefined }}>
          {e.title}
        </Typography>
        <Typography noWrap variant="body2" color="text.secondary">
          {[TYPE_LABELS[e.type] ?? e.type, e.time, e.subtitle].filter(Boolean).join(" · ")}
        </Typography>
      </Box>
      {e.amount !== undefined && (
        <Typography sx={{ fontWeight: 650, fontVariantNumeric: "tabular-nums", color: e.type === "recebimento" ? "success.main" : undefined }}>{formatMoney(e.amount)}</Typography>
      )}
      <Chip size="small" variant="outlined" label={toneOf(e).label} sx={{ display: { xs: "none", sm: "flex" } }} />
    </ButtonBase>
  );
}

function ReminderDialog({ initial, date, onClose, onDone }) {
  const [v, setV] = useState({ title: initial?.title ?? "", kind: initial?.type ?? "lembrete", date: initial?.date ?? date, time: initial?.time ?? "", notes: initial?.subtitle ?? "" });
  const [errors, setErrors] = useState({});
  const { run, pending } = useAction();
  const set = (k) => (e) => setV((x) => ({ ...x, [k]: e?.target ? e.target.value : e }));
  const id = initial?.reminderId;
  const fillDemo = () => {
    const [title, kind] = demoPick([["Renovar contrato do aluguel", "contrato"], ["Manutenção do ar-condicionado", "manutencao"], ["Fazer pedido de bebidas", "pedido"], ["Reunião com o contador", "lembrete"], ["Trocar extintores", "manutencao"]]);
    setV((x) => ({ ...x, title, kind, time: `${String(demoInt(8, 18)).padStart(2, "0")}:${demoPick(["00", "30"])}`, notes: "Lembrete de teste da conta de demonstração." }));
    setErrors({});
  };
  async function submit(e) {
    e.preventDefault();
    try {
      await run("/api/finance?action=reminder-save", { ...v, id }, { onDone });
    } catch (err) {
      setErrors(err.fields ?? {});
    }
  }
  return (
    <Dialog open onClose={onClose} fullWidth maxWidth="xs">
      <form onSubmit={submit} noValidate>
        <DialogTitle>{id ? "Lembrete" : "Novo lembrete"}</DialogTitle>
        <DialogContent>
          <Stack spacing={2} sx={{ pt: 1 }}>
            {!id && <DemoFill onFill={fillDemo} sx={{ mt: -1 }} />}
            <TextField label="Título" required autoFocus value={v.title} onChange={set("title")} error={Boolean(errors.title)} helperText={errors.title} />
            <TextField select label="Tipo" value={v.kind} onChange={set("kind")}>
              {Object.entries(REMINDER_KINDS).map(([k, l]) => (
                <MenuItem key={k} value={k}>
                  {l}
                </MenuItem>
              ))}
            </TextField>
            <FieldGrid>
              <DateField label="Data" required value={v.date} onChange={set("date")} error={errors.date} />
              <TextField
                label="Horário"
                placeholder="14:30"
                value={v.time}
                onChange={(e) => setV((x) => ({ ...x, time: e.target.value.replace(/\D/g, "").slice(0, 4).replace(/(\d{2})(\d)/, "$1:$2") }))}
                error={Boolean(errors.time)}
                helperText={errors.time}
                slotProps={{ htmlInput: { inputMode: "numeric" } }}
              />
            </FieldGrid>
            <TextField label="Observação" multiline minRows={2} value={v.notes} onChange={set("notes")} />
          </Stack>
        </DialogContent>
        <DialogActions sx={{ px: 3, pb: 2, justifyContent: "space-between" }}>
          <Box>
            {id && (
              <>
                <Button color="error" onClick={() => run("/api/finance?action=reminder-delete", { id }, { onDone }).catch(() => {})}>
                  Excluir
                </Button>
                <Button onClick={() => run("/api/finance?action=reminder-done", { id, done: !initial.done }, { onDone }).catch(() => {})}>{initial.done ? "Reabrir" : "Feito"}</Button>
              </>
            )}
          </Box>
          <Stack direction="row" spacing={1.5}>
            <Button onClick={onClose}>Fechar</Button>
            <SubmitButton loading={pending}>Salvar</SubmitButton>
          </Stack>
        </DialogActions>
      </form>
    </Dialog>
  );
}

function rangeFor(view, anchor) {
  if (view === "mes" || view === "lista") {
    const from = monthStart(anchor);
    return { from, to: monthEnd(anchor), gridFrom: addDays(from, -weekdayOf(from)) };
  }
  if (view === "semana") {
    const from = addDays(anchor, -weekdayOf(anchor));
    return { from, to: addDays(from, 6) };
  }
  return { from: anchor, to: anchor };
}

export function Calendar() {
  const { me } = useSession();
  const [params, setParams] = useSearchParams();
  const today = me.today;
  const [view, setView] = useState(params.get("visao") ?? "mes");
  const [anchor, setAnchor] = useState(params.get("data") ?? today);
  const [selected, setSelected] = useState(params.get("data") ?? today);
  const [showSupplierDays, setShowSupplierDays] = useState(false);
  const [dialog, setDialog] = useState(null);
  const range = rangeFor(view, anchor);
  const apiFrom = view === "mes" ? range.gridFrom : range.from;
  const apiTo = view === "mes" ? addDays(range.gridFrom, 41) : range.to;
  const { data, error, reload } = useApi(`/api/finance?action=calendar&de=${apiFrom}&ate=${apiTo}&fornecedores=${showSupplierDays ? 1 : 0}`);
  const byDay = useMemo(() => {
    const m = new Map();
    for (const e of data?.events ?? []) m.set(e.date, [...(m.get(e.date) ?? []), e]);
    return m;
  }, [data]);
  if (!can(me.role, "calendario")) return <NoAccess />;
  const canEdit = can(me.role, "calendario", "write");

  const move = (dir) => {
    let next;
    if (view === "mes" || view === "lista") {
      const [y, m] = anchor.split("-").map(Number);
      const d = new Date(Date.UTC(y, m - 1 + dir, 1));
      next = `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}-01`;
    } else next = addDays(anchor, dir * (view === "semana" ? 7 : 1));
    setAnchor(next);
    if (view === "dia") setSelected(next);
  };
  const title =
    view === "mes" || view === "lista"
      ? `${MONTHS[Number(anchor.slice(5, 7)) - 1].replace(/^./, (c) => c.toUpperCase())} de ${anchor.slice(0, 4)}`
      : view === "semana"
        ? `${formatDate(range.from)} a ${formatDate(range.to)}`
        : `${WEEKDAYS_LONG[weekdayOf(anchor)]}, ${formatDate(anchor)}`;
  const selectDay = (d) => {
    setSelected(d);
    setParams({ data: d }, { replace: true });
  };
  const dayList = (d) => byDay.get(d) ?? [];
  const openReminder = (e) => setDialog({ initial: e });

  return (
    <>
      <PageHeader
        title="Calendário"
        subtitle="Vencimentos, recebimentos, entregas, validades e lembretes num lugar só."
        actions={
          canEdit && (
            <Button variant="contained" startIcon={<AddRounded />} onClick={() => setDialog({ date: selected })}>
              Lembrete
            </Button>
          )
        }
      />
      <Card sx={{ p: { xs: 1.5, sm: 2 }, mb: 2 }}>
        <Stack direction={{ xs: "column", md: "row" }} spacing={1.5} sx={{ alignItems: { md: "center" }, justifyContent: "space-between" }}>
          <Stack direction="row" spacing={1.5} sx={{ alignItems: "center" }}>
            <IconButton aria-label="Anterior" onClick={() => move(-1)}>
              <ChevronLeftRounded />
            </IconButton>
            <IconButton aria-label="Próximo" onClick={() => move(1)}>
              <ChevronRightRounded />
            </IconButton>
            <Typography variant="h3" sx={{ ml: 1 }}>
              {title}
            </Typography>
            <Button
              size="small"
              sx={{ ml: 1 }}
              onClick={() => {
                setAnchor(today);
                selectDay(today);
              }}
            >
              Hoje
            </Button>
          </Stack>
          <Stack direction="row" spacing={1.5} sx={{ alignItems: "center", flexWrap: "wrap" }}>
            {can(me.role, "fornecedores") && (
              <FormControlLabel control={<Checkbox checked={showSupplierDays} onChange={(e) => setShowSupplierDays(e.target.checked)} />} label="Dias de pedido e entrega" />
            )}
            <ToggleButtonGroup
              exclusive
              size="small"
              value={view}
              onChange={(_, v) => {
                if (!v) return;
                setView(v);
                if (v === "dia" || v === "semana") setAnchor(selected);
              }}
            >
              <ToggleButton value="mes">Mês</ToggleButton>
              <ToggleButton value="semana">Semana</ToggleButton>
              <ToggleButton value="dia">Dia</ToggleButton>
              <ToggleButton value="lista">Lista</ToggleButton>
            </ToggleButtonGroup>
          </Stack>
        </Stack>
      </Card>
      {error && <Alert severity="error">{error.message}</Alert>}
      {!data ? (
        <Loading />
      ) : (
        <>
          {view === "mes" && (
            <Box sx={{ display: "grid", gap: 2, gridTemplateColumns: { xs: "1fr", lg: "minmax(0, 3fr) minmax(0, 2fr)" } }}>
              <Card sx={{ p: { xs: 1, sm: 1.5 } }}>
                <Box sx={{ display: "grid", gridTemplateColumns: "repeat(7, minmax(0, 1fr))" }}>
                  {WEEKDAYS.map((w) => (
                    <Typography key={w} variant="caption" color="text.secondary" sx={{ textAlign: "center", fontWeight: 650, py: 1 }}>
                      {w}
                    </Typography>
                  ))}
                  {Array.from({ length: 42 }, (_, i) => addDays(range.gridFrom, i)).map((d) => {
                    const events = dayList(d);
                    const inMonth = d.slice(0, 7) === anchor.slice(0, 7);
                    const isSel = d === selected;
                    const late = events.some((e) => e.status === "atrasado");
                    return (
                      <ButtonBase
                        key={d}
                        onClick={() => selectDay(d)}
                        aria-label={`${formatDate(d)}: ${events.length} compromissos`}
                        aria-pressed={isSel}
                        sx={{
                          display: "flex",
                          flexDirection: "column",
                          alignItems: "stretch",
                          justifyContent: "flex-start",
                          minHeight: { xs: 54, sm: 88 },
                          p: { xs: 0.5, sm: 0.75 },
                          borderRadius: 2,
                          border: 1,
                          borderColor: isSel ? "primary.main" : "transparent",
                          bgcolor: isSel ? "action.selected" : undefined,
                          opacity: inMonth ? 1 : 0.4,
                        }}
                      >
                        <Typography
                          variant="body2"
                          sx={{
                            fontWeight: d === today ? 800 : 500,
                            color: d === today ? "primary.contrastText" : late ? "error.main" : "text.primary",
                            bgcolor: d === today ? "primary.main" : "transparent",
                            borderRadius: 10,
                            width: 26,
                            height: 26,
                            display: "grid",
                            placeItems: "center",
                            alignSelf: { xs: "center", sm: "flex-start" },
                          }}
                        >
                          {Number(d.slice(8, 10))}
                        </Typography>
                        <Box sx={{ display: { xs: "flex", sm: "none" }, gap: 0.4, justifyContent: "center", flexWrap: "wrap", mt: 0.5 }}>
                          {events.slice(0, 4).map((e) => (
                            <Dot key={e.id} e={e} size={6} />
                          ))}
                        </Box>
                        <Stack spacing={0.4} sx={{ display: { xs: "none", sm: "flex" }, mt: 0.5, minWidth: 0 }}>
                          {events.slice(0, 3).map((e) => (
                            <Stack key={e.id} direction="row" spacing={0.5} sx={{ alignItems: "center", minWidth: 0 }}>
                              <Dot e={e} size={6} />
                              <Typography noWrap sx={{ fontSize: 11, lineHeight: 1.3, textAlign: "left" }}>
                                {e.title}
                              </Typography>
                            </Stack>
                          ))}
                          {events.length > 3 && (
                            <Typography sx={{ fontSize: 11, color: "text.secondary", textAlign: "left" }}>+{events.length - 3}</Typography>
                          )}
                        </Stack>
                      </ButtonBase>
                    );
                  })}
                </Box>
              </Card>
              <Card>
                <Typography variant="h3" sx={{ px: 2, pt: 2, pb: 1 }}>
                  {WEEKDAYS_LONG[weekdayOf(selected)]}, {formatDate(selected)}
                </Typography>
                {dayList(selected).length === 0 ? (
                  <Typography color="text.secondary" sx={{ px: 2, pb: 2.5 }}>
                    Nada marcado para este dia.
                  </Typography>
                ) : (
                  <Stack divider={<Divider />}>
                    {dayList(selected).map((e) => (
                      <EventRow key={e.id} e={e} onReminder={openReminder} />
                    ))}
                  </Stack>
                )}
              </Card>
            </Box>
          )}

          {(view === "semana" || view === "dia" || view === "lista") && (
            <Card>
              {(() => {
                const days = [];
                for (let d = range.from; d <= range.to; d = addDays(d, 1)) days.push(d);
                const shown = view === "lista" ? days.filter((d) => dayList(d).length) : days;
                if (!shown.length)
                  return (
                    <Typography color="text.secondary" sx={{ p: 3 }}>
                      Nada no período.
                    </Typography>
                  );
                return shown.map((d, i) => (
                  <Box key={d}>
                    {i > 0 && <Divider />}
                    <Typography variant="subtitle2" sx={{ px: 2, pt: 1.5, pb: 0.5, color: d === today ? "primary.main" : "text.secondary" }}>
                      {WEEKDAYS_LONG[weekdayOf(d)]}, {formatDate(d)}
                      {d === today ? " · hoje" : ""}
                    </Typography>
                    {dayList(d).length === 0 ? (
                      <Typography variant="body2" color="text.disabled" sx={{ px: 2, pb: 1.5 }}>
                        Sem compromissos
                      </Typography>
                    ) : (
                      dayList(d).map((e) => <EventRow key={e.id} e={e} onReminder={openReminder} />)
                    )}
                  </Box>
                ));
              })()}
            </Card>
          )}

          <Stack direction="row" sx={{ flexWrap: "wrap", gap: 1.5, mt: 2 }}>
            {["pago", "pendente", "agendado", "atrasado", "entrega", "validade", "lembrete", ...(showSupplierDays ? ["pedido", "entrega_fixa"] : [])].map((k) => (
              <Stack key={k} direction="row" spacing={0.75} sx={{ alignItems: "center" }}>
                <Box sx={{ width: 10, height: 10, borderRadius: "50%", bgcolor: TONES[k].bg }} />
                <Typography variant="caption">{TONES[k].label}</Typography>
              </Stack>
            ))}
          </Stack>
          <Typography variant="body2" color="text.secondary" sx={{ mt: 1 }}>
            Os alertas chegam no sino de notificações conforme a antecedência definida em <Link to="/configuracoes">Configurações</Link>.
          </Typography>
        </>
      )}
      {dialog && (
        <ReminderDialog
          initial={dialog.initial}
          date={dialog.date ?? selected}
          onClose={() => setDialog(null)}
          onDone={() => {
            setDialog(null);
            reload();
          }}
        />
      )}
    </>
  );
}
