// DRE gerencial e relatórios com exportação em CSV e PDF.
import ArrowBackRounded from "@mui/icons-material/ArrowBackRounded";
import DownloadRounded from "@mui/icons-material/DownloadRounded";
import PictureAsPdfRounded from "@mui/icons-material/PictureAsPdfRounded";
import Alert from "@mui/material/Alert";
import Box from "@mui/material/Box";
import Button from "@mui/material/Button";
import ButtonBase from "@mui/material/ButtonBase";
import Card from "@mui/material/Card";
import Dialog from "@mui/material/Dialog";
import DialogContent from "@mui/material/DialogContent";
import DialogTitle from "@mui/material/DialogTitle";
import Divider from "@mui/material/Divider";
import FormControlLabel from "@mui/material/FormControlLabel";
import MenuItem from "@mui/material/MenuItem";
import Stack from "@mui/material/Stack";
import Switch from "@mui/material/Switch";
import Tab from "@mui/material/Tab";
import Tabs from "@mui/material/Tabs";
import TextField from "@mui/material/TextField";
import Typography from "@mui/material/Typography";
import { useState } from "react";
import { Link, Route, Routes, useNavigate, useParams } from "react-router-dom";
import { useSession } from "./App";
import { can, formatDate, formatDateTime, formatMoney, formatNumber, formatPercent } from "./shared";
import {
  DataTable,
  downloadCsv,
  EmptyState,
  Loading,
  NoAccess,
  PageHeader,
  PeriodFilter,
  periodPreset,
  Stat,
  StatGrid,
  useApi,
  useOptions,
  useTab,
} from "./ui";

const LINE_FOR_DETAIL = ["receita_bruta", "deducoes", "pessoal", "custos_fixos", "despesas_variaveis", "marketing", "administrativo", "depreciacao", "resultado_financeiro", "tributos_lucro"];

function DrillDialog({ line, label, period, onClose }) {
  const { data } = useApi(`/api/reports?action=dre-detail&de=${period.from}&ate=${period.to}&linha=${line}`);
  const navigate = useNavigate();
  return (
    <Dialog open onClose={onClose} fullWidth maxWidth="md">
      <DialogTitle>{label}</DialogTitle>
      <DialogContent>
        {!data ? (
          <Loading />
        ) : data.entries.length === 0 ? (
          <Typography color="text.secondary">Nenhum lançamento nesta linha no período.</Typography>
        ) : (
          <Stack divider={<Divider />}>
            {data.entries.map((e) => (
              <ButtonBase key={e.id} onClick={() => navigate(`/financeiro/${e.id}`)} sx={{ display: "flex", justifyContent: "space-between", py: 1.25, textAlign: "left", gap: 2 }}>
                <Box sx={{ minWidth: 0 }}>
                  <Typography noWrap sx={{ fontWeight: 600 }}>
                    {e.description}
                  </Typography>
                  <Typography variant="body2" color="text.secondary" noWrap>
                    {formatDate(e.competence_date)} · {[e.category, e.supplier].filter(Boolean).join(" · ")}
                  </Typography>
                </Box>
                <Typography sx={{ fontWeight: 650, color: e.kind === "receita" ? "success.main" : undefined }}>{formatMoney(e.amount)}</Typography>
              </ButtonBase>
            ))}
          </Stack>
        )}
        <Typography variant="body2" color="text.secondary" sx={{ mt: 2 }}>
          Juros, multas e descontos de pagamentos também entram no resultado financeiro, pela data do pagamento.
        </Typography>
      </DialogContent>
    </Dialog>
  );
}

function DreTab({ today, companyName }) {
  const [period, setPeriod] = useState({ preset: "mes", ...periodPreset("mes", today) });
  const [compare, setCompare] = useState(false);
  const [drill, setDrill] = useState(null);
  const { data, error } = useApi(`/api/reports?action=dre&de=${period.from}&ate=${period.to}&comparar=${compare ? 1 : 0}`);
  const pct = (v) => (data?.receitaLiquida > 0 ? formatPercent(v / data.receitaLiquida) : "—");
  const prevOf = (id) => data?.previous?.rows.find((r) => r.id === id)?.value ?? 0;

  function exportCsv() {
    const cols = [
      { key: "label", label: "Linha" },
      { key: "value", label: `${formatDate(data.from)} a ${formatDate(data.to)}` },
      { key: "pct", label: "% receita líquida" },
      ...(data.previous ? [{ key: "prev", label: `${formatDate(data.previous.from)} a ${formatDate(data.previous.to)}` }] : []),
    ];
    downloadCsv(
      `DRE ${data.from} a ${data.to}.csv`,
      cols,
      data.rows.map((r) => ({ label: r.label, value: r.value, pct: data.receitaLiquida > 0 ? Math.round((r.value / data.receitaLiquida) * 1000) / 10 : "", prev: prevOf(r.id) })),
    );
  }

  return (
    <Stack spacing={2}>
      <Card sx={{ p: 2 }} className="no-print">
        <Stack direction={{ xs: "column", md: "row" }} spacing={1.5} sx={{ alignItems: { md: "center" }, justifyContent: "space-between" }}>
          <Stack direction={{ xs: "column", md: "row" }} spacing={1.5} sx={{ alignItems: { md: "center" } }}>
            <PeriodFilter value={period} onChange={setPeriod} today={today} />
            <FormControlLabel control={<Switch checked={compare} onChange={(e) => setCompare(e.target.checked)} />} label="Comparar com o período anterior" />
          </Stack>
          {data && (
            <Stack direction="row" spacing={1}>
              <Button size="small" variant="outlined" startIcon={<DownloadRounded />} onClick={exportCsv}>
                CSV
              </Button>
              <Button size="small" variant="outlined" startIcon={<PictureAsPdfRounded />} onClick={() => window.print()}>
                PDF
              </Button>
            </Stack>
          )}
        </Stack>
      </Card>
      {error && <Alert severity="error">{error.message}</Alert>}
      {!data ? (
        <Loading />
      ) : (
        <>
          <Box className="print-only" sx={{ display: "none" }}>
            <Typography variant="h2">DRE gerencial · {companyName}</Typography>
            <Typography>
              {formatDate(data.from)} a {formatDate(data.to)} · regime de competência
            </Typography>
          </Box>
          {data.unclassified.count > 0 && (
            <Alert severity="warning">
              {data.unclassified.count} lançamento(s) sem categoria com linha da DRE ({formatMoney(Math.abs(data.unclassified.total))}) ficaram fora do resultado.{" "}
              <Button size="small" onClick={() => setDrill({ line: "sem", label: "Sem classificação" })}>
                Ver quais
              </Button>
            </Alert>
          )}
          {!data.cmvDetail.hasData && data.receitaBruta > 0 && <Alert severity="info">Sem movimentações de estoque no período: o CMV aparece zerado até as compras serem recebidas no estoque.</Alert>}
          <StatGrid>
            <Stat label="Margem bruta" value={formatPercent(data.indicators.margemBruta)} hint="lucro bruto ÷ receita líquida" />
            <Stat label="Margem líquida" value={formatPercent(data.indicators.margemLiquida)} hint="resultado ÷ receita líquida" tone={data.resultadoLiquido < 0 ? "error" : undefined} />
            <Stat label="EBITDA" value={formatMoney(data.ebitda)} hint={formatPercent(data.indicators.margemEbitda)} />
            <Stat label="CMV / receita líquida" value={formatPercent(data.indicators.cmvSobreReceita)} />
            <Stat
              label="Ponto de equilíbrio"
              value={data.indicators.pontoEquilibrio !== null ? formatMoney(data.indicators.pontoEquilibrio) : "Indisponível"}
              hint={data.indicators.pontoEquilibrio !== null ? `custos fixos ÷ margem de contribuição (${formatPercent(data.indicators.margemContribuicao)})` : "precisa de receita e margem de contribuição positiva"}
            />
          </StatGrid>
          <Card>
            <Stack direction="row" sx={{ px: 2.5, py: 1.5, color: "text.secondary", fontWeight: 650, fontSize: 13 }}>
              <Box sx={{ flex: 1 }}>Linha</Box>
              <Box sx={{ width: { xs: 110, sm: 150 }, textAlign: "right" }}>Valor</Box>
              <Box sx={{ width: 70, textAlign: "right", display: { xs: "none", sm: "block" } }}>% RL</Box>
              {data.previous && <Box sx={{ width: { xs: 100, sm: 150 }, textAlign: "right" }}>Anterior</Box>}
            </Stack>
            {data.rows.map((r) => {
              const drillable = LINE_FOR_DETAIL.includes(r.id) || r.id === "cmv";
              const prev = prevOf(r.id);
              return (
                <ButtonBase
                  key={r.id}
                  component="div"
                  disabled={!drillable}
                  onClick={() => (r.id === "cmv" ? setDrill({ line: "cmv" }) : setDrill({ line: r.id, label: r.label }))}
                  sx={{
                    display: "flex",
                    width: "100%",
                    px: 2.5,
                    py: r.total ? 1.4 : 1.1,
                    borderTop: 1,
                    borderColor: "divider",
                    bgcolor: r.final ? "action.selected" : r.total ? "action.hover" : undefined,
                    textAlign: "left",
                  }}
                >
                  <Typography sx={{ flex: 1, fontWeight: r.total ? 700 : 400, pl: r.total ? 0 : 1.5 }}>{r.label}</Typography>
                  <Typography sx={{ width: { xs: 110, sm: 150 }, textAlign: "right", fontWeight: r.total ? 700 : 500, fontVariantNumeric: "tabular-nums", color: r.value < 0 && r.total ? "error.main" : undefined }}>
                    {formatMoney(r.value)}
                  </Typography>
                  <Typography sx={{ width: 70, textAlign: "right", color: "text.secondary", display: { xs: "none", sm: "block" }, fontVariantNumeric: "tabular-nums" }}>{pct(r.value)}</Typography>
                  {data.previous && (
                    <Typography sx={{ width: { xs: 100, sm: 150 }, textAlign: "right", color: "text.secondary", fontVariantNumeric: "tabular-nums" }}>{formatMoney(prev)}</Typography>
                  )}
                </ButtonBase>
              );
            })}
          </Card>
          <Card sx={{ p: 2.5 }}>
            <Typography variant="h3" sx={{ mb: 1.5 }}>
              Como o CMV foi calculado
            </Typography>
            <Stack spacing={0.75}>
              {[
                ["Estoque inicial", data.cmvDetail.estoqueInicial],
                ["(+) Compras recebidas", data.cmvDetail.compras],
                ["(−) Devoluções a fornecedores", -data.cmvDetail.devolucoes],
                ["(−) Estoque final", -data.cmvDetail.estoqueFinal],
                ["(=) CMV", data.cmvDetail.cmv],
              ].map(([l, v], i) => (
                <Stack key={l} direction="row" sx={{ justifyContent: "space-between", fontWeight: i === 4 ? 700 : 400 }}>
                  <Typography sx={{ fontWeight: "inherit" }}>{l}</Typography>
                  <Typography sx={{ fontWeight: "inherit", fontVariantNumeric: "tabular-nums" }}>{formatMoney(v)}</Typography>
                </Stack>
              ))}
              <Divider sx={{ my: 1 }} />
              <Typography variant="body2" color="text.secondary">
                Do CMV: vendas e consumo {formatMoney(data.cmvDetail.consumo)} · perdas, desperdício e vencimento {formatMoney(data.cmvDetail.perdas)} · ajustes de inventário e devoluções{" "}
                {formatMoney(data.cmvDetail.ajustes)}. As perdas estão dentro do CMV e não aparecem em outra linha, para não contar duas vezes.
              </Typography>
            </Stack>
          </Card>
          <Typography variant="body2" color="text.secondary">
            DRE gerencial por competência, calculada dos lançamentos e do estoque. Compras de mercadoria não entram como despesa: viram estoque e chegam aqui pelo CMV. Não substitui a demonstração contábil oficial.
          </Typography>
        </>
      )}
      {drill?.line === "cmv" && data && (
        <Dialog open onClose={() => setDrill(null)} fullWidth maxWidth="sm">
          <DialogTitle>CMV do período</DialogTitle>
          <DialogContent>
            <Typography color="text.secondary">
              Calculado pelo estoque: inicial + compras − devoluções − final. Veja as movimentações em <Link to="/relatorios/movimentacao-estoque">Movimentação de estoque</Link> e as perdas em{" "}
              <Link to="/relatorios/perdas">Perdas e desperdícios</Link>.
            </Typography>
          </DialogContent>
        </Dialog>
      )}
      {drill && drill.line !== "cmv" && <DrillDialog line={drill.line} label={drill.label} period={period} onClose={() => setDrill(null)} />}
    </Stack>
  );
}

/* ---------- Relatórios ---------- */

export const REPORTS = [
  { id: "contas-pagar", title: "Contas a pagar", description: "Em aberto ou todas, por vencimento.", group: "Financeiro", filters: ["situacao", "fornecedor", "categoria"] },
  { id: "contas-receber", title: "Contas a receber", description: "Recebimentos previstos e realizados.", group: "Financeiro", filters: ["situacao", "categoria"] },
  { id: "fluxo-caixa", title: "Fluxo de caixa realizado", description: "Entradas e saídas pela data do pagamento.", group: "Financeiro" },
  { id: "despesas-categoria", title: "Despesas por categoria", description: "Quanto foi para cada categoria, por competência.", group: "Financeiro" },
  { id: "compras-fornecedor", title: "Compras por fornecedor", description: "Total comprado de cada fornecedor.", group: "Compras", filters: ["fornecedor"] },
  { id: "precos", title: "Histórico de preços", description: "Preço pago por produto e fornecedor ao longo do tempo.", group: "Compras", filters: ["produto", "fornecedor"] },
  { id: "posicao-estoque", title: "Posição de estoque", description: "Saldo e valor atual por produto.", group: "Estoque", stock: true, noPeriod: true, filters: ["local"] },
  { id: "movimentacao-estoque", title: "Movimentação de estoque", description: "Entradas, saídas, transferências e ajustes.", group: "Estoque", stock: true, filters: ["produto"] },
  { id: "perdas", title: "Perdas e desperdícios", description: "Perdas, desperdício e vencimentos com custo.", group: "Estoque", stock: true, filters: ["produto"] },
  { id: "vencimentos", title: "Produtos a vencer", description: "Lotes com saldo que vencem nos próximos dias.", group: "Estoque", stock: true, noPeriod: true, filters: ["dias"] },
  { id: "estoque-minimo", title: "Estoque mínimo", description: "Abaixo do mínimo, com sugestão de compra.", group: "Estoque", stock: true, noPeriod: true },
];

function formatCell(type, v) {
  if (v === null || v === undefined || v === "") return "—";
  if (type === "money") return formatMoney(v);
  if (type === "money4") return formatMoney(v);
  if (type === "date") return formatDate(v);
  if (type === "datetime") return formatDateTime(v);
  if (type === "number") return formatNumber(v);
  if (type === "percent") return formatPercent(v);
  return String(v);
}

function ReportView() {
  const { tipo } = useParams();
  const { me } = useSession();
  const navigate = useNavigate();
  const options = useOptions();
  const def = REPORTS.find((r) => r.id === tipo);
  const [period, setPeriod] = useState({ preset: "mes", ...periodPreset("mes", me.today) });
  const [f, setF] = useState({ situacao: "abertos", fornecedor: "", categoria: "", produto: "", local: "", dias: "30" });
  const qs = new URLSearchParams({ tipo, de: period.from, ate: period.to, ...f }).toString();
  const { data, error } = useApi(def ? `/api/reports?action=report&${qs}` : "/api/status");
  if (!def) return <Alert severity="error">Relatório não encontrado.</Alert>;
  const set = (k) => (e) => setF((x) => ({ ...x, [k]: e.target.value }));
  const filters = def.filters ?? [];
  const totalsRow = data?.totals ? Object.fromEntries(Object.entries(data.totals).map(([k, v]) => [k, formatMoney(v)])) : null;
  if (totalsRow && data.columns[0]) totalsRow[data.columns[0].key] = "Total";

  return (
    <>
      <Box className="no-print">
        <Button startIcon={<ArrowBackRounded />} onClick={() => navigate("/relatorios?aba=relatorios")} sx={{ mb: 1 }}>
          Relatórios
        </Button>
      </Box>
      <PageHeader
        title={data?.title ?? def.title}
        subtitle={def.noPeriod ? `Posição em ${formatDate(me.today)}` : `${formatDate(period.from)} a ${formatDate(period.to)}`}
        actions={
          data && (
            <Box className="no-print" sx={{ display: "flex", gap: 1 }}>
              <Button
                variant="outlined"
                startIcon={<DownloadRounded />}
                onClick={() => downloadCsv(`${def.title} ${def.noPeriod ? me.today : `${period.from} a ${period.to}`}.csv`, data.columns, data.rows.map((r) => Object.fromEntries(data.columns.map((c) => [c.key, c.type?.startsWith("money") || c.type === "number" ? r[c.key] : c.type === "date" || c.type === "datetime" ? formatCell(c.type, r[c.key]) : c.type === "percent" ? (r[c.key] === null ? "" : Math.round(r[c.key] * 1000) / 10) : r[c.key]]))))}
              >
                CSV
              </Button>
              <Button variant="outlined" startIcon={<PictureAsPdfRounded />} onClick={() => window.print()}>
                PDF
              </Button>
            </Box>
          )
        }
      />
      <Card sx={{ p: 2, mb: 2 }} className="no-print">
        <Stack direction={{ xs: "column", md: "row" }} spacing={1.5} sx={{ alignItems: { md: "center" }, flexWrap: "wrap" }}>
          {!def.noPeriod && <PeriodFilter value={period} onChange={setPeriod} today={me.today} />}
          {filters.includes("situacao") && (
            <TextField select size="small" label="Situação" value={f.situacao} onChange={set("situacao")} sx={{ width: { xs: "100%", md: 200 } }}>
              <MenuItem value="abertos">Em aberto (inclui atrasadas)</MenuItem>
              <MenuItem value="todos">Todas do período</MenuItem>
            </TextField>
          )}
          {filters.includes("fornecedor") && (
            <TextField select size="small" label="Fornecedor" value={f.fornecedor} onChange={set("fornecedor")} sx={{ width: { xs: "100%", md: 230 } }}>
              <MenuItem value="">Todos</MenuItem>
              {(options?.suppliers ?? []).map((s) => (
                <MenuItem key={s.id} value={s.id}>
                  {s.name}
                </MenuItem>
              ))}
            </TextField>
          )}
          {filters.includes("categoria") && (
            <TextField select size="small" label="Categoria" value={f.categoria} onChange={set("categoria")} sx={{ width: { xs: "100%", md: 230 } }}>
              <MenuItem value="">Todas</MenuItem>
              {(options?.categories ?? []).filter((c) => (tipo === "contas-receber" ? c.kind === "receita" : c.kind === "despesa")).map((c) => (
                <MenuItem key={c.id} value={c.id}>
                  {c.name}
                </MenuItem>
              ))}
            </TextField>
          )}
          {filters.includes("produto") && (
            <TextField select size="small" label="Produto" value={f.produto} onChange={set("produto")} sx={{ width: { xs: "100%", md: 230 } }}>
              <MenuItem value="">Todos</MenuItem>
              {(options?.products ?? []).map((p) => (
                <MenuItem key={p.id} value={p.id}>
                  {p.name}
                </MenuItem>
              ))}
            </TextField>
          )}
          {filters.includes("local") && (
            <TextField select size="small" label="Local" value={f.local} onChange={set("local")} sx={{ width: { xs: "100%", md: 200 } }}>
              <MenuItem value="">Todos</MenuItem>
              {(options?.locations ?? []).map((l) => (
                <MenuItem key={l.id} value={l.id}>
                  {l.name}
                </MenuItem>
              ))}
            </TextField>
          )}
          {filters.includes("dias") && (
            <TextField select size="small" label="Vencendo em" value={f.dias} onChange={set("dias")} sx={{ width: { xs: "100%", md: 180 } }}>
              {["7", "15", "30", "60", "90"].map((d) => (
                <MenuItem key={d} value={d}>
                  {d} dias
                </MenuItem>
              ))}
            </TextField>
          )}
        </Stack>
      </Card>
      {error && <Alert severity="error">{error.message}</Alert>}
      {!data ? (
        <Loading />
      ) : (
        <Stack spacing={1.5}>
          <Box className="print-only" sx={{ display: "none" }}>
            <Typography variant="h2">{data.title}</Typography>
            <Typography>{def.noPeriod ? `Posição em ${formatDate(me.today)}` : `${formatDate(period.from)} a ${formatDate(period.to)}`}</Typography>
          </Box>
          <DataTable
            dense
            rows={data.rows.map((r, i) => ({ ...r, _i: i }))}
            getKey={(r) => r._i}
            onRowClick={data.rows[0]?._link ? (r) => navigate(r._link) : undefined}
            columns={data.columns.map((c) => ({
              key: c.key,
              label: c.label,
              align: ["money", "money4", "number", "percent"].includes(c.type) ? "right" : undefined,
              render: (r) => formatCell(c.type, r[c.key]),
            }))}
            footer={totalsRow}
            empty={<EmptyState title="Nada neste período" description="Mude o período ou os filtros." />}
          />
          {data.note && (
            <Typography variant="body2" color="text.secondary">
              {data.note}
            </Typography>
          )}
        </Stack>
      )}
    </>
  );
}

function ReportsList({ role }) {
  const list = REPORTS.filter((r) => (r.stock ? can(role, "estoque") : can(role, "relatorios")));
  const groups = [...new Set(list.map((r) => r.group))];
  return (
    <Stack spacing={3}>
      {groups.map((g) => (
        <Box key={g}>
          <Typography variant="overline" color="text.secondary">
            {g}
          </Typography>
          <Box sx={{ display: "grid", gap: 1.5, gridTemplateColumns: { xs: "1fr", sm: "repeat(2, minmax(0, 1fr))", lg: "repeat(3, minmax(0, 1fr))" }, mt: 0.5 }}>
            {list
              .filter((r) => r.group === g)
              .map((r) => (
                <Card key={r.id}>
                  <ButtonBase component={Link} to={`/relatorios/${r.id}`} sx={{ display: "block", p: 2.25, textAlign: "left", width: "100%", height: "100%" }}>
                    <Typography sx={{ fontWeight: 650 }}>{r.title}</Typography>
                    <Typography variant="body2" color="text.secondary">
                      {r.description}
                    </Typography>
                  </ButtonBase>
                </Card>
              ))}
          </Box>
        </Box>
      ))}
    </Stack>
  );
}

function ReportsHome() {
  const { me } = useSession();
  const canDre = can(me.role, "relatorios");
  const [tab, setTab] = useTab(canDre ? "dre" : "relatorios");
  return (
    <>
      <PageHeader title="DRE e relatórios" subtitle="Resultado do negócio e relatórios com exportação em PDF e CSV." />
      <Tabs value={tab} onChange={(_, v) => setTab(v)} sx={{ mb: 2, borderBottom: 1, borderColor: "divider" }} className="no-print">
        {canDre && <Tab value="dre" label="DRE gerencial" />}
        <Tab value="relatorios" label="Relatórios" />
      </Tabs>
      {tab === "dre" && canDre && <DreTab today={me.today} companyName={me.company.tradeName} />}
      {tab === "relatorios" && <ReportsList role={me.role} />}
    </>
  );
}

export function Reports() {
  const { me } = useSession();
  if (!can(me.role, "relatorios") && !can(me.role, "estoque")) return <NoAccess />;
  return (
    <Routes>
      <Route index element={<ReportsHome />} />
      <Route path=":tipo" element={<ReportView />} />
    </Routes>
  );
}
