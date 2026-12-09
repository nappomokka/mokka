// Visão geral: indicadores do período, gráficos, próximos vencimentos, entregas e alertas de estoque.
import AccountBalanceWalletRounded from "@mui/icons-material/AccountBalanceWalletRounded";
import AddRounded from "@mui/icons-material/AddRounded";
import ChevronRightRounded from "@mui/icons-material/ChevronRightRounded";
import DocumentScannerRounded from "@mui/icons-material/DocumentScannerRounded";
import MoveToInboxRounded from "@mui/icons-material/MoveToInboxRounded";
import PaymentsRounded from "@mui/icons-material/PaymentsRounded";
import ReceiptLongRounded from "@mui/icons-material/ReceiptLongRounded";
import ShoppingCartRounded from "@mui/icons-material/ShoppingCartRounded";
import TrendingUpRounded from "@mui/icons-material/TrendingUpRounded";
import WarehouseRounded from "@mui/icons-material/WarehouseRounded";
import Alert from "@mui/material/Alert";
import Box from "@mui/material/Box";
import Button from "@mui/material/Button";
import ButtonBase from "@mui/material/ButtonBase";
import Card from "@mui/material/Card";
import Chip from "@mui/material/Chip";
import Divider from "@mui/material/Divider";
import Stack from "@mui/material/Stack";
import Typography from "@mui/material/Typography";
import { useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { Bar, CartesianGrid, ComposedChart, Legend, Line, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { useSession } from "./App";
import { can, formatDate, formatMoney, formatNumber, formatPercent, ROLE_LABELS } from "./shared";
import { Loading, PeriodFilter, periodPreset, Stat, StatGrid, useApi } from "./ui";

function greeting(timeZone) {
  let hour = new Date().getHours();
  try {
    hour = Number(new Intl.DateTimeFormat("pt-BR", { hour: "numeric", hourCycle: "h23", timeZone }).format(new Date()));
  } catch {
    /* fuso inválido: usa o do aparelho */
  }
  if (hour < 12) return "Bom dia";
  if (hour < 18) return "Boa tarde";
  return "Boa noite";
}

function ListCard({ title, action, children, empty }) {
  return (
    <Card sx={{ display: "flex", flexDirection: "column" }}>
      <Stack direction="row" sx={{ px: 2.5, pt: 2, pb: 1, alignItems: "center", justifyContent: "space-between" }}>
        <Typography variant="h3" component="h2">
          {title}
        </Typography>
        {action}
      </Stack>
      {children?.length ? <Stack divider={<Divider />}>{children}</Stack> : <Typography color="text.secondary" sx={{ px: 2.5, pb: 2.5 }}>{empty}</Typography>}
    </Card>
  );
}

function Row({ to, title, subtitle, right, danger }) {
  const navigate = useNavigate();
  return (
    <ButtonBase onClick={() => navigate(to)} sx={{ display: "flex", px: 2.5, py: 1.25, gap: 1.5, textAlign: "left", justifyContent: "flex-start" }}>
      <Box sx={{ flex: 1, minWidth: 0 }}>
        <Typography noWrap sx={{ fontWeight: 600 }}>
          {title}
        </Typography>
        <Typography noWrap variant="body2" color={danger ? "error" : "text.secondary"}>
          {subtitle}
        </Typography>
      </Box>
      {right}
      <ChevronRightRounded sx={{ color: "text.disabled" }} />
    </ButtonBase>
  );
}

const axisMoney = (v) => (Math.abs(v) >= 1000 ? `${Math.round(v / 1000)}k` : String(Math.round(v)));

export function Dashboard() {
  const { me } = useSession();
  const [period, setPeriod] = useState({ preset: "mes", ...periodPreset("mes", me.today) });
  const { data, error } = useApi(`/api/reports?action=dashboard&de=${period.from}&ate=${period.to}`);
  const role = me.role;
  const quick = [
    can(role, "financeiro", "write") && { label: "Despesa", icon: <ReceiptLongRounded />, to: "/financeiro/novo?tipo=despesa" },
    can(role, "financeiro", "write") && { label: "Confirmar pagamento", icon: <PaymentsRounded />, to: "/financeiro?status=abertos&tipo=despesa" },
    can(role, "compras", "write") && { label: "Compra", icon: <ShoppingCartRounded />, to: "/compras/nova" },
    can(role, "compras", "write") && can(role, "estoque", "write") && { label: "Receber mercadoria", icon: <MoveToInboxRounded />, to: "/compras?status=pedido" },
    can(role, "estoque", "write") && { label: "Escanear", icon: <DocumentScannerRounded />, to: "/estoque/leitor" },
    can(role, "produtos", "write") && { label: "Produto", icon: <AddRounded />, to: "/produtos/novo" },
    can(role, "estoque") && { label: "Consultar estoque", icon: <WarehouseRounded />, to: "/estoque" },
  ].filter(Boolean);

  return (
    <>
      <Stack direction={{ xs: "column", md: "row" }} spacing={2} sx={{ mb: 3, justifyContent: "space-between", alignItems: { md: "flex-end" } }}>
        <Box>
          <Typography variant="h1">
            {greeting(me.company.timezone)}, {me.user.name.split(" ")[0]}
          </Typography>
          <Stack direction="row" spacing={1} sx={{ alignItems: "center", mt: 0.5 }}>
            <Typography color="text.secondary">{me.company.tradeName}</Typography>
            <Chip size="small" label={ROLE_LABELS[role]} />
          </Stack>
        </Box>
        {can(role, "painel_financeiro") && <PeriodFilter value={period} onChange={setPeriod} today={me.today} />}
      </Stack>

      {quick.length > 0 && (
        <Stack direction="row" sx={{ gap: 1, mb: 3, overflowX: { xs: "auto", md: "visible" }, flexWrap: { md: "wrap" }, pb: 0.5, mx: { xs: -2, sm: 0 }, px: { xs: 2, sm: 0 } }}>
          {quick.map((q) => (
            <Button key={q.label} component={Link} to={q.to} variant="outlined" startIcon={q.icon} sx={{ flexShrink: 0, borderRadius: 6 }}>
              {q.label}
            </Button>
          ))}
        </Stack>
      )}

      {error && <Alert severity="error">{error.message}</Alert>}
      {!data ? (
        <Loading />
      ) : (
        <Stack spacing={2}>
          {data.finance && (
            <>
              {data.finance.unclassified.count > 0 && (
                <Alert severity="warning" action={<Button component={Link} to="/financeiro">Ver</Button>}>
                  {data.finance.unclassified.count} lançamento(s) sem categoria ficaram fora do resultado.
                </Alert>
              )}
              <StatGrid>
                <Stat label="Receita bruta" value={formatMoney(data.finance.receitaBruta)} icon={<TrendingUpRounded fontSize="small" />} />
                <Stat label="Despesas e custos" value={formatMoney(data.finance.despesas)} hint="inclui CMV e deduções" />
                <Stat label="Resultado líquido" value={formatMoney(data.finance.resultado)} tone={data.finance.resultado < 0 ? "error" : "success"} hint={`margem ${formatPercent(data.finance.margem)} da receita líquida`} />
                <Stat label="Saldo disponível" value={formatMoney(data.finance.saldo)} icon={<AccountBalanceWalletRounded fontSize="small" />} tone={data.finance.saldo < 0 ? "error" : undefined} hint="hoje, em todas as contas" />
                <Stat label="A pagar" value={formatMoney(data.finance.aPagar)} hint={data.finance.atrasado > 0 ? `${formatMoney(data.finance.atrasado)} atrasado` : "nada atrasado"} tone={data.finance.atrasado > 0 ? "error" : undefined} />
                <Stat label="A receber" value={formatMoney(data.finance.aReceber)} />
                <Stat label="CMV" value={formatMoney(data.finance.cmv)} hint={data.finance.receitaLiquida > 0 ? `${formatPercent(data.finance.cmv / data.finance.receitaLiquida)} da receita líquida` : undefined} />
                <Stat label="Custos fixos" value={formatMoney(data.finance.custosFixos)} hint={`variáveis ${formatMoney(data.finance.custosVariaveis)}`} />
                {data.stock && <Stat label="Valor do estoque" value={formatMoney(data.stock.value)} hint={`${data.stock.products} produtos`} />}
              </StatGrid>
              <Card sx={{ p: { xs: 1.5, sm: 2.5 } }}>
                <Typography variant="h3" sx={{ mb: 0.5 }}>
                  Receitas x despesas
                </Typography>
                <Typography variant="body2" color="text.secondary" sx={{ mb: 2 }}>
                  Últimos 6 meses, por competência (receita líquida, despesas com CMV e resultado).
                </Typography>
                <Box sx={{ height: 280 }}>
                  <ResponsiveContainer width="100%" height="100%">
                    <ComposedChart data={data.finance.series} margin={{ top: 5, right: 5, left: 0, bottom: 0 }}>
                      <CartesianGrid strokeDasharray="3 3" stroke="var(--mui-palette-divider)" vertical={false} />
                      <XAxis dataKey="label" tick={{ fontSize: 12 }} />
                      <YAxis tickFormatter={axisMoney} tick={{ fontSize: 11 }} width={44} />
                      <Tooltip formatter={(v) => formatMoney(v)} />
                      <Legend />
                      <Bar dataKey="receita" name="Receita" fill="#2e7d5b" radius={[4, 4, 0, 0]} maxBarSize={28} />
                      <Bar dataKey="despesas" name="Despesas" fill="#c0504d" radius={[4, 4, 0, 0]} maxBarSize={28} />
                      <Line dataKey="resultado" name="Resultado" stroke="#1b6b5a" strokeWidth={2.5} dot={{ r: 3 }} />
                    </ComposedChart>
                  </ResponsiveContainer>
                </Box>
              </Card>
            </>
          )}
          {!data.finance && data.stock && (
            <StatGrid>
              <Stat label="Valor do estoque" value={formatMoney(data.stock.value)} />
              <Stat label="Produtos ativos" value={data.stock.products} />
              <Stat label="Sem estoque" value={data.stock.out} tone={data.stock.out ? "error" : undefined} />
              <Stat label="Abaixo do mínimo" value={data.stock.low.length} tone={data.stock.low.length ? "warning" : undefined} />
            </StatGrid>
          )}

          <Box sx={{ display: "grid", gap: 2, gridTemplateColumns: { xs: "1fr", md: "repeat(2, minmax(0, 1fr))" } }}>
            {data.finance && (
              <ListCard title="Próximos vencimentos" action={<Button size="small" component={Link} to="/financeiro?status=abertos">Ver tudo</Button>} empty="Nada vencendo nos próximos 7 dias.">
                {data.finance.upcoming.map((u) => (
                  <Row
                    key={u.id}
                    to={`/financeiro/${u.id}`}
                    title={u.description}
                    subtitle={`${u.late ? "Venceu" : "Vence"} ${formatDate(u.due_date)}${u.supplier ? ` · ${u.supplier}` : ""}`}
                    danger={u.late}
                    right={<Typography sx={{ fontWeight: 650, color: u.kind === "receita" ? "success.main" : undefined }}>{formatMoney(u.remaining)}</Typography>}
                  />
                ))}
              </ListCard>
            )}
            {data.deliveries && (
              <ListCard title="Entregas previstas" action={<Button size="small" component={Link} to="/compras">Compras</Button>} empty="Nenhuma entrega prevista para os próximos 7 dias.">
                {data.deliveries.map((o) => (
                  <Row key={o.id} to={`/compras/${o.id}`} title={`#${o.number} · ${o.supplier}`} subtitle={`${o.late ? "Atrasada desde" : "Prevista para"} ${formatDate(o.expected_date)} · ${o.statusLabel}`} danger={o.late} />
                ))}
              </ListCard>
            )}
            {data.stock && (
              <ListCard title="Abaixo do mínimo" action={<Button size="small" component={Link} to="/estoque?alerta=minimo">Ver estoque</Button>} empty="Tudo acima do mínimo.">
                {data.stock.low.map((p) => (
                  <Row key={p.id} to={`/produtos/${p.id}`} title={p.name} subtitle={`mínimo ${formatNumber(p.min_qty)} ${p.unit}`} right={<Typography sx={{ fontWeight: 700, color: p.qty <= 0 ? "error.main" : "warning.main" }}>{formatNumber(p.qty)} {p.unit}</Typography>} />
                ))}
              </ListCard>
            )}
            {data.stock && (
              <ListCard title="Perto do vencimento" action={<Button size="small" component={Link} to="/estoque?aba=lotes">Lotes</Button>} empty="Nenhum lote vencendo nos próximos 15 dias.">
                {data.stock.expiring.map((b) => (
                  <Row key={b.id} to={`/produtos/${b.product_id}`} title={b.name} subtitle={`Lote ${b.code} · ${b.expires_on < me.today ? "venceu" : "vence"} ${formatDate(b.expires_on)}`} danger={b.expires_on <= me.today} right={<Typography sx={{ fontWeight: 650 }}>{formatNumber(b.qty)} {b.unit}</Typography>} />
                ))}
              </ListCard>
            )}
          </Box>
          {data.finance && data.finance.pontoEquilibrio !== null && (
            <Typography variant="body2" color="text.secondary">
              Ponto de equilíbrio do período: {formatMoney(data.finance.pontoEquilibrio)} de receita líquida (custos fixos ÷ margem de contribuição). Detalhes em <Link to="/relatorios">DRE e relatórios</Link>.
            </Typography>
          )}
        </Stack>
      )}
    </>
  );
}
