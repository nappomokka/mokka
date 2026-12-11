// Telas de acesso: entrar, criar conta, confirmar e-mail, senha e convite.
import GroupAddRounded from "@mui/icons-material/GroupAddRounded";
import MarkEmailReadRounded from "@mui/icons-material/MarkEmailReadRounded";
import VisibilityOffRounded from "@mui/icons-material/VisibilityOffRounded";
import VisibilityRounded from "@mui/icons-material/VisibilityRounded";
import Alert from "@mui/material/Alert";
import Box from "@mui/material/Box";
import Button from "@mui/material/Button";
import Checkbox from "@mui/material/Checkbox";
import CircularProgress from "@mui/material/CircularProgress";
import FormControlLabel from "@mui/material/FormControlLabel";
import IconButton from "@mui/material/IconButton";
import InputAdornment from "@mui/material/InputAdornment";
import Stack from "@mui/material/Stack";
import TextField from "@mui/material/TextField";
import Typography from "@mui/material/Typography";
import { useEffect, useRef, useState } from "react";
import { Link, Navigate, Route, Routes, useNavigate, useParams, useSearchParams } from "react-router-dom";
import { api } from "./api";
import { signOut, useSession } from "./App";
import { ROLE_DESCRIPTIONS, ROLE_LABELS } from "./shared";
import { Loading, SetupNotice } from "./ui";
import { contrastOn, isHex, mix } from "./theme";
import { useColorScheme } from "@mui/material/styles";

/** Logo Mokka (máscara do SVG: azul no tema claro, creme no escuro). height em px ou objeto responsivo. */
export function BrandMark({ height = 28 }) {
  return (
    <Box
      role="img"
      aria-label="Mokka"
      sx={{
        height,
        aspectRatio: "1047 / 190",
        maxWidth: "100%",
        bgcolor: "primary.main",
        maskImage: "url(/logo.svg)",
        WebkitMaskImage: "url(/logo.svg)",
        maskSize: "contain",
        WebkitMaskSize: "contain",
        maskRepeat: "no-repeat",
        WebkitMaskRepeat: "no-repeat",
        maskPosition: "center",
        WebkitMaskPosition: "center",
      }}
    />
  );
}

/** Só aceita caminhos internos como destino depois do login. */
const safeNext = (value, fallback = "/inicio") => (value && value.startsWith("/") && !value.startsWith("//") ? value : fallback);

const LOGIN_BRAND_KEY = "mokka-login-marca";

/** Cores e logo da tela de login (Configurações › Aparência › Tela de login). Guarda a última versão para não piscar. */
export function useLoginBrand() {
  const [brand, setBrand] = useState(() => {
    try {
      return JSON.parse(localStorage.getItem(LOGIN_BRAND_KEY) || "null");
    } catch {
      return null;
    }
  });
  useEffect(() => {
    let active = true;
    api("/api/auth?action=branding")
      .then((b) => {
        if (!active) return;
        setBrand(b);
        try {
          localStorage.setItem(LOGIN_BRAND_KEY, JSON.stringify(b));
        } catch {
          /* sem armazenamento */
        }
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, []);
  return brand;
}

const channel = (hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16)).join(" ");

/** Variáveis de cor do MUI trocadas só dentro da tela de login (tema claro). */
export function loginColorVars(primary) {
  if (!isHex(primary)) return {};
  const light = mix(primary, "#ffffff", 0.16);
  const dark = mix(primary, "#000000", 0.3);
  const text = contrastOn(primary);
  return {
    "--mui-palette-primary-main": primary,
    "--mui-palette-primary-light": light,
    "--mui-palette-primary-dark": dark,
    "--mui-palette-primary-contrastText": text,
    "--mui-palette-primary-mainChannel": channel(primary),
    "--mui-palette-primary-lightChannel": channel(light),
    "--mui-palette-primary-darkChannel": channel(dark),
    "--mui-palette-primary-contrastTextChannel": channel(text),
  };
}

/** Logo da tela de login: horizontal limita pela altura; quadrado (ou quase) ganha mais altura para não ficar miúdo. */
export function LoginLogo({ src, alt = "", wide, square }) {
  const [ratio, setRatio] = useState(null);
  const isSquare = ratio !== null && ratio < 1.6;
  return (
    <Box
      component="img"
      src={src}
      alt={alt}
      onLoad={(e) => {
        const { naturalWidth: w, naturalHeight: h } = e.currentTarget;
        if (w && h) setRatio(w / h);
      }}
      sx={{ display: "block", maxWidth: "100%", height: "auto", maxHeight: isSquare ? square : wide, objectFit: "contain", visibility: ratio === null ? "hidden" : "visible" }}
    />
  );
}

function AuthLayout({ children }) {
  const brand = useLoginBrand();
  const { mode, systemMode } = useColorScheme();
  const light = (mode === "system" ? systemMode : mode) !== "dark";
  const bg = light && isHex(brand?.background) ? brand.background : null;
  const textOnBg = bg && contrastOn(bg) === "#ffffff" ? { color: "#ffffff" } : {};
  return (
    <Box
      style={light ? loginColorVars(brand?.primary) : undefined}
      sx={{ minHeight: "100dvh", display: "flex", flexDirection: "column", px: { xs: 2.5, sm: 6 }, py: { xs: 4, sm: 6 }, ...(bg ? { bgcolor: bg } : {}), ...textOnBg }}
    >
      <Box sx={{ my: "auto", width: "100%", maxWidth: 440, mx: "auto" }}>
        <Box sx={{ display: "flex", justifyContent: "center", mb: { xs: 5, sm: 6 } }}>
          {brand?.logoUrl ? (
            <LoginLogo src={brand.logoUrl} alt="Logo" wide={{ xs: 64, sm: 88 }} square={{ xs: 104, sm: 128 }} />
          ) : (
            <BrandMark height={{ xs: 44, sm: 56 }} />
          )}
        </Box>
        <SetupNotice />
        {children}
      </Box>
    </Box>
  );
}

function PasswordField(props) {
  const [show, setShow] = useState(false);
  return (
    <TextField
      {...props}
      type={show ? "text" : "password"}
      slotProps={{
        input: {
          endAdornment: (
            <InputAdornment position="end">
              <IconButton aria-label={show ? "Ocultar senha" : "Mostrar senha"} onClick={() => setShow((s) => !s)} edge="end">
                {show ? <VisibilityOffRounded /> : <VisibilityRounded />}
              </IconButton>
            </InputAdornment>
          ),
        },
      }}
    />
  );
}

function Header({ title, subtitle }) {
  return (
    <Box sx={{ mb: 3 }}>
      <Typography variant="h1" component="h1">
        {title}
      </Typography>
      {subtitle && (
        <Typography color="text.secondary" sx={{ mt: 1 }}>
          {subtitle}
        </Typography>
      )}
    </Box>
  );
}

function Submit({ pending, children }) {
  return (
    <Button type="submit" variant="contained" size="large" fullWidth disabled={pending} startIcon={pending ? <CircularProgress size={18} color="inherit" /> : undefined}>
      {children}
    </Button>
  );
}

const linkSx = { textAlign: "center", "& a": { color: "primary.main", fontWeight: 600 } };

function SignIn() {
  const { refresh, me } = useSession();
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const next = safeNext(params.get("next"));
  const [pending, setPending] = useState(false);
  const [error, setError] = useState(null);
  const [email, setEmail] = useState(params.get("email") ?? "");

  async function onSubmit(e) {
    e.preventDefault();
    const form = new FormData(e.currentTarget);
    setPending(true);
    setError(null);
    try {
      await api("/api/auth?action=login", {
        body: { email, password: form.get("password"), remember: form.get("remember") === "on", next },
      });
      await refresh();
      navigate(next, { replace: true });
    } catch (err) {
      setPending(false);
      if (err.code === "EMAIL_NOT_VERIFIED") {
        navigate(`/verificar-email?email=${encodeURIComponent(email)}&next=${encodeURIComponent(next)}`);
        return;
      }
      setError(err.message);
    }
  }

  return (
    <form onSubmit={onSubmit} noValidate>
      <Stack spacing={2}>
        {params.get("senha") === "redefinida" && <Alert severity="success">Senha redefinida. Entre com a nova senha.</Alert>}
        {error && <Alert severity="error">{error}</Alert>}
        <TextField name="email" label="E-mail" type="email" autoComplete="email" required value={email} onChange={(e) => setEmail(e.target.value)} />
        <PasswordField name="password" label="Senha" autoComplete="current-password" required />
        <Stack direction="row" sx={{ alignItems: "center", justifyContent: "space-between" }}>
          <FormControlLabel control={<Checkbox name="remember" defaultChecked />} label="Manter conectado" />
          <Button component={Link} to="/esqueci-senha" size="small">
            Esqueci a senha
          </Button>
        </Stack>
        <Submit pending={pending}>Entrar</Submit>
        {(me?.signupOpen || next.startsWith("/convite/")) && (
          <Typography variant="body2" sx={linkSx}>
            {me?.signupOpen ? "Primeiro acesso?" : "Ainda não tem conta?"}{" "}
            <Link to={`/criar-conta${params.get("next") ? `?next=${encodeURIComponent(next)}` : ""}`}>{me?.signupOpen ? "Criar a conta do responsável" : "Criar conta"}</Link>
          </Typography>
        )}
        {!me?.signupOpen && !next.startsWith("/convite/") && (
          <Typography variant="body2" color="text.secondary" sx={{ textAlign: "center" }}>
            Novos acessos são feitos por convite do responsável.
          </Typography>
        )}
      </Stack>
    </form>
  );
}

function SignUp() {
  const { refresh, me } = useSession();
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const next = safeNext(params.get("next"), "/inicio");
  const [pending, setPending] = useState(false);
  const [error, setError] = useState(null);
  const [fields, setFields] = useState({});

  async function onSubmit(e) {
    e.preventDefault();
    const form = new FormData(e.currentTarget);
    const name = String(form.get("name") ?? "").trim();
    const email = String(form.get("email") ?? "").trim().toLowerCase();
    const password = String(form.get("password") ?? "");
    const errs = {};
    if (name.length < 2) errs.name = "Informe seu nome";
    if (!/^\S+@\S+\.\S+$/.test(email)) errs.email = "E-mail inválido";
    if (password.length < 8) errs.password = "Mínimo de 8 caracteres";
    if (password !== form.get("confirm")) errs.confirm = "As senhas não conferem";
    setFields(errs);
    if (Object.keys(errs).length) return;
    setPending(true);
    setError(null);
    try {
      const res = await api("/api/auth?action=signup", { body: { name, email, password, next } });
      if (res.verify) {
        navigate(`/verificar-email?email=${encodeURIComponent(email)}&next=${encodeURIComponent(next)}`);
        return;
      }
      await refresh();
      navigate(next, { replace: true });
    } catch (err) {
      setPending(false);
      setError(err.message);
      if (err.fields) setFields(err.fields);
    }
  }

  return (
    <form onSubmit={onSubmit} noValidate>
      <Header
        title={me?.signupOpen ? "Primeiro acesso" : "Criar conta"}
        subtitle={me?.signupOpen ? "Esta será a conta do proprietário, com acesso total. Os dados da empresa você completa depois em Configurações." : "Crie sua conta para entrar na equipe com o convite que recebeu."}
      />
      <Stack spacing={2}>
        {error && <Alert severity="error">{error}</Alert>}
        <TextField name="name" label="Seu nome" autoComplete="name" required error={!!fields.name} helperText={fields.name} />
        <TextField name="email" label="E-mail" type="email" autoComplete="email" required defaultValue={params.get("email") ?? ""} error={!!fields.email} helperText={fields.email} />
        <PasswordField name="password" label="Senha" autoComplete="new-password" required error={!!fields.password} helperText={fields.password ?? "Mínimo de 8 caracteres"} />
        <PasswordField name="confirm" label="Confirmar senha" autoComplete="new-password" required error={!!fields.confirm} helperText={fields.confirm} />
        <Submit pending={pending}>Criar conta</Submit>
        <Typography variant="body2" sx={linkSx}>
          Já tem conta? <Link to={`/entrar${params.get("next") ? `?next=${encodeURIComponent(next)}` : ""}`}>Entrar</Link>
        </Typography>
      </Stack>
    </form>
  );
}

function VerifyNotice() {
  const [params] = useSearchParams();
  const email = params.get("email") ?? "";
  const next = safeNext(params.get("next"), "/inicio");
  const [pending, setPending] = useState(false);
  const [status, setStatus] = useState(null);
  async function resend() {
    setPending(true);
    try {
      await api("/api/auth?action=resend", { body: { email, next } });
      setStatus({ type: "success", text: "Enviamos um novo link." });
    } catch (err) {
      setStatus({ type: "error", text: err.message });
    }
    setPending(false);
  }
  return (
    <Stack spacing={2}>
      <Box sx={{ color: "primary.main" }}>
        <MarkEmailReadRounded sx={{ fontSize: 48 }} />
      </Box>
      <Header
        title="Confirme seu e-mail"
        subtitle={
          <>
            Enviamos um link de confirmação para <strong>{email || "seu e-mail"}</strong>. Abra o link para ativar a conta.
          </>
        }
      />
      {status && <Alert severity={status.type}>{status.text}</Alert>}
      <Button variant="outlined" onClick={resend} disabled={pending || !email}>
        Reenviar link
      </Button>
      <Button component={Link} to="/entrar">
        Voltar para o login
      </Button>
    </Stack>
  );
}

/** Página do link de confirmação: confirma e já entra. */
function Verify() {
  const { refresh } = useSession();
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const [error, setError] = useState(null);
  const started = useRef(false);
  useEffect(() => {
    if (started.current) return;
    started.current = true;
    api("/api/auth?action=verify", { body: { token: params.get("token") } })
      .then(async () => {
        await refresh();
        navigate(safeNext(params.get("next"), "/inicio"), { replace: true });
      })
      .catch((err) => setError(err.message));
  }, [params, navigate, refresh]);
  if (!error) return <Loading />;
  return (
    <Stack spacing={2}>
      <Header title="Não foi possível confirmar" />
      <Alert severity="error">{error}</Alert>
      <Button component={Link} to="/entrar" variant="outlined">
        Ir para o login
      </Button>
    </Stack>
  );
}

function Forgot() {
  const [pending, setPending] = useState(false);
  const [sent, setSent] = useState(false);
  const [error, setError] = useState(null);
  async function onSubmit(e) {
    e.preventDefault();
    const email = String(new FormData(e.currentTarget).get("email") ?? "").trim();
    setPending(true);
    setError(null);
    try {
      await api("/api/auth?action=forgot", { body: { email } });
      setSent(true);
    } catch (err) {
      setError(err.message);
    }
    setPending(false);
  }
  return (
    <form onSubmit={onSubmit} noValidate>
      <Header title="Esqueci a senha" subtitle="Informe seu e-mail e enviaremos um link para criar uma nova senha." />
      <Stack spacing={2}>
        {sent && <Alert severity="success">Se houver uma conta com este e-mail, o link chega em instantes.</Alert>}
        {error && <Alert severity="error">{error}</Alert>}
        <TextField name="email" label="E-mail" type="email" autoComplete="email" required />
        <Submit pending={pending}>Enviar link</Submit>
        <Button component={Link} to="/entrar">
          Voltar para o login
        </Button>
      </Stack>
    </form>
  );
}

function Reset() {
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const token = params.get("token");
  const [pending, setPending] = useState(false);
  const [error, setError] = useState(token ? null : "Link inválido. Peça um novo.");
  async function onSubmit(e) {
    e.preventDefault();
    const form = new FormData(e.currentTarget);
    const password = String(form.get("password") ?? "");
    if (password.length < 8) return setError("A senha precisa ter pelo menos 8 caracteres.");
    if (password !== form.get("confirm")) return setError("As senhas não conferem.");
    setPending(true);
    try {
      await api("/api/auth?action=reset", { body: { token, password } });
      navigate("/entrar?senha=redefinida", { replace: true });
    } catch (err) {
      setPending(false);
      setError(err.message);
    }
  }
  return (
    <form onSubmit={onSubmit} noValidate>
      <Header title="Nova senha" subtitle="Crie uma senha com pelo menos 8 caracteres." />
      <Stack spacing={2}>
        {error && <Alert severity="error">{error}</Alert>}
        <PasswordField name="password" label="Nova senha" autoComplete="new-password" required />
        <PasswordField name="confirm" label="Confirmar nova senha" autoComplete="new-password" required />
        <Submit pending={pending}>Salvar nova senha</Submit>
      </Stack>
    </form>
  );
}

function Invite() {
  const { token } = useParams();
  const { me, refresh } = useSession();
  const navigate = useNavigate();
  const [info, setInfo] = useState(null);
  const [error, setError] = useState(null);
  const [pending, setPending] = useState(false);

  useEffect(() => {
    let active = true;
    api(`/api/members?action=invite-info&token=${encodeURIComponent(token)}`)
      .then((data) => active && setInfo(data))
      .catch((err) => active && setError(err.message));
    return () => {
      active = false;
    };
  }, [token]);

  if (error) return <Alert severity="error">{error}</Alert>;
  if (!info) return <Loading />;
  if (!info.valid) {
    return (
      <Stack spacing={2}>
        <Header title="Convite indisponível" />
        <Alert severity="warning">{info.used ? "Este convite já foi usado." : "O link expirou ou foi cancelado. Peça um novo convite ao proprietário."}</Alert>
        <Button component={Link} to="/entrar" variant="outlined">
          Ir para o login
        </Button>
      </Stack>
    );
  }

  const next = encodeURIComponent(`/convite/${token}`);
  const loggedEmail = me?.user?.email;
  const mismatch = loggedEmail && loggedEmail.toLowerCase() !== info.email.toLowerCase();

  async function accept() {
    setPending(true);
    try {
      await api("/api/members?action=accept", { body: { token } });
      await refresh();
      navigate("/inicio", { replace: true });
    } catch (err) {
      setPending(false);
      setError(err.message);
    }
  }

  return (
    <Stack spacing={3}>
      <Box sx={{ color: "primary.main" }}>
        <GroupAddRounded sx={{ fontSize: 48 }} />
      </Box>
      <Box>
        <Typography variant="h1">Convite para {info.company}</Typography>
        <Typography color="text.secondary" sx={{ mt: 1 }}>
          {info.inviter ? `${info.inviter} convidou você` : "Você foi convidado"} como <strong>{ROLE_LABELS[info.role]}</strong>. {ROLE_DESCRIPTIONS[info.role]}
        </Typography>
      </Box>
      {!loggedEmail ? (
        <Stack spacing={1.5}>
          <Button component={Link} to={`/criar-conta?email=${encodeURIComponent(info.email)}&next=${next}`} variant="contained" size="large">
            Criar conta e aceitar
          </Button>
          <Button component={Link} to={`/entrar?email=${encodeURIComponent(info.email)}&next=${next}`} variant="outlined" size="large">
            Já tenho conta
          </Button>
        </Stack>
      ) : mismatch ? (
        <Stack spacing={2}>
          <Alert severity="warning">
            Este convite é para <strong>{info.email}</strong>. Entre com essa conta para aceitar.
          </Alert>
          <Button variant="contained" onClick={() => signOut(navigate, refresh, `/entrar?email=${encodeURIComponent(info.email)}&next=${next}`)}>
            Trocar de conta
          </Button>
        </Stack>
      ) : (
        <Button variant="contained" size="large" disabled={pending} onClick={accept}>
          {pending ? "Entrando…" : "Aceitar convite"}
        </Button>
      )}
    </Stack>
  );
}

export function AuthRoutes() {
  const { me } = useSession();
  const [params] = useSearchParams();
  const logged = Boolean(me?.user);
  const toApp = <Navigate to={safeNext(params.get("next"))} replace />;
  return (
    <AuthLayout>
      <Routes>
        <Route path="/entrar" element={logged ? toApp : <SignIn />} />
        <Route path="/criar-conta" element={logged ? toApp : <SignUp />} />
        <Route path="/verificar-email" element={<VerifyNotice />} />
        <Route path="/verificar" element={<Verify />} />
        <Route path="/esqueci-senha" element={<Forgot />} />
        <Route path="/redefinir-senha" element={<Reset />} />
        <Route path="/convite/:token" element={<Invite />} />
      </Routes>
    </AuthLayout>
  );
}
