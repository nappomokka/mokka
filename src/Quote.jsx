// Cotação mágica: catálogos dos fornecedores x lista de compras → onde cada item sai mais barato.
import AddRounded from "@mui/icons-material/AddRounded";
import AutoAwesomeRounded from "@mui/icons-material/AutoAwesomeRounded";
import CloseRounded from "@mui/icons-material/CloseRounded";
import DeleteOutlineRounded from "@mui/icons-material/DeleteOutlineRounded";
import DescriptionOutlined from "@mui/icons-material/DescriptionOutlined";
import PlaylistAddRounded from "@mui/icons-material/PlaylistAddRounded";
import ShoppingCartCheckoutRounded from "@mui/icons-material/ShoppingCartCheckoutRounded";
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
import IconButton from "@mui/material/IconButton";
import LinearProgress from "@mui/material/LinearProgress";
import MenuItem from "@mui/material/MenuItem";
import Stack from "@mui/material/Stack";
import Tab from "@mui/material/Tab";
import Tabs from "@mui/material/Tabs";
import TextField from "@mui/material/TextField";
import Typography from "@mui/material/Typography";
import { Fragment, useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { api } from "./api";
import { useSession } from "./App";
import { can, formatDate, formatMoney, formatNumber, parseDecimal, UNITS } from "./shared";
import { ConfirmDialog, DataTable, DateField, DemoFill, EmptyState, Loading, MobileRow, newKey, PageHeader, Section, useApi, useOptions, useToast } from "./ui";
import { xlsxToText } from "./xlsx";

const STORE_KEY = "gestao-cotacao-lista";
const readList = () => {
  try {
    return JSON.parse(sessionStorage.getItem(STORE_KEY) ?? "[]");
  } catch {
    return [];
  }
};

/** "10 kg picanha", "picanha 10kg", "2 cx limão" → { text, qty, unit } */
export function parseLine(line) {
  const s = line.trim().replace(/^[-•*\d]+[.)]\s+/, "").trim();
  if (!s) return null;
  const unitRe = "(kg|g|l|lt|litros?|ml|un|und|unid|cx|caixas?|pct|pacotes?|gf|garrafas?|dz|d[uú]zias?)";
  const map = (u) => {
    const x = (u || "").toLowerCase();
    if (x.startsWith("kg")) return "kg";
    if (x === "g") return "g";
    if (x === "ml") return "ml";
    if (/^(l|lt|litro)/.test(x)) return "L";
    if (/^(cx|caixa)/.test(x)) return "cx";
    if (/^(pct|pacote)/.test(x)) return "pct";
    if (/^(gf|garrafa)/.test(x)) return "gf";
    if (/^(dz|d[uú]zia)/.test(x)) return "dz";
    return x ? "un" : null;
  };
  let m = s.match(new RegExp(`^(\\d+(?:[.,]\\d+)?)\\s*${unitRe}?\\.?\\s+(?:de\\s+)?(.+)$`, "i"));
  if (m) return { key: newKey(), text: m[3].trim(), qty: m[1].replace(".", ","), unit: map(m[2]) ?? "un" };
  m = s.match(new RegExp(`^(.+?)\\s+(\\d+(?:[.,]\\d+)?)\\s*${unitRe}?\\.?$`, "i"));
  if (m) return { key: newKey(), text: m[1].trim(), qty: m[2].replace(".", ","), unit: map(m[3]) ?? "un" };
  return { key: newKey(), text: s, qty: "", unit: "un" };
}

const isUuid = (v) => /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(String(v ?? ""));

/* ---------- Catálogos ---------- */

const DEMO_PRICE_LIST = `*DISTRIBUIDORA MARÉ ALTA*
Tabela da semana – pedidos até 16h

Picanha bovina kg ...... R$ 84,90
Fraldinha kg ........... R$ 47,50
Peito de frango kg ..... R$ 18,90
Bacon manta kg ......... R$ 36,90
Muçarela kg ............ R$ 37,90
Batata palito 2,5 kg ... R$ 42,50
Óleo de soja 900 ml .... R$ 8,39
Arroz 5 kg ............. R$ 27,90
Cebola kg .............. R$ 5,10
Limão kg ............... R$ 6,90
Cerveja lata 350 ml cx 12 ... R$ 43,90
Gelo saco 5 kg ......... R$ 10,50`;
const DEMO_SHOPPING = ["12 kg picanha", "8 kg fraldinha", "10 kg peito de frango", "5 kg bacon", "6 kg muçarela", "4 pct batata palito 2,5 kg", "15 un óleo de soja", "20 kg cebola", "5 kg limão", "4 cx cerveja lata", "8 sacos de gelo"];

const FILE_STATUS = { espera: "Na fila", lendo: "Lendo…", ok: "Lido", erro: "Erro" };

/** Monta o envio de um arquivo: planilha e texto viram texto no navegador; PDF e foto vão como arquivo. */
async function catalogForm(file) {
  if (file.size > 4 * 1024 * 1024) throw new Error("Arquivo grande demais (até 4 MB). Divida o PDF ou mande fotos das páginas.");
  const name = file.name.toLowerCase();
  const form = new FormData();
  form.set("title", file.name);
  if (name.endsWith(".xlsx")) form.set("text", await xlsxToText(file));
  else if (name.endsWith(".csv") || name.endsWith(".txt")) form.set("text", await file.text());
  else if (name.endsWith(".xls")) throw new Error("Planilha .xls antiga: salve como .xlsx ou PDF e envie de novo.");
  else form.set("file", file);
  return form;
}

function CatalogDialog({ onClose, onDone }) {
  const options = useOptions();
  const [supplierId, setSupplierId] = useState("");
  const [validUntil, setValidUntil] = useState("");
  const [tab, setTab] = useState("arquivo");
  const [files, setFiles] = useState([]);
  const [text, setText] = useState("");
  const [pending, setPending] = useState(false);
  const [finished, setFinished] = useState(false);
  const [error, setError] = useState(null);
  const suppliers = (options?.suppliers ?? []).filter((s) => s.status !== "bloqueado");
  const patch = (key, data) => setFiles((list) => list.map((f) => (f.key === key ? { ...f, ...data } : f)));

  function addFiles(list) {
    const next = [...list].map((file) => ({ key: newKey(), file, status: "espera", message: "" }));
    setFiles((cur) => [...cur.filter((f) => f.status !== "ok"), ...next].slice(0, 12));
    setFinished(false);
  }

  async function send(form) {
    if (supplierId) form.set("supplierId", supplierId);
    if (validUntil) form.set("validUntil", validUntil);
    return api("/api/ai?action=catalog-upload", { form });
  }

  async function submit() {
    setError(null);
    if (tab === "texto") {
      if (!text.trim()) return setError("Cole a lista de preços.");
      setPending(true);
      try {
        const form = new FormData();
        form.set("text", text);
        const res = await send(form);
        setFiles([{ key: newKey(), file: { name: "Texto colado" }, status: "ok", message: res.message }]);
        setText("");
        setFinished(true);
        onDone();
      } catch (e) {
        setError(e.message);
      }
      setPending(false);
      return;
    }
    const queue = files.filter((f) => f.status === "espera" || f.status === "erro");
    if (!queue.length) return setError("Escolha um ou mais arquivos de catálogo.");
    setPending(true);
    let read = 0;
    // Um arquivo por vez: cada leitura da IA leva de alguns segundos a 2 minutos.
    for (const f of queue) {
      patch(f.key, { status: "lendo", message: "" });
      try {
        const res = await send(await catalogForm(f.file));
        patch(f.key, { status: "ok", message: res.message + (res.linked ? "" : " Fornecedor sem cadastro.") });
        read += 1;
      } catch (e) {
        patch(f.key, { status: "erro", message: e.message });
      }
    }
    setPending(false);
    setFinished(true);
    if (read) onDone();
  }

  const waiting = files.filter((f) => f.status === "espera" || f.status === "erro").length;

  return (
    <Dialog open onClose={pending ? undefined : onClose} fullWidth maxWidth="sm">
      <DialogTitle>Adicionar catálogos</DialogTitle>
      <DialogContent>
        <Stack spacing={2} sx={{ pt: 1 }}>
          <Tabs value={tab} onChange={(_, v) => setTab(v)}>
            <Tab value="arquivo" label="Arquivos" disabled={pending} />
            <Tab value="texto" label="Colar texto" disabled={pending} />
          </Tabs>
          {tab === "arquivo" ? (
            <Box component="label" sx={{ display: "block", border: 2, borderStyle: "dashed", borderColor: "divider", borderRadius: "10.5px", p: 3, textAlign: "center", cursor: pending ? "default" : "pointer" }}>
              <input
                hidden
                multiple
                disabled={pending}
                type="file"
                accept=".pdf,.xlsx,.csv,.txt,image/jpeg,image/png,image/webp"
                onChange={(e) => {
                  addFiles(e.target.files ?? []);
                  e.target.value = "";
                }}
              />
              <DescriptionOutlined sx={{ fontSize: 36, color: "text.secondary" }} />
              <Typography sx={{ fontWeight: 600, mt: 1 }}>{files.length ? "Adicionar mais arquivos" : "Escolher um ou vários catálogos"}</Typography>
              <Typography variant="body2" color="text.secondary">
                PDF, XLSX, CSV, TXT, JPG ou PNG, até 4 MB cada. A IA identifica o fornecedor em cada um.
              </Typography>
            </Box>
          ) : (
            <>
              <DemoFill onFill={() => setText(DEMO_PRICE_LIST)} sx={{ mt: -1 }} />
              <TextField multiline minRows={8} value={text} disabled={pending} onChange={(e) => setText(e.target.value)} placeholder={"Cole aqui a lista que o fornecedor mandou no WhatsApp ou e-mail.\nEx.: Picanha resfriada kg 69,90\nLimão taiti cx 20 kg 98,00"} />
            </>
          )}
          {files.length > 0 && (
            <Stack spacing={1}>
              {files.map((f) => (
                <Stack key={f.key} direction="row" spacing={1.5} sx={{ alignItems: "flex-start", border: 1, borderColor: "divider", borderRadius: "9px", px: 1.5, py: 1 }}>
                  <Box sx={{ flex: 1, minWidth: 0 }}>
                    <Typography noWrap sx={{ fontWeight: 600, fontSize: 14.5 }}>
                      {f.file.name}
                    </Typography>
                    {f.message && (
                      <Typography variant="body2" color={f.status === "erro" ? "error" : "text.secondary"}>
                        {f.message}
                      </Typography>
                    )}
                    {f.status === "lendo" && <LinearProgress sx={{ mt: 1 }} />}
                  </Box>
                  <Chip size="small" label={FILE_STATUS[f.status]} color={f.status === "ok" ? "success" : f.status === "erro" ? "error" : "default"} />
                  {!pending && f.status !== "ok" && (
                    <IconButton size="small" aria-label={`Tirar ${f.file.name}`} onClick={() => setFiles((list) => list.filter((x) => x.key !== f.key))}>
                      <CloseRounded fontSize="small" />
                    </IconButton>
                  )}
                </Stack>
              ))}
            </Stack>
          )}
          <TextField select value={supplierId} disabled={pending} onChange={(e) => setSupplierId(e.target.value)} helperText="Fornecedor opcional: escolha só se todos os arquivos forem do mesmo fornecedor." slotProps={{ select: { displayEmpty: true, inputProps: { "aria-label": "Fornecedor (opcional)" } } }}>
            <MenuItem value="">Identificar pelo catálogo</MenuItem>
            {suppliers.map((s) => (
              <MenuItem key={s.id} value={s.id}>
                {s.name}
              </MenuItem>
            ))}
          </TextField>
          <DateField label="Válido até (opcional)" value={validUntil} onChange={setValidUntil} disabled={pending} helperText="Depois dessa data o catálogo deixa de entrar na comparação." />
          {pending && (
            <Typography variant="body2" color="text.secondary">
              A IA está lendo os catálogos, um de cada vez. Cada um pode levar até 2 minutos.
            </Typography>
          )}
          {error && <Alert severity="error">{error}</Alert>}
        </Stack>
      </DialogContent>
      <DialogActions sx={{ px: 3, pb: 2 }}>
        <Button onClick={onClose} disabled={pending}>
          {finished ? "Fechar" : "Cancelar"}
        </Button>
        {!(finished && (tab === "texto" || !waiting)) && (
          <Button variant="contained" startIcon={<AutoAwesomeRounded />} disabled={pending} onClick={submit}>
            {pending ? "Lendo…" : tab === "arquivo" && waiting > 1 ? `Ler ${waiting} catálogos` : "Ler catálogo"}
          </Button>
        )}
      </DialogActions>
    </Dialog>
  );
}

function CatalogItems({ id, onClose }) {
  const { data } = useApi(`/api/ai?action=catalog&id=${id}`);
  const [q, setQ] = useState("");
  const fold = (t) => String(t ?? "").toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "");
  const items = (data?.items ?? []).filter((i) => !q || fold(`${i.name} ${i.brand ?? ""}`).includes(fold(q)));
  return (
    <Dialog open onClose={onClose} fullWidth maxWidth="md">
      <DialogTitle>{data ? `${data.catalog.trade_name} · ${data.catalog.title}` : "Catálogo"}</DialogTitle>
      <DialogContent>
        {!data ? (
          <Loading />
        ) : (
          <Stack spacing={1.5}>
            <TextField size="small" placeholder="Buscar no catálogo" value={q} onChange={(e) => setQ(e.target.value)} />
            <DataTable
              dense
              rows={items}
              getKey={(r) => `${r.name}-${r.price}-${r.pack}`}
              columns={[
                { key: "name", label: "Produto", wrap: true, render: (r) => `${r.name}${r.brand ? ` · ${r.brand}` : ""}` },
                { key: "pack", label: "Embalagem", render: (r) => r.pack ?? "—" },
                { key: "price", label: "Preço", align: "right", render: (r) => formatMoney(r.price) },
                { key: "unit_price", label: "Por unidade", align: "right", render: (r) => (r.unit_price !== null ? `${formatMoney(r.unit_price)}/${r.unit}` : "—") },
              ]}
              mobile={(r) => <MobileRow title={r.name} subtitle={r.pack ?? ""} right={<Typography sx={{ fontWeight: 650, whiteSpace: "nowrap" }}>{formatMoney(r.price)}</Typography>} />}
            />
          </Stack>
        )}
      </DialogContent>
      <DialogActions sx={{ px: 3, pb: 2 }}>
        <Button onClick={onClose}>Fechar</Button>
      </DialogActions>
    </Dialog>
  );
}

function Catalogs({ data, reload, canEdit }) {
  const toast = useToast();
  const [add, setAdd] = useState(false);
  const [view, setView] = useState(null);
  const [remove, setRemove] = useState(null);
  const [showOld, setShowOld] = useState(false);
  const [clearAll, setClearAll] = useState(false);
  const list = data.catalogs.filter((c) => showOld || c.current);
  const old = data.catalogs.filter((c) => !c.current).length;
  async function doClearAll() {
    try {
      const res = await api("/api/ai?action=catalog-delete-all", { body: {} });
      toast({ message: res.message });
      reload();
    } catch (e) {
      toast({ message: e.message, severity: "error" });
    }
  }
  async function doRemove(c) {
    try {
      const res = await api("/api/ai?action=catalog-delete", { body: { id: c.id } });
      toast({ message: res.message });
      reload();
    } catch (e) {
      toast({ message: e.message, severity: "error" });
    }
  }
  return (
    <Section
      title="Catálogos dos fornecedores"
      action={
        canEdit && (
          <Button variant="contained" startIcon={<AddRounded />} disabled={!data.configured} onClick={() => setAdd(true)}>
            Adicionar catálogos
          </Button>
        )
      }
    >
      <Typography variant="body2" color="text.secondary" sx={{ mb: 2 }}>
        Envie vários de uma vez: a IA identifica o fornecedor em cada um. Vale o catálogo mais recente de cada fornecedor, e os preços das suas últimas compras também entram na comparação.
      </Typography>
      {list.length === 0 ? (
        <EmptyState icon={<DescriptionOutlined />} title="Nenhum catálogo ainda" description="Envie o PDF, a planilha, a foto ou o texto da lista de preços de cada fornecedor." />
      ) : (
        <Stack divider={<Divider />}>
          {list.map((c) => {
            const expired = c.valid_until && c.valid_until < data.today;
            return (
              <Stack key={c.id} direction="row" sx={{ py: 1.25, alignItems: "center", flexWrap: "wrap", columnGap: 1.5, rowGap: 0.5 }}>
                <Box sx={{ flex: "1 1 220px", minWidth: 0 }}>
                  <Typography sx={{ fontWeight: 600 }}>{c.trade_name}</Typography>
                  <Typography variant="body2" color="text.secondary">
                    {c.title} · {formatDate(c.created_at)} · {c.item_count} produtos
                    {c.valid_until ? ` · válido até ${formatDate(c.valid_until)}` : ""}
                  </Typography>
                </Box>
                {expired ? <Chip size="small" color="warning" label="Vencido" /> : c.current ? <Chip size="small" color="success" label="Atual" /> : <Chip size="small" label="Antigo" />}
                <Button size="small" onClick={() => setView(c.id)}>
                  Ver
                </Button>
                {canEdit && (
                  <IconButton aria-label="Excluir catálogo" onClick={() => setRemove(c)}>
                    <DeleteOutlineRounded />
                  </IconButton>
                )}
              </Stack>
            );
          })}
        </Stack>
      )}
      {(old > 0 || (canEdit && data.catalogs.length > 0)) && (
        <Stack direction="row" spacing={1.5} sx={{ mt: 1.5, flexWrap: "wrap" }}>
          {old > 0 && (
            <Button size="small" onClick={() => setShowOld((x) => !x)}>
              {showOld ? "Esconder antigos" : `Ver ${old} catálogo(s) antigo(s)`}
            </Button>
          )}
          {canEdit && data.catalogs.length > 0 && (
            <Button size="small" color="error" startIcon={<DeleteOutlineRounded />} onClick={() => setClearAll(true)}>
              Excluir todos
            </Button>
          )}
        </Stack>
      )}
      {add && <CatalogDialog onClose={() => setAdd(false)} onDone={reload} />}
      {view && <CatalogItems id={view} onClose={() => setView(null)} />}
      <ConfirmDialog
        open={clearAll}
        title="Excluir todos os catálogos?"
        description="Todos os catálogos enviados saem da comparação. Os preços das suas compras continuam."
        confirmLabel="Excluir todos"
        color="error"
        onClose={() => setClearAll(false)}
        onConfirm={() => {
          setClearAll(false);
          doClearAll();
        }}
      />
      <ConfirmDialog
        open={Boolean(remove)}
        title="Excluir este catálogo?"
        description="Os preços dele saem da comparação."
        confirmLabel="Excluir"
        color="error"
        onClose={() => setRemove(null)}
        onConfirm={() => {
          const c = remove;
          setRemove(null);
          doRemove(c);
        }}
      />
    </Section>
  );
}

/* ---------- Lista de compras ---------- */

function ShoppingList({ list, setList }) {
  const toast = useToast();
  const [paste, setPaste] = useState(false);
  const [pasteText, setPasteText] = useState("");
  const set = (key, patch) => setList((l) => l.map((x) => (x.key === key ? { ...x, ...patch } : x)));

  async function fromStock() {
    try {
      const d = await api("/api/stock?action=overview&alerta=minimo");
      const add = d.products
        .filter((p) => !list.some((x) => x.productId === p.id))
        .map((p) => {
          const need = Math.max((Number(p.idealQty) || Number(p.minQty) || 0) - Math.max(p.qty, 0), 0);
          return { key: newKey(), text: p.name, qty: formatNumber(Math.ceil(need * 10) / 10), unit: p.unit, productId: p.id };
        });
      setList((l) => [...l, ...add]);
      toast({ message: add.length ? `${add.length} item(ns) abaixo do mínimo adicionados.` : "Nada abaixo do mínimo agora." });
    } catch (e) {
      toast({ message: e.message, severity: "error" });
    }
  }

  return (
    <Section
      title="Lista de compras"
      action={
        list.length > 0 && (
          <Button size="small" onClick={() => setList([])}>
            Limpar
          </Button>
        )
      }
    >
      <Stack direction="row" sx={{ flexWrap: "wrap", gap: 1.5, mb: 2 }}>
        <Button variant="outlined" startIcon={<PlaylistAddRounded />} onClick={fromStock}>
          Itens abaixo do mínimo
        </Button>
        <Button variant="outlined" onClick={() => setPaste(true)}>
          Colar lista
        </Button>
        <Button startIcon={<AddRounded />} onClick={() => setList((l) => [...l, { key: newKey(), text: "", qty: "", unit: "un" }])}>
          Adicionar item
        </Button>
        <DemoFill onFill={() => setList(DEMO_SHOPPING.map(parseLine))} />
      </Stack>
      {list.length === 0 ? (
        <Typography variant="body2" color="text.secondary">
          Monte a lista pelo estoque, cole do WhatsApp (um item por linha, ex.: “10 kg picanha”) ou adicione à mão.
        </Typography>
      ) : (
        <Stack spacing={1.5}>
          {list.map((x) => (
            <Stack key={x.key} direction="row" spacing={1.5} sx={{ alignItems: "center" }}>
              <TextField size="small" placeholder="Produto" value={x.text} onChange={(e) => set(x.key, { text: e.target.value, productId: undefined })} sx={{ flex: 3 }} />
              <TextField size="small" placeholder="Qtd." value={x.qty} onChange={(e) => set(x.key, { qty: e.target.value })} sx={{ width: 84, flexShrink: 0 }} slotProps={{ htmlInput: { inputMode: "decimal" } }} />
              <TextField select size="small" value={x.unit ?? "un"} onChange={(e) => set(x.key, { unit: e.target.value })} sx={{ width: 104, flexShrink: 0 }} slotProps={{ htmlInput: { "aria-label": "Unidade" } }}>
                {Object.keys(UNITS).map((u) => (
                  <MenuItem key={u} value={u}>
                    {u}
                  </MenuItem>
                ))}
              </TextField>
              <IconButton aria-label="Tirar da lista" onClick={() => setList((l) => l.filter((y) => y.key !== x.key))}>
                <CloseRounded />
              </IconButton>
            </Stack>
          ))}
        </Stack>
      )}
      <Dialog open={paste} onClose={() => setPaste(false)} fullWidth maxWidth="sm">
        <DialogTitle>Colar lista de compras</DialogTitle>
        <DialogContent>
          <TextField multiline minRows={8} autoFocus value={pasteText} onChange={(e) => setPasteText(e.target.value)} placeholder={"10 kg picanha\n2 cx limão\nágua com gás 48 un"} sx={{ mt: 1 }} />
        </DialogContent>
        <DialogActions sx={{ px: 3, pb: 2 }}>
          <Button onClick={() => setPaste(false)}>Cancelar</Button>
          <Button
            variant="contained"
            onClick={() => {
              const add = pasteText.split(/\n+/).map(parseLine).filter(Boolean);
              setList((l) => [...l, ...add]);
              setPasteText("");
              setPaste(false);
            }}
          >
            Adicionar
          </Button>
        </DialogActions>
      </Dialog>
    </Section>
  );
}

/* ---------- Resultado ---------- */

function Result({ result, onOrders, ordering }) {
  return (
    <Stack spacing={2}>
      <Card sx={{ p: { xs: 2.25, md: 3 }, bgcolor: "primary.main", color: "primary.contrastText" }}>
        <Stack direction={{ xs: "column", md: "row" }} spacing={2} sx={{ justifyContent: "space-between" }}>
          <Box>
            <Typography sx={{ opacity: 0.8 }}>Total pelo mais barato</Typography>
            <Typography sx={{ fontSize: 30, fontWeight: 600, whiteSpace: "nowrap" }}>{formatMoney(result.total)}</Typography>
            {result.saving > 0 && <Typography sx={{ opacity: 0.9 }}>Economia estimada: {formatMoney(result.saving)} contra a segunda opção</Typography>}
          </Box>
          <Typography sx={{ maxWidth: { md: 520 }, opacity: 0.9 }}>{result.summary}</Typography>
        </Stack>
      </Card>

      {result.orders.length > 0 && (
        <Section
          title="Pedidos sugeridos por fornecedor"
          action={
            <Button variant="contained" startIcon={<ShoppingCartCheckoutRounded />} disabled={ordering || !result.orders.some((g) => isUuid(g.supplierId))} onClick={onOrders}>
              Criar rascunhos de pedido
            </Button>
          }
        >
          <Box sx={{ display: "grid", gap: 1.5, gridTemplateColumns: { xs: "minmax(0, 1fr)", md: "repeat(2, minmax(0, 1fr))" } }}>
            {result.orders.map((g) => (
              <Box key={g.supplierId} sx={{ border: 1, borderColor: "divider", borderRadius: "10.5px", p: 2 }}>
                <Stack direction="row" sx={{ justifyContent: "space-between", alignItems: "baseline", gap: 1 }}>
                  <Typography sx={{ fontWeight: 650 }}>{g.supplierName}</Typography>
                  <Typography sx={{ fontWeight: 650, whiteSpace: "nowrap" }}>{formatMoney(g.total)}</Typography>
                </Stack>
                {!isUuid(g.supplierId) && (
                  <Typography variant="caption" color="text.secondary" sx={{ display: "block" }}>
                    Fornecedor sem cadastro: não entra nos rascunhos de pedido.
                  </Typography>
                )}
                <Stack spacing={0.5} sx={{ mt: 1 }}>
                  {g.lines.map((l) => (
                    <Typography key={l.index} variant="body2" color="text.secondary">
                      {formatNumber(l.best.packs)} × {l.best.name}
                      {l.best.pack ? ` (${l.best.pack})` : ""} · {formatMoney(l.best.total)}
                    </Typography>
                  ))}
                </Stack>
              </Box>
            ))}
          </Box>
        </Section>
      )}

      <DataTable
        rows={result.rows}
        getKey={(r) => r.index}
        columns={[
          { key: "item", label: "Item da lista", wrap: true, render: (r) => <Box><Typography sx={{ fontWeight: 600 }}>{r.item.text}</Typography>{r.item.qty && <Typography variant="body2" color="text.secondary">{formatNumber(r.item.qty)} {r.item.unit ?? ""}</Typography>}</Box> },
          {
            key: "best",
            label: "Mais barato",
            wrap: true,
            render: (r) =>
              r.best ? (
                <Box>
                  <Typography sx={{ fontWeight: 600 }}>{r.best.supplierName}</Typography>
                  <Typography variant="body2" color="text.secondary">
                    {r.best.name}
                    {r.best.pack ? ` · ${r.best.pack}` : ""} · {r.best.source === "catalogo" ? `catálogo ${r.best.date}` : `última compra ${r.best.date}`}
                  </Typography>
                  {r.note && <Typography variant="body2" color="warning.main">{r.note}</Typography>}
                </Box>
              ) : (
                <Typography color="text.secondary">Não encontrado nos catálogos</Typography>
              ),
          },
          { key: "price", label: "Preço", align: "right", render: (r) => (r.best ? <Box><Typography sx={{ fontWeight: 650, whiteSpace: "nowrap" }}>{formatMoney(r.best.price)}</Typography>{r.best.unitPrice !== null && <Typography variant="body2" color="text.secondary" sx={{ whiteSpace: "nowrap" }}>{formatMoney(r.best.unitPrice)}/{r.best.unit}</Typography>}</Box> : "—") },
          { key: "alts", label: "Outras opções", wrap: true, render: (r) => r.alternatives.length ? r.alternatives.map((a) => `${a.supplierName}: ${a.unitPrice !== null ? `${formatMoney(a.unitPrice)}/${a.unit}` : formatMoney(a.price)}`).join(" · ") : "—" },
          { key: "saving", label: "Economia", align: "right", render: (r) => (r.saving ? <Typography color="success.main" sx={{ fontWeight: 650, whiteSpace: "nowrap" }}>{formatMoney(r.saving)}</Typography> : "—") },
        ]}
        mobile={(r) => (
          <MobileRow
            title={r.item.text}
            subtitle={r.best ? `${r.best.supplierName} · ${r.best.name}${r.best.pack ? ` · ${r.best.pack}` : ""}` : "Não encontrado"}
            right={r.best ? <Typography sx={{ fontWeight: 650, whiteSpace: "nowrap" }}>{formatMoney(r.best.price)}</Typography> : null}
            below={r.alternatives.length ? <Typography variant="caption" color="text.secondary">Outras: {r.alternatives.map((a) => `${a.supplierName} ${a.unitPrice !== null ? `${formatMoney(a.unitPrice)}/${a.unit}` : formatMoney(a.price)}`).join(" · ")}</Typography> : null}
          />
        )}
      />
    </Stack>
  );
}

export function Quote() {
  const { me } = useSession();
  const toast = useToast();
  const { data, reload } = useApi("/api/ai?action=catalogs");
  const [list, setList] = useState(readList);
  const [result, setResult] = useState(null);
  const [pending, setPending] = useState(false);
  const [ordering, setOrdering] = useState(false);
  const [created, setCreated] = useState(null);
  const canEdit = can(me.role, "cotacao", "write");

  useEffect(() => {
    try {
      sessionStorage.setItem(STORE_KEY, JSON.stringify(list));
    } catch {
      /* sem armazenamento: segue em memória */
    }
  }, [list]);

  async function compare() {
    setPending(true);
    setResult(null);
    setCreated(null);
    try {
      const r = await api("/api/ai?action=compare", { body: { list: list.map((x) => ({ text: x.text, qty: parseDecimal(x.qty), unit: x.unit, productId: x.productId })) } });
      setResult(r);
    } catch (e) {
      toast({ message: e.message, severity: "error" });
    }
    setPending(false);
  }

  async function createOrders() {
    setOrdering(true);
    try {
      const res = await api("/api/ai?action=quote-orders", {
        body: {
          orders: result.orders.map((g) => ({
            supplierId: g.supplierId,
            lines: g.lines.map((l) => ({ productId: l.item.productId ?? l.best.productId, packs: l.best.packs, price: l.best.price, pack: l.best.pack, packQty: l.best.packQty, unit: l.best.unit })),
          })),
        },
      });
      toast({ message: res.message });
      setCreated(res.orders);
    } catch (e) {
      toast({ message: e.message, severity: "error" });
    }
    setOrdering(false);
  }

  if (!data) return <Loading />;
  return (
    <>
      <PageHeader title="Cotação mágica" subtitle="A IA lê os catálogos dos fornecedores, cruza com a sua lista de compras e mostra onde cada item sai mais barato." />
      <Stack spacing={2}>
        {!data.configured && <Alert severity="warning">A IA ainda não está ligada. Configure a chave ANTHROPIC_API_KEY nas variáveis de ambiente da Vercel.</Alert>}
        <Box sx={{ display: "grid", gap: 2, gridTemplateColumns: { xs: "minmax(0, 1fr)", lg: "minmax(0, 1fr) minmax(0, 1fr)" }, alignItems: "start" }}>
          <Catalogs data={data} reload={reload} canEdit={canEdit} />
          <ShoppingList list={list} setList={setList} />
        </Box>
        <Stack direction="row" sx={{ justifyContent: "flex-end" }}>
          <Button size="large" variant="contained" startIcon={<AutoAwesomeRounded />} disabled={pending || !list.some((x) => x.text.trim()) || !data.configured || !canEdit} onClick={compare}>
            {pending ? "Comparando preços…" : "Comparar preços"}
          </Button>
        </Stack>
        {pending && <LinearProgress />}
        {created && (
          <Alert severity="success">
            Rascunhos criados:{" "}
            {created.map((o, i) => (
              <Fragment key={o.id}>
                {i > 0 && ", "}
                <Link to={`/compras/${o.id}`}>
                  #{o.number} {o.supplier}
                </Link>
              </Fragment>
            ))}
            . Confira e confirme cada pedido.
          </Alert>
        )}
        {result && <Result result={result} onOrders={createOrders} ordering={ordering} />}
      </Stack>
    </>
  );
}
