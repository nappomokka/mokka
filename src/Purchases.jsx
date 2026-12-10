// Compras: pedido → confirmação (gera contas a pagar) → recebimento total ou parcial (entra no estoque e atualiza custo).
import AddRounded from "@mui/icons-material/AddRounded";
import CloseRounded from "@mui/icons-material/CloseRounded";
import EditRounded from "@mui/icons-material/EditRounded";
import MoveToInboxRounded from "@mui/icons-material/MoveToInboxRounded";
import SearchRounded from "@mui/icons-material/SearchRounded";
import ShoppingCartRounded from "@mui/icons-material/ShoppingCartRounded";
import Alert from "@mui/material/Alert";
import Box from "@mui/material/Box";
import Button from "@mui/material/Button";
import Card from "@mui/material/Card";
import Dialog from "@mui/material/Dialog";
import DialogActions from "@mui/material/DialogActions";
import DialogContent from "@mui/material/DialogContent";
import DialogTitle from "@mui/material/DialogTitle";
import Divider from "@mui/material/Divider";
import FormControlLabel from "@mui/material/FormControlLabel";
import IconButton from "@mui/material/IconButton";
import InputAdornment from "@mui/material/InputAdornment";
import LinearProgress from "@mui/material/LinearProgress";
import MenuItem from "@mui/material/MenuItem";
import Stack from "@mui/material/Stack";
import Switch from "@mui/material/Switch";
import TextField from "@mui/material/TextField";
import Typography from "@mui/material/Typography";
import { useEffect, useMemo, useState } from "react";
import { Link, Route, Routes, useNavigate, useParams, useSearchParams } from "react-router-dom";
import ReceiptLongRounded from "@mui/icons-material/ReceiptLongRounded";
import { NotesPanel, SpecialStar } from "./Notes";
import { TaskButton } from "./Tasks";
import { NfeImport } from "./NfeImport";
import { api } from "./api";
import { useSession } from "./App";
import {
  addDays,
  can,
  ENTRY_STATUS,
  entryStatus,
  formatDate,
  formatDateTime,
  formatMoney,
  formatNumber,
  moneyInput,
  parseDecimal,
  parseTerms,
  PAYMENT_METHODS,
  PURCHASE_STATUS,
  round2,
  UNITS,
} from "./shared";
import {
  Attachments,
  ConfirmDialog,
  DataTable,
  DateField,
  demoDate,
  DemoFill,
  demoInt,
  demoPick,
  EmptyState,
  FieldGrid,
  FormSection,
  InfoGrid,
  Loading,
  MobileRow,
  Money,
  MoneyField,
  newKey,
  NoAccess,
  PageHeader,
  ProductPicker,
  QtyField,
  reloadOptions,
  Section,
  Stat,
  StatGrid,
  StatusChip,
  SubmitButton,
  useAction,
  useApi,
  useOptions,
  useToast,
} from "./ui";

function PurchaseList() {
  const { me } = useSession();
  const navigate = useNavigate();
  const options = useOptions();
  const [params] = useSearchParams();
  const [status, setStatus] = useState(params.get("status") ?? "");
  const [supplier, setSupplier] = useState("");
  const [q, setQ] = useState("");
  const { data, error } = useApi(`/api/stock?action=purchases&${new URLSearchParams({ status, fornecedor: supplier, q })}`);
  const canEdit = can(me.role, "compras", "write");
  return (
    <>
      <PageHeader
        title="Compras"
        subtitle="Um pedido confirmado gera as contas a pagar; ao receber, a mercadoria entra no estoque com o custo atualizado."
        actions={
          canEdit && (
            <>
              <Button variant="outlined" startIcon={<ReceiptLongRounded />} component={Link} to="/compras/importar">
                Importar nota (XML)
              </Button>
              <Button variant="contained" startIcon={<AddRounded />} component={Link} to="/compras/nova">
                Nova compra
              </Button>
            </>
          )
        }
      />
      <Stack direction={{ xs: "column", md: "row" }} spacing={1.5} sx={{ mb: 2 }}>
        <TextField
          size="small"
          placeholder="Nº do pedido, nota ou fornecedor"
          value={q}
          onChange={(e) => setQ(e.target.value)}
          slotProps={{ input: { startAdornment: <InputAdornment position="start"><SearchRounded /></InputAdornment> } }}
        />
        <TextField select size="small" label="Situação" value={status} onChange={(e) => setStatus(e.target.value)} sx={{ minWidth: 190 }}>
          <MenuItem value="">Todas</MenuItem>
          {Object.entries(PURCHASE_STATUS).map(([k, s]) => (
            <MenuItem key={k} value={k}>
              {s.label}
            </MenuItem>
          ))}
        </TextField>
        <TextField select size="small" label="Fornecedor" value={supplier} onChange={(e) => setSupplier(e.target.value)} sx={{ minWidth: 220 }}>
          <MenuItem value="">Todos</MenuItem>
          {(options?.suppliers ?? []).map((s) => (
            <MenuItem key={s.id} value={s.id}>
              {s.name}
            </MenuItem>
          ))}
        </TextField>
      </Stack>
      {error && <Alert severity="error">{error.message}</Alert>}
      {!data ? (
        <Loading />
      ) : (
        <DataTable
          rows={data.purchases}
          onRowClick={(r) => navigate(`/compras/${r.id}`)}
          empty={
            <EmptyState
              icon={<ShoppingCartRounded />}
              title="Nenhuma compra"
              description="Registre a compra uma vez: ela vira conta a pagar, entra no estoque e alimenta o CMV."
              action={
                canEdit && (
                  <Button variant="contained" component={Link} to="/compras/nova">
                    Registrar compra
                  </Button>
                )
              }
            />
          }
          columns={[
            { key: "number", label: "Pedido", render: (r) => <Typography sx={{ fontWeight: 650 }}>#{r.number}<SpecialStar show={r.special} /></Typography> },
            { key: "supplier_name", label: "Fornecedor" },
            { key: "order_date", label: "Data", render: (r) => formatDate(r.order_date) },
            { key: "expected_date", label: "Entrega", render: (r) => <Typography color={r.expected_date && r.expected_date < data.today && ["pedido", "parcial"].includes(r.status) ? "error" : undefined}>{formatDate(r.expected_date) || "—"}</Typography> },
            { key: "total", label: "Total", align: "right", render: (r) => <Money value={r.total} strong /> },
            { key: "received", label: "Recebido", render: (r) => (r.status === "cancelado" ? "—" : <LinearProgress variant="determinate" value={Math.min(100, (r.received_ratio ?? 0) * 100)} sx={{ width: 90, height: 6, borderRadius: 3 }} />) },
            { key: "status", label: "Situação", render: (r) => <StatusChip status={r.status} map={PURCHASE_STATUS} /> },
          ]}
          mobile={(r) => <MobileRow title={<>{`#${r.number} · ${r.supplier_name}`}<SpecialStar show={r.special} /></>} subtitle={`${formatDate(r.order_date)}${r.expected_date ? ` · entrega ${formatDate(r.expected_date)}` : ""}`} right={<Money value={r.total} strong />} chip={<StatusChip status={r.status} map={PURCHASE_STATUS} />} />}
        />
      )}
    </>
  );
}

/* ---------- Formulário ---------- */

function PurchaseForm({ initial }) {
  const { me } = useSession();
  const navigate = useNavigate();
  const toast = useToast();
  const options = useOptions();
  const [params] = useSearchParams();
  const o = initial?.order;
  const [v, setV] = useState(() => ({
    supplierId: o?.supplier_id ?? params.get("fornecedor") ?? "",
    orderDate: o?.order_date ?? me.today,
    expectedDate: o?.expected_date ?? "",
    freight: o ? moneyInput(o.freight) : "",
    discount: o ? moneyInput(o.discount) : "",
    paymentTerms: o?.payment_terms ?? "",
    paymentMethod: o?.payment_method ?? "",
    generatePayables: o?.generate_payables ?? true,
    invoiceNumber: o?.invoice_number ?? "",
    notes: o?.notes ?? "",
  }));
  const [items, setItems] = useState(() =>
    initial?.items?.map((i) => ({ key: i.id, productId: i.product_id, qty: String(i.qty).replace(".", ","), factor: Number(i.factor), unitLabel: i.unit_label ?? "", unitPrice: moneyInput(i.unit_price) })) ?? [
      { key: newKey(), productId: "", qty: "", factor: 1, unitLabel: "", unitPrice: "" },
    ],
  );
  const [errors, setErrors] = useState({});
  const [error, setError] = useState(null);
  const [pending, setPending] = useState(false);
  const [requestKey] = useState(newKey);
  const supplier = (options?.suppliers ?? []).find((s) => s.id === v.supplierId);
  const products = (options?.products ?? []).filter((p) => p.status === "ativo");
  const productOf = (id) => products.find((p) => p.id === id) ?? (options?.products ?? []).find((p) => p.id === id);

  useEffect(() => {
    if (!initial && supplier) setV((x) => ({ ...x, paymentTerms: x.paymentTerms || supplier.paymentTerms || "", paymentMethod: x.paymentMethod || supplier.paymentMethods?.[0] || "" }));
  }, [supplier, initial]);

  const subtotal = round2(items.reduce((a, i) => a + (parseDecimal(i.qty) ?? 0) * (parseDecimal(i.unitPrice) ?? 0), 0));
  const total = round2(subtotal + (parseDecimal(v.freight) ?? 0) - (parseDecimal(v.discount) ?? 0));
  const installments = useMemo(() => parseTerms(v.paymentTerms), [v.paymentTerms]);
  const set = (k) => (e) => setV((x) => ({ ...x, [k]: e?.target ? (e.target.type === "checkbox" ? e.target.checked : e.target.value) : e }));
  const setItem = (key, patch) => setItems((list) => list.map((i) => (i.key === key ? { ...i, ...patch } : i)));

  const fillDemo = () => {
    const sup = demoPick((options?.suppliers ?? []).filter((x) => x.status !== "bloqueado"));
    const pool = [...products].sort(() => Math.random() - 0.5).slice(0, demoInt(2, 4));
    setV((x) => ({ ...x, supplierId: sup?.id ?? x.supplierId, expectedDate: demoDate(demoInt(1, 4)), freight: demoPick(["", "25,00", "40,00"]), invoiceNumber: String(demoInt(10000, 99999)), notes: "Pedido de teste da conta de demonstração." }));
    setItems(
      pool.map((p) => {
        const usePack = p.purchaseUnit && p.purchaseUnit !== p.unit;
        const factor = usePack ? Number(p.conversionFactor) : 1;
        const cost = Number(p.lastCost ?? p.avgCost) || demoInt(8, 60);
        return { key: newKey(), productId: p.id, qty: String(demoInt(1, 6)), factor, unitLabel: usePack ? p.purchaseUnit : p.unit, unitPrice: moneyInput(cost * factor) };
      }),
    );
    setErrors({});
  };

  function chooseProduct(key, productId) {
    const p = productOf(productId);
    const usePack = p?.purchaseUnit && p.purchaseUnit !== p.unit;
    const factor = usePack ? Number(p.conversionFactor) : 1;
    const cost = p?.lastCost ?? p?.avgCost;
    setItem(key, { productId, factor, unitLabel: usePack ? p.purchaseUnit : p?.unit ?? "", unitPrice: cost ? moneyInput(cost * factor) : "" });
  }

  async function save(confirm) {
    setPending(true);
    setError(null);
    try {
      const body = {
        ...v,
        id: o?.id,
        confirm,
        requestKey,
        expectedDate: v.expectedDate || null,
        items: items.filter((i) => i.productId).map((i) => ({ productId: i.productId, qty: i.qty, factor: i.factor, unitLabel: i.unitLabel, unitPrice: i.unitPrice })),
      };
      const res = await api("/api/stock?action=purchase-save", { body });
      toast({ message: res.message });
      reloadOptions();
      navigate(`/compras/${res.id}`, { replace: true });
    } catch (e) {
      setError(e.message);
      setErrors(e.fields ?? {});
      setPending(false);
    }
  }

  return (
    <form
      noValidate
      onSubmit={(e) => {
        e.preventDefault();
        save(true);
      }}
    >
      <PageHeader title={o ? `Editar rascunho #${o.number}` : "Nova compra"} />
      <Stack spacing={2}>
        {error && <Alert severity="error">{error}</Alert>}
        {!o && <DemoFill onFill={fillDemo} />}
        <FormSection title="Pedido">
          <FieldGrid columns={3}>
            <TextField select label="Fornecedor" required value={v.supplierId} onChange={set("supplierId")} error={Boolean(errors.supplierId)} helperText={errors.supplierId}>
              {(options?.suppliers ?? []).filter((s) => s.status === "ativo" || s.id === v.supplierId).map((s) => (
                <MenuItem key={s.id} value={s.id}>
                  {s.name}
                </MenuItem>
              ))}
            </TextField>
            <DateField label="Data do pedido" required value={v.orderDate} onChange={set("orderDate")} error={errors.orderDate} />
            <DateField label="Previsão de entrega" value={v.expectedDate} onChange={set("expectedDate")} error={errors.expectedDate} />
            <TextField label="Nota fiscal" value={v.invoiceNumber} onChange={set("invoiceNumber")} />
          </FieldGrid>
          {!options?.suppliers?.length && (
            <Alert severity="info" sx={{ mt: 2 }}>
              Cadastre um fornecedor primeiro. <Link to="/fornecedores/novo">Novo fornecedor</Link>
            </Alert>
          )}
        </FormSection>

        <FormSection title="Produtos" description="Preço por embalagem de compra. O custo por unidade base (com frete e desconto rateados) é calculado no recebimento.">
          <Stack spacing={1.5}>
            {errors.items && <Alert severity="error">{errors.items}</Alert>}
            {items.map((i, idx) => {
              const p = productOf(i.productId);
              const lineTotal = (parseDecimal(i.qty) ?? 0) * (parseDecimal(i.unitPrice) ?? 0);
              return (
                <Box key={i.key}>
                  {idx > 0 && <Divider sx={{ mb: 1.5 }} />}
                  <Stack direction={{ xs: "column", md: "row" }} spacing={1.5} sx={{ alignItems: { md: "center" } }}>
                    <ProductPicker size="small" products={products} value={i.productId} onChange={(id) => chooseProduct(i.key, id)} sx={{ flex: 2, minWidth: 0, width: "100%" }} />
                    <QtyField size="small" label="Qtd." value={i.qty} onChange={(q) => setItem(i.key, { qty: q })} sx={{ flex: 1 }} />
                    <TextField
                      select
                      size="small"
                      label="Embalagem"
                      value={String(i.factor)}
                      disabled={!p}
                      onChange={(e) => {
                        const f = Number(e.target.value);
                        const old = parseDecimal(i.unitPrice);
                        setItem(i.key, { factor: f, unitLabel: f === 1 ? p.unit : p.purchaseUnit, unitPrice: old ? moneyInput((old / i.factor) * f) : i.unitPrice });
                      }}
                      sx={{ flex: 1.3 }}
                    >
                      <MenuItem value="1">{p ? `${UNITS[p.unit]} (${p.unit})` : "—"}</MenuItem>
                      {p?.purchaseUnit && p.purchaseUnit !== p.unit && (
                        <MenuItem value={String(Number(p.conversionFactor))}>
                          {UNITS[p.purchaseUnit]} c/ {formatNumber(p.conversionFactor)} {p.unit}
                        </MenuItem>
                      )}
                    </TextField>
                    <MoneyField size="small" label="Preço" value={i.unitPrice} onChange={(x) => setItem(i.key, { unitPrice: x })} sx={{ flex: 1.2 }} />
                    <Typography sx={{ width: { md: 110 }, textAlign: { md: "right" }, fontWeight: 650 }}>{formatMoney(lineTotal)}</Typography>
                    <IconButton aria-label="Remover item" onClick={() => setItems((list) => (list.length > 1 ? list.filter((x) => x.key !== i.key) : list))}>
                      <CloseRounded />
                    </IconButton>
                  </Stack>
                </Box>
              );
            })}
            <Stack direction="row" spacing={1.5}>
              <Button size="small" variant="outlined" startIcon={<AddRounded />} onClick={() => setItems((l) => [...l, { key: newKey(), productId: "", qty: "", factor: 1, unitLabel: "", unitPrice: "" }])}>
                Adicionar produto
              </Button>
              <Button size="small" component={Link} to="/produtos/novo?voltar=/compras/nova">
                Cadastrar produto novo
              </Button>
            </Stack>
          </Stack>
        </FormSection>

        <FormSection title="Valores e pagamento">
          <FieldGrid columns={3}>
            <MoneyField label="Frete" value={v.freight} onChange={set("freight")} />
            <MoneyField label="Desconto" value={v.discount} onChange={set("discount")} error={errors.discount} />
            <TextField label="Condição de pagamento" placeholder="à vista, 28, 30/60" value={v.paymentTerms} onChange={set("paymentTerms")} helperText={`${installments.length} parcela${installments.length > 1 ? "s" : ""}: ${installments.map((d) => (d === 0 ? "à vista" : `${d}d`)).join(", ")}`} />
            <TextField select label="Forma de pagamento" value={v.paymentMethod} onChange={set("paymentMethod")}>
              <MenuItem value="">
                <em>—</em>
              </MenuItem>
              {Object.entries(PAYMENT_METHODS).map(([k, l]) => (
                <MenuItem key={k} value={k}>
                  {l}
                </MenuItem>
              ))}
            </TextField>
          </FieldGrid>
          <FormControlLabel sx={{ mt: 1.5 }} control={<Switch checked={v.generatePayables} onChange={set("generatePayables")} />} label="Gerar contas a pagar ao confirmar o pedido" />
          <TextField label="Observações" multiline minRows={2} value={v.notes} onChange={set("notes")} sx={{ mt: 1.5 }} />
          <Card variant="outlined" sx={{ mt: 2, p: 2, bgcolor: "action.hover", borderColor: "transparent" }}>
            <Stack spacing={0.5}>
              <Stack direction="row" sx={{ justifyContent: "space-between" }}>
                <Typography>Produtos</Typography>
                <Money value={subtotal} />
              </Stack>
              <Stack direction="row" sx={{ justifyContent: "space-between" }}>
                <Typography>Frete − desconto</Typography>
                <Money value={(parseDecimal(v.freight) ?? 0) - (parseDecimal(v.discount) ?? 0)} />
              </Stack>
              <Divider />
              <Stack direction="row" sx={{ justifyContent: "space-between" }}>
                <Typography sx={{ fontWeight: 700 }}>Total</Typography>
                <Money value={total} strong />
              </Stack>
              {v.generatePayables && total > 0 && (
                <Typography variant="body2" color="text.secondary">
                  Ao confirmar: {installments.map((d) => `${formatDate(addDays(v.orderDate || me.today, d))}`).join(", ")}
                </Typography>
              )}
            </Stack>
          </Card>
        </FormSection>
        <Stack direction={{ xs: "column-reverse", sm: "row" }} spacing={1.5} sx={{ justifyContent: "flex-end" }}>
          <Button onClick={() => navigate(-1)}>Cancelar</Button>
          <Button variant="outlined" disabled={pending} onClick={() => save(false)}>
            Salvar rascunho
          </Button>
          <SubmitButton loading={pending}>Confirmar pedido</SubmitButton>
        </Stack>
      </Stack>
    </form>
  );
}

function EditPurchase() {
  const { id } = useParams();
  const { data, error } = useApi(`/api/stock?action=purchase&id=${id}`);
  if (error) return <Alert severity="error">{error.message}</Alert>;
  if (!data) return <Loading />;
  if (data.order.status !== "rascunho") return <Alert severity="info">Só rascunhos podem ser editados.</Alert>;
  return <PurchaseForm initial={data} />;
}

/* ---------- Recebimento ---------- */

function ReceiveDialog({ data, onClose, onDone }) {
  const { me } = useSession();
  const options = useOptions();
  const toast = useToast();
  const open = data.items.filter((i) => i.remaining > 0.0005);
  const firstLocation = (options?.locations ?? []).find((l) => l.isActive)?.id ?? "";
  const [lines, setLines] = useState(() =>
    open.map((i) => ({ itemId: i.id, qty: String(i.remaining).replace(".", ","), locationId: i.default_location_id ?? firstLocation, batchCode: "", expiresOn: "" })),
  );
  const [receivedAt, setReceivedAt] = useState(me.today);
  const [notes, setNotes] = useState("");
  const [pending, setPending] = useState(false);
  const [requestKey] = useState(newKey);
  const setLine = (id, patch) => setLines((l) => l.map((x) => (x.itemId === id ? { ...x, ...patch } : x)));
  useEffect(() => {
    if (firstLocation) setLines((l) => l.map((x) => (x.locationId ? x : { ...x, locationId: firstLocation })));
  }, [firstLocation]);

  async function submit(e) {
    e.preventDefault();
    setPending(true);
    try {
      const res = await api("/api/stock?action=purchase-receive", { body: { orderId: data.order.id, receivedAt, notes, items: lines, requestKey } });
      toast({ message: res.message });
      onDone();
    } catch (err) {
      toast({ message: err.message, severity: "error" });
      setPending(false);
    }
  }

  return (
    <Dialog open onClose={onClose} fullWidth maxWidth="md">
      <form onSubmit={submit} noValidate>
        <DialogTitle>Receber mercadoria · pedido #{data.order.number}</DialogTitle>
        <DialogContent>
          <Typography color="text.secondary" sx={{ mb: 2 }}>
            Confira o que chegou. Para recebimento parcial, diminua as quantidades; o que faltar fica pendente. Não é possível receber mais do que o pedido.
          </Typography>
          <Stack spacing={2} divider={<Divider />}>
            {open.map((i) => {
              const l = lines.find((x) => x.itemId === i.id);
              return (
                <Box key={i.id}>
                  <Typography sx={{ fontWeight: 650, mb: 1 }}>
                    {i.name} · falta {formatNumber(i.remaining)} {i.unit_label || i.unit}
                  </Typography>
                  <FieldGrid columns={4}>
                    <QtyField size="small" label="Recebido agora" value={l.qty} onChange={(q) => setLine(i.id, { qty: q })} unit={i.unit_label || i.unit} />
                    <TextField select size="small" label="Local" value={l.locationId} onChange={(e) => setLine(i.id, { locationId: e.target.value })}>
                      {(options?.locations ?? []).filter((x) => x.isActive).map((x) => (
                        <MenuItem key={x.id} value={x.id}>
                          {x.name}
                        </MenuItem>
                      ))}
                    </TextField>
                    {i.track_batches && (
                      <>
                        <TextField size="small" label="Lote" required value={l.batchCode} onChange={(e) => setLine(i.id, { batchCode: e.target.value })} />
                        <DateField size="small" label="Validade" value={l.expiresOn} onChange={(d) => setLine(i.id, { expiresOn: d })} />
                      </>
                    )}
                  </FieldGrid>
                </Box>
              );
            })}
          </Stack>
          <FieldGrid>
            <Box sx={{ mt: 2 }}>
              <DateField label="Data do recebimento" required value={receivedAt} onChange={setReceivedAt} />
            </Box>
            <TextField label="Observação" value={notes} onChange={(e) => setNotes(e.target.value)} sx={{ mt: 2 }} />
          </FieldGrid>
        </DialogContent>
        <DialogActions sx={{ px: 3, pb: 2 }}>
          <Button onClick={onClose}>Cancelar</Button>
          <SubmitButton loading={pending} loadingLabel="Registrando…">
            Confirmar recebimento
          </SubmitButton>
        </DialogActions>
      </form>
    </Dialog>
  );
}

/* ---------- Detalhe ---------- */

function PurchaseDetail() {
  const { id } = useParams();
  const { me } = useSession();
  const navigate = useNavigate();
  const { data, error, reload } = useApi(`/api/stock?action=purchase&id=${id}`);
  const { run, pending } = useAction();
  const [receive, setReceive] = useState(false);
  const [cancel, setCancel] = useState(false);
  if (error) return <Alert severity="error">{error.message}</Alert>;
  if (!data) return <Loading />;
  const o = data.order;
  const canEdit = can(me.role, "compras", "write");
  const canReceive = canEdit && can(me.role, "estoque", "write");
  const finance = can(me.role, "financeiro");
  return (
    <>
      <PageHeader
        title={`Pedido #${o.number}`}
        subtitle={`${o.supplier_name} · ${formatDate(o.order_date)}`}
        actions={
          <>
            <TaskButton entity="purchase" entityId={id} label={`Pedido #${o.number} · ${o.supplier_name}`} category="compras" />
            {canEdit && (
            <>
              {o.status === "rascunho" && (
                <>
                  <Button variant="contained" disabled={pending} onClick={() => run("/api/stock?action=purchase-confirm", { id }, { onDone: reload }).catch(() => {})}>
                    Confirmar pedido
                  </Button>
                  <Button variant="outlined" startIcon={<EditRounded />} component={Link} to={`/compras/${id}/editar`}>
                    Editar
                  </Button>
                </>
              )}
              {["rascunho", "pedido", "parcial"].includes(o.status) && canReceive && (
                <Button variant={o.status === "rascunho" ? "outlined" : "contained"} startIcon={<MoveToInboxRounded />} onClick={() => setReceive(true)}>
                  Receber mercadoria
                </Button>
              )}
            </>
            )}
          </>
        }
      />
      <Stack spacing={2}>
        <StatGrid>
          <Card sx={{ p: 2.25 }}>
            <Typography variant="body2" color="text.secondary" sx={{ fontWeight: 600, mb: 1 }}>
              Situação
            </Typography>
            <StatusChip status={o.status} map={PURCHASE_STATUS} />
          </Card>
          <Stat label="Total" value={formatMoney(o.total)} hint={`produtos ${formatMoney(o.subtotal)} + frete ${formatMoney(o.freight)} − desconto ${formatMoney(o.discount)}`} />
          <Stat label="Recebido" value={`${Math.round((o.received_ratio ?? 0) * 100)}%`} />
          <Stat label="Entrega prevista" value={formatDate(o.expected_date) || "—"} tone={o.expected_date && o.expected_date < me.today && ["pedido", "parcial"].includes(o.status) ? "error" : undefined} />
        </StatGrid>
        {o.status === "rascunho" && <Alert severity="info">Rascunho: ainda não gerou contas a pagar. Confirme o pedido quando fechar com o fornecedor.</Alert>}
        <Section title="Itens" noPadding>
          {data.items.map((i) => (
            <Stack key={i.id} direction={{ xs: "column", sm: "row" }} spacing={1} sx={{ px: 2.5, py: 1.5, borderTop: 1, borderColor: "divider", alignItems: { sm: "center" } }}>
              <Box sx={{ flex: 1 }}>
                <Typography component={Link} to={`/produtos/${i.product_id}`} sx={{ fontWeight: 650, color: "inherit" }}>
                  {i.name}
                </Typography>
                <Typography variant="body2" color="text.secondary">
                  {formatNumber(i.qty)} {i.unit_label || i.unit}
                  {Number(i.factor) !== 1 ? ` (${formatNumber(i.qty * i.factor)} ${i.unit})` : ""} × {formatMoney(i.unit_price)}
                </Typography>
              </Box>
              <Box sx={{ width: { sm: 160 } }}>
                <Typography variant="caption" color="text.secondary">
                  Recebido {formatNumber(i.received_qty)} de {formatNumber(i.qty)}
                </Typography>
                <LinearProgress variant="determinate" value={Math.min(100, (i.received_qty / i.qty) * 100)} sx={{ height: 6, borderRadius: 3 }} />
              </Box>
              <Money value={i.qty * i.unit_price} strong sx={{ width: { sm: 110 }, textAlign: "right" }} />
            </Stack>
          ))}
        </Section>
        {finance && (
          <Section title="Contas a pagar" noPadding>
            {data.entries.length === 0 ? (
              <Typography color="text.secondary" sx={{ px: 2.5, pb: 2 }}>
                {o.generate_payables ? "Geradas ao confirmar o pedido." : "Esta compra não gera contas a pagar."}
              </Typography>
            ) : (
              data.entries.map((e) => (
                <Stack
                  key={e.id}
                  component={Link}
                  to={`/financeiro/${e.id}`}
                  direction="row"
                  spacing={2}
                  sx={{ px: 2.5, py: 1.25, borderTop: 1, borderColor: "divider", alignItems: "center", color: "inherit", textDecoration: "none" }}
                >
                  <Typography sx={{ width: 48, fontWeight: 600 }}>
                    {e.installment_number}/{e.installment_count}
                  </Typography>
                  <Typography sx={{ flex: 1 }}>vence {formatDate(e.due_date)}</Typography>
                  <Money value={e.amount} />
                  <StatusChip status={entryStatus({ canceledAt: e.canceled_at, amount: e.amount, paid: e.paid, dueDate: e.due_date }, me.today)} map={ENTRY_STATUS} />
                </Stack>
              ))
            )}
          </Section>
        )}
        {data.receipts.length > 0 && (
          <Section title="Recebimentos">
            <Stack spacing={1.5} divider={<Divider />}>
              {data.receipts.map((r) => (
                <Box key={r.id}>
                  <Typography sx={{ fontWeight: 650 }}>
                    {formatDate(r.received_at)} · {r.user_name}
                  </Typography>
                  {(r.lines ?? []).map((l, i) => (
                    <Typography key={i} variant="body2" color="text.secondary">
                      +{formatNumber(l.qty)} {l.unit} {l.product} em {l.location}
                      {l.batch ? ` · lote ${l.batch}` : ""} · custo {formatMoney(l.cost)}/{l.unit}
                    </Typography>
                  ))}
                  {r.notes && <Typography variant="body2">{r.notes}</Typography>}
                </Box>
              ))}
            </Stack>
          </Section>
        )}
        <Section title="Dados">
          <InfoGrid
            items={[
              { label: "Fornecedor", value: <Link to={`/fornecedores/${o.supplier_id}`}>{o.supplier_name}</Link> },
              { label: "Nota fiscal", value: o.invoice_number },
              { label: "Condição", value: o.payment_terms || o.supplier_terms },
              { label: "Forma", value: PAYMENT_METHODS[o.payment_method] },
              { label: "Criado por", value: `${o.created_by_name ?? "—"} em ${formatDateTime(o.created_at)}` },
              { label: "Observações", value: o.notes, wide: true },
            ]}
          />
        </Section>
        <Section title="Documentos">
          <Attachments entity="purchase" entityId={id} items={data.attachments} onChange={reload} canEdit={canEdit} />
        </Section>
        <NotesPanel entity="purchase" id={id} />
        {canEdit && !["cancelado", "recebido"].includes(o.status) && data.receipts.length === 0 && (
          <Box>
            <Button color="error" onClick={() => setCancel(true)}>
              Cancelar compra
            </Button>
          </Box>
        )}
      </Stack>
      {receive && (
        <ReceiveDialog
          data={data}
          onClose={() => setReceive(false)}
          onDone={() => {
            setReceive(false);
            reload();
            reloadOptions();
          }}
        />
      )}
      <ConfirmDialog
        open={cancel}
        title={`Cancelar pedido #${o.number}?`}
        description="As contas a pagar desta compra também serão canceladas. Se alguma parcela já foi paga, estorne antes."
        confirmLabel="Cancelar compra"
        color="error"
        loading={pending}
        onClose={() => setCancel(false)}
        onConfirm={() => run("/api/stock?action=purchase-cancel", { id }, { onDone: () => { setCancel(false); reload(); } }).catch(() => {})}
      />
    </>
  );
}

export function Purchases() {
  const { me } = useSession();
  if (!can(me.role, "compras")) return <NoAccess />;
  const canEdit = can(me.role, "compras", "write");
  return (
    <Routes>
      <Route index element={<PurchaseList />} />
      <Route path="nova" element={canEdit ? <PurchaseForm /> : <NoAccess />} />
      <Route path="importar" element={canEdit ? <NfeImport /> : <NoAccess />} />
      <Route path=":id" element={<PurchaseDetail />} />
      <Route path=":id/editar" element={canEdit ? <EditPurchase /> : <NoAccess />} />
    </Routes>
  );
}
