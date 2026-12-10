// Importar nota fiscal eletrônica (XML): cadastra fornecedor, produtos e códigos de barras e lança a compra recebida.
import CheckCircleRounded from "@mui/icons-material/CheckCircleRounded";
import CloudUploadOutlined from "@mui/icons-material/CloudUploadOutlined";
import LinkRounded from "@mui/icons-material/LinkRounded";
import Alert from "@mui/material/Alert";
import Box from "@mui/material/Box";
import Button from "@mui/material/Button";
import Card from "@mui/material/Card";
import Chip from "@mui/material/Chip";
import Divider from "@mui/material/Divider";
import MenuItem from "@mui/material/MenuItem";
import Stack from "@mui/material/Stack";
import TextField from "@mui/material/TextField";
import ToggleButton from "@mui/material/ToggleButton";
import ToggleButtonGroup from "@mui/material/ToggleButtonGroup";
import Typography from "@mui/material/Typography";
import { useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { api } from "./api";
import { useSession } from "./App";
import { formatDate, formatMoney, formatNumber, PRODUCT_TYPES, UNITS } from "./shared";
import { DateField, FieldGrid, PageHeader, ProductPicker, reloadOptions, useOptions, useToast } from "./ui";

/* ---------- Leitura do XML no navegador ---------- */

const first = (el, name) => el?.getElementsByTagNameNS("*", name)[0] ?? null;
const all = (el, name) => (el ? [...el.getElementsByTagNameNS("*", name)] : []);
const val = (el, name) => first(el, name)?.textContent?.trim() ?? "";

export function parseNfe(xmlText) {
  const doc = new DOMParser().parseFromString(xmlText, "application/xml");
  if (doc.getElementsByTagName("parsererror").length) throw new Error("Arquivo XML inválido.");
  const inf = first(doc, "infNFe");
  if (!inf) throw new Error("Este XML não é uma NF-e (falta infNFe).");
  const key = (inf.getAttribute("Id") || val(doc, "chNFe")).replace(/\D/g, "");
  const ide = first(inf, "ide");
  const emit = first(inf, "emit");
  const ender = first(emit, "enderEmit");
  const tot = first(inf, "ICMSTot");
  const date = (val(ide, "dhEmi") || val(ide, "dEmi")).slice(0, 10);
  return {
    key,
    number: val(ide, "nNF"),
    series: val(ide, "serie"),
    issuedAt: /^\d{4}-\d{2}-\d{2}$/.test(date) ? date : null,
    supplier: {
      document: val(emit, "CNPJ") || val(emit, "CPF"),
      legalName: val(emit, "xNome"),
      tradeName: val(emit, "xFant") || val(emit, "xNome"),
      stateRegistration: val(emit, "IE"),
      phone: val(ender, "fone"),
      street: val(ender, "xLgr"),
      number: val(ender, "nro"),
      district: val(ender, "xBairro"),
      city: val(ender, "xMun"),
      state: val(ender, "UF"),
      postalCode: val(ender, "CEP"),
    },
    items: all(inf, "det").map((det) => {
      const p = first(det, "prod");
      const rastro = first(p, "rastro");
      return {
        code: val(p, "cProd"),
        ean: val(p, "cEAN"),
        eanTrib: val(p, "cEANTrib"),
        name: val(p, "xProd"),
        ncm: val(p, "NCM"),
        uCom: val(p, "uCom"),
        qCom: val(p, "qCom"),
        vUnCom: val(p, "vUnCom"),
        vProd: val(p, "vProd"),
        uTrib: val(p, "uTrib"),
        qTrib: val(p, "qTrib"),
        vDesc: val(p, "vDesc"),
        vFrete: val(p, "vFrete"),
        vSeg: val(p, "vSeg"),
        vOutro: val(p, "vOutro"),
        lot: rastro ? val(rastro, "nLote") : "",
        expiresOn: rastro ? val(rastro, "dVal") : "",
        manufacturedOn: rastro ? val(rastro, "dFab") : "",
      };
    }),
    freight: val(tot, "vFrete"),
    insurance: val(tot, "vSeg"),
    discount: val(tot, "vDesc"),
    other: val(tot, "vOutro"),
    ipi: val(tot, "vIPI"),
    st: val(tot, "vST"),
    total: val(tot, "vNF"),
    tPag: val(first(inf, "detPag"), "tPag"),
    duplicates: all(first(inf, "cobr"), "dup").map((d) => ({ number: val(d, "nDup"), due: val(d, "dVenc"), amount: val(d, "vDup") })),
  };
}

/* ---------- Tela ---------- */

export function NfeImport() {
  const [notes, setNotes] = useState([]);
  const [errors, setErrors] = useState([]);
  const input = useRef(null);
  const [drag, setDrag] = useState(false);

  async function addFiles(files) {
    const errs = [];
    const added = [];
    for (const f of files) {
      try {
        const note = parseNfe(await f.text());
        if (notes.some((n) => n.note.key === note.key) || added.some((n) => n.note.key === note.key)) continue;
        added.push({ id: note.key, file: f.name, note });
      } catch (e) {
        errs.push(`${f.name}: ${e.message}`);
      }
    }
    setErrors(errs);
    setNotes((x) => [...x, ...added]);
  }

  return (
    <>
      <PageHeader title="Importar nota fiscal" subtitle="Use o XML da NF-e que o fornecedor envia por e-mail: os produtos, os códigos de barras e a compra entram sozinhos." />
      <Card
        component="label"
        onDragOver={(e) => {
          e.preventDefault();
          setDrag(true);
        }}
        onDragLeave={() => setDrag(false)}
        onDrop={(e) => {
          e.preventDefault();
          setDrag(false);
          addFiles([...e.dataTransfer.files]);
        }}
        sx={{ display: "block", p: { xs: 3, md: 4 }, textAlign: "center", cursor: "pointer", borderStyle: "dashed", borderWidth: 2, borderColor: drag ? "primary.main" : "divider", bgcolor: drag ? "action.hover" : "background.paper", mb: 2 }}
      >
        <input ref={input} hidden type="file" accept=".xml,text/xml,application/xml" multiple onChange={(e) => addFiles([...e.target.files]).then(() => (e.target.value = ""))} />
        <CloudUploadOutlined sx={{ fontSize: 40, color: "text.secondary" }} />
        <Typography variant="h3" sx={{ mt: 1 }}>
          Escolher arquivos XML
        </Typography>
        <Typography color="text.secondary" variant="body2" sx={{ mt: 0.5 }}>
          Pode selecionar várias notas de uma vez ou arrastar para cá.
        </Typography>
      </Card>
      {errors.map((e) => (
        <Alert key={e} severity="error" sx={{ mb: 1 }}>
          {e}
        </Alert>
      ))}
      <Stack spacing={2}>
        {notes.map((n) => (
          <NoteCard key={n.id} entry={n} onRemove={() => setNotes((x) => x.filter((y) => y.id !== n.id))} />
        ))}
      </Stack>
    </>
  );
}

function NoteCard({ entry, onRemove }) {
  const { me } = useSession();
  const options = useOptions();
  const toast = useToast();
  const note = entry.note;
  const [preview, setPreview] = useState(null);
  const [error, setError] = useState(null);
  const [mode, setMode] = useState("receber");
  const [locationId, setLocationId] = useState("");
  const [receivedAt, setReceivedAt] = useState(me.today);
  const [decisions, setDecisions] = useState({});
  const [pending, setPending] = useState(false);
  const [done, setDone] = useState(null);
  useEffect(() => {
    let active = true;
    api("/api/stock?action=nfe-preview", { body: { note } })
      .then((p) => {
        if (!active) return;
        setPreview(p);
        setDecisions(Object.fromEntries(p.items.map((i) => [i.index, i.match ? { action: "vincular", productId: i.match.productId } : { action: "novo", ...i.suggestion, type: "insumo" }])));
        if (p.duplicate) setMode("cadastrar");
      })
      .catch((e) => active && setError(e.message));
    return () => {
      active = false;
    };
  }, [note]);
  const locations = (options?.locations ?? []).filter((l) => l.isActive);
  const location = locationId || locations.find((l) => l.name === "Depósito")?.id || locations[0]?.id || "";
  const set = (index, patch) => setDecisions((d) => ({ ...d, [index]: { ...d[index], ...patch } }));

  async function submit() {
    setPending(true);
    try {
      const res = await api("/api/stock?action=nfe-import", {
        body: { note, mode, locationId: location, receivedAt, items: Object.entries(decisions).map(([index, d]) => ({ index: Number(index), ...d })) },
      });
      toast({ message: res.message });
      setDone(res);
      reloadOptions();
    } catch (e) {
      toast({ message: e.message, severity: "error" });
    }
    setPending(false);
  }

  const totalNote = Number(note.total) || note.items.reduce((a, i) => a + Number(i.vProd || 0), 0);
  return (
    <Card sx={{ p: { xs: 2.25, md: 3 } }}>
      <Stack direction={{ xs: "column", sm: "row" }} spacing={1.5} sx={{ justifyContent: "space-between", alignItems: { sm: "flex-start" } }}>
        <Box sx={{ minWidth: 0 }}>
          <Typography variant="h3">
            NF {note.number}
            {note.series ? `-${note.series}` : ""} · {note.supplier.tradeName}
          </Typography>
          <Typography variant="body2" color="text.secondary">
            {formatDate(note.issuedAt)} · {note.items.length} item(ns) · total {formatMoney(totalNote)}
            {note.duplicates.length ? ` · ${note.duplicates.length} parcela(s): ${note.duplicates.map((d) => formatDate(d.due)).join(", ")}` : ""}
          </Typography>
        </Box>
        {!done && (
          <Button size="small" onClick={onRemove}>
            Remover
          </Button>
        )}
      </Stack>
      {error && (
        <Alert severity="error" sx={{ mt: 2 }}>
          {error}
        </Alert>
      )}
      {done ? (
        <Alert severity="success" icon={<CheckCircleRounded />} sx={{ mt: 2 }} action={done.orderId && <Button component={Link} to={`/compras/${done.orderId}`}>Ver compra</Button>}>
          {done.message}
        </Alert>
      ) : (
        preview && (
          <Stack spacing={2} sx={{ mt: 2 }}>
            {preview.duplicate && (
              <Alert severity="warning" action={<Button component={Link} to={`/compras/${preview.duplicate.id}`}>Ver compra #{preview.duplicate.number}</Button>}>
                Esta nota já foi lançada. Dá para usar só para cadastrar produtos e códigos.
              </Alert>
            )}
            <Typography variant="body2">
              Fornecedor: <b>{preview.supplier ? preview.supplier.name : `${note.supplier.tradeName} (será cadastrado com os dados da nota)`}</b>
            </Typography>
            <ToggleButtonGroup exclusive size="small" value={mode} onChange={(_, v) => v && setMode(v)} sx={{ flexWrap: "wrap" }}>
              <ToggleButton value="receber" disabled={Boolean(preview.duplicate)}>
                Lançar compra recebida
              </ToggleButton>
              <ToggleButton value="cadastrar">Só cadastrar produtos e códigos</ToggleButton>
            </ToggleButtonGroup>
            {mode === "receber" && (
              <FieldGrid>
                <TextField select label="Entra no estoque em" value={location} onChange={(e) => setLocationId(e.target.value)} helperText="Produtos com local padrão entram no local deles.">
                  {locations.map((l) => (
                    <MenuItem key={l.id} value={l.id}>
                      {l.name}
                    </MenuItem>
                  ))}
                </TextField>
                <DateField label="Recebido em" value={receivedAt} onChange={setReceivedAt} />
              </FieldGrid>
            )}
            <Divider />
            <Stack spacing={1.5}>
              {note.items.map((it, index) => {
                const p = preview.items[index];
                const d = decisions[index] ?? {};
                return (
                  <Box key={index} sx={{ border: 1, borderColor: "divider", borderRadius: "10.5px", p: 1.75 }}>
                    <Stack direction={{ xs: "column", md: "row" }} spacing={1} sx={{ justifyContent: "space-between" }}>
                      <Box sx={{ minWidth: 0 }}>
                        <Typography sx={{ fontWeight: 600 }}>{it.name}</Typography>
                        <Typography variant="body2" color="text.secondary">
                          {formatNumber(Number(it.qCom))} {it.uCom} × {formatMoney(Number(it.vUnCom))}
                          {p?.suggestion?.factor > 1 ? ` · 1 ${it.uCom} = ${formatNumber(p.suggestion.factor)} ${UNITS[p.suggestion.unit]}` : ""}
                          {it.eanTrib && it.eanTrib !== "SEM GTIN" ? ` · código ${it.eanTrib}` : ""}
                        </Typography>
                      </Box>
                      {p?.match && (
                        <Chip size="small" color="success" icon={<LinkRounded />} label={`Já cadastrado (${p.match.by})`} sx={{ alignSelf: { md: "flex-start" } }} />
                      )}
                    </Stack>
                    <Box sx={{ mt: 1.5, display: "grid", gap: 1, gridTemplateColumns: { xs: "minmax(0, 1fr)", md: "minmax(0, 210px) minmax(0, 1fr)" } }}>
                      <TextField select size="small" label="O que fazer" value={d.action ?? "novo"} onChange={(e) => set(index, { action: e.target.value })}>
                        <MenuItem value="novo">Criar produto novo</MenuItem>
                        <MenuItem value="vincular">Ligar a produto existente</MenuItem>
                        <MenuItem value="ignorar">Ignorar este item</MenuItem>
                      </TextField>
                      {d.action === "vincular" && (
                        <ProductPicker size="small" products={(options?.products ?? []).filter((x) => x.status === "ativo")} value={d.productId ?? ""} onChange={(id) => set(index, { productId: id })} />
                      )}
                      {d.action === "novo" && <TextField size="small" label="Nome do produto" value={d.name ?? ""} onChange={(e) => set(index, { name: e.target.value })} />}
                      {d.action === "novo" && (
                        <Box sx={{ gridColumn: { md: "2" }, display: "grid", gap: 1, gridTemplateColumns: "repeat(2, minmax(0, 1fr))" }}>
                          <TextField select size="small" label="Unidade de estoque" value={d.unit ?? "un"} onChange={(e) => set(index, { unit: e.target.value })}>
                            {Object.entries(UNITS).map(([k, l]) => (
                              <MenuItem key={k} value={k}>
                                {l}
                              </MenuItem>
                            ))}
                          </TextField>
                          <TextField select size="small" label="Tipo" value={d.type ?? "insumo"} onChange={(e) => set(index, { type: e.target.value })}>
                            {Object.entries(PRODUCT_TYPES).map(([k, l]) => (
                              <MenuItem key={k} value={k}>
                                {l}
                              </MenuItem>
                            ))}
                          </TextField>
                        </Box>
                      )}
                    </Box>
                  </Box>
                );
              })}
            </Stack>
            <Stack direction="row" sx={{ justifyContent: "flex-end" }}>
              <Button variant="contained" disabled={pending} onClick={submit}>
                {pending ? "Importando…" : mode === "receber" ? "Importar e dar entrada no estoque" : "Cadastrar produtos e códigos"}
              </Button>
            </Stack>
          </Stack>
        )
      )}
    </Card>
  );
}
