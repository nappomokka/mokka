// Componentes de interface usados em todo o app.
import DarkModeRounded from "@mui/icons-material/DarkModeRounded";
import LightModeRounded from "@mui/icons-material/LightModeRounded";
import LockRounded from "@mui/icons-material/LockRounded";
import AttachFileRounded from "@mui/icons-material/AttachFileRounded";
import CalendarTodayRounded from "@mui/icons-material/CalendarTodayRounded";
import ChevronLeftRounded from "@mui/icons-material/ChevronLeftRounded";
import ChevronRightRounded from "@mui/icons-material/ChevronRightRounded";
import CloseRounded from "@mui/icons-material/CloseRounded";
import PhotoCameraRounded from "@mui/icons-material/PhotoCameraRounded";
import SettingsBrightnessRounded from "@mui/icons-material/SettingsBrightnessRounded";
import Alert from "@mui/material/Alert";
import Autocomplete from "@mui/material/Autocomplete";
import AlertTitle from "@mui/material/AlertTitle";
import Avatar from "@mui/material/Avatar";
import Box from "@mui/material/Box";
import Button from "@mui/material/Button";
import Card from "@mui/material/Card";
import ButtonBase from "@mui/material/ButtonBase";
import Chip from "@mui/material/Chip";
import CircularProgress from "@mui/material/CircularProgress";
import Dialog from "@mui/material/Dialog";
import DialogActions from "@mui/material/DialogActions";
import DialogContent from "@mui/material/DialogContent";
import DialogTitle from "@mui/material/DialogTitle";
import Divider from "@mui/material/Divider";
import IconButton from "@mui/material/IconButton";
import InputAdornment from "@mui/material/InputAdornment";
import MenuItem from "@mui/material/MenuItem";
import Popover from "@mui/material/Popover";
import Snackbar from "@mui/material/Snackbar";
import Stack from "@mui/material/Stack";
import Table from "@mui/material/Table";
import TableBody from "@mui/material/TableBody";
import TableCell from "@mui/material/TableCell";
import TableHead from "@mui/material/TableHead";
import TableRow from "@mui/material/TableRow";
import TextField from "@mui/material/TextField";
import { useColorScheme } from "@mui/material/styles";
import ToggleButton from "@mui/material/ToggleButton";
import ToggleButtonGroup from "@mui/material/ToggleButtonGroup";
import Tooltip from "@mui/material/Tooltip";
import Typography from "@mui/material/Typography";
import { createContext, useCallback, useContext, useEffect, useRef, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { api } from "./api";
import { contrastOn, isHex } from "./theme";
import { addDays, brToIso, formatDate, formatMoney, isoToBr, maskDate, maskMoney, monthEnd, monthStart, toCsv, todayISO } from "./shared";

/* ---------- Avisos rápidos ---------- */

const ToastContext = createContext(() => {});
export const useToast = () => useContext(ToastContext);

export function ToastProvider({ children }) {
  const [toast, setToast] = useState(null);
  const show = useCallback((t) => setToast({ ...t, key: Date.now() }), []);
  return (
    <ToastContext value={show}>
      {children}
      <Snackbar
        key={toast?.key}
        open={Boolean(toast)}
        autoHideDuration={4000}
        onClose={() => setToast(null)}
        anchorOrigin={{ vertical: "bottom", horizontal: "center" }}
        sx={{ bottom: { xs: 88, md: 24 } }}
      >
        <Alert variant="filled" severity={toast?.severity ?? "success"} onClose={() => setToast(null)} sx={{ width: "100%" }}>
          {toast?.message}
        </Alert>
      </Snackbar>
    </ToastContext>
  );
}

/* ---------- Estrutura de página ---------- */

export function PageHeader({ title, subtitle, actions }) {
  // Título em cima e subtítulo embaixo: o título fica sempre na mesma altura, com ou sem subtítulo ou botões.
  return (
    <Box sx={{ mb: { xs: 2.5, md: 3.5 } }}>
      <Stack direction={{ xs: "column", md: "row" }} spacing={2} sx={{ alignItems: { xs: "stretch", md: "flex-end" }, justifyContent: "space-between" }}>
        <Box sx={{ minWidth: 0 }}>
          <Typography variant="h1" component="h1">
            {title}
          </Typography>
          {subtitle && (
            <Typography color="text.secondary" sx={{ fontSize: { xs: 15, md: 18 }, mt: 1 }}>
              {subtitle}
            </Typography>
          )}
        </Box>
        {actions && <Stack direction="row" sx={{ flexShrink: 0, flexWrap: "wrap", gap: 1.5 }}>{actions}</Stack>}
      </Stack>
    </Box>
  );
}

/** Botão redondo com contorno (ações dos cartões: abrir, filtrar, adicionar). */
export function CircleButton({ children, label, to, onClick, dark, size = 44, sx }) {
  const common = {
    "aria-label": label,
    onClick,
    sx: {
      width: size,
      height: size,
      border: 1,
      borderColor: dark ? "primary.main" : "divider",
      bgcolor: dark ? "primary.main" : "background.paper",
      color: dark ? "primary.contrastText" : "text.primary",
      "&:hover": { bgcolor: dark ? "primary.light" : "action.hover" },
      ...sx,
    },
  };
  const btn = to ? (
    <IconButton component={Link} to={to} {...common}>
      {children}
    </IconButton>
  ) : (
    <IconButton {...common}>{children}</IconButton>
  );
  return label ? <Tooltip title={label}>{btn}</Tooltip> : btn;
}

export function FormSection({ title, description, children, footer }) {
  return (
    <Card sx={{ p: { xs: 2.25, sm: 3.5 } }}>
      <Typography variant="h3" component="h2">
        {title}
      </Typography>
      {description && (
        <Typography variant="body2" color="text.secondary" sx={{ mt: 0.5 }}>
          {description}
        </Typography>
      )}
      <Box sx={{ mt: 2.5 }}>{children}</Box>
      {footer && <Box sx={{ mt: 3, display: "flex", justifyContent: "flex-end", gap: 1.5, flexWrap: "wrap" }}>{footer}</Box>}
    </Card>
  );
}

/** Campos em grade: 1 coluna no celular, 2 no tablet, até 3 no desktop. */
export function FieldGrid({ children, columns = 2 }) {
  return (
    <Box
      sx={{
        display: "grid",
        gap: 2,
        gridTemplateColumns: { xs: "1fr", sm: "repeat(2, minmax(0, 1fr))", lg: `repeat(${columns}, minmax(0, 1fr))` },
      }}
    >
      {children}
    </Box>
  );
}

export function SubmitButton({ loading, children, loadingLabel = "Salvando…", ...props }) {
  return (
    <Button
      type="submit"
      variant="contained"
      disabled={loading || props.disabled}
      startIcon={loading ? <CircularProgress size={16} color="inherit" /> : props.startIcon}
      {...props}
    >
      {loading ? loadingLabel : children}
    </Button>
  );
}

export function EmptyState({ icon, title, description, action }) {
  return (
    <Stack spacing={1.5} sx={{ alignItems: "center", textAlign: "center", py: 6, px: 2 }}>
      {icon && (
        <Box sx={{ width: 64, height: 64, borderRadius: "50%", display: "grid", placeItems: "center", bgcolor: "background.default", color: "text.primary" }}>
          {icon}
        </Box>
      )}
      <Typography variant="h3">{title}</Typography>
      {description && <Typography color="text.secondary">{description}</Typography>}
      {action}
    </Stack>
  );
}

export function NoAccess() {
  return (
    <Card>
      <EmptyState
        icon={<LockRounded />}
        title="Sem acesso a esta área"
        description="Sua função nesta empresa não permite ver esta página. Fale com o proprietário se precisar de acesso."
        action={
          <Button component={Link} to="/inicio" variant="outlined">
            Voltar ao início
          </Button>
        }
      />
    </Card>
  );
}

export function Loading() {
  return (
    <Box sx={{ display: "grid", placeItems: "center", py: 10 }}>
      <CircularProgress />
    </Box>
  );
}

/** Hook simples para carregar dados de uma rota da /api. */
export function useApi(path) {
  const [state, setState] = useState({ data: null, error: null, loading: true });
  const [version, setVersion] = useState(0);
  useEffect(() => {
    let active = true;
    api(path)
      .then((data) => active && setState({ data, error: null, loading: false }))
      .catch((error) => active && setState({ data: null, error, loading: false }));
    return () => {
      active = false;
    };
  }, [path, version]);
  return { ...state, reload: () => setVersion((v) => v + 1) };
}

/* ---------- Tema ---------- */

export function ThemeToggle() {
  const { mode, setMode } = useColorScheme();
  return (
    <ToggleButtonGroup
      exclusive
      size="small"
      fullWidth
      value={mode ?? "system"}
      onChange={(_, value) => {
        if (!value) return;
        setMode(value);
        api("/api/profile?action=theme", { body: { theme: value } }).catch(() => {});
      }}
      aria-label="Tema"
      sx={{ "& .MuiToggleButton-root": { px: 1, minWidth: 0, whiteSpace: "nowrap" } }}
    >
      <ToggleButton value="light" aria-label="Claro">
        <LightModeRounded fontSize="small" sx={{ mr: 0.75, display: { xs: "none", sm: "inline-block" } }} /> Claro
      </ToggleButton>
      <ToggleButton value="dark" aria-label="Escuro">
        <DarkModeRounded fontSize="small" sx={{ mr: 0.75, display: { xs: "none", sm: "inline-block" } }} /> Escuro
      </ToggleButton>
      <ToggleButton value="system" aria-label="Sistema">
        <SettingsBrightnessRounded fontSize="small" sx={{ mr: 0.75, display: { xs: "none", sm: "inline-block" } }} /> Auto
      </ToggleButton>
    </ToggleButtonGroup>
  );
}

/* ---------- Envio de imagem (logo e foto) ---------- */

export async function shrink(file, max = 512) {
  const bitmap = await createImageBitmap(file);
  const scale = Math.min(1, max / Math.max(bitmap.width, bitmap.height));
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(bitmap.width * scale);
  canvas.height = Math.round(bitmap.height * scale);
  canvas.getContext("2d").drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  return new Promise((resolve, reject) => canvas.toBlob((b) => (b ? resolve(b) : reject(new Error("Falha ao processar"))), "image/webp", 0.86));
}

export function ImageUpload({ src, fallback, label, uploadPath, removePath, onDone, disabled, variant = "circular" }) {
  const input = useRef(null);
  const [pending, setPending] = useState(false);
  const toast = useToast();

  async function run(fn) {
    setPending(true);
    try {
      const res = await fn();
      if (res?.message) toast({ message: res.message });
      onDone?.();
    } catch (error) {
      toast({ message: error.message, severity: "error" });
    } finally {
      setPending(false);
    }
  }

  return (
    <Stack direction="row" spacing={2} sx={{ alignItems: "center" }}>
      <Avatar src={src ?? undefined} variant={variant} sx={{ width: 72, height: 72, fontSize: 24, bgcolor: "primary.main" }}>
        {fallback}
      </Avatar>
      <Stack spacing={0.5}>
        <Typography variant="subtitle2">{label}</Typography>
        <Stack direction="row" spacing={1.5}>
          <Button size="small" variant="outlined" startIcon={<PhotoCameraRounded />} disabled={disabled || pending} onClick={() => input.current?.click()}>
            {src ? "Trocar" : "Enviar"}
          </Button>
          {src && (
            <Button size="small" color="inherit" disabled={disabled || pending} onClick={() => run(() => api(removePath, { body: {} }))}>
              Remover
            </Button>
          )}
        </Stack>
        <Typography variant="caption" color="text.secondary">
          PNG, JPG ou WEBP. Reduzimos automaticamente.
        </Typography>
      </Stack>
      <input
        ref={input}
        type="file"
        accept="image/png,image/jpeg,image/webp"
        hidden
        onChange={(e) => {
          const file = e.target.files?.[0];
          e.target.value = "";
          if (!file) return;
          run(async () => {
            const blob = await shrink(file).catch(() => file);
            const form = new FormData();
            form.set("file", new File([blob], "imagem.webp", { type: blob.type || file.type }));
            return api(uploadPath, { form });
          });
        }}
      />
    </Stack>
  );
}

/* ---------- Logo Nappo (padrão quando a empresa não enviou logo) ---------- */

/**
 * Letras pretas em fundo claro e brancas em fundo escuro (tema escuro ou cor de fundo escura); o detalhe verde fica sempre.
 * height em px ou objeto responsivo. background força a cor de fundo considerada (usado na prévia).
 */
export function NappoLogo({ height = 30, background, sx }) {
  return (
    <Box
      component="svg"
      viewBox="0 0 3474 1102"
      role="img"
      aria-label="Nappo"
      sx={[
        (t) => {
          const bg = background || t.colorSchemes?.light?.palette?.background?.default || "#ffffff";
          return {
            display: "block",
            height,
            width: "auto",
            aspectRatio: "3474 / 1102",
            maxWidth: "100%",
            flexShrink: 1,
            color: contrastOn(bg) === "#ffffff" ? "#ffffff" : "#000000",
            ...(background ? {} : t.applyStyles("dark", { color: "#ffffff" })),
          };
        },
        ...(Array.isArray(sx) ? sx : sx ? [sx] : []),
      ]}
    >
      <path d="M3348.7 789.569C3284.7 848.769 3203.5 878.369 3105.1 878.369C3006.7 878.369 2931.9 844.769 2880.7 777.569C2830.3 710.369 2812.7 633.569 2827.9 547.169C2842.3 463.969 2881.9 392.769 2946.7 333.569C3011.5 274.369 3093.5 244.769 3192.7 244.769C3288.7 244.769 3362.3 278.769 3413.5 346.769C3465.5 413.969 3483.9 490.369 3468.7 575.969C3453.5 659.169 3413.5 730.369 3348.7 789.569ZM3057.1 638.369C3073.1 657.569 3095.9 667.169 3125.5 667.169C3155.1 667.169 3180.7 657.569 3202.3 638.369C3224.7 618.369 3238.7 592.769 3244.3 561.569C3249.9 530.369 3245.1 505.169 3229.9 485.969C3214.7 465.969 3192.3 455.969 3162.7 455.969C3133.1 455.969 3107.1 465.969 3084.7 485.969C3062.3 505.169 3048.3 530.369 3042.7 561.569C3037.1 592.769 3041.9 618.369 3057.1 638.369Z" fill="currentColor" />
      <path d="M1839.63 244.769C1918.03 244.769 1979.63 277.169 2024.43 341.969C2069.23 405.969 2083.63 483.169 2067.63 573.569C2051.63 664.769 2015.23 738.369 1958.43 794.369C1902.43 850.369 1835.63 878.369 1758.03 878.369C1681.23 878.369 1626.43 850.369 1593.63 794.369L1539.63 1101.57H1317.63L1460.83 294.29C1465.91 265.643 1490.81 244.769 1519.91 244.769H1839.63L1678.83 308.369C1721.23 265.969 1774.83 244.769 1839.63 244.769ZM1848.03 561.569C1854.43 527.169 1849.63 499.969 1833.63 479.969C1817.63 459.169 1793.63 448.769 1761.63 448.769C1729.63 448.769 1702.03 458.769 1678.83 478.769C1656.43 497.969 1642.03 523.969 1635.63 556.769L1633.23 566.369C1628.43 599.169 1633.63 625.569 1648.83 645.569C1664.83 664.769 1688.83 674.369 1720.83 674.369C1753.63 674.369 1781.63 664.369 1804.83 644.369C1828.03 623.569 1842.43 595.969 1848.03 561.569Z" fill="currentColor" />
      <path d="M2547.15 244.769C2625.55 244.769 2687.15 277.169 2731.95 341.969C2776.75 405.969 2791.15 483.169 2775.15 573.569C2759.15 664.769 2722.75 738.369 2665.95 794.369C2609.95 850.369 2543.15 878.369 2465.55 878.369C2388.75 878.369 2333.95 850.369 2301.15 794.369L2247.15 1101.57H2025.15L2168.35 294.29C2173.43 265.643 2198.33 244.769 2227.43 244.769H2547.15L2386.35 308.369C2428.75 265.969 2482.35 244.769 2547.15 244.769ZM2555.55 561.569C2561.95 527.169 2557.15 499.969 2541.15 479.969C2525.15 459.169 2501.15 448.769 2469.15 448.769C2437.15 448.769 2409.55 458.769 2386.35 478.769C2363.95 497.969 2349.55 523.969 2343.15 556.769L2340.75 566.369C2335.95 599.169 2341.15 625.569 2356.35 645.569C2372.35 664.769 2396.35 674.369 2428.35 674.369C2461.15 674.369 2489.15 664.369 2512.35 644.369C2535.55 623.569 2549.95 595.969 2555.55 561.569Z" fill="currentColor" />
      <path d="M1008.04 244.967L1347.83 244.804C1385.13 244.786 1413.41 278.438 1406.96 315.172L1311.1 861.569H1089.1L1098.7 808.769C1052.3 855.169 996.295 878.369 930.695 878.369C850.695 878.369 790.295 847.169 749.495 784.769C709.495 722.369 695.495 647.169 707.495 559.169C719.495 471.969 753.495 397.969 809.495 337.169C866.295 275.569 936.295 244.769 1019.5 244.769C1096.3 244.769 1150.7 272.769 1182.7 328.769L1008.04 244.967ZM1015.9 674.369C1048.7 674.369 1075.9 664.369 1097.5 644.369C1119.9 624.369 1134.3 597.969 1140.7 565.169L1141.9 561.569C1147.5 528.769 1142.7 501.969 1127.5 481.169C1112.3 459.569 1088.3 448.769 1055.5 448.769C1022.7 448.769 994.695 459.169 971.495 479.969C948.295 500.769 933.895 527.969 928.295 561.569C922.695 594.369 927.495 621.569 942.695 643.169C957.895 663.969 982.295 674.369 1015.9 674.369Z" fill="currentColor" />
      <path d="M468.192 231.268C498.261 214.001 535.241 209.164 565.257 226.521C692.336 300.008 678.52 442.656 661.205 514.769L600.005 861.569H378.005L434.404 538.769C444.004 485.169 424.004 458.369 374.404 458.369C323.204 458.369 291.204 487.17 278.404 544.769L222.005 861.569H0.00488281L48.0488 525.706C53.2789 489.145 75.0532 457.029 107.081 438.637L468.192 231.268Z" fill="currentColor" />
      <path d="M145.83 62.527C122.207 54.3732 96.9749 69.6367 93.2308 94.3452L62.1535 299.437C57.1432 332.502 92.5086 356.751 121.546 340.16L357.022 205.62C386.87 188.566 382.724 144.294 350.229 133.078L145.83 62.527Z" fill="#C6E248" />
    </Box>
  );
}

/* ---------- Seletor de cor em HEX ---------- */

function hexToHsv(hex) {
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255);
  const max = Math.max(r, g, b);
  const d = max - Math.min(r, g, b);
  let h = 0;
  if (d) h = max === r ? ((g - b) / d) % 6 : max === g ? (b - r) / d + 2 : (r - g) / d + 4;
  return { h: (h * 60 + 360) % 360, s: max ? d / max : 0, v: max };
}

function hsvToHex({ h, s, v }) {
  const f = (n) => {
    const k = (n + h / 60) % 6;
    return v - v * s * Math.max(0, Math.min(k, 4 - k, 1));
  };
  return `#${[f(5), f(3), f(1)].map((x) => Math.round(x * 255).toString(16).padStart(2, "0")).join("")}`;
}

/** Arrasta dentro de um elemento e devolve a posição de 0 a 1 em x e y. */
function dragHandlers(onMove) {
  return {
    onPointerDown(e) {
      const el = e.currentTarget;
      el.setPointerCapture(e.pointerId);
      const move = (ev) => {
        const r = el.getBoundingClientRect();
        onMove(Math.min(1, Math.max(0, (ev.clientX - r.left) / r.width)), Math.min(1, Math.max(0, (ev.clientY - r.top) / r.height)));
      };
      move(e);
      el.onpointermove = move;
      el.onpointerup = () => {
        el.onpointermove = null;
        el.onpointerup = null;
      };
    },
  };
}

/** Seletor de cor próprio: área de tom, barra de matiz e código HEX (no lugar do seletor nativo em RGB). */
export function HexColorPicker({ value, onChange }) {
  const [hsv, setHsvState] = useState(() => hexToHsv(isHex(value) ? value : "#223883"));
  const hsvRef = useRef(hsv);
  const setHsv = (next) => {
    hsvRef.current = next;
    setHsvState(next);
  };
  const [text, setText] = useState(isHex(value) ? value : "");
  const emit = (patch) => {
    const next = { ...hsvRef.current, ...patch };
    setHsv(next);
    const hex = hsvToHex(next);
    setText(hex);
    onChange(hex);
  };
  const area = dragHandlers((x, y) => emit({ s: x, v: 1 - y }));
  const hue = dragHandlers((x) => emit({ h: Math.min(359.9, x * 360) }));
  const current = hsvToHex(hsv);
  const knob = { position: "absolute", width: 18, height: 18, ml: "-9px", mt: "-9px", borderRadius: "50%", border: "2px solid #fff", boxShadow: "0 0 0 1px rgba(0,0,0,.35)", pointerEvents: "none" };
  return (
    <Box sx={{ p: 2, width: 272 }}>
      <Box
        {...area}
        aria-label="Tom e brilho"
        sx={{
          position: "relative",
          height: 160,
          borderRadius: "12px",
          cursor: "crosshair",
          touchAction: "none",
          bgcolor: hsvToHex({ h: hsv.h, s: 1, v: 1 }),
          backgroundImage: "linear-gradient(to top, #000, transparent), linear-gradient(to right, #fff, transparent)",
        }}
      >
        <Box sx={{ ...knob, left: `${hsv.s * 100}%`, top: `${(1 - hsv.v) * 100}%`, bgcolor: current }} />
      </Box>
      <Box
        {...hue}
        aria-label="Matiz"
        sx={{ position: "relative", mt: 2, height: 14, borderRadius: 999, cursor: "pointer", touchAction: "none", background: "linear-gradient(to right, #f00, #ff0, #0f0, #0ff, #00f, #f0f, #f00)" }}
      >
        <Box sx={{ ...knob, left: `${(hsv.h / 360) * 100}%`, top: "50%", bgcolor: hsvToHex({ h: hsv.h, s: 1, v: 1 }) }} />
      </Box>
      <Stack direction="row" spacing={1.5} sx={{ mt: 2, alignItems: "center" }}>
        <Box sx={{ width: 40, height: 40, flexShrink: 0, borderRadius: "11px", bgcolor: current, border: 1, borderColor: "divider" }} />
        <TextField
          label="HEX"
          size="small"
          value={text}
          onChange={(e) => {
            const v = `#${e.target.value.replace(/[^0-9a-f]/gi, "").slice(0, 6)}`.toLowerCase();
            setText(v);
            if (isHex(v)) {
              setHsv(hexToHsv(v));
              onChange(v);
            }
          }}
          error={text.length > 1 && !isHex(text)}
          slotProps={{ htmlInput: { maxLength: 7, spellCheck: false } }}
          sx={{ flex: 1 }}
        />
      </Stack>
    </Box>
  );
}

/* ---------- Aviso de instalação ---------- */

/** Mostra nas telas de acesso o que falta configurar (banco de dados). */
export function SetupNotice() {
  const [status, setStatus] = useState(null);
  useEffect(() => {
    let active = true;
    fetch("/api/auth?action=status", { cache: "no-store" })
      .then((r) => r.json())
      .then((data) => active && setStatus(data))
      .catch(() => {});
    return () => {
      active = false;
    };
  }, []);
  if (!status || status.database === "ok") return null;
  return (
    <Alert severity="warning" sx={{ mb: 3 }}>
      <AlertTitle>Instalação incompleta</AlertTitle>
      {status.database === "missing"
        ? "O banco de dados não está conectado. Na Vercel: Storage → Create Database → Neon → conecte ao projeto e faça Redeploy."
        : "Não foi possível falar com o banco de dados. Confira a integração do Neon na Vercel e faça Redeploy."}
      {status.detail && (
        <Box component="code" sx={{ display: "block", mt: 1, fontSize: 12, opacity: 0.8, overflowX: "auto", whiteSpace: "pre" }}>
          {status.detail}
        </Box>
      )}
    </Alert>
  );
}

/* ================================================================== */
/* Componentes das fases 2 a 4                                         */
/* ================================================================== */

export const newKey = () => (globalThis.crypto?.randomUUID ? crypto.randomUUID() : `${Date.now()}-${Math.random()}`);

/* ---------- Listas para formulários (fornecedores, produtos, categorias, contas, locais) ---------- */

let optionsCache = null;
let optionsPromise = null;
const optionsListeners = new Set();

export function reloadOptions() {
  optionsPromise = api("/api/catalog?action=options").then((d) => {
    optionsCache = d;
    optionsListeners.forEach((fn) => fn(d));
    return d;
  });
  return optionsPromise;
}

export function useOptions() {
  const [data, setData] = useState(optionsCache);
  useEffect(() => {
    optionsListeners.add(setData);
    if (!optionsCache && !optionsPromise) reloadOptions().catch(() => {});
    else if (optionsCache) setData(optionsCache);
    return () => optionsListeners.delete(setData);
  }, []);
  return data;
}

/** Categorias de um tipo com subcategorias logo abaixo da principal. */
export function categoryOptions(options, kind, { includeInactive = false } = {}) {
  const list = (options?.categories ?? []).filter((c) => c.kind === kind && (includeInactive || c.isActive));
  const out = [];
  for (const top of list.filter((c) => !c.parentId)) {
    out.push({ id: top.id, label: top.name, depth: 0, dreLine: top.dreLine });
    for (const child of list.filter((c) => c.parentId === top.id)) out.push({ id: child.id, label: child.name, depth: 1, dreLine: child.dreLine });
  }
  return out;
}

/* ---------- Campos ---------- */

const MONTH_NAMES = ["janeiro", "fevereiro", "março", "abril", "maio", "junho", "julho", "agosto", "setembro", "outubro", "novembro", "dezembro"];
const WEEKDAYS = ["D", "S", "T", "Q", "Q", "S", "S"];

/** Calendário do mês (semana começa no domingo). value/onPick usam aaaa-mm-dd. */
function CalendarPicker({ value, onPick }) {
  const today = todayISO();
  const [ym, setYm] = useState((value || today).slice(0, 7));
  const [y, m] = ym.split("-").map(Number);
  const first = new Date(Date.UTC(y, m - 1, 1)).getUTCDay();
  const total = new Date(Date.UTC(y, m, 0)).getUTCDate();
  const cells = [...Array(first).fill(null), ...Array.from({ length: total }, (_, i) => i + 1)];
  const iso = (d) => `${ym}-${String(d).padStart(2, "0")}`;
  const shift = (n) => setYm(new Date(Date.UTC(y, m - 1 + n, 1)).toISOString().slice(0, 7));
  return (
    <Box sx={{ p: 2, width: 312 }}>
      <Stack direction="row" sx={{ alignItems: "center", mb: 1 }}>
        <IconButton size="small" aria-label="Mês anterior" onClick={() => shift(-1)}>
          <ChevronLeftRounded />
        </IconButton>
        <Typography sx={{ flex: 1, textAlign: "center", fontWeight: 600, whiteSpace: "nowrap" }}>
          {MONTH_NAMES[m - 1]} de {y}
        </Typography>
        <IconButton size="small" aria-label="Próximo mês" onClick={() => shift(1)}>
          <ChevronRightRounded />
        </IconButton>
      </Stack>
      <Box sx={{ display: "grid", gridTemplateColumns: "repeat(7, 1fr)", rowGap: 1, textAlign: "center" }}>
        {WEEKDAYS.map((w, i) => (
          <Typography key={i} color="text.secondary" sx={{ fontSize: 12.5, fontWeight: 600, py: 0.5 }}>
            {w}
          </Typography>
        ))}
        {cells.map((d, i) =>
          d === null ? (
            <Box key={`e${i}`} />
          ) : (
            <ButtonBase
              key={d}
              onClick={() => onPick(iso(d))}
              aria-label={isoToBr(iso(d))}
              sx={{
                justifySelf: "center",
                width: 32,
                height: 32,
                borderRadius: "50%",
                fontSize: 14.5,
                fontFamily: "inherit",
                color: "text.primary",
                border: 1,
                borderColor: iso(d) === today ? "primary.main" : "transparent",
                ...(iso(d) === value
                  ? { bgcolor: "primary.main", color: "primary.contrastText", fontWeight: 600 }
                  : { "&:hover": { bgcolor: "action.hover" } }),
              }}
            >
              {d}
            </ButtonBase>
          )
        )}
      </Box>
      <Stack direction="row" sx={{ justifyContent: "space-between", mt: 1.5 }}>
        <Button size="small" onClick={() => onPick("")}>
          Limpar
        </Button>
        <Button size="small" onClick={() => onPick(today)}>
          Hoje
        </Button>
      </Stack>
    </Box>
  );
}

/** Data sempre em dd/mm/aaaa (nunca o campo nativo), com calendário ao clicar no ícone. value/onChange usam aaaa-mm-dd. */
export function DateField({ value, onChange, label, error, helperText, required, disabled, size, sx }) {
  const [text, setText] = useState(isoToBr(value));
  const [touched, setTouched] = useState(false);
  const [open, setOpen] = useState(false);
  const rootRef = useRef(null);
  useEffect(() => {
    setText((t) => (brToIso(t) === value ? t : isoToBr(value)));
  }, [value]);
  const invalid = touched && text.length > 0 && !brToIso(text);
  return (
    <>
      <TextField
        ref={rootRef}
        label={label}
        value={text}
        required={required}
        disabled={disabled}
        size={size}
        sx={sx}
        placeholder="dd/mm/aaaa"
        onChange={(e) => {
          const t = maskDate(e.target.value);
          setText(t);
          const iso = brToIso(t);
          if (iso) onChange(iso);
          else if (!t) onChange("");
        }}
        onBlur={() => setTouched(true)}
        error={Boolean(error) || invalid}
        helperText={error || (invalid ? "Data inválida" : helperText)}
        slotProps={{
          htmlInput: { inputMode: "numeric", maxLength: 10 },
          input: {
            endAdornment: (
              <InputAdornment position="end">
                <IconButton edge="end" size="small" disabled={disabled} aria-label="Abrir calendário" onClick={() => setOpen(true)} sx={{ mr: -0.5 }}>
                  <CalendarTodayRounded fontSize="small" />
                </IconButton>
              </InputAdornment>
            ),
          },
        }}
      />
      <Popover
        open={open}
        anchorEl={rootRef.current}
        onClose={() => setOpen(false)}
        anchorOrigin={{ vertical: "bottom", horizontal: "left" }}
        transformOrigin={{ vertical: "top", horizontal: "left" }}
        slotProps={{ paper: { sx: { mt: 0.75 } } }}
      >
        <CalendarPicker
          value={brToIso(text) || ""}
          onPick={(iso) => {
            setText(isoToBr(iso));
            setTouched(false);
            onChange(iso);
            setOpen(false);
          }}
        />
      </Popover>
    </>
  );
}

/** Dinheiro: digita só números, vira 1.234,56. value é texto ("1.234,56"). */
export function MoneyField({ value, onChange, label, error, helperText, required, disabled, size, sx, autoFocus }) {
  return (
    <TextField
      label={label}
      value={value ?? ""}
      required={required}
      disabled={disabled}
      size={size}
      sx={sx}
      autoFocus={autoFocus}
      onChange={(e) => onChange(maskMoney(e.target.value))}
      error={Boolean(error)}
      helperText={error || helperText}
      slotProps={{
        htmlInput: { inputMode: "numeric" },
        input: { startAdornment: <InputAdornment position="start">R$</InputAdornment> },
      }}
    />
  );
}

/** Quantidade com vírgula decimal. */
export function QtyField({ value, onChange, label, error, helperText, unit, required, size, sx, autoFocus, disabled }) {
  return (
    <TextField
      label={label}
      value={value ?? ""}
      required={required}
      size={size}
      sx={sx}
      autoFocus={autoFocus}
      disabled={disabled}
      onChange={(e) => onChange(e.target.value.replace(/[^\d,]/g, "").replace(/(,.*),/g, "$1"))}
      error={Boolean(error)}
      helperText={error || helperText}
      slotProps={{
        htmlInput: { inputMode: "decimal" },
        input: unit ? { endAdornment: <InputAdornment position="end">{unit}</InputAdornment> } : undefined,
      }}
    />
  );
}

export const qtyInput = (n) => (n === null || n === undefined || n === "" ? "" : String(n).replace(".", ","));

/* ---------- Exibição ---------- */

export function Money({ value, color, strong, sx }) {
  const n = Number(value ?? 0);
  return (
    <Box component="span" sx={{ fontVariantNumeric: "tabular-nums", whiteSpace: "nowrap", fontWeight: strong ? 650 : undefined, color, ...sx }}>
      {formatMoney(n)}
    </Box>
  );
}

export function StatusChip({ status, map }) {
  const s = map[status] ?? { label: status, color: "default" };
  return <Chip size="small" label={s.label} color={s.color} variant={s.color === "default" ? "outlined" : "filled"} sx={{ fontWeight: 600 }} />;
}

/** Indicador do painel. */
export function Stat({ label, value, hint, tone, onClick, icon }) {
  const content = (
    <Box sx={{ p: { xs: 2, sm: 2.75 }, height: "100%", containerType: "inline-size" }}>
      <Stack direction="row" spacing={1} sx={{ alignItems: "center", color: "text.secondary" }}>
        {icon}
        <Typography sx={{ fontSize: { xs: 14, sm: 15 } }}>{label}</Typography>
      </Stack>
      <Typography sx={{ fontSize: "clamp(14px, 13cqi, 28px)", fontWeight: 600, mt: 1, fontVariantNumeric: "tabular-nums", letterSpacing: "-0.02em", whiteSpace: "nowrap", color: tone ? `${tone}.main` : "text.primary" }}>
        {value}
      </Typography>
      {hint && (
        <Typography variant="caption" color="text.secondary" component="div" sx={{ mt: 0.5, fontSize: 12.5 }}>
          {hint}
        </Typography>
      )}
    </Box>
  );
  return <Card sx={{ height: "100%" }}>{onClick ? <ButtonBase onClick={onClick} sx={{ display: "block", width: "100%", height: "100%", textAlign: "left", borderRadius: "inherit" }}>{content}</ButtonBase> : content}</Card>;
}

export function StatGrid({ children, min = 200 }) {
  return <Box sx={{ display: "grid", gap: { xs: 1.25, sm: 2 }, gridTemplateColumns: { xs: "repeat(2, minmax(0, 1fr))", md: `repeat(auto-fit, minmax(${min}px, 1fr))` } }}>{children}</Box>;
}

/**
 * Tabela no desktop, lista de cartões no celular.
 * columns: [{ key, label, align, render(row), width, hideOnMobile }]
 */
export function DataTable({ columns, rows, onRowClick, getKey = (r) => r.id, empty, mobile, dense, footer }) {
  if (!rows.length) return <Card>{empty ?? <EmptyState title="Nada por aqui" description="Nenhum registro encontrado com estes filtros." />}</Card>;
  return (
    <>
      <Card sx={{ display: { xs: mobile ? "none" : "block", md: "block" }, overflowX: "auto" }}>
        <Table size={dense ? "small" : "medium"} sx={{ minWidth: 640 }}>
          <TableHead>
            <TableRow>
              {columns.map((c) => (
                <TableCell key={c.key} align={c.align} sx={{ fontWeight: 500, color: "text.secondary", whiteSpace: "nowrap", width: c.width, "&:first-of-type": { pl: 3 }, "&:last-of-type": { pr: 3 } }}>
                  {c.label}
                </TableCell>
              ))}
            </TableRow>
          </TableHead>
          <TableBody>
            {rows.map((r) => (
              <TableRow
                key={getKey(r)}
                hover={Boolean(onRowClick)}
                onClick={onRowClick ? () => onRowClick(r) : undefined}
                sx={{ cursor: onRowClick ? "pointer" : undefined, "&:last-child td": { borderBottom: footer ? undefined : 0 } }}
              >
                {columns.map((c) => (
                  <TableCell key={c.key} align={c.align} sx={{ whiteSpace: c.wrap ? "normal" : "nowrap", "&:first-of-type": { pl: 3 }, "&:last-of-type": { pr: 3 } }}>
                    {c.render ? c.render(r) : r[c.key]}
                  </TableCell>
                ))}
              </TableRow>
            ))}
            {footer && (
              <TableRow>
                {columns.map((c) => (
                  <TableCell key={c.key} align={c.align} sx={{ fontWeight: 700, borderBottom: 0 }}>
                    {footer[c.key] ?? ""}
                  </TableCell>
                ))}
              </TableRow>
            )}
          </TableBody>
        </Table>
      </Card>
      {mobile && (
        <Card sx={{ display: { xs: "block", md: "none" } }}>
          {rows.map((r, i) => (
            <Box key={getKey(r)}>
              {i > 0 && <Divider />}
              <ButtonBase
                component="div"
                onClick={onRowClick ? () => onRowClick(r) : undefined}
                disabled={!onRowClick}
                sx={{ display: "block", width: "100%", textAlign: "left", px: 2.25, py: 1.6 }}
              >
                {mobile(r)}
              </ButtonBase>
            </Box>
          ))}
          {footer?.mobile && (
            <>
              <Divider />
              <Box sx={{ px: 2, py: 1.5, fontWeight: 700 }}>{footer.mobile}</Box>
            </>
          )}
        </Card>
      )}
    </>
  );
}

/** Linha de cartão no celular: título, detalhe e valor à direita. */
export function MobileRow({ title, subtitle, right, below, chip }) {
  return (
    <Stack direction="row" spacing={1.5} sx={{ alignItems: "center" }}>
      <Box sx={{ flex: 1, minWidth: 0 }}>
        <Typography noWrap sx={{ fontWeight: 600 }}>
          {title}
        </Typography>
        {subtitle && (
          <Typography noWrap variant="body2" color="text.secondary">
            {subtitle}
          </Typography>
        )}
        {below}
      </Box>
      <Stack spacing={0.5} sx={{ alignItems: "flex-end", flexShrink: 0 }}>
        {right}
        {chip}
      </Stack>
    </Stack>
  );
}

/* ---------- Período ---------- */

export function periodPreset(preset, today) {
  const m0 = monthStart(today);
  if (preset === "mes") return { from: m0, to: monthEnd(today) };
  if (preset === "mes_passado") {
    const prev = monthStart(addDays(m0, -1));
    return { from: prev, to: monthEnd(prev) };
  }
  const month = Number(today.slice(5, 7));
  const year = today.slice(0, 4);
  if (preset === "trimestre") {
    const q = Math.floor((month - 1) / 3) * 3 + 1;
    const from = `${year}-${String(q).padStart(2, "0")}-01`;
    return { from, to: monthEnd(`${year}-${String(q + 2).padStart(2, "0")}-01`) };
  }
  if (preset === "semestre") return month <= 6 ? { from: `${year}-01-01`, to: `${year}-06-30` } : { from: `${year}-07-01`, to: `${year}-12-31` };
  if (preset === "ano") return { from: `${year}-01-01`, to: `${year}-12-31` };
  if (preset === "30d") return { from: addDays(today, -29), to: today };
  return null;
}

export const PERIOD_LABELS = { mes: "Este mês", mes_passado: "Mês passado", trimestre: "Trimestre", semestre: "Semestre", ano: "Ano", custom: "Personalizado" };

export function PeriodFilter({ value, onChange, today, presets = ["mes", "mes_passado", "trimestre", "semestre", "ano", "custom"] }) {
  const [preset, setPreset] = useState(value.preset ?? "mes");
  return (
    <Stack direction={{ xs: "column", sm: "row" }} spacing={1.5} sx={{ alignItems: { sm: "center" }, flexWrap: "wrap" }}>
      <TextField
        select
        size="small"
        label="Período"
        value={preset}
        sx={{ width: { xs: "100%", sm: 190 } }}
        onChange={(e) => {
          const p = e.target.value;
          setPreset(p);
          if (p !== "custom") onChange({ preset: p, ...periodPreset(p, today) });
          else onChange({ ...value, preset: "custom" });
        }}
      >
        {presets.map((p) => (
          <MenuItem key={p} value={p}>
            {PERIOD_LABELS[p]}
          </MenuItem>
        ))}
      </TextField>
      {preset === "custom" ? (
        <Stack direction="row" spacing={1}>
          <DateField size="small" label="De" value={value.from} onChange={(from) => from && onChange({ ...value, preset, from })} sx={{ width: { xs: "100%", sm: 170 } }} />
          <DateField size="small" label="Até" value={value.to} onChange={(to) => to && onChange({ ...value, preset, to })} sx={{ width: { xs: "100%", sm: 170 } }} />
        </Stack>
      ) : (
        <Typography variant="body2" color="text.secondary">
          {formatDate(value.from)} a {formatDate(value.to)}
        </Typography>
      )}
    </Stack>
  );
}

/* ---------- Confirmação ---------- */

export function ConfirmDialog({ open, title, description, confirmLabel = "Confirmar", color = "primary", onConfirm, onClose, children, loading }) {
  return (
    <Dialog open={open} onClose={onClose} fullWidth maxWidth="xs">
      <DialogTitle>{title}</DialogTitle>
      <DialogContent>
        {description && <Typography color="text.secondary">{description}</Typography>}
        {children}
      </DialogContent>
      <DialogActions sx={{ px: 3, pb: 2 }}>
        <Button onClick={onClose}>Voltar</Button>
        <Button variant="contained" color={color} onClick={onConfirm} disabled={loading}>
          {loading ? "Aguarde…" : confirmLabel}
        </Button>
      </DialogActions>
    </Dialog>
  );
}

/** Executa uma ação da API com aviso de sucesso/erro. */
export function useAction() {
  const toast = useToast();
  const [pending, setPending] = useState(false);
  const run = useCallback(
    async (path, body, { onDone, silent } = {}) => {
      setPending(true);
      try {
        const res = await api(path, { body });
        if (!silent && res.message) toast({ message: res.message });
        await onDone?.(res);
        return res;
      } catch (error) {
        toast({ message: error.message, severity: "error" });
        throw error;
      } finally {
        setPending(false);
      }
    },
    [toast],
  );
  return { run, pending };
}

/* ---------- Anexos ---------- */

export function Attachments({ entity, entityId, items, onChange, canEdit }) {
  const input = useRef(null);
  const toast = useToast();
  const [pending, setPending] = useState(false);
  async function upload(file) {
    setPending(true);
    try {
      let send = file;
      if (file.type.startsWith("image/") && file.size > 1_500_000) {
        const blob = await shrink(file, 2000).catch(() => file);
        send = new File([blob], file.name.replace(/\.\w+$/, ".webp"), { type: blob.type || file.type });
      }
      const form = new FormData();
      form.set("file", send);
      const res = await api(`/api/file?action=attach&entity=${entity}&id=${entityId}`, { form });
      toast({ message: res.message });
      onChange();
    } catch (e) {
      toast({ message: e.message, severity: "error" });
    }
    setPending(false);
  }
  async function remove(id) {
    try {
      await api("/api/file?action=detach", { body: { id } });
      onChange();
    } catch (e) {
      toast({ message: e.message, severity: "error" });
    }
  }
  return (
    <Stack spacing={1.5}>
      {items.length === 0 && (
        <Typography variant="body2" color="text.secondary">
          Nenhum documento anexado.
        </Typography>
      )}
      {items.map((a) => (
        <Stack key={a.id} direction="row" spacing={1.5} sx={{ alignItems: "center" }}>
          <AttachFileRounded fontSize="small" sx={{ color: "text.secondary" }} />
          <Typography component="a" href={a.url} target="_blank" rel="noopener" sx={{ flex: 1, minWidth: 0, color: "primary.main", fontWeight: 600 }} noWrap>
            {a.name}
          </Typography>
          <Typography variant="caption" color="text.secondary" sx={{ display: { xs: "none", sm: "block" } }}>
            {formatDate(a.created_at)}
          </Typography>
          {canEdit && (
            <IconButton size="small" aria-label={`Remover ${a.name}`} onClick={() => remove(a.id)}>
              <CloseRounded fontSize="small" />
            </IconButton>
          )}
        </Stack>
      ))}
      {canEdit && (
        <Box>
          <Button size="small" variant="outlined" startIcon={<AttachFileRounded />} disabled={pending} onClick={() => input.current?.click()}>
            {pending ? "Enviando…" : "Anexar documento"}
          </Button>
          <Typography variant="caption" color="text.secondary" sx={{ ml: 1 }}>
            PDF ou imagem, até 3 MB
          </Typography>
          <input
            ref={input}
            type="file"
            hidden
            accept="application/pdf,image/png,image/jpeg,image/webp"
            onChange={(e) => {
              const f = e.target.files?.[0];
              e.target.value = "";
              if (f) upload(f);
            }}
          />
        </Box>
      )}
    </Stack>
  );
}

/* ---------- Exportação ---------- */

export function downloadCsv(filename, columns, rows) {
  const blob = new Blob([toCsv(columns, rows)], { type: "text/csv;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/** Cartão de seção com título e ação. */
export function Section({ title, action, children, sx, noPadding }) {
  return (
    <Card sx={sx}>
      {(title || action) && (
        <Stack direction="row" sx={{ alignItems: "center", justifyContent: "space-between", flexWrap: "wrap", px: { xs: 2.25, sm: 3 }, pt: { xs: 2.25, sm: 2.75 }, pb: noPadding ? 1.5 : 0, gap: 1 }}>
          <Typography variant="h3" component="h2">
            {title}
          </Typography>
          {action}
        </Stack>
      )}
      <Box sx={{ px: noPadding ? 0 : { xs: 2.25, sm: 3 }, pb: noPadding ? 0 : { xs: 2.25, sm: 3 }, pt: noPadding ? 0 : 2 }}>{children}</Box>
    </Card>
  );
}

/** Dupla rótulo/valor para telas de detalhe. */
export function InfoGrid({ items }) {
  return (
    <Box sx={{ display: "grid", gap: 2, gridTemplateColumns: { xs: "repeat(2, minmax(0, 1fr))", md: "repeat(4, minmax(0, 1fr))" } }}>
      {items
        .filter((i) => i && i.value !== undefined)
        .map((i) => (
          <Box key={i.label} sx={{ minWidth: 0, gridColumn: i.wide ? { xs: "1 / -1", md: "span 2" } : undefined }}>
            <Typography variant="caption" color="text.secondary" component="div">
              {i.label}
            </Typography>
            <Typography sx={{ fontWeight: 600, minWidth: 0 }}>{i.value === null || i.value === "" ? "—" : i.value}</Typography>
          </Box>
        ))}
    </Box>
  );
}

/** Abas que ficam no endereço (?aba=...). */
export function useTab(defaultTab) {
  const [params, setParams] = useSearchParams();
  const tab = params.get("aba") || defaultTab;
  const setTab = (v) => {
    const next = new URLSearchParams(params);
    if (v === defaultTab) next.delete("aba");
    else next.set("aba", v);
    setParams(next, { replace: true });
  };
  return [tab, setTab];
}

/* ---------- Produto com busca ---------- */

const fold = (t) => String(t ?? "").toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "");

/**
 * Campo de produto: abre a lista como um dropdown e filtra ao digitar
 * (nome, categoria, SKU ou código de barras, sem ligar para acentos).
 * value/onChange trabalham com o id; "" = nenhum.
 */
export function ProductPicker({ products, value, onChange, label = "Produto", required, error, helperText, size, sx, emptyLabel, autoFocus, disabled }) {
  const list = products ?? [];
  const selected = list.find((p) => p.id === value) ?? null;
  return (
    <Autocomplete
      options={list}
      value={selected}
      onChange={(_, p) => onChange(p?.id ?? "")}
      getOptionLabel={(p) => p?.name ?? ""}
      isOptionEqualToValue={(a, b) => a.id === b.id}
      filterOptions={(opts, { inputValue }) => {
        const words = fold(inputValue).split(/\s+/).filter(Boolean);
        if (!words.length) return opts;
        return opts.filter((p) => {
          const hay = fold(`${p.name} ${p.categoryName ?? ""} ${p.sku ?? ""} ${p.codes ?? ""}`);
          return words.every((w) => hay.includes(w));
        });
      }}
      renderOption={({ key, ...props }, p) => (
        <Box component="li" key={p.id} {...props}>
          <Box sx={{ minWidth: 0 }}>
            <Typography sx={{ fontSize: 15 }}>{p.name}</Typography>
            {(p.categoryName || p.sku) && (
              <Typography variant="body2" color="text.secondary" sx={{ fontSize: 12.5 }}>
                {[p.categoryName, p.sku].filter(Boolean).join(" · ")}
              </Typography>
            )}
          </Box>
        </Box>
      )}
      autoHighlight
      openOnFocus
      disabled={disabled}
      size={size}
      sx={sx}
      noOptionsText="Nenhum produto encontrado"
      renderInput={(params) => (
        <TextField
          {...params}
          label={label}
          required={required}
          autoFocus={autoFocus}
          error={Boolean(error)}
          helperText={error || helperText}
          placeholder={emptyLabel ?? "Digite para buscar"}
          slotProps={{ ...params.slotProps, inputLabel: { ...params.slotProps?.inputLabel, shrink: emptyLabel ? true : undefined } }}
        />
      )}
    />
  );
}
