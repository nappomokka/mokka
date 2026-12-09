// Componentes de interface usados em todo o app.
import DarkModeRounded from "@mui/icons-material/DarkModeRounded";
import LightModeRounded from "@mui/icons-material/LightModeRounded";
import LockRounded from "@mui/icons-material/LockRounded";
import PhotoCameraRounded from "@mui/icons-material/PhotoCameraRounded";
import SettingsBrightnessRounded from "@mui/icons-material/SettingsBrightnessRounded";
import Alert from "@mui/material/Alert";
import AlertTitle from "@mui/material/AlertTitle";
import Avatar from "@mui/material/Avatar";
import Box from "@mui/material/Box";
import Button from "@mui/material/Button";
import Card from "@mui/material/Card";
import CircularProgress from "@mui/material/CircularProgress";
import Snackbar from "@mui/material/Snackbar";
import Stack from "@mui/material/Stack";
import { useColorScheme } from "@mui/material/styles";
import ToggleButton from "@mui/material/ToggleButton";
import ToggleButtonGroup from "@mui/material/ToggleButtonGroup";
import Typography from "@mui/material/Typography";
import { createContext, useCallback, useContext, useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { api } from "./api";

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
  return (
    <Stack direction={{ xs: "column", sm: "row" }} spacing={2} sx={{ mb: 3, alignItems: { xs: "stretch", sm: "flex-end" }, justifyContent: "space-between" }}>
      <Box>
        <Typography variant="h1" component="h1">
          {title}
        </Typography>
        {subtitle && (
          <Typography color="text.secondary" sx={{ mt: 0.5 }}>
            {subtitle}
          </Typography>
        )}
      </Box>
      {actions && <Stack direction="row" sx={{ flexShrink: 0, flexWrap: "wrap", gap: 1 }}>{actions}</Stack>}
    </Stack>
  );
}

export function FormSection({ title, description, children, footer }) {
  return (
    <Card sx={{ p: { xs: 2, sm: 3 } }}>
      <Typography variant="h3" component="h2">
        {title}
      </Typography>
      {description && (
        <Typography variant="body2" color="text.secondary" sx={{ mt: 0.5 }}>
          {description}
        </Typography>
      )}
      <Box sx={{ mt: 2.5 }}>{children}</Box>
      {footer && <Box sx={{ mt: 3, display: "flex", justifyContent: "flex-end", gap: 1, flexWrap: "wrap" }}>{footer}</Box>}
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
        <Box sx={{ width: 56, height: 56, borderRadius: 4, display: "grid", placeItems: "center", bgcolor: "action.hover", color: "primary.main" }}>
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
    >
      <ToggleButton value="light" aria-label="Claro">
        <LightModeRounded fontSize="small" sx={{ mr: 0.75 }} /> Claro
      </ToggleButton>
      <ToggleButton value="dark" aria-label="Escuro">
        <DarkModeRounded fontSize="small" sx={{ mr: 0.75 }} /> Escuro
      </ToggleButton>
      <ToggleButton value="system" aria-label="Sistema">
        <SettingsBrightnessRounded fontSize="small" sx={{ mr: 0.75 }} /> Auto
      </ToggleButton>
    </ToggleButtonGroup>
  );
}

/* ---------- Envio de imagem (logo e foto) ---------- */

async function shrink(file, max = 512) {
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
        <Stack direction="row" spacing={1}>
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

/* ---------- Aviso de instalação ---------- */

/** Mostra nas telas de acesso o que falta configurar (banco de dados). */
export function SetupNotice() {
  const [status, setStatus] = useState(null);
  useEffect(() => {
    let active = true;
    fetch("/api/status", { cache: "no-store" })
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
        <Box component="code" sx={{ display: "block", mt: 1, fontSize: 12, opacity: 0.8, wordBreak: "break-word" }}>
          {status.detail}
        </Box>
      )}
    </Alert>
  );
}
