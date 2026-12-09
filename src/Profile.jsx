// Meu perfil: dados pessoais, aparência, senha, sessões e empresas.
import ComputerRounded from "@mui/icons-material/ComputerRounded";
import LogoutRounded from "@mui/icons-material/LogoutRounded";
import SmartphoneRounded from "@mui/icons-material/SmartphoneRounded";
import Alert from "@mui/material/Alert";
import Avatar from "@mui/material/Avatar";
import Box from "@mui/material/Box";
import Button from "@mui/material/Button";
import Chip from "@mui/material/Chip";
import Divider from "@mui/material/Divider";
import Skeleton from "@mui/material/Skeleton";
import Stack from "@mui/material/Stack";
import TextField from "@mui/material/TextField";
import Typography from "@mui/material/Typography";
import { useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { api } from "./api";
import { signOut, useSession } from "./App";
import { formatDateTime, formatPhone, initials, mask, ROLE_LABELS } from "./shared";
import { FieldGrid, FormSection, ImageUpload, PageHeader, SubmitButton, ThemeToggle, useApi, useToast } from "./ui";

function PersonalForm() {
  const { me, refresh } = useSession();
  const toast = useToast();
  const [name, setName] = useState(me.user.name);
  const [phone, setPhone] = useState(formatPhone(me.user.phone));
  const [fields, setFields] = useState({});
  const [error, setError] = useState(null);
  const [pending, setPending] = useState(false);

  async function submit(e) {
    e.preventDefault();
    setPending(true);
    setError(null);
    try {
      const res = await api("/api/profile?action=update", { body: { name, phone } });
      setFields({});
      toast({ message: res.message });
      refresh();
    } catch (err) {
      setError(err.message);
      setFields(err.fields ?? {});
    }
    setPending(false);
  }

  return (
    <form onSubmit={submit} noValidate>
      <FormSection title="Dados pessoais" footer={<SubmitButton loading={pending}>Salvar</SubmitButton>}>
        <Stack spacing={2.5}>
          {error && <Alert severity="error">{error}</Alert>}
          <ImageUpload
            src={me.user.image}
            fallback={initials(me.user.name)}
            label="Foto do perfil"
            uploadPath="/api/profile?action=avatar"
            removePath="/api/profile?action=remove-avatar"
            onDone={refresh}
          />
          <FieldGrid columns={3}>
            <TextField
              label="Nome"
              required
              autoComplete="name"
              value={name}
              onChange={(e) => setName(e.target.value)}
              error={Boolean(fields.name)}
              helperText={fields.name}
            />
            <TextField
              label="Telefone ou WhatsApp"
              autoComplete="tel"
              value={phone}
              onChange={(e) => setPhone(mask.phone(e.target.value))}
              slotProps={{ htmlInput: { inputMode: "tel" } }}
              error={Boolean(fields.phone)}
              helperText={fields.phone}
            />
            <TextField label="E-mail" value={me.user.email} disabled helperText="Usado para entrar" />
          </FieldGrid>
        </Stack>
      </FormSection>
    </form>
  );
}

function PasswordForm() {
  const toast = useToast();
  const [values, setValues] = useState({ currentPassword: "", newPassword: "", confirm: "" });
  const [fields, setFields] = useState({});
  const [error, setError] = useState(null);
  const [pending, setPending] = useState(false);
  const set = (k) => (e) => setValues((v) => ({ ...v, [k]: e.target.value }));

  async function submit(e) {
    e.preventDefault();
    setError(null);
    setFields({});
    if (values.newPassword.length < 8) return setFields({ newPassword: "Use pelo menos 8 caracteres" });
    if (values.newPassword !== values.confirm) return setFields({ confirm: "As senhas não conferem" });
    setPending(true);
    try {
      await api("/api/auth?action=change-password", { body: { currentPassword: values.currentPassword, newPassword: values.newPassword } });
      setValues({ currentPassword: "", newPassword: "", confirm: "" });
      toast({ message: "Senha alterada. As outras sessões foram encerradas." });
    } catch (err) {
      setError(err.message);
      setFields(err.fields ?? {});
    }
    setPending(false);
  }

  const f = (k, label, autoComplete) => (
    <TextField
      label={label}
      type="password"
      required
      autoComplete={autoComplete}
      value={values[k]}
      onChange={set(k)}
      error={Boolean(fields[k])}
      helperText={fields[k]}
    />
  );

  return (
    <form onSubmit={submit} noValidate>
      <FormSection
        title="Senha"
        description="Ao trocar a senha, as sessões em outros aparelhos são encerradas."
        footer={
          <SubmitButton loading={pending} loadingLabel="Alterando…">
            Alterar senha
          </SubmitButton>
        }
      >
        <Stack spacing={2}>
          {error && !Object.keys(fields).length && <Alert severity="error">{error}</Alert>}
          <FieldGrid columns={3}>
            {f("currentPassword", "Senha atual", "current-password")}
            {f("newPassword", "Nova senha", "new-password")}
            {f("confirm", "Confirmar nova senha", "new-password")}
          </FieldGrid>
        </Stack>
      </FormSection>
    </form>
  );
}

function describeAgent(ua) {
  if (!ua) return { label: "Navegador desconhecido", mobile: false };
  const mobile = /Mobile|Android|iPhone|iPad/i.test(ua);
  const os = /iPhone|iPad/.test(ua) ? "iOS" : /Android/.test(ua) ? "Android" : /Mac OS X/.test(ua) ? "macOS" : /Windows/.test(ua) ? "Windows" : /Linux/.test(ua) ? "Linux" : "";
  const browser = /Edg\//.test(ua) ? "Edge" : /Chrome\//.test(ua) ? "Chrome" : /Firefox\//.test(ua) ? "Firefox" : /Safari\//.test(ua) ? "Safari" : "Navegador";
  return { label: `${browser}${os ? ` · ${os}` : ""}`, mobile };
}

function SessionsSection() {
  const toast = useToast();
  const { data, reload } = useApi("/api/auth?action=sessions");
  const [pending, setPending] = useState(false);
  const sessions = data?.sessions;
  const others = sessions?.filter((s) => !s.current) ?? [];

  async function run(action, body = {}) {
    setPending(true);
    try {
      await api(`/api/auth?action=${action}`, { body });
      toast({ message: action === "revoke-others" ? "Outras sessões encerradas." : "Sessão encerrada." });
      reload();
    } catch (err) {
      toast({ message: err.message, severity: "error" });
    }
    setPending(false);
  }

  return (
    <FormSection
      title="Sessões ativas"
      description="Aparelhos em que sua conta está conectada."
      footer={
        others.length > 0 && (
          <Button color="error" disabled={pending} onClick={() => run("revoke-others")}>
            Encerrar outras sessões
          </Button>
        )
      }
    >
      {!sessions ? (
        <Skeleton variant="rounded" height={72} />
      ) : (
        <Stack divider={<Divider />}>
          {sessions.map((s) => {
            const agent = describeAgent(s.user_agent);
            return (
              <Stack key={s.id} direction="row" spacing={2} sx={{ py: 1.5, alignItems: "center" }}>
                <Avatar sx={{ bgcolor: "action.hover", color: "text.primary" }}>{agent.mobile ? <SmartphoneRounded /> : <ComputerRounded />}</Avatar>
                <Box sx={{ flex: 1, minWidth: 0 }}>
                  <Stack direction="row" spacing={1} sx={{ alignItems: "center", flexWrap: "wrap" }}>
                    <Typography sx={{ fontWeight: 600 }}>{agent.label}</Typography>
                    {s.current && <Chip size="small" color="primary" label="Este aparelho" />}
                  </Stack>
                  <Typography variant="body2" color="text.secondary">
                    Último acesso {formatDateTime(s.last_seen_at)}
                    {s.ip ? ` · IP ${s.ip}` : ""}
                  </Typography>
                </Box>
                {!s.current && (
                  <Button size="small" disabled={pending} onClick={() => run("revoke-session", { id: s.id })}>
                    Encerrar
                  </Button>
                )}
              </Stack>
            );
          })}
        </Stack>
      )}
    </FormSection>
  );
}

function CompaniesSection() {
  const { me, refresh } = useSession();
  const navigate = useNavigate();
  const [pending, setPending] = useState(false);

  async function choose(id) {
    setPending(true);
    await api("/api/companies?action=switch", { body: { companyId: id } }).catch(() => {});
    await refresh();
    navigate("/inicio");
  }

  return (
    <FormSection
      title="Empresas"
      description="Empresas às quais você tem acesso."
      footer={
        <Button variant="outlined" component={Link} to="/empresas/nova">
          Criar outra empresa
        </Button>
      }
    >
      <Stack divider={<Divider />}>
        {me.companies.map((c) => (
          <Stack key={c.id} direction="row" spacing={2} sx={{ py: 1.25, alignItems: "center" }}>
            <Avatar variant="rounded" src={c.logoUrl ?? undefined} sx={{ bgcolor: "primary.main", width: 36, height: 36, fontSize: 14 }}>
              {initials(c.tradeName)}
            </Avatar>
            <Box sx={{ flex: 1, minWidth: 0 }}>
              <Typography noWrap sx={{ fontWeight: 600 }}>
                {c.tradeName}
              </Typography>
              <Typography variant="body2" color="text.secondary">
                {ROLE_LABELS[c.role]}
              </Typography>
            </Box>
            {c.id === me.company.id ? (
              <Chip size="small" label="Ativa" />
            ) : (
              <Button size="small" disabled={pending} onClick={() => choose(c.id)}>
                Acessar
              </Button>
            )}
          </Stack>
        ))}
      </Stack>
    </FormSection>
  );
}

export function Profile() {
  const { refresh } = useSession();
  const navigate = useNavigate();
  return (
    <>
      <PageHeader title="Meu perfil" subtitle="Seus dados, aparência, segurança e empresas." />
      <Stack spacing={2}>
        <PersonalForm />
        <FormSection title="Aparência" description="Escolha o tema claro, escuro ou automático (segue o aparelho).">
          <Box sx={{ maxWidth: 420 }}>
            <ThemeToggle />
          </Box>
        </FormSection>
        <PasswordForm />
        <SessionsSection />
        <CompaniesSection />
        <Button color="inherit" startIcon={<LogoutRounded />} onClick={() => signOut(navigate, refresh)} sx={{ alignSelf: "flex-start" }}>
          Sair desta conta
        </Button>
      </Stack>
    </>
  );
}
