// Visão geral no estilo painel: agenda do dia, contas do período, receitas x despesas,
// contas por situação, entregas e alertas de estoque.
import CheckRounded from "@mui/icons-material/CheckRounded";
import ChevronRightRounded from "@mui/icons-material/ChevronRightRounded";
import EventNoteRounded from "@mui/icons-material/EventNoteRounded";
import ExpandMoreRounded from "@mui/icons-material/ExpandMoreRounded";
import Inventory2Rounded from "@mui/icons-material/Inventory2Rounded";
import LocalShippingRounded from "@mui/icons-material/LocalShippingRounded";
import NorthEastRounded from "@mui/icons-material/NorthEastRounded";
import NotificationsActiveRounded from "@mui/icons-material/NotificationsActiveRounded";
import PaymentsRounded from "@mui/icons-material/PaymentsRounded";
import SavingsRounded from "@mui/icons-material/SavingsRounded";
import SearchRounded from "@mui/icons-material/SearchRounded";
import TuneRounded from "@mui/icons-material/TuneRounded";
import Alert from "@mui/material/Alert";
import Avatar from "@mui/material/Avatar";
import Box from "@mui/material/Box";
import Button from "@mui/material/Button";
import ButtonBase from "@mui/material/ButtonBase";
import Card from "@mui/material/Card";
import Menu from "@mui/material/Menu";
import MenuItem from "@mui/material/MenuItem";
import Stack from "@mui/material/Stack";
import Typography from "@mui/material/Typography";
import { useMemo, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { Area, AreaChart, CartesianGrid, Cell, Pie, PieChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { useSession } from "./App";
import { can, ENTRY_STATUS, formatDate, formatMoney, formatNumber, formatPercent, initials, isoToBr } from "./shared";
import { PASTELS } from "./theme";
import { CircleButton, Loading, periodPreset, useApi } from "./ui";

/* ---------- Peças visuais ---------- */

function Panel({ title, actions, children, sx, bodySx }) {
  return (
    <Card sx={{ display: "flex", flexDirection: "column", ...sx }}>
      <Stack direction="row" sx={{ px: { xs: 2.25, sm: 3 }, pt: { xs: 2.25, sm: 3 }, pb: 1, alignItems: "center", justifyContent: "space-between", gap: 1 }}>
        <Typography variant="h2" component="h2" sx={{ fontSize: { xs: 21, sm: 24, lg: 22, xl: 24 } }}>
          {title}
        </Typography>
        <Stack direction="row" spacing={1}>
          {actions}
        </Stack>
      </Stack>
      <Box sx={{ px: { xs: 2.25, sm: 3 }, pb: { xs: 2.25, sm: 3 }, flex: 1, display: "flex", flexDirection: "column", ...bodySx }}>{children}</Box>
    </Card>
  );
}

const Pill = ({ active, children, onClick }) => (
  <Button onClick={onClick} variant={active ? "contained" : "outlined"} sx={{ minHeight: { xs: 40, md: 46 }, px: { xs: 2, md: 2.75 }, fontSize: { xs: 14.5, md: 15.5 }, whiteSpace: "nowrap", flexShrink: 0, ...(active ? {} : { bgcolor: "transparent" }) }}>
    {children}
  </Button>
);

const stripes = (color) => `repeating-linear-gradient(135deg, ${color} 0 7px, color-mix(in srgb, ${color} 82%, white) 7px 10px)`;

function Dot({ color }) {
  return <Box component="span" sx={{ width: 12, height: 12, borderRadius: "50%", bgcolor: color, display: "inline-block", flexShrink: 0 }} />;
}

/* ---------- Agenda (como "Minhas tarefas") ---------- */

const AGENDA_TYPES = {
  todos: { label: "Tudo" },
  pagar: { label: "Contas a pagar", icon: <PaymentsRounded />, color: "#f2711c" },
  receber: { label: "Contas a receber", icon: <SavingsRounded />, color: "#1e8ef0" },
  entrega: { label: "Entregas", icon: <LocalShippingRounded />, color: "#d63fb4" },
  lembrete: { label: "Lembretes", icon: <NotificationsActiveRounded />, color: "#1fa463" },
};

function AgendaCard({ items }) {
  const navigate = useNavigate();
  const [day, setDay] = useState("hoje");
  const [type, setType] = useState("todos");
  const [anchor, setAnchor] = useState(null);
  const ofDay = items.filter((i) => i.day === day);
  const list = ofDay.filter((i) => type === "todos" || i.type === type);
  const count = (t) => ofDay.filter((i) => t === "todos" || i.type === t).length;
  return (
    <Panel title="Agenda" actions={<CircleButton label="Abrir calendário" to="/calendario"><EventNoteRounded /></CircleButton>} sx={{ height: "100%" }}>
      <Stack direction="row" spacing={1} sx={{ mt: 1.5 }}>
        <Pill active={day === "hoje"} onClick={() => setDay("hoje")}>
          Hoje
        </Pill>
        <Pill active={day === "amanha"} onClick={() => setDay("amanha")}>
          Amanhã
        </Pill>
      </Stack>
      <ButtonBase
        onClick={(e) => setAnchor(e.currentTarget)}
        sx={{ mt: 2, width: "100%", justifyContent: "flex-start", gap: 1.5, border: 1, borderColor: "divider", borderRadius: "17px", px: 1.25, py: 1.1, textAlign: "left" }}
      >
        <Box sx={{ minWidth: 36, height: 36, px: 1, borderRadius: "13px", bgcolor: "primary.main", color: "primary.contrastText", display: "grid", placeItems: "center", fontSize: 15, fontWeight: 600 }}>{count(type)}</Box>
        <Typography sx={{ flex: 1, fontSize: 17 }}>{type === "todos" ? "Pendências" : AGENDA_TYPES[type].label}</Typography>
        <ExpandMoreRounded sx={{ mr: 1 }} />
      </ButtonBase>
      <Menu anchorEl={anchor} open={Boolean(anchor)} onClose={() => setAnchor(null)}>
        {Object.entries(AGENDA_TYPES).map(([k, t]) => (
          <MenuItem
            key={k}
            selected={k === type}
            onClick={() => {
              setType(k);
              setAnchor(null);
            }}
          >
            {t.label} ({count(k)})
          </MenuItem>
        ))}
      </Menu>
      <Stack spacing={1.25} sx={{ mt: 2 }}>
        {list.length === 0 && (
          <Box sx={{ borderRadius: "17px", bgcolor: "background.default", p: 3, textAlign: "center" }}>
            <Typography color="text.secondary">Nada pendente para {day === "hoje" ? "hoje" : "amanhã"}.</Typography>
          </Box>
        )}
        {list.slice(0, 5).map((it, i) => {
          const t = AGENDA_TYPES[it.type];
          const pastel = PASTELS[i % PASTELS.length];
          return (
            <ButtonBase
              key={it.id}
              onClick={() => navigate(it.link)}
              sx={{
                display: "block",
                width: "100%",
                textAlign: "left",
                borderRadius: "17px",
                p: 2.25,
                bgcolor: pastel.light,
                "[class*='dark'] &": { bgcolor: pastel.dark },
              }}
            >
              <Stack direction="row" sx={{ justifyContent: "space-between", alignItems: "flex-start" }}>
                <Box sx={{ color: t.color, "& svg": { fontSize: 30 } }}>{t.icon}</Box>
                <Box sx={{ width: 30, height: 30, borderRadius: "50%", border: 1.5, borderColor: "text.secondary", color: "text.secondary", display: "grid", placeItems: "center" }}>
                  <CheckRounded sx={{ fontSize: 18 }} />
                </Box>
              </Stack>
              <Typography sx={{ fontWeight: 600, fontSize: 17, mt: 1.75, lineHeight: 1.25 }}>{it.title}</Typography>
              <Typography sx={{ color: it.late ? "error.main" : "text.secondary", mt: 0.75, fontSize: 15 }}>
                {it.subtitle}
                {it.late && it.type !== "entrega" ? " · atrasado" : ""}
              </Typography>
            </ButtonBase>
          );
        })}
        {list.length > 5 && (
          <Button component={Link} to="/calendario" endIcon={<ChevronRightRounded />} sx={{ alignSelf: "flex-start" }}>
            Ver mais {list.length - 5}
          </Button>
        )}
      </Stack>
    </Panel>
  );
}

/* ---------- Contas do período (rosca) ---------- */

const DONUT = [
  { key: "pago", label: "Pagas", color: "#1e8ef0" },
  { key: "aberto", label: "Em aberto", color: "#f2711c" },
  { key: "atrasado", label: "Atrasadas", color: "#e5484d" },
];

function DonutCard({ byStatus }) {
  const data = useMemo(() => {
    const get = (k) => byStatus?.[k] ?? { count: 0, amount: 0 };
    const aberto = ["pendente", "agendado", "parcial"].reduce((a, k) => ({ count: a.count + get(k).count, amount: a.amount + get(k).amount }), { count: 0, amount: 0 });
    return { pago: get("pago"), aberto, atrasado: get("atrasado") };
  }, [byStatus]);
  const total = DONUT.reduce((a, d) => a + data[d.key].count, 0);
  const chart = total ? DONUT.map((d) => ({ name: d.label, value: data[d.key].count, color: d.color })) : [{ name: "vazio", value: 1, color: "rgba(17,26,28,.06)" }];
  return (
    <Panel title="Contas do período" actions={<CircleButton label="Abrir contas a pagar" to="/financeiro?tipo=despesa"><NorthEastRounded /></CircleButton>} sx={{ height: "100%" }}>
      <Box sx={{ position: "relative", height: 230, mt: 1 }}>
        <ResponsiveContainer width="100%" height="100%">
          <PieChart>
            <defs>
              {DONUT.map((d) => (
                <pattern key={d.key} id={`st-${d.key}`} patternUnits="userSpaceOnUse" width="8" height="8" patternTransform="rotate(45)">
                  <rect width="8" height="8" fill={d.color} />
                  <rect width="3" height="8" fill="rgba(255,255,255,.18)" />
                </pattern>
              ))}
            </defs>
            <Pie data={chart} dataKey="value" innerRadius="68%" outerRadius="96%" startAngle={90} endAngle={-270} stroke="none" paddingAngle={total ? 2 : 0} cornerRadius={4}>
              {chart.map((c, i) => (
                <Cell key={i} fill={total ? `url(#st-${DONUT[i].key})` : c.color} />
              ))}
            </Pie>
          </PieChart>
        </ResponsiveContainer>
        <Box sx={{ position: "absolute", inset: 0, display: "grid", placeItems: "center", pointerEvents: "none" }}>
          <Box sx={{ textAlign: "center" }}>
            <Typography sx={{ fontSize: 30, fontWeight: 600, lineHeight: 1 }}>{total}</Typography>
            <Typography color="text.secondary" sx={{ fontSize: 13 }}>
              contas
            </Typography>
          </Box>
        </Box>
      </Box>
      <Stack direction="row" sx={{ flexWrap: "wrap", justifyContent: "center", columnGap: 3, rowGap: 1, mt: 2 }}>
        {DONUT.map((d) => (
          <Stack key={d.key} direction="row" spacing={1} sx={{ alignItems: "center" }}>
            <Dot color={d.color} />
            <Typography sx={{ fontSize: 16 }}>
              {d.label}: {data[d.key].count}
            </Typography>
          </Stack>
        ))}
      </Stack>
    </Panel>
  );
}

/* ---------- Receitas x despesas ---------- */

function ChartTooltip({ active, payload }) {
  if (!active || !payload?.length) return null;
  return (
    <Box sx={{ bgcolor: "background.paper", border: 1, borderColor: "divider", borderRadius: "10px", px: 1.5, py: 1, boxShadow: "0 8px 24px rgba(15,30,40,.10)" }}>
      {payload.map((p) => (
        <Stack key={p.dataKey} direction="row" spacing={1} sx={{ alignItems: "center" }}>
          <Dot color={p.stroke} />
          <Typography sx={{ fontSize: 14 }}>
            {p.name}: {formatMoney(p.value)}
          </Typography>
        </Stack>
      ))}
    </Box>
  );
}

function IncomeCard({ series }) {
  return (
    <Panel
      title="Receitas x despesas"
      actions={
        <CircleButton label="Fluxo de caixa" to="/financeiro?aba=fluxo">
          <NorthEastRounded />
        </CircleButton>
      }
      sx={{ height: "100%" }}
    >
      <Box sx={{ height: 270, mt: 1, mx: -1 }}>
        <ResponsiveContainer width="100%" height="100%">
          <AreaChart data={series} margin={{ top: 10, right: 8, left: 8, bottom: 0 }}>
            <defs>
              <linearGradient id="gIn" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor="#1e8ef0" stopOpacity={0.22} />
                <stop offset="100%" stopColor="#1e8ef0" stopOpacity={0} />
              </linearGradient>
              <linearGradient id="gOut" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor="#f2711c" stopOpacity={0.25} />
                <stop offset="100%" stopColor="#f2711c" stopOpacity={0} />
              </linearGradient>
            </defs>
            <CartesianGrid vertical={false} strokeDasharray="2 6" stroke="var(--mui-palette-divider)" />
            <XAxis dataKey="label" axisLine={false} tickLine={false} tick={{ fontSize: 13, fill: "var(--mui-palette-text-secondary)" }} />
            <YAxis hide />
            <Tooltip content={<ChartTooltip />} cursor={{ stroke: "var(--mui-palette-text-secondary)", strokeDasharray: "3 3" }} />
            <Area type="monotone" dataKey="receita" name="Receita" stroke="#1e8ef0" strokeWidth={2} fill="url(#gIn)" activeDot={{ r: 6, fill: "#fff", stroke: "#1e8ef0", strokeWidth: 2.5 }} />
            <Area type="monotone" dataKey="despesas" name="Despesas" stroke="#f2711c" strokeWidth={2} fill="url(#gOut)" activeDot={{ r: 6, fill: "#fff", stroke: "#f2711c", strokeWidth: 2.5 }} />
          </AreaChart>
        </ResponsiveContainer>
      </Box>
    </Panel>
  );
}

/* ---------- Contas por situação (barras) ---------- */

const BARS = [
  { key: "atrasado", color: "#e5484d" },
  { key: "pendente", color: "#8e1bd6" },
  { key: "agendado", color: "#f5b72b" },
  { key: "parcial", color: "#2aa5f5" },
  { key: "pago", color: "#1fb45a" },
];

function StatusBarsCard({ byStatus }) {
  const total = BARS.reduce((a, b) => a + (byStatus?.[b.key]?.amount ?? 0), 0);
  return (
    <Panel title="Contas a pagar por situação" actions={<CircleButton label="Relatório de contas a pagar" to="/relatorios/contas-pagar"><TuneRounded /></CircleButton>}>
      <Stack spacing={2.5} sx={{ mt: 1.5 }}>
        {BARS.map((b) => {
          const s = byStatus?.[b.key] ?? { count: 0, amount: 0 };
          const pct = total ? Math.max(s.amount ? 4 : 0, (s.amount / total) * 100) : 0;
          return (
            <Box key={b.key} component={Link} to={`/financeiro?tipo=despesa&status=${b.key}`} sx={{ color: "inherit", textDecoration: "none", display: "block" }}>
              <Stack direction="row" sx={{ justifyContent: "space-between", mb: 1 }}>
                <Typography sx={{ fontSize: 17 }}>{ENTRY_STATUS[b.key].label}</Typography>
                <Typography sx={{ fontSize: 17, fontVariantNumeric: "tabular-nums" }}>
                  {s.count}
                  <Box component="span" sx={{ mx: 1.5, color: "text.disabled" }}>
                    |
                  </Box>
                  {formatMoney(s.amount)}
                </Typography>
              </Stack>
              <Box sx={{ height: 30, borderRadius: "10px", bgcolor: "rgba(17,26,28,.07)", overflow: "hidden" }}>
                <Box sx={{ height: "100%", width: `${pct}%`, borderRadius: "10px", background: stripes(b.color), transition: "width .4s" }} />
              </Box>
            </Box>
          );
        })}
      </Stack>
    </Panel>
  );
}

/* ---------- Tarefas abertas ---------- */

function TasksCard() {
  const { data } = useApi("/api/tasks?action=list&caixa=minhas&status=abertas");
  const tasks = data?.tasks ?? [];
  return (
    <Panel title="Minhas tarefas" actions={<CircleButton label="Tarefas" to="/tarefas"><NorthEastRounded /></CircleButton>}>
      {!data ? null : tasks.length === 0 ? (
        <Typography color="text.secondary">Nenhuma tarefa aberta para você.</Typography>
      ) : (
        <Stack divider={<Box sx={{ borderTop: 1, borderColor: "divider" }} />}>
          {tasks.slice(0, 5).map((t) => (
            <ButtonBase key={t.id} component={Link} to={`/tarefas/${t.id}`} sx={{ display: "flex", justifyContent: "space-between", gap: 2, py: 1.25, textAlign: "left", color: "inherit", borderRadius: "8px" }}>
              <Box sx={{ minWidth: 0 }}>
                <Typography sx={{ fontWeight: 600 }}>{t.title}</Typography>
                <Typography variant="body2" color="text.secondary">
                  de {t.sentByMe ? "você" : t.createdName}
                </Typography>
              </Box>
              {t.dueDate && (
                <Typography variant="body2" sx={{ fontWeight: 600, whiteSpace: "nowrap" }} color={t.late ? "error" : "text.primary"}>
                  {t.late ? "atrasada · " : ""}
                  {formatDate(t.dueDate).slice(0, 5)}
                </Typography>
              )}
            </ButtonBase>
          ))}
        </Stack>
      )}
    </Panel>
  );
}

/* ---------- Coluna da direita ---------- */

function DeliveriesCard({ deliveries }) {
  return (
    <Panel title="Entregas" actions={<CircleButton label="Compras" to="/compras"><LocalShippingRounded /></CircleButton>}>
      <Stack spacing={1.25} sx={{ mt: 1 }}>
        {deliveries.length === 0 && <Typography color="text.secondary">Nenhuma entrega prevista para os próximos 7 dias.</Typography>}
        {deliveries.slice(0, 4).map((o) => (
          <ButtonBase key={o.id} component={Link} to={`/compras/${o.id}`} sx={{ display: "block", textAlign: "left", border: 1, borderColor: "divider", borderRadius: "17px", p: 2.25, color: "inherit" }}>
            <Stack direction="row" spacing={1} sx={{ alignItems: "center" }}>
              <Typography color="text.secondary" sx={{ fontSize: 14, flex: 1, whiteSpace: "nowrap" }}>
                {o.late ? "Atrasada" : "Entrega"} ·{" "}
                <Box component="b" sx={{ fontWeight: 700, color: o.late ? "error.main" : "text.primary" }}>
                  {formatDate(o.expected_date).slice(0, 5)}
                </Box>
              </Typography>
              <NorthEastRounded fontSize="small" />
            </Stack>
            <Typography sx={{ fontSize: 16.5, fontWeight: 500, mt: 0.75, lineHeight: 1.3 }}>{o.supplier}</Typography>
            <Typography color="text.secondary" sx={{ mt: 0.5, fontSize: 14.5 }}>
              <Box component="span" sx={{ whiteSpace: "nowrap" }}>Pedido #{o.number}</Box> · <Box component="span" sx={{ whiteSpace: "nowrap" }}>{o.statusLabel}</Box>
            </Typography>
          </ButtonBase>
        ))}
      </Stack>
      <Button component={Link} to="/compras" endIcon={<ChevronRightRounded />} sx={{ alignSelf: "flex-start", mt: 1.5, px: 0.5, fontSize: 16, color: "text.primary" }}>
        Ver todas as compras
      </Button>
    </Panel>
  );
}

const AVATAR_COLORS = ["#ffd8c2", "#cfe7ff", "#ffd3f1", "#c9f2da", "#e6dcff"];

function StockAlertsCard({ stock }) {
  const items = [
    ...stock.low.map((p) => ({ key: `l${p.id}`, id: p.id, name: p.name, text: `Saldo ${formatNumber(p.qty)} ${p.unit}, mínimo ${formatNumber(p.min_qty)}. Hora de comprar.`, danger: p.qty <= 0 })),
    ...stock.expiring.map((b) => ({ key: `b${b.id}`, id: b.product_id, name: b.name, text: `Lote ${b.code}: ${formatNumber(b.qty)} ${b.unit}, vence ${formatDate(b.expires_on)}.`, danger: true })),
  ];
  return (
    <Panel title="Alertas de estoque" actions={<CircleButton label="Estoque" to="/estoque?alerta=minimo"><TuneRounded /></CircleButton>}>
      <Stack spacing={1.25} sx={{ mt: 1 }}>
        {items.length === 0 && <Typography color="text.secondary">Nada abaixo do mínimo nem perto de vencer.</Typography>}
        {items.slice(0, 5).map((it, i) => (
          <Box key={it.key} sx={{ border: 1, borderColor: "divider", borderRadius: "17px", p: 2 }}>
            <Stack direction="row" spacing={1.75}>
              <Avatar sx={{ width: 48, height: 48, bgcolor: AVATAR_COLORS[i % AVATAR_COLORS.length], color: "#1d2a2c", fontSize: 16, fontWeight: 600 }}>
                {initials(it.name) || <Inventory2Rounded />}
              </Avatar>
              <Box sx={{ minWidth: 0 }}>
                <Typography sx={{ fontSize: 16.5, fontWeight: 500 }}>{it.name}</Typography>
                <Typography sx={{ fontSize: 14.5, mt: 0.5, color: it.danger ? "error.main" : "text.secondary" }}>{it.text}</Typography>
                <Button
                  component={Link}
                  to={`/produtos/${it.id}`}
                  size="small"
                  endIcon={<ChevronRightRounded />}
                  sx={{ mt: 1.25, minHeight: 30, bgcolor: "background.default", color: "text.primary", px: 1.75 }}
                >
                  Ver
                </Button>
              </Box>
            </Stack>
          </Box>
        ))}
      </Stack>
    </Panel>
  );
}

/* ---------- Página ---------- */

const PERIODS = [
  ["mes", "Este mês"],
  ["mes_passado", "Mês passado"],
  ["trimestre", "Trimestre"],
  ["ano", "Ano"],
];

export function Dashboard() {
  const { me } = useSession();
  const role = me.role;
  const [preset, setPreset] = useState("mes");
  const period = periodPreset(preset, me.today);
  const { data, error } = useApi(`/api/reports?action=dashboard&de=${period.from}&ate=${period.to}`);
  const finance = can(role, "painel_financeiro");
  const openSearch = () => window.dispatchEvent(new KeyboardEvent("keydown", { key: "k", ctrlKey: true }));

  return (
    <>
      <Stack direction={{ xs: "column", lg: "row" }} spacing={2} sx={{ mb: 3, justifyContent: "space-between", alignItems: { lg: "flex-end" } }}>
        <Box>
          <Typography color="text.secondary" sx={{ fontSize: { xs: 15, md: 18 }, mb: 0.5 }}>
            Acompanhe o dia a dia da sua empresa
          </Typography>
          <Typography variant="h1">Visão geral</Typography>
        </Box>
        <ButtonBase
          onClick={openSearch}
          sx={{ display: { xs: "none", md: "flex" }, width: { md: "100%", lg: 520 }, height: 70, borderRadius: "24px", border: 1, borderColor: "rgba(17,26,28,.14)", justifyContent: "flex-start", gap: 1.5, px: 3, color: "text.secondary" }}
        >
          <SearchRounded sx={{ fontSize: 28, color: "text.primary" }} />
          <Typography noWrap sx={{ fontSize: 18 }}>Buscar fornecedor, produto, conta, pedido…</Typography>
        </ButtonBase>
      </Stack>

      {finance && (
        <Stack direction="row" spacing={1} sx={{ mb: 2.5, overflowX: "auto", pb: 0.5 }}>
          {PERIODS.map(([k, label]) => (
            <Pill key={k} active={preset === k} onClick={() => setPreset(k)}>
              {label}
            </Pill>
          ))}
          <Typography color="text.secondary" sx={{ alignSelf: "center", pl: 1, whiteSpace: "nowrap", display: { xs: "none", sm: "block" } }}>
            {formatDate(period.from)} a {formatDate(period.to)}
          </Typography>
        </Stack>
      )}

      {error && <Alert severity="error">{error.message}</Alert>}
      {!data ? (
        <Loading />
      ) : (
        <Stack spacing={2}>
          {data.finance && (
            <Box sx={{ display: "grid", gap: { xs: 1.25, sm: 2 }, gridTemplateColumns: { xs: "repeat(2, minmax(0, 1fr))", md: "repeat(3, minmax(0, 1fr))", xl: "repeat(6, minmax(0, 1fr))" } }}>
              {[
                ["Receita bruta", formatMoney(data.finance.receitaBruta), null],
                ["Resultado", formatMoney(data.finance.resultado), `margem ${formatPercent(data.finance.margem)}${data.finance.resultTo && data.finance.resultTo < data.to ? ` · até\u00a0${isoToBr(data.finance.resultTo).slice(0, 5)}` : ""}`, data.finance.resultado < 0 ? "error.main" : "success.main"],
                ["Saldo em contas", formatMoney(data.finance.saldo), "hoje"],
                ["A pagar", formatMoney(data.finance.aPagar), data.finance.atrasado > 0 ? `${formatMoney(data.finance.atrasado)} atrasado` : "nada atrasado", data.finance.atrasado > 0 ? "error.main" : undefined],
                ["CMV", formatMoney(data.finance.cmv), data.finance.receitaLiquida > 0 ? `${formatPercent(data.finance.cmv / data.finance.receitaLiquida)} da receita` : null],
                ["Estoque", formatMoney(data.stock?.value ?? 0), data.stock ? `${data.stock.products} produtos` : null],
              ].map(([label, value, hint, color]) => (
                <Card key={label} sx={{ p: { xs: 2, sm: 2.5 }, containerType: "inline-size" }}>
                  <Typography color="text.secondary" sx={{ fontSize: 15 }}>
                    {label}
                  </Typography>
                  <Typography sx={{ fontSize: "clamp(14px, 13cqi, 28px)", fontWeight: 600, mt: 0.75, letterSpacing: "-0.02em", color, whiteSpace: "nowrap" }}>{value}</Typography>
                  {hint && (
                    <Typography color={color === "error.main" && label === "A pagar" ? "error.main" : "text.secondary"} sx={{ fontSize: 13, mt: 0.25 }}>
                      {hint}
                    </Typography>
                  )}
                </Card>
              ))}
            </Box>
          )}
          {data.finance?.unclassified.count > 0 && (
            <Alert severity="warning" action={<Button component={Link} to="/financeiro">Ver</Button>}>
              {data.finance.unclassified.count} lançamento(s) sem categoria ficaram fora do resultado.
            </Alert>
          )}

          <Box
            sx={{
              display: "grid",
              gap: 2,
              alignItems: "start",
              // Três colunas independentes (cada uma empilha seus cartões): nada de buracos entre linhas.
              gridTemplateColumns: { xs: "minmax(0, 1fr)", md: "repeat(2, minmax(0, 1fr))", lg: "minmax(0, 0.85fr) minmax(0, 2fr) minmax(0, 0.95fr)" },
            }}
          >
            <Box sx={{ order: { md: 1, lg: 0 } }}>
              <AgendaCard items={data.agenda ?? []} />
            </Box>
            <Stack spacing={2} sx={{ gridColumn: { md: "1 / -1", lg: "auto" }, order: { md: 3, lg: 0 }, minWidth: 0 }}>
              {data.finance ? (
                <>
                  <Box sx={{ display: "grid", gap: 2, gridTemplateColumns: { xs: "minmax(0, 1fr)", sm: "repeat(2, minmax(0, 1fr))" }, "& > *": { minWidth: 0 }, "& > * > .MuiCard-root": { height: "100%" } }}>
                    <Box>
                      <DonutCard byStatus={data.byStatus} />
                    </Box>
                    <Box>
                      <IncomeCard series={data.finance.series} />
                    </Box>
                  </Box>
                  <StatusBarsCard byStatus={data.byStatus} />
                  <TasksCard />
                </>
              ) : (
                data.stock && (
                  <Card sx={{ p: 3 }}>
                    <Typography variant="h2">Estoque</Typography>
                    <Stack direction="row" spacing={4} sx={{ mt: 2, flexWrap: "wrap", rowGap: 2 }}>
                      <Box>
                        <Typography color="text.secondary">Valor</Typography>
                        <Typography sx={{ fontSize: 26, fontWeight: 600, whiteSpace: "nowrap" }}>{formatMoney(data.stock.value)}</Typography>
                      </Box>
                      <Box>
                        <Typography color="text.secondary">Sem estoque</Typography>
                        <Typography sx={{ fontSize: 26, fontWeight: 600, color: data.stock.out ? "error.main" : undefined }}>{data.stock.out}</Typography>
                      </Box>
                      <Box>
                        <Typography color="text.secondary">Abaixo do mínimo</Typography>
                        <Typography sx={{ fontSize: 26, fontWeight: 600 }}>{data.stock.low.length}</Typography>
                      </Box>
                    </Stack>
                  </Card>
                )
              )}
              {!data.finance && <TasksCard />}
            </Stack>
            <Stack spacing={2} sx={{ order: { md: 2, lg: 0 }, minWidth: 0 }}>
              {data.deliveries && <DeliveriesCard deliveries={data.deliveries} />}
              {data.stock && <StockAlertsCard stock={data.stock} />}
            </Stack>
          </Box>
        </Stack>
      )}
    </>
  );
}
