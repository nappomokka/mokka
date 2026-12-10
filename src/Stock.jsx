// Estoque: posição, movimentações, lotes, inventário, locais, entrada/saída/transferência e leitor de código.
import AddRounded from "@mui/icons-material/AddRounded";
import CallMadeRounded from "@mui/icons-material/CallMadeRounded";
import CallReceivedRounded from "@mui/icons-material/CallReceivedRounded";
import ChecklistRounded from "@mui/icons-material/ChecklistRounded";
import DocumentScannerRounded from "@mui/icons-material/DocumentScannerRounded";
import SearchRounded from "@mui/icons-material/SearchRounded";
import SwapHorizRounded from "@mui/icons-material/SwapHorizRounded";
import WarehouseRounded from "@mui/icons-material/WarehouseRounded";
import Alert from "@mui/material/Alert";
import Box from "@mui/material/Box";
import Button from "@mui/material/Button";
import Card from "@mui/material/Card";
import Chip from "@mui/material/Chip";
import Dialog from "@mui/material/Dialog";
import DialogActions from "@mui/material/DialogActions";
import DialogContent from "@mui/material/DialogContent";
import DialogTitle from "@mui/material/DialogTitle";
import Divider from "@mui/material/Divider";
import FormControlLabel from "@mui/material/FormControlLabel";
import InputAdornment from "@mui/material/InputAdornment";
import MenuItem from "@mui/material/MenuItem";
import Radio from "@mui/material/Radio";
import RadioGroup from "@mui/material/RadioGroup";
import Stack from "@mui/material/Stack";
import Switch from "@mui/material/Switch";
import Tab from "@mui/material/Tab";
import Tabs from "@mui/material/Tabs";
import TextField from "@mui/material/TextField";
import ToggleButton from "@mui/material/ToggleButton";
import ToggleButtonGroup from "@mui/material/ToggleButtonGroup";
import Typography from "@mui/material/Typography";
import { lazy, Suspense, useEffect, useMemo, useRef, useState } from "react";
import { Link, Route, Routes, useNavigate, useParams, useSearchParams } from "react-router-dom";
import { api } from "./api";
import { useSession } from "./App";
import { can, formatDate, formatDateTime, formatMoney, formatNumber, MANUAL_IN, MANUAL_OUT, MOVEMENT_TYPES, parseDecimal, UNITS } from "./shared";
import { MovementsTable, StockFlags } from "./Products";
import {
  ConfirmDialog,
  DataTable,
  DateField,
  demoDate,
  DemoFill,
  demoInt,
  demoMoney,
  demoPick,
  EmptyState,
  FieldGrid,
  Loading,
  MobileRow,
  Money,
  MoneyField,
  newKey,
  NoAccess,
  PageHeader,
  PeriodFilter,
  periodPreset,
  ProductPicker,
  QtyField,
  reloadOptions,
  Stat,
  StatGrid,
  SubmitButton,
  useAction,
  useApi,
  useOptions,
  useTab,
  useToast,
} from "./ui";

const CameraScanner = lazy(() => import("./Scanner"));

/* ================================================================== */
/* Diálogos                                                            */
/* ================================================================== */

/**
 * Entrada ou saída manual (também usada pelo leitor).
 * product: { id, name, unit, purchaseUnit, conversionFactor, trackBatches, defaultLocationId, lastCost, avgCost }
 */
export function MovementDialog({ product: fixed, direction: initialDirection = "saida", initialQty, initialFactor, preferredLocationId, onClose, onDone, title }) {
  const options = useOptions();
  const toast = useToast();
  const [productId, setProductId] = useState(fixed?.id ?? "");
  const product = fixed ?? (options?.products ?? []).find((p) => p.id === productId);
  const [direction, setDirection] = useState(initialDirection);
  const [type, setType] = useState(initialDirection === "entrada" ? "compra" : "consumo");
  const [qty, setQty] = useState(initialQty ?? "");
  const [factor, setFactor] = useState(initialFactor ?? 1);
  const [locationId, setLocationId] = useState(fixed?.defaultLocationId || preferredLocationId || "");
  const [unitCost, setUnitCost] = useState("");
  const [supplierId, setSupplierId] = useState("");
  const [reason, setReason] = useState("");
  const [batchCode, setBatchCode] = useState("");
  const [expiresOn, setExpiresOn] = useState("");
  const [errors, setErrors] = useState({});
  const [pending, setPending] = useState(false);
  const [requestKey] = useState(newKey);
  useEffect(() => {
    // Local sugerido: o padrão do produto; senão, o primeiro local ativo.
    const first = (options?.locations ?? []).find((l) => l.isActive)?.id;
    setLocationId((l) => l || product?.defaultLocationId || first || "");
  }, [product, options]);
  const hasPack = product?.purchaseUnit && product.purchaseUnit !== product.unit && Number(product.conversionFactor) > 1;
  const baseQty = (parseDecimal(qty) ?? 0) * Number(factor);

  const fillDemo = () => {
    const p = fixed ?? demoPick((options?.products ?? []).filter((x) => x.status === "ativo"));
    if (!fixed && p) setProductId(p.id);
    setQty(String(demoInt(1, 5)));
    setFactor(1);
    if (direction === "entrada") {
      setType("compra");
      setUnitCost(demoMoney(5, 60));
      setSupplierId(demoPick(options?.suppliers ?? [])?.id ?? "");
      setBatchCode(`L${demoInt(1000, 9999)}`);
      setExpiresOn(demoDate(demoInt(5, 60)));
    } else {
      setType(demoPick(["consumo", "perda", "venda"]));
      setReason(demoPick(["Produção do almoço", "Caiu no chão", "Evento da sexta", "Teste da demonstração"]));
    }
    setErrors({});
  };

  async function submit(e) {
    e.preventDefault();
    setPending(true);
    try {
      const res = await api("/api/stock?action=movement", {
        body: { type, productId: product?.id, locationId, qty, factor, unitCost: unitCost || null, supplierId: supplierId || null, reason, batchCode, expiresOn: expiresOn || null, requestKey },
      });
      toast({ message: res.message });
      onDone(res);
    } catch (err) {
      setErrors(err.fields ?? {});
      toast({ message: err.message, severity: "error" });
      setPending(false);
    }
  }

  return (
    <Dialog open onClose={onClose} fullWidth maxWidth="sm">
      <form onSubmit={submit} noValidate>
        <DialogTitle>{title ?? (direction === "entrada" ? "Entrada de estoque" : "Saída de estoque")}</DialogTitle>
        <DialogContent>
          <Stack spacing={2} sx={{ pt: 1 }}>
            <DemoFill onFill={fillDemo} sx={{ mt: -1 }} />
            <ToggleButtonGroup
              exclusive
              fullWidth
              value={direction}
              onChange={(_, d) => {
                if (!d) return;
                setDirection(d);
                setType(d === "entrada" ? "compra" : "consumo");
              }}
            >
              <ToggleButton value="entrada">
                <CallReceivedRounded fontSize="small" sx={{ mr: 1 }} /> Entrada
              </ToggleButton>
              <ToggleButton value="saida">
                <CallMadeRounded fontSize="small" sx={{ mr: 1 }} /> Saída
              </ToggleButton>
            </ToggleButtonGroup>
            {!fixed && (
              <ProductPicker products={(options?.products ?? []).filter((p) => p.status === "ativo")} required value={productId} onChange={setProductId} error={errors.productId} />
            )}
            <FieldGrid>
              <TextField select label={direction === "entrada" ? "Tipo de entrada" : "Motivo da saída"} value={type} onChange={(e) => setType(e.target.value)}>
                {(direction === "entrada" ? MANUAL_IN : MANUAL_OUT).map((t) => (
                  <MenuItem key={t} value={t}>
                    {MOVEMENT_TYPES[t].label}
                  </MenuItem>
                ))}
              </TextField>
              <TextField select label="Local" required value={locationId} onChange={(e) => setLocationId(e.target.value)} error={Boolean(errors.locationId)} helperText={errors.locationId}>
                {(options?.locations ?? []).filter((l) => l.isActive).map((l) => (
                  <MenuItem key={l.id} value={l.id}>
                    {l.name}
                  </MenuItem>
                ))}
              </TextField>
              <QtyField label="Quantidade" required autoFocus value={qty} onChange={setQty} error={errors.qty} />
              {product && (
                <TextField select label="Unidade" value={String(factor)} onChange={(e) => setFactor(Number(e.target.value))}>
                  <MenuItem value="1">
                    {UNITS[product.unit]} ({product.unit})
                  </MenuItem>
                  {hasPack && (
                    <MenuItem value={String(product.conversionFactor)}>
                      {UNITS[product.purchaseUnit]} ({formatNumber(product.conversionFactor)} {product.unit})
                    </MenuItem>
                  )}
                  {initialFactor && Number(initialFactor) !== 1 && Number(initialFactor) !== Number(product.conversionFactor) && (
                    <MenuItem value={String(initialFactor)}>Embalagem lida ({formatNumber(initialFactor)} {product.unit})</MenuItem>
                  )}
                </TextField>
              )}
              {direction === "entrada" && (
                <>
                  <MoneyField label={`Custo por ${Number(factor) === 1 ? product?.unit ?? "unidade" : "embalagem"}`} value={unitCost} onChange={setUnitCost} helperText="Em branco usa o último custo" />
                  <TextField select label="Fornecedor" value={supplierId} onChange={(e) => setSupplierId(e.target.value)}>
                    <MenuItem value="">
                      <em>—</em>
                    </MenuItem>
                    {(options?.suppliers ?? []).map((s) => (
                      <MenuItem key={s.id} value={s.id}>
                        {s.name}
                      </MenuItem>
                    ))}
                  </TextField>
                  {product?.trackBatches && (
                    <>
                      <TextField label="Lote" required value={batchCode} onChange={(e) => setBatchCode(e.target.value)} error={Boolean(errors.batchCode)} helperText={errors.batchCode} />
                      <DateField label="Validade" value={expiresOn} onChange={setExpiresOn} />
                    </>
                  )}
                </>
              )}
            </FieldGrid>
            {(direction === "saida" || type === "devolucao_cliente") && (
              <TextField label="Motivo / observação" value={reason} onChange={(e) => setReason(e.target.value)} error={Boolean(errors.reason)} helperText={errors.reason ?? (direction === "saida" && ["perda", "desperdicio", "vencimento", "devolucao_fornecedor"].includes(type) ? "Obrigatório" : undefined)} />
            )}
            {product && baseQty > 0 && Number(factor) !== 1 && (
              <Typography variant="body2" color="text.secondary">
                = {formatNumber(baseQty)} {product.unit}
              </Typography>
            )}
            {direction === "entrada" && type === "compra" && (
              <Alert severity="info">Entrada avulsa não gera conta a pagar. Para isso, registre pelo módulo Compras.</Alert>
            )}
            {direction === "saida" && product?.trackBatches && (
              <Typography variant="body2" color="text.secondary">
                Lotes: sai primeiro o que vence primeiro.
              </Typography>
            )}
          </Stack>
        </DialogContent>
        <DialogActions sx={{ px: 3, pb: 2 }}>
          <Button onClick={onClose}>Cancelar</Button>
          <SubmitButton loading={pending}>Confirmar</SubmitButton>
        </DialogActions>
      </form>
    </Dialog>
  );
}

function TransferDialog({ onClose, onDone }) {
  const options = useOptions();
  const [v, setV] = useState({ productId: "", fromLocationId: "", toLocationId: "", qty: "" });
  const [errors, setErrors] = useState({});
  const [requestKey] = useState(newKey);
  const { run, pending } = useAction();
  const product = (options?.products ?? []).find((p) => p.id === v.productId);
  const set = (k) => (e) => setV((x) => ({ ...x, [k]: e?.target ? e.target.value : e }));
  const fillDemo = async () => {
    // Escolhe um produto que tenha saldo em algum local, para a transferência dar certo.
    const ls = (options?.locations ?? []).filter((l) => l.isActive);
    const data = await api("/api/stock?action=overview").catch(() => null);
    const withStock = (data?.products ?? []).flatMap((p) => (p.locations ?? []).filter((l) => l.qty >= 2).map((l) => ({ p, l })));
    const pick = demoPick(withStock);
    if (!pick) return;
    const to = demoPick(ls.filter((l) => l.id !== pick.l.id));
    setV({ productId: pick.p.id, fromLocationId: pick.l.id, toLocationId: to?.id ?? "", qty: String(Math.max(1, Math.min(demoInt(1, 3), Math.floor(pick.l.qty / 2)))) });
    setErrors({});
  };
  async function submit(e) {
    e.preventDefault();
    try {
      await run("/api/stock?action=transfer", { ...v, requestKey }, { onDone });
    } catch (err) {
      setErrors(err.fields ?? {});
    }
  }
  const locs = (options?.locations ?? []).filter((l) => l.isActive);
  return (
    <Dialog open onClose={onClose} fullWidth maxWidth="sm">
      <form onSubmit={submit} noValidate>
        <DialogTitle>Transferência entre locais</DialogTitle>
        <DialogContent>
          <Stack spacing={2} sx={{ pt: 1 }}>
            <DemoFill onFill={fillDemo} sx={{ mt: -1 }} />
            <ProductPicker products={(options?.products ?? []).filter((p) => p.status === "ativo")} required value={v.productId} onChange={set("productId")} error={errors.productId} />
            <FieldGrid>
              <TextField select label="De" required value={v.fromLocationId} onChange={set("fromLocationId")} error={Boolean(errors.fromLocationId)} helperText={errors.fromLocationId}>
                {locs.map((l) => (
                  <MenuItem key={l.id} value={l.id}>
                    {l.name}
                  </MenuItem>
                ))}
              </TextField>
              <TextField select label="Para" required value={v.toLocationId} onChange={set("toLocationId")} error={Boolean(errors.toLocationId)} helperText={errors.toLocationId}>
                {locs.map((l) => (
                  <MenuItem key={l.id} value={l.id}>
                    {l.name}
                  </MenuItem>
                ))}
              </TextField>
              <QtyField label="Quantidade" required value={v.qty} onChange={set("qty")} unit={product?.unit} error={errors.qty} />
            </FieldGrid>
            <Typography variant="body2" color="text.secondary">
              Gera uma saída e uma entrada ao mesmo tempo, pelo mesmo custo: o valor total do estoque não muda.
            </Typography>
          </Stack>
        </DialogContent>
        <DialogActions sx={{ px: 3, pb: 2 }}>
          <Button onClick={onClose}>Cancelar</Button>
          <SubmitButton loading={pending}>Transferir</SubmitButton>
        </DialogActions>
      </form>
    </Dialog>
  );
}

export function ReverseMovementDialog({ movement, onClose, onDone }) {
  const [reason, setReason] = useState("");
  const { run, pending } = useAction();
  return (
    <ConfirmDialog
      open
      title="Estornar movimentação?"
      description={`${MOVEMENT_TYPES[movement.type]?.label} de ${formatNumber(Math.abs(movement.qty))} em ${formatDateTime(movement.occurred_at)}. O registro original fica no histórico e um estorno é lançado ao lado.`}
      confirmLabel="Estornar"
      color="error"
      loading={pending}
      onClose={onClose}
      onConfirm={() => run("/api/stock?action=reverse", { id: movement.id, reason }, { onDone }).catch(() => {})}
    >
      <TextField label="Motivo" required value={reason} onChange={(e) => setReason(e.target.value)} sx={{ mt: 2 }} />
    </ConfirmDialog>
  );
}

/* ================================================================== */
/* Abas                                                                */
/* ================================================================== */

function PositionTab() {
  const navigate = useNavigate();
  const options = useOptions();
  const [params] = useSearchParams();
  const [q, setQ] = useState("");
  const [local, setLocal] = useState("");
  const [alert, setAlert] = useState(params.get("alerta") ?? "");
  const { data, error } = useApi(`/api/stock?action=overview&${new URLSearchParams({ q, local, alerta: alert })}`);
  return (
    <Stack spacing={2}>
      {data && (
        <StatGrid>
          <Stat label="Valor do estoque" value={formatMoney(data.totals.value)} hint="pelo custo médio" />
          <Stat label="Produtos ativos" value={data.totals.products} />
          <Stat label="Sem estoque" value={data.totals.out} tone={data.totals.out ? "error" : undefined} onClick={() => setAlert("sem")} />
          <Stat label="Abaixo do mínimo" value={data.totals.low} tone={data.totals.low ? "warning" : undefined} onClick={() => setAlert("minimo")} />
          <Stat label="Vencendo em 7 dias" value={data.totals.expiring} tone={data.totals.expiring ? "error" : undefined} onClick={() => setAlert("validade")} />
        </StatGrid>
      )}
      <Stack direction={{ xs: "column", md: "row" }} spacing={1.5}>
        <TextField
          size="small"
          placeholder="Buscar produto"
          value={q}
          onChange={(e) => setQ(e.target.value)}
          slotProps={{ input: { startAdornment: <InputAdornment position="start"><SearchRounded /></InputAdornment> } }}
        />
        <TextField select size="small" label="Local" value={local} onChange={(e) => setLocal(e.target.value)} sx={{ minWidth: 170 }}>
          <MenuItem value="">Todos</MenuItem>
          {(options?.locations ?? []).map((l) => (
            <MenuItem key={l.id} value={l.id}>
              {l.name}
            </MenuItem>
          ))}
        </TextField>
        <TextField select size="small" label="Alerta" value={alert} onChange={(e) => setAlert(e.target.value)} sx={{ minWidth: 180 }}>
          <MenuItem value="">Todos</MenuItem>
          <MenuItem value="minimo">Abaixo do mínimo</MenuItem>
          <MenuItem value="sem">Sem estoque</MenuItem>
          <MenuItem value="validade">Vencendo em 7 dias</MenuItem>
        </TextField>
      </Stack>
      {error && <Alert severity="error">{error.message}</Alert>}
      {!data ? (
        <Loading />
      ) : (
        <DataTable
          rows={data.products}
          onRowClick={(r) => navigate(`/produtos/${r.id}`)}
          empty={<EmptyState icon={<WarehouseRounded />} title="Nada por aqui" description="Cadastre produtos e registre a primeira entrada ou compra." />}
          columns={[
            { key: "name", label: "Produto", render: (r) => <Box><Typography sx={{ fontWeight: 600 }}>{r.name}</Typography><Typography variant="body2" color="text.secondary">{r.categoryName ?? ""}</Typography></Box> },
            { key: "locations", label: "Por local", wrap: true, render: (r) => r.locations.map((l) => `${l.name}: ${formatNumber(l.qty)}`).join(" · ") || "—" },
            { key: "qty", label: "Saldo", align: "right", render: (r) => <Typography sx={{ fontWeight: 650, color: r.out ? "error.main" : r.low ? "warning.main" : undefined }}>{formatNumber(r.qty)} {r.unit}</Typography> },
            { key: "minQty", label: "Mínimo", align: "right", render: (r) => (r.minQty !== null ? formatNumber(r.minQty) : "—") },
            { key: "value", label: "Valor", align: "right", render: (r) => <Money value={r.value} /> },
            { key: "nextExpiry", label: "Próx. validade", render: (r) => formatDate(r.nextExpiry) || "—" },
            { key: "flags", label: "", render: (r) => <StockFlags p={r} /> },
          ]}
          mobile={(r) => (
            <MobileRow
              title={r.name}
              subtitle={r.locations.map((l) => `${l.name}: ${formatNumber(l.qty)}`).join(" · ") || "Sem saldo"}
              right={<Typography sx={{ fontWeight: 700, color: r.out ? "error.main" : r.low ? "warning.main" : undefined }}>{formatNumber(r.qty)} {r.unit}</Typography>}
              below={(r.out || r.low || r.expiring) && <Box sx={{ mt: 0.5 }}><StockFlags p={r} /></Box>}
            />
          )}
        />
      )}
    </Stack>
  );
}

function MovementsTab({ today, canEdit, version }) {
  const options = useOptions();
  const [period, setPeriod] = useState({ preset: "30d", ...periodPreset("30d", today) });
  const [type, setType] = useState("");
  const [local, setLocal] = useState("");
  const [reverse, setReverse] = useState(null);
  const [v, setV] = useState(0);
  const { data, error } = useApi(`/api/stock?action=movements&${new URLSearchParams({ de: period.from, ate: period.to, tipo: type, local, v: `${v}-${version}` })}`);
  return (
    <Stack spacing={2}>
      <Card sx={{ p: 2 }}>
        <Stack direction={{ xs: "column", md: "row" }} spacing={1.5} sx={{ alignItems: { md: "center" } }}>
          <PeriodFilter value={period} onChange={setPeriod} today={today} presets={["30d", "mes", "mes_passado", "trimestre", "custom"]} />
          <TextField select size="small" label="Tipo" value={type} onChange={(e) => setType(e.target.value)} sx={{ minWidth: 200 }}>
            <MenuItem value="">Todos</MenuItem>
            {Object.entries(MOVEMENT_TYPES).map(([k, d]) => (
              <MenuItem key={k} value={k}>
                {d.label}
              </MenuItem>
            ))}
          </TextField>
          <TextField select size="small" label="Local" value={local} onChange={(e) => setLocal(e.target.value)} sx={{ minWidth: 160 }}>
            <MenuItem value="">Todos</MenuItem>
            {(options?.locations ?? []).map((l) => (
              <MenuItem key={l.id} value={l.id}>
                {l.name}
              </MenuItem>
            ))}
          </TextField>
        </Stack>
      </Card>
      {error && <Alert severity="error">{error.message}</Alert>}
      {!data ? <Loading /> : <MovementsTable rows={data.movements} showProduct onReverse={canEdit ? setReverse : null} />}
      {reverse && (
        <ReverseMovementDialog
          movement={reverse}
          onClose={() => setReverse(null)}
          onDone={() => {
            setReverse(null);
            setV((x) => x + 1);
          }}
        />
      )}
    </Stack>
  );
}

function BatchesTab() {
  const navigate = useNavigate();
  const { data, error } = useApi("/api/stock?action=batches");
  if (error) return <Alert severity="error">{error.message}</Alert>;
  if (!data) return <Loading />;
  return (
    <DataTable
      rows={data.batches}
      onRowClick={(r) => navigate(`/produtos/${r.product_id}`)}
      empty={<EmptyState title="Nenhum lote com saldo" description="Ative o controle de lote no cadastro do produto e informe lote e validade nas entradas." />}
      columns={[
        { key: "expires_on", label: "Validade", render: (r) => <Typography sx={{ fontWeight: 650, color: r.expires_on && r.expires_on < data.today ? "error.main" : undefined }}>{formatDate(r.expires_on) || "—"}</Typography> },
        { key: "product", label: "Produto" },
        { key: "code", label: "Lote" },
        { key: "qty", label: "Saldo", align: "right", render: (r) => `${formatNumber(r.qty)} ${r.unit}` },
        { key: "status", label: "", render: (r) => (r.expires_on && r.expires_on < data.today ? <Chip size="small" color="error" label="Vencido" /> : null) },
      ]}
      mobile={(r) => <MobileRow title={r.product} subtitle={`Lote ${r.code} · vence ${formatDate(r.expires_on) || "—"}`} right={`${formatNumber(r.qty)} ${r.unit}`} />}
    />
  );
}

function CountsTab({ canEdit }) {
  const navigate = useNavigate();
  const options = useOptions();
  const { data, error } = useApi("/api/stock?action=counts");
  const [dialog, setDialog] = useState(false);
  const [locationId, setLocationId] = useState("");
  const [scope, setScope] = useState("com_saldo");
  const { run, pending } = useAction();
  if (error) return <Alert severity="error">{error.message}</Alert>;
  if (!data) return <Loading />;
  const STATUS = { aberta: { label: "Em contagem", color: "warning" }, concluida: { label: "Concluída", color: "success" }, cancelada: { label: "Cancelada", color: "default" } };
  return (
    <Stack spacing={2}>
      {canEdit && (
        <Box>
          <Button variant="contained" startIcon={<ChecklistRounded />} onClick={() => setDialog(true)}>
            Nova contagem
          </Button>
        </Box>
      )}
      <DataTable
        rows={data.counts}
        onRowClick={(r) => navigate(`/estoque/inventario/${r.id}`)}
        empty={<EmptyState icon={<ChecklistRounded />} title="Nenhum inventário" description="Conte fisicamente o que tem em cada local. As divergências viram ajustes registrados." />}
        columns={[
          { key: "created_at", label: "Início", render: (r) => formatDateTime(r.created_at) },
          { key: "location", label: "Local" },
          { key: "progress", label: "Contados", render: (r) => `${r.counted} de ${r.items}` },
          { key: "user_name", label: "Responsável" },
          { key: "status", label: "Situação", render: (r) => <Chip size="small" color={STATUS[r.status].color} label={STATUS[r.status].label} /> },
        ]}
        mobile={(r) => <MobileRow title={r.location} subtitle={`${formatDateTime(r.created_at)} · ${r.counted}/${r.items} contados`} chip={<Chip size="small" color={STATUS[r.status].color} label={STATUS[r.status].label} />} />}
      />
      <Dialog open={dialog} onClose={() => setDialog(false)} fullWidth maxWidth="xs">
        <DialogTitle>Nova contagem</DialogTitle>
        <DialogContent>
          <Stack spacing={2} sx={{ pt: 1 }}>
            <TextField select label="Local" value={locationId} onChange={(e) => setLocationId(e.target.value)}>
              {(options?.locations ?? []).filter((l) => l.isActive).map((l) => (
                <MenuItem key={l.id} value={l.id}>
                  {l.name}
                </MenuItem>
              ))}
            </TextField>
            <RadioGroup value={scope} onChange={(e) => setScope(e.target.value)}>
              <FormControlLabel value="com_saldo" control={<Radio />} label="Produtos deste local (com saldo ou local padrão)" />
              <FormControlLabel value="todos" control={<Radio />} label="Todos os produtos ativos" />
            </RadioGroup>
          </Stack>
        </DialogContent>
        <DialogActions sx={{ px: 3, pb: 2 }}>
          <Button onClick={() => setDialog(false)}>Cancelar</Button>
          <Button
            variant="contained"
            disabled={!locationId || pending}
            onClick={() => run("/api/stock?action=count-create", { locationId, scope }, { onDone: (r) => navigate(`/estoque/inventario/${r.id}`) }).catch(() => {})}
          >
            Começar
          </Button>
        </DialogActions>
      </Dialog>
    </Stack>
  );
}

function LocationsTab({ canEdit }) {
  const options = useOptions();
  const [dialog, setDialog] = useState(null);
  const [name, setName] = useState("");
  const [active, setActive] = useState(true);
  const [errors, setErrors] = useState({});
  const { run, pending } = useAction();
  if (!options) return <Loading />;
  const open = (l) => {
    setDialog(l ?? {});
    setName(l?.name ?? "");
    setActive(l?.isActive ?? true);
    setErrors({});
  };
  return (
    <Stack spacing={2}>
      {canEdit && (
        <Box>
          <Button variant="outlined" startIcon={<AddRounded />} onClick={() => open(null)}>
            Novo local
          </Button>
        </Box>
      )}
      <Card>
        {options.locations.map((l, i) => (
          <Box key={l.id}>
            {i > 0 && <Divider />}
            <Stack direction="row" sx={{ px: 2.5, py: 1.5, alignItems: "center", justifyContent: "space-between" }}>
              <Typography sx={{ fontWeight: 600, opacity: l.isActive ? 1 : 0.5 }}>{l.name}</Typography>
              {canEdit && (
                <Button size="small" onClick={() => open(l)}>
                  Editar
                </Button>
              )}
            </Stack>
          </Box>
        ))}
      </Card>
      <Dialog open={Boolean(dialog)} onClose={() => setDialog(null)} fullWidth maxWidth="xs">
        <form
          noValidate
          onSubmit={async (e) => {
            e.preventDefault();
            try {
              await run("/api/stock?action=location-save", { id: dialog.id, name, isActive: active }, { onDone: () => { setDialog(null); reloadOptions(); } });
            } catch (err) {
              setErrors(err.fields ?? {});
            }
          }}
        >
          <DialogTitle>{dialog?.id ? "Editar local" : "Novo local"}</DialogTitle>
          <DialogContent>
            <Stack spacing={2} sx={{ pt: 1 }}>
              <TextField label="Nome" autoFocus required value={name} onChange={(e) => setName(e.target.value)} error={Boolean(errors.name)} helperText={errors.name ?? "Ex.: Câmara fria, Adega"} />
              {dialog?.id && <FormControlLabel control={<Switch checked={active} onChange={(e) => setActive(e.target.checked)} />} label="Ativo" />}
            </Stack>
          </DialogContent>
          <DialogActions sx={{ px: 3, pb: 2 }}>
            <Button onClick={() => setDialog(null)}>Cancelar</Button>
            <SubmitButton loading={pending}>Salvar</SubmitButton>
          </DialogActions>
        </form>
      </Dialog>
    </Stack>
  );
}

/* ================================================================== */
/* Inventário (contagem)                                               */
/* ================================================================== */

function CountPage() {
  const { id } = useParams();
  const { me } = useSession();
  const navigate = useNavigate();
  const toast = useToast();
  const { data, error, reload } = useApi(`/api/stock?action=count&id=${id}`);
  const [values, setValues] = useState(null);
  const [q, setQ] = useState("");
  const [confirm, setConfirm] = useState(false);
  const { run, pending } = useAction();
  const refs = useRef({});
  useEffect(() => {
    if (data && !values) setValues(Object.fromEntries(data.items.map((i) => [i.product_id, i.counted_qty === null ? "" : String(i.counted_qty).replace(".", ",")])));
  }, [data, values]);
  const items = useMemo(() => {
    if (!data) return [];
    const term = q.trim().toLowerCase();
    return data.items.filter((i) => !term || i.name.toLowerCase().includes(term) || (i.codes ?? "").includes(term));
  }, [data, q]);
  if (error) return <Alert severity="error">{error.message}</Alert>;
  if (!data || !values) return <Loading />;
  const c = data.count;
  const open = c.status === "aberta" && can(me.role, "estoque", "write");
  const payload = () => data.items.map((i) => ({ productId: i.product_id, countedQty: values[i.product_id] ?? "" }));
  const diffs = data.items
    .filter((i) => values[i.product_id] !== "" && values[i.product_id] !== undefined)
    .map((i) => ({ ...i, diff: (parseDecimal(values[i.product_id]) ?? 0) - Number(i.current_qty) }))
    .filter((i) => Math.abs(i.diff) > 0.0005);
  const counted = data.items.filter((i) => values[i.product_id] !== "").length;

  function findByCode(e) {
    if (e.key !== "Enter") return;
    const term = q.trim();
    const hit = data.items.find((i) => (i.codes ?? "").split(",").includes(term));
    if (hit) {
      setQ("");
      setTimeout(() => refs.current[hit.product_id]?.focus(), 50);
    }
  }

  return (
    <>
      <PageHeader
        title={`Inventário · ${c.location}`}
        subtitle={`Iniciado em ${formatDateTime(c.created_at)}${c.completed_at ? ` · encerrado em ${formatDateTime(c.completed_at)}` : ""}`}
        actions={
          open && (
            <>
              <Button variant="outlined" disabled={pending} onClick={() => run("/api/stock?action=count-save", { id, items: payload() }).catch(() => {})}>
                Salvar contagem
              </Button>
              <Button variant="contained" disabled={pending || counted === 0} onClick={() => setConfirm(true)}>
                Concluir
              </Button>
            </>
          )
        }
      />
      {!open && c.status !== "aberta" && (
        <Alert severity={c.status === "concluida" ? "success" : "info"} sx={{ mb: 2 }}>
          {c.status === "concluida" ? "Inventário concluído. As divergências foram lançadas como ajustes de estoque." : "Contagem cancelada sem ajustes."}
        </Alert>
      )}
      <Stack spacing={2}>
        <Stack direction={{ xs: "column", sm: "row" }} spacing={1.5} sx={{ alignItems: { sm: "center" } }}>
          <TextField
            size="small"
            placeholder="Buscar ou bipar o código e Enter"
            value={q}
            onChange={(e) => setQ(e.target.value)}
            onKeyDown={findByCode}
            slotProps={{ input: { startAdornment: <InputAdornment position="start"><SearchRounded /></InputAdornment> } }}
          />
          <Chip label={`${counted} de ${data.items.length} contados`} />
          {diffs.length > 0 && <Chip color="warning" label={`${diffs.length} divergências`} />}
        </Stack>
        <Card>
          {items.map((i, idx) => {
            const val = values[i.product_id];
            const diff = val === "" ? null : (parseDecimal(val) ?? 0) - Number(c.status === "aberta" ? i.current_qty : i.system_qty ?? i.current_qty);
            return (
              <Box key={i.product_id}>
                {idx > 0 && <Divider />}
                <Stack direction="row" spacing={2} sx={{ px: 2, py: 1.25, alignItems: "center" }}>
                  <Box sx={{ flex: 1, minWidth: 0 }}>
                    <Typography noWrap sx={{ fontWeight: 600 }}>
                      {i.name}
                    </Typography>
                    <Typography variant="body2" color="text.secondary">
                      Sistema: {formatNumber(c.status === "aberta" ? i.current_qty : i.system_qty ?? i.current_qty)} {i.unit}
                      {diff !== null && Math.abs(diff) > 0.0005 && (
                        <Box component="span" sx={{ color: diff > 0 ? "success.main" : "error.main", fontWeight: 650 }}>
                          {" "}
                          · {diff > 0 ? "+" : ""}
                          {formatNumber(diff)}
                        </Box>
                      )}
                    </Typography>
                  </Box>
                  <TextField
                    size="small"
                    inputRef={(el) => (refs.current[i.product_id] = el)}
                    disabled={!open}
                    value={val}
                    placeholder="Contado"
                    onChange={(e) => setValues((x) => ({ ...x, [i.product_id]: e.target.value.replace(/[^\d,]/g, "") }))}
                    sx={{ width: 120 }}
                    slotProps={{ htmlInput: { inputMode: "decimal", "aria-label": `Quantidade contada de ${i.name}` }, input: { endAdornment: <InputAdornment position="end">{i.unit}</InputAdornment> } }}
                  />
                </Stack>
              </Box>
            );
          })}
        </Card>
        {open && (
          <Box>
            <Button color="error" onClick={() => run("/api/stock?action=count-cancel", { id }, { onDone: reload }).catch(() => {})}>
              Cancelar contagem
            </Button>
          </Box>
        )}
      </Stack>
      <ConfirmDialog
        open={confirm}
        title="Concluir inventário?"
        description={`${counted} itens contados. ${diffs.length ? `${diffs.length} divergências viram ajustes de estoque` : "Nenhuma divergência"}. Itens sem quantidade não são alterados.`}
        confirmLabel="Concluir e ajustar"
        loading={pending}
        onClose={() => setConfirm(false)}
        onConfirm={() =>
          run("/api/stock?action=count-complete", { id, items: payload() }, { onDone: () => { setConfirm(false); navigate("/estoque?aba=inventario"); } }).catch(() => {})
        }
      >
        {diffs.length > 0 && (
          <Stack spacing={0.5} sx={{ mt: 2, maxHeight: 220, overflow: "auto" }}>
            {diffs.map((d) => (
              <Typography key={d.product_id} variant="body2">
                {d.name}: <strong style={{ color: d.diff > 0 ? "#2e7d5b" : "#c0504d" }}>{d.diff > 0 ? "+" : ""}{formatNumber(d.diff)} {d.unit}</strong> ({formatMoney(Math.abs(d.diff) * d.avg_cost)})
              </Typography>
            ))}
          </Stack>
        )}
      </ConfirmDialog>
    </>
  );
}

/* ================================================================== */
/* Leitor de código                                                    */
/* ================================================================== */

function ScanPage() {
  const options = useOptions();
  const toast = useToast();
  const [manual, setManual] = useState("");
  const [busy, setBusy] = useState(false);
  const [found, setFound] = useState(null);
  const [unknown, setUnknown] = useState(null);
  const [link, setLink] = useState({ productId: "", factor: "1" });
  const [gtin, setGtin] = useState(null);
  const [useCamera, setUseCamera] = useState(true);
  const [last, setLast] = useState([]);
  const paused = Boolean(found || unknown || busy);
  const input = useRef(null);

  async function lookup(raw) {
    const code = String(raw).trim().replace(/\s/g, "");
    if (!code || busy) return;
    setBusy(true);
    try {
      const r = await api(`/api/catalog?action=lookup&code=${encodeURIComponent(code)}`);
      if (r.product) setFound({ code, factor: r.factor, packLabel: r.packLabel, product: r.product, balances: r.balances });
      else {
        setUnknown(code);
        setGtin({ loading: true });
        api(`/api/catalog?action=gtin&code=${encodeURIComponent(code)}`)
          .then((g) => setGtin(g))
          .catch(() => setGtin(null));
      }
    } catch (e) {
      toast({ message: e.message, severity: "error" });
    }
    setBusy(false);
    setManual("");
  }

  async function associate() {
    try {
      await api("/api/catalog?action=barcode-link", { body: { productId: link.productId, code: unknown, factor: link.factor } });
      const code = unknown;
      setUnknown(null);
      reloadOptions();
      lookup(code);
    } catch (e) {
      toast({ message: e.message, severity: "error" });
    }
  }

  const resume = () => {
    setFound(null);
    setUnknown(null);
    setTimeout(() => input.current?.focus(), 50);
  };

  return (
    <>
      <PageHeader title="Leitor de código" subtitle="Aponte a câmera para o código de barras, digite o número ou use um leitor USB/Bluetooth." />
      <Box sx={{ display: "grid", gap: 2, gridTemplateColumns: { xs: "1fr", md: "minmax(0, 1fr) minmax(0, 1fr)" }, alignItems: "start" }}>
        <Stack spacing={2}>
          {useCamera && (
            <Suspense fallback={<Card sx={{ aspectRatio: "4 / 3", display: "grid", placeItems: "center" }}><Loading /></Card>}>
              <CameraScanner paused={paused} onCode={lookup} onUnavailable={() => setUseCamera(false)} />
            </Suspense>
          )}
          <TextField
            inputRef={input}
            autoFocus={!useCamera}
            label="Código (digite ou use o leitor)"
            value={manual}
            onChange={(e) => setManual(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                e.preventDefault();
                lookup(manual);
              }
            }}
            slotProps={{
              htmlInput: { inputMode: "numeric", autoComplete: "off" },
              input: { endAdornment: <InputAdornment position="end"><Button onClick={() => lookup(manual)} disabled={!manual || busy}>Buscar</Button></InputAdornment> },
            }}
          />
          {!useCamera && (
            <Button variant="outlined" startIcon={<DocumentScannerRounded />} onClick={() => setUseCamera(true)}>
              Tentar a câmera de novo
            </Button>
          )}
        </Stack>
        <Card sx={{ p: 2.5 }}>
          <Typography variant="h3" sx={{ mb: 1 }}>
            Últimas leituras
          </Typography>
          {last.length === 0 ? (
            <Typography color="text.secondary">Nada registrado ainda nesta sessão.</Typography>
          ) : (
            <Stack divider={<Divider />}>
              {last.map((l, i) => (
                <Typography key={i} sx={{ py: 1 }} variant="body2">
                  {l}
                </Typography>
              ))}
            </Stack>
          )}
        </Card>
      </Box>

      {found && (
        <MovementDialog
          title={found.product.name}
          product={found.product}
          direction="saida"
          initialQty="1"
          initialFactor={Number(found.factor) || 1}
          preferredLocationId={[...(found.balances ?? [])].sort((a, b) => b.qty - a.qty)[0]?.id}
          onClose={resume}
          onDone={(res) => {
            setLast((x) => [res.message, ...x].slice(0, 10));
            reloadOptions();
            resume();
          }}
        />
      )}

      <Dialog open={Boolean(unknown)} onClose={resume} fullWidth maxWidth="sm">
        <DialogTitle>Código não cadastrado</DialogTitle>
        <DialogContent>
          <Typography sx={{ mb: 2 }}>
            O código <strong>{unknown}</strong> ainda não pertence a nenhum produto.
          </Typography>
          {gtin?.loading && (
            <Typography variant="body2" color="text.secondary" sx={{ mb: 2 }}>
              Procurando o produto nas bases de códigos de barras…
            </Typography>
          )}
          {gtin?.found && gtin.source !== "cadastro" && (
            <Alert severity="success" sx={{ mb: 2 }}>
              Encontrado ({gtin.source}): <b>{gtin.name}</b>
              {gtin.brand ? ` · ${gtin.brand}` : ""}
            </Alert>
          )}
          <Stack spacing={2}>
            <Button
              variant="contained"
              component={Link}
              to={`/produtos/novo?${new URLSearchParams({ codigo: unknown ?? "", voltar: "/estoque/leitor", ...(gtin?.found && gtin.name ? { nome: gtin.name } : {}), ...(gtin?.brand ? { marca: gtin.brand } : {}) })}`}
              sx={{ whiteSpace: "nowrap", justifyContent: "center", textAlign: "center" }}
            >
              {gtin?.found && gtin.name ? "Cadastrar com estes dados" : "Cadastrar produto novo"}
            </Button>
            <Divider>ou associar a um produto existente</Divider>
            <FieldGrid>
              <ProductPicker products={(options?.products ?? []).filter((p) => p.status === "ativo")} value={link.productId} onChange={(id) => setLink((x) => ({ ...x, productId: id }))} />
              <QtyField label="Este código vale" value={link.factor} onChange={(f) => setLink((x) => ({ ...x, factor: f }))} unit={(options?.products ?? []).find((p) => p.id === link.productId)?.unit} helperText="1 para unidade; 12 se for a caixa com 12" />
            </FieldGrid>
          </Stack>
        </DialogContent>
        <DialogActions sx={{ px: 3, pb: 2 }}>
          <Button onClick={resume}>Voltar a ler</Button>
          <Button variant="outlined" disabled={!link.productId} onClick={associate}>
            Associar e continuar
          </Button>
        </DialogActions>
      </Dialog>
    </>
  );
}

/* ================================================================== */
/* Página                                                              */
/* ================================================================== */

function StockHome() {
  const { me } = useSession();
  const [tab, setTab] = useTab("posicao");
  const [dialog, setDialog] = useState(null);
  const [version, setVersion] = useState(0);
  const canEdit = can(me.role, "estoque", "write");
  const done = () => {
    setDialog(null);
    setVersion((x) => x + 1);
    reloadOptions();
  };
  return (
    <>
      <PageHeader
        title="Estoque"
        subtitle="Saldo calculado pelas movimentações. Nada é apagado: correções são estornos ou ajustes."
        actions={
          canEdit && (
            <>
              <Button variant="contained" startIcon={<DocumentScannerRounded />} component={Link} to="/estoque/leitor">
                Leitor
              </Button>
              <Button variant="outlined" startIcon={<CallReceivedRounded />} onClick={() => setDialog("entrada")}>
                Entrada
              </Button>
              <Button variant="outlined" startIcon={<CallMadeRounded />} onClick={() => setDialog("saida")}>
                Saída
              </Button>
              <Button variant="outlined" startIcon={<SwapHorizRounded />} onClick={() => setDialog("transfer")}>
                Transferir
              </Button>
            </>
          )
        }
      />
      <Tabs value={tab} onChange={(_, v) => setTab(v)} variant="scrollable" allowScrollButtonsMobile sx={{ mb: 2, borderBottom: 1, borderColor: "divider" }}>
        <Tab value="posicao" label="Posição" />
        <Tab value="movimentacoes" label="Movimentações" />
        <Tab value="lotes" label="Lotes e validade" />
        <Tab value="inventario" label="Inventário" />
        <Tab value="locais" label="Locais" />
      </Tabs>
      {tab === "posicao" && <PositionTab key={version} />}
      {tab === "movimentacoes" && <MovementsTab today={me.today} canEdit={canEdit} version={version} />}
      {tab === "lotes" && <BatchesTab key={version} />}
      {tab === "inventario" && <CountsTab canEdit={canEdit} />}
      {tab === "locais" && <LocationsTab canEdit={canEdit} />}
      {(dialog === "entrada" || dialog === "saida") && <MovementDialog direction={dialog} onClose={() => setDialog(null)} onDone={done} />}
      {dialog === "transfer" && <TransferDialog onClose={() => setDialog(null)} onDone={done} />}
    </>
  );
}

export function Stock() {
  const { me } = useSession();
  if (!can(me.role, "estoque")) return <NoAccess />;
  const canEdit = can(me.role, "estoque", "write");
  return (
    <Routes>
      <Route index element={<StockHome />} />
      <Route path="leitor" element={canEdit ? <ScanPage /> : <NoAccess />} />
      <Route path="inventario/:id" element={<CountPage />} />
    </Routes>
  );
}
