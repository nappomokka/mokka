// Etiquetas com código de barras (EAN-13 / EAN-8) para imprimir e colar nos produtos.
import PrintRounded from "@mui/icons-material/PrintRounded";
import QrCode2Rounded from "@mui/icons-material/QrCode2Rounded";
import SearchRounded from "@mui/icons-material/SearchRounded";
import Alert from "@mui/material/Alert";
import Box from "@mui/material/Box";
import Button from "@mui/material/Button";
import Card from "@mui/material/Card";
import Checkbox from "@mui/material/Checkbox";
import Divider from "@mui/material/Divider";
import FormControlLabel from "@mui/material/FormControlLabel";
import InputAdornment from "@mui/material/InputAdornment";
import MenuItem from "@mui/material/MenuItem";
import Stack from "@mui/material/Stack";
import Switch from "@mui/material/Switch";
import TextField from "@mui/material/TextField";
import Typography from "@mui/material/Typography";
import { Fragment, useMemo, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { api } from "./api";
import { formatMoney, isValidGtin } from "./shared";
import { Loading, PageHeader, reloadOptions, useOptions, useToast } from "./ui";

/* ---------- EAN em SVG ---------- */

const L = ["0001101", "0011001", "0010011", "0111101", "0100011", "0110001", "0101111", "0111011", "0110111", "0001011"];
const R = L.map((p) => p.replace(/./g, (b) => (b === "0" ? "1" : "0")));
const G = R.map((p) => p.split("").reverse().join(""));
const PARITY = ["LLLLLL", "LLGLGG", "LLGGLG", "LLGGGL", "LGLLGG", "LGGLLG", "LGGGLL", "LGLGLG", "LGLGGL", "LGGLGL"];

/** Sequência de módulos (1 = barra) para EAN-13/EAN-8; UPC-A vira EAN-13 com zero na frente. */
export function eanModules(raw) {
  let code = String(raw);
  if (code.length === 12) code = `0${code}`;
  if (!isValidGtin(code)) return null;
  if (code.length === 13) {
    const parity = PARITY[Number(code[0])];
    const left = code
      .slice(1, 7)
      .split("")
      .map((d, i) => (parity[i] === "L" ? L : G)[Number(d)])
      .join("");
    const right = code
      .slice(7)
      .split("")
      .map((d) => R[Number(d)])
      .join("");
    return { bits: `101${left}01010${right}101`, code, guards: [[0, 3], [45, 50], [92, 95]] };
  }
  if (code.length === 8) {
    const left = code.slice(0, 4).split("").map((d) => L[Number(d)]).join("");
    const right = code.slice(4).split("").map((d) => R[Number(d)]).join("");
    return { bits: `101${left}01010${right}101`, code, guards: [[0, 3], [31, 36], [64, 67]] };
  }
  return null;
}

export function Barcode({ code, height = 46, width = 190 }) {
  const m = eanModules(code);
  if (!m) return <Typography variant="caption">{code}</Typography>;
  const quiet = 9;
  const total = m.bits.length + quiet * 2;
  const isGuard = (i) => m.guards.some(([a, b]) => i >= a && i < b);
  const rects = [];
  for (let i = 0; i < m.bits.length; i++) {
    if (m.bits[i] !== "1") continue;
    rects.push(<rect key={i} x={quiet + i} y={0} width={1} height={isGuard(i) ? height + 6 : height} />);
  }
  const digits = m.code.length === 13 ? [m.code[0], m.code.slice(1, 7), m.code.slice(7)] : ["", m.code.slice(0, 4), m.code.slice(4)];
  return (
    <svg viewBox={`0 0 ${total} ${height + 16}`} width={width} height={(width / total) * (height + 16)} role="img" aria-label={`Código de barras ${m.code}`} style={{ display: "block", shapeRendering: "crispEdges" }}>
      <rect x="0" y="0" width={total} height={height + 16} fill="#fff" />
      <g fill="#000">{rects}</g>
      <g fill="#000" fontFamily="monospace" fontSize="9" textAnchor="middle">
        {digits[0] && <text x={quiet - 4} y={height + 14}>{digits[0]}</text>}
        <text x={quiet + (m.code.length === 13 ? 24 : 17)} y={height + 14} letterSpacing="1.4">
          {digits[1]}
        </text>
        <text x={quiet + (m.code.length === 13 ? 71 : 50)} y={height + 14} letterSpacing="1.4">
          {digits[2]}
        </text>
      </g>
    </svg>
  );
}

/* ---------- Tela ---------- */

const SIZES = {
  p: { label: "Pequena (50 × 30 mm)", w: 50, h: 30, bar: 150 },
  m: { label: "Média (60 × 40 mm)", w: 60, h: 40, bar: 190 },
  g: { label: "Grande (100 × 50 mm)", w: 100, h: 50, bar: 260 },
};

const bestCode = (p) =>
  String(p.codes ?? "")
    .split(" ")
    .filter(Boolean)
    .find((c) => eanModules(c)) ?? null;

export function Labels() {
  const options = useOptions();
  const toast = useToast();
  const [params] = useSearchParams();
  const [q, setQ] = useState("");
  const [onlyMissing, setOnlyMissing] = useState(false);
  const [selected, setSelected] = useState(() => Object.fromEntries((params.get("ids") ?? "").split(",").filter(Boolean).map((id) => [id, 1])));
  const [size, setSize] = useState("m");
  const [price, setPrice] = useState(false);
  const [pending, setPending] = useState(false);

  const products = useMemo(() => (options?.products ?? []).filter((p) => p.status === "ativo"), [options]);
  const fold = (t) => t.toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "");
  const shown = products.filter((p) => (!q || fold(`${p.name} ${p.codes ?? ""}`).includes(fold(q))) && (!onlyMissing || !bestCode(p)));
  const chosen = products.filter((p) => selected[p.id] > 0);
  const missing = chosen.filter((p) => !bestCode(p));
  const sz = SIZES[size];

  async function generate() {
    setPending(true);
    try {
      const res = await api("/api/catalog?action=barcode-generate-missing", { body: { productIds: missing.map((p) => p.id) } });
      toast({ message: res.message });
      await reloadOptions();
    } catch (e) {
      toast({ message: e.message, severity: "error" });
    }
    setPending(false);
  }

  if (!options) return <Loading />;
  const labels = chosen.flatMap((p) => Array.from({ length: Math.min(200, selected[p.id]) }, (_, i) => ({ p, i, code: bestCode(p) }))).filter((x) => x.code);

  return (
    <>
      <Box className="no-print">
        <PageHeader
          title="Etiquetas"
          subtitle="Produtos sem código de barras (hortifrúti, carnes, porcionados) ganham um código interno para bipar no leitor."
          actions={
            <Button variant="contained" startIcon={<PrintRounded />} disabled={!labels.length} onClick={() => window.print()}>
              Imprimir {labels.length ? `${labels.length} etiqueta(s)` : ""}
            </Button>
          }
        />
        <Box sx={{ display: "grid", gap: 2, gridTemplateColumns: { xs: "minmax(0, 1fr)", lg: "minmax(0, 1fr) minmax(0, 1fr)" }, alignItems: "start" }}>
          <Card sx={{ p: { xs: 2, md: 2.5 } }}>
            <Stack spacing={1.5}>
              <TextField
                size="small"
                placeholder="Buscar produto ou código"
                value={q}
                onChange={(e) => setQ(e.target.value)}
                slotProps={{ input: { startAdornment: <InputAdornment position="start"><SearchRounded /></InputAdornment> } }}
              />
              <Stack direction="row" sx={{ alignItems: "center", justifyContent: "space-between", flexWrap: "wrap", gap: 1.5 }}>
                <FormControlLabel control={<Switch checked={onlyMissing} onChange={(e) => setOnlyMissing(e.target.checked)} />} label="Só sem código" />
                <Stack direction="row" spacing={1.5}>
                  <Button size="small" onClick={() => setSelected((s) => ({ ...s, ...Object.fromEntries(shown.map((p) => [p.id, s[p.id] || 1])) }))}>
                    Marcar todos
                  </Button>
                  <Button size="small" onClick={() => setSelected({})}>
                    Limpar
                  </Button>
                </Stack>
              </Stack>
            </Stack>
            <Divider sx={{ my: 1.5 }} />
            <Box sx={{ maxHeight: { lg: "60vh" }, overflowY: "auto" }}>
              {shown.map((p) => {
                const code = bestCode(p);
                const on = selected[p.id] > 0;
                return (
                  <Stack key={p.id} direction="row" spacing={1} sx={{ alignItems: "center", py: 0.5 }}>
                    <Checkbox checked={on} onChange={(e) => setSelected((s) => ({ ...s, [p.id]: e.target.checked ? 1 : 0 }))} slotProps={{ input: { "aria-label": p.name } }} />
                    <Box sx={{ flex: 1, minWidth: 0 }}>
                      <Typography noWrap>{p.name}</Typography>
                      <Typography variant="body2" color={code ? "text.secondary" : "warning.main"}>
                        {code ?? "sem código de barras"}
                      </Typography>
                    </Box>
                    {on && (
                      <TextField
                        size="small"
                        type="number"
                        label="Qtd."
                        value={selected[p.id]}
                        onChange={(e) => setSelected((s) => ({ ...s, [p.id]: Math.max(0, Math.min(200, Number(e.target.value) || 0)) }))}
                        sx={{ width: 84 }}
                      />
                    )}
                  </Stack>
                );
              })}
            </Box>
          </Card>
          <Stack spacing={2}>
            <Card sx={{ p: { xs: 2, md: 2.5 } }}>
              <Stack spacing={1.5}>
                <TextField select size="small" label="Tamanho da etiqueta" value={size} onChange={(e) => setSize(e.target.value)}>
                  {Object.entries(SIZES).map(([k, s]) => (
                    <MenuItem key={k} value={k}>
                      {s.label}
                    </MenuItem>
                  ))}
                </TextField>
                <FormControlLabel control={<Switch checked={price} onChange={(e) => setPrice(e.target.checked)} />} label="Mostrar preço de venda" />
                {missing.length > 0 && (
                  <Alert
                    severity="warning"
                    action={
                      <Button startIcon={<QrCode2Rounded />} disabled={pending} onClick={generate}>
                        Gerar
                      </Button>
                    }
                  >
                    {missing.length} produto(s) sem código. Gere um código interno para imprimir.
                  </Alert>
                )}
              </Stack>
            </Card>
            <Typography variant="body2" color="text.secondary">
              Prévia (na impressão, uma etiqueta ao lado da outra):
            </Typography>
          </Stack>
        </Box>
      </Box>
      <Box
        className="print-labels"
        sx={{
          mt: 2,
          display: "flex",
          flexWrap: "wrap",
          gap: "3mm",
          "@media print": { mt: 0, gap: "2mm" },
        }}
      >
        {labels.map(({ p, i, code }) => (
          <Fragment key={`${p.id}-${i}`}>
            <Box
              sx={{
                width: `${sz.w}mm`,
                height: `${sz.h}mm`,
                bgcolor: "#fff",
                color: "#000",
                border: "1px dashed #bbb",
                borderRadius: "1.5mm",
                p: "2mm",
                display: "flex",
                flexDirection: "column",
                alignItems: "center",
                justifyContent: "space-between",
                overflow: "hidden",
                breakInside: "avoid",
                "@media print": { border: "1px solid #ddd" },
              }}
            >
              <Typography sx={{ fontSize: size === "p" ? 9 : 11, fontWeight: 700, lineHeight: 1.15, textAlign: "center", width: "100%", overflow: "hidden", display: "-webkit-box", WebkitLineClamp: 2, WebkitBoxOrient: "vertical" }}>
                {p.name}
              </Typography>
              <Barcode code={code} width={sz.bar * 0.62} height={size === "p" ? 34 : 46} />
              {price && p.salePrice ? <Typography sx={{ fontSize: 11, fontWeight: 700 }}>{formatMoney(p.salePrice)}</Typography> : null}
            </Box>
          </Fragment>
        ))}
      </Box>
    </>
  );
}
