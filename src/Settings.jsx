// Configurações: dados da empresa, equipe e categorias.
import AddRounded from "@mui/icons-material/AddRounded";
import CheckRounded from "@mui/icons-material/CheckRounded";
import FileUploadOutlined from "@mui/icons-material/FileUploadOutlined";
import ContentCopyRounded from "@mui/icons-material/ContentCopyRounded";
import EditRounded from "@mui/icons-material/EditRounded";
import MoreVertRounded from "@mui/icons-material/MoreVertRounded";
import PersonAddRounded from "@mui/icons-material/PersonAddRounded";
import SubdirectoryArrowRightRounded from "@mui/icons-material/SubdirectoryArrowRightRounded";
import Alert from "@mui/material/Alert";
import Avatar from "@mui/material/Avatar";
import ButtonBase from "@mui/material/ButtonBase";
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
import IconButton from "@mui/material/IconButton";
import InputAdornment from "@mui/material/InputAdornment";
import Menu from "@mui/material/Menu";
import Popover from "@mui/material/Popover";
import MenuItem from "@mui/material/MenuItem";
import Radio from "@mui/material/Radio";
import RadioGroup from "@mui/material/RadioGroup";
import Stack from "@mui/material/Stack";
import Switch from "@mui/material/Switch";
import Tab from "@mui/material/Tab";
import Tabs from "@mui/material/Tabs";
import TextField from "@mui/material/TextField";
import Typography from "@mui/material/Typography";
import { Fragment, useRef, useState } from "react";
import { Link, Route, Routes, useLocation, useSearchParams } from "react-router-dom";
import { api } from "./api";
import { useSession, useSetBrand } from "./App";
import { LoginLogo, loginColorVars } from "./AuthPages";
import {
  BR_STATES,
  can,
  CATEGORY_KIND_LABELS,
  CATEGORY_KINDS,
  DRE_LINE_LABEL,
  dreLinesFor,
  formatDate,
  formatDocument,
  formatPhone,
  formatPostalCode,
  initials,
  mask,
  onlyDigits,
  ROLE_DESCRIPTIONS,
  ROLE_LABELS,
  ROLES,
  SEGMENTS,
  TAX_REGIMES,
} from "./shared";
import { applyBrowserTab, BrandSquare, ConfirmDialog, refreshBrowserTab, TAB_DEFAULT, DemoFill, demoInt, demoPick, EmptyState, FieldGrid, FormSection, HexColorPicker, Loading, NoAccess, PageHeader, shrink, SubmitButton, useAction, useApi, useToast } from "./ui";
import { BRAND_DEFAULTS, contrastOn, isHex, mix } from "./theme";

/* ================================================================== */
/* Empresa                                                             */
/* ================================================================== */

export const EMPTY_COMPANY = {
  tradeName: "",
  legalName: "",
  document: "",
  stateRegistration: "",
  segment: "",
  taxRegime: "",
  email: "",
  phone: "",
  whatsapp: "",
  postalCode: "",
  street: "",
  number: "",
  complement: "",
  district: "",
  city: "",
  state: "",
};

export function useCompanyValues(initial) {
  const [values, setValues] = useState(initial);
  const set = (key) => (e) => {
    const raw = e.target.value;
    const value =
      key === "document" ? mask.document(raw) : key === "phone" || key === "whatsapp" ? mask.phone(raw) : key === "postalCode" ? mask.postalCode(raw) : raw;
    setValues((v) => ({ ...v, [key]: value }));
    if (key === "postalCode" && onlyDigits(value).length === 8) {
      fetch(`https://viacep.com.br/ws/${onlyDigits(value)}/json/`)
        .then((r) => (r.ok ? r.json() : null))
        .then((data) => {
          if (!data || data.erro) return;
          setValues((v) => ({
            ...v,
            street: v.street || data.logradouro || "",
            district: v.district || data.bairro || "",
            city: v.city || data.localidade || "",
            state: v.state || data.uf || "",
          }));
        })
        .catch(() => {});
    }
  };
  return { values, set };
}

function useField({ values, set, errors, readOnly }) {
  return (key, extra = {}) => ({
    name: key,
    value: values[key] ?? "",
    onChange: set(key),
    error: Boolean(errors?.[key]),
    helperText: errors?.[key],
    disabled: readOnly,
    ...extra,
  });
}

export function CompanyIdentityFields(props) {
  const f = useField(props);
  return (
    <FieldGrid>
      <TextField label="Nome fantasia" required autoComplete="organization" {...f("tradeName")} />
      <TextField label="Razão social" {...f("legalName")} />
      <TextField label="CNPJ ou CPF" {...f("document", { slotProps: { htmlInput: { inputMode: "numeric" } } })} />
      <TextField label="Inscrição estadual" {...f("stateRegistration")} />
      <TextField select label="Segmento" required {...f("segment")}>
        {SEGMENTS.map((s) => (
          <MenuItem key={s} value={s}>
            {s}
          </MenuItem>
        ))}
      </TextField>
      <TextField select label="Regime tributário" {...f("taxRegime")}>
        <MenuItem value="">
          <em>Não informado</em>
        </MenuItem>
        {TAX_REGIMES.map((s) => (
          <MenuItem key={s} value={s}>
            {s}
          </MenuItem>
        ))}
      </TextField>
    </FieldGrid>
  );
}

function CompanyForm({ initial, logoUrl, readOnly, onSaved }) {
  const toast = useToast();
  const { values, set } = useCompanyValues({
    ...initial,
    document: formatDocument(initial.document),
    phone: formatPhone(initial.phone),
    whatsapp: formatPhone(initial.whatsapp),
    postalCode: formatPostalCode(initial.postalCode),
  });
  const [errors, setErrors] = useState({});
  const [error, setError] = useState(null);
  const [pending, setPending] = useState(false);
  const f = useField({ values, set, errors, readOnly });

  async function submit(e) {
    e.preventDefault();
    setPending(true);
    setError(null);
    try {
      const res = await api("/api/companies?action=update", { body: values });
      setErrors({});
      toast({ message: res.message });
      onSaved();
    } catch (err) {
      setError(err.message);
      setErrors(err.fields ?? {});
    }
    setPending(false);
  }

  return (
    <form onSubmit={submit} noValidate>
      <Stack spacing={2}>
        {readOnly && <Alert severity="info">Somente o proprietário pode alterar os dados da empresa.</Alert>}
        {error && <Alert severity="error">{error}</Alert>}
        <FormSection title="Identificação">
          <CompanyIdentityFields values={values} set={set} errors={errors} readOnly={readOnly} />
        </FormSection>
        <FormSection title="Contato">
          <FieldGrid columns={3}>
            <TextField label="E-mail" type="email" {...f("email")} />
            <TextField label="Telefone" {...f("phone", { slotProps: { htmlInput: { inputMode: "tel" } } })} />
            <TextField label="WhatsApp" {...f("whatsapp", { slotProps: { htmlInput: { inputMode: "tel" } } })} />
          </FieldGrid>
        </FormSection>
        <FormSection
          title="Endereço"
          description="Digite o CEP para preencher o endereço automaticamente."
          footer={!readOnly && <SubmitButton loading={pending}>Salvar alterações</SubmitButton>}
        >
          <FieldGrid columns={3}>
            <TextField label="CEP" {...f("postalCode", { slotProps: { htmlInput: { inputMode: "numeric" } } })} />
            <TextField label="Rua" {...f("street")} />
            <TextField label="Número" {...f("number")} />
            <TextField label="Complemento" {...f("complement")} />
            <TextField label="Bairro" {...f("district")} />
            <TextField label="Cidade" {...f("city")} />
            <TextField select label="UF" {...f("state")}>
              <MenuItem value="">
                <em>—</em>
              </MenuItem>
              {BR_STATES.map((s) => (
                <MenuItem key={s} value={s}>
                  {s}
                </MenuItem>
              ))}
            </TextField>
          </FieldGrid>
        </FormSection>
      </Stack>
    </form>
  );
}

const REMIND_OPTIONS = [
  [0, "No dia"],
  [1, "1 dia antes"],
  [3, "3 dias antes"],
  [7, "7 dias antes"],
  [15, "15 dias antes"],
];

function PreferencesSection({ initial, readOnly, onSaved }) {
  const toast = useToast();
  const [days, setDays] = useState(initial.settings.remindDays);
  const [negative, setNegative] = useState(initial.settings.allowNegativeStock);
  const [pending, setPending] = useState(false);
  async function save() {
    setPending(true);
    try {
      const res = await api("/api/companies?action=settings", { body: { remindDays: days, allowNegativeStock: negative, timezone: initial.timezone } });
      toast({ message: res.message });
      onSaved();
    } catch (e) {
      toast({ message: e.message, severity: "error" });
    }
    setPending(false);
  }
  return (
    <FormSection
      title="Alertas e estoque"
      description="Quando avisar sobre pagamentos, recebimentos e lembretes. Os alertas aparecem no sino de notificações."
      footer={!readOnly && <Button variant="contained" disabled={pending} onClick={save}>Salvar preferências</Button>}
    >
      <Stack spacing={2}>
        <Stack direction="row" sx={{ flexWrap: "wrap", gap: 1.5 }}>
          {REMIND_OPTIONS.map(([d, label]) => {
            const on = days.includes(d);
            return (
              <Chip
                key={d}
                label={label}
                color={on ? "primary" : "default"}
                variant={on ? "filled" : "outlined"}
                disabled={readOnly}
                aria-pressed={on}
                onClick={() => setDays((x) => (on ? x.filter((y) => y !== d) : [...x, d].sort((a, b) => a - b)))}
              />
            );
          })}
        </Stack>
        <FormControlLabel
          control={<Switch checked={negative} disabled={readOnly} onChange={(e) => setNegative(e.target.checked)} />}
          label="Permitir saída de estoque acima do saldo (não recomendado)"
        />
      </Stack>
    </FormSection>
  );
}

function CompanyPage() {
  const { me, refresh } = useSession();
  const { data, error } = useApi("/api/companies?action=get");
  if (!can(me.role, "empresa")) return <NoAccess />;
  if (error) return <Alert severity="error">{error.message}</Alert>;
  if (!data) return <Loading />;
  const readOnly = !can(me.role, "empresa", "write");
  return (
    <Stack spacing={2}>
      <CompanyForm key={data.company.id} initial={data.company} logoUrl={me.company.logoUrl} readOnly={readOnly} onSaved={refresh} />
      <PreferencesSection initial={data.company} readOnly={readOnly} onSaved={refresh} />
      {me.role === "proprietario" && !me.company.settings.demo && <DemoSection />}
    </Stack>
  );
}

const DEMO_COUNT_LABELS = {
  movimentos: "movimentações de estoque",
  lancamentos: "lançamentos financeiros",
  baixas: "pagamentos e recebimentos",
  compras: "pedidos de compra",
  produtos: "produtos",
  fornecedores: "fornecedores",
};

function DemoSection() {
  const { refresh } = useSession();
  const { data, reload } = useApi("/api/companies?action=demo-status");
  const { run, pending } = useAction();
  const toast = useToast();
  const [confirm, setConfirm] = useState(null);
  if (!data) return null;
  const copy = (text) => navigator.clipboard?.writeText(text).then(() => toast({ message: "Copiado." }));
  async function go(kind) {
    await run(`/api/companies?action=${kind}`, {}, { onDone: () => (reload(), refresh()) }).catch(() => {});
    setConfirm(null);
  }
  return (
    <FormSection
      title="Conta de demonstração"
      description="Cria a Casa Maré, um bar e cozinha fictício com cerca de 6 meses de operação: fornecedores, produtos, compras, estoque, contas, DRE e alertas. Fica separada da sua empresa e tem logins próprios para mostrar ao cliente."
      footer={
        <>
          {data.exists && (
            <Button color="error" disabled={pending} onClick={() => setConfirm("demo-remove")}>
              Apagar demonstração
            </Button>
          )}
          <Button variant="contained" disabled={pending} onClick={() => (data.exists ? setConfirm("demo-create") : go("demo-create"))}>
            {pending ? "Gerando, aguarde…" : data.exists ? "Recriar com dados de hoje" : "Criar demonstração"}
          </Button>
        </>
      }
    >
      <Stack spacing={2}>
        {data.exists ? (
          <Stack direction="row" sx={{ flexWrap: "wrap", gap: 1 }}>
            {Object.entries(DEMO_COUNT_LABELS).map(([k, label]) => (
              <Chip key={k} variant="outlined" label={`${Number(data.counts[k]).toLocaleString("pt-BR")} ${label}`} />
            ))}
          </Stack>
        ) : (
          <Alert severity="info">Leva alguns segundos. Você também entra nela como proprietário e alterna pelo menu do perfil.</Alert>
        )}
        <Box sx={{ display: "grid", gap: 1.5, gridTemplateColumns: { xs: "minmax(0, 1fr)", md: "repeat(2, minmax(0, 1fr))" } }}>
          {data.logins.map((l) => (
            <Stack key={l.email} direction="row" spacing={1.5} sx={{ alignItems: "center", p: 1.5, borderRadius: 4, bgcolor: "action.hover" }}>
              <Avatar sx={{ width: 36, height: 36, fontSize: 14, bgcolor: "secondary.main" }}>{initials(l.name)}</Avatar>
              <Box sx={{ minWidth: 0, flex: 1 }}>
                <Typography noWrap sx={{ fontWeight: 600 }}>
                  {l.name} · {ROLE_LABELS[l.role]}
                </Typography>
                <Typography noWrap variant="body2" color="text.secondary">
                  {l.email}
                </Typography>
              </Box>
              <IconButton aria-label={`Copiar ${l.email}`} onClick={() => copy(l.email)}>
                <ContentCopyRounded fontSize="small" />
              </IconButton>
            </Stack>
          ))}
        </Box>
        <Typography variant="body2" color="text.secondary">
          Senha de todos os logins: <b>{data.password}</b>
        </Typography>
      </Stack>
      <ConfirmDialog
        open={Boolean(confirm)}
        title={confirm === "demo-remove" ? "Apagar a demonstração?" : "Recriar a demonstração?"}
        description={
          confirm === "demo-remove"
            ? "A Casa Maré e os logins de demonstração serão apagados. Sua empresa não é afetada."
            : "Os dados atuais da Casa Maré serão apagados e gerados de novo, terminando hoje. Sua empresa não é afetada."
        }
        confirmLabel={confirm === "demo-remove" ? "Apagar" : "Recriar"}
        color={confirm === "demo-remove" ? "error" : "primary"}
        loading={pending}
        onConfirm={() => go(confirm)}
        onClose={() => setConfirm(null)}
      />
    </FormSection>
  );
}

/* ================================================================== */
/* Equipe                                                              */
/* ================================================================== */

function InviteDialog({ onClose, preset, onCreated }) {
  const [role, setRole] = useState(preset?.role ?? "gerente");
  const [email, setEmail] = useState(preset?.email ?? "");
  const [result, setResult] = useState(null);
  const [error, setError] = useState(null);
  const [fields, setFields] = useState({});
  const [pending, setPending] = useState(false);
  const [copied, setCopied] = useState(false);

  const fillDemo = () => {
    setEmail(`${demoPick(["ana", "joao", "carla", "pedro", "lucas", "bia"])}.${demoInt(10, 99)}@demo.casamare.com.br`);
    setRole(demoPick(["gerente", "financeiro", "estoque"]));
    setFields({});
  };
  async function submit(e) {
    e.preventDefault();
    setPending(true);
    setError(null);
    try {
      const res = await api("/api/members?action=invite", { body: { email, role } });
      setResult(res);
      onCreated();
    } catch (err) {
      setError(err.message);
      setFields(err.fields ?? {});
    }
    setPending(false);
  }

  return (
    <Dialog open onClose={onClose} fullWidth maxWidth="sm">
      {result ? (
        <>
          <DialogTitle>Convite criado</DialogTitle>
          <DialogContent>
            <Stack spacing={2}>
              <Alert severity={result.message.startsWith("Convite enviado") ? "success" : "info"}>{result.message}</Alert>
              <TextField
                label="Link do convite (vale 7 dias)"
                value={result.link}
                slotProps={{
                  htmlInput: { readOnly: true },
                  input: {
                    endAdornment: (
                      <InputAdornment position="end">
                        <IconButton
                          aria-label="Copiar link"
                          onClick={async () => {
                            await navigator.clipboard.writeText(result.link);
                            setCopied(true);
                          }}
                        >
                          <ContentCopyRounded />
                        </IconButton>
                      </InputAdornment>
                    ),
                  },
                }}
                helperText={copied ? "Link copiado." : "Este link só aparece agora. Para gerar outro, use Reenviar."}
              />
            </Stack>
          </DialogContent>
          <DialogActions sx={{ px: 3, pb: 2 }}>
            <Button variant="contained" onClick={onClose}>
              Concluir
            </Button>
          </DialogActions>
        </>
      ) : (
        <form onSubmit={submit} noValidate>
          <DialogTitle>Convidar para a equipe</DialogTitle>
          <DialogContent>
            <Stack spacing={2} sx={{ pt: 1 }}>
              <DemoFill onFill={fillDemo} sx={{ mt: -1 }} />
              {error && <Alert severity="error">{error}</Alert>}
              <TextField
                label="E-mail da pessoa"
                type="email"
                required
                autoFocus
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                error={Boolean(fields.email)}
                helperText={fields.email}
              />
              <Box>
                <Typography variant="subtitle2" sx={{ mb: 1 }}>
                  Função
                </Typography>
                <RadioGroup value={role} onChange={(e) => setRole(e.target.value)} sx={{ gap: 1 }}>
                  {ROLES.map((r) => (
                    <Box
                      key={r}
                      component="label"
                      sx={{
                        display: "flex",
                        alignItems: "flex-start",
                        gap: 1,
                        p: 1.5,
                        borderRadius: 3,
                        border: 1,
                        borderColor: role === r ? "primary.main" : "divider",
                        bgcolor: role === r ? "action.selected" : "transparent",
                        cursor: "pointer",
                      }}
                    >
                      <Radio value={r} sx={{ p: 0.5 }} />
                      <Box>
                        <Typography sx={{ fontWeight: 600 }}>{ROLE_LABELS[r]}</Typography>
                        <Typography variant="body2" color="text.secondary">
                          {ROLE_DESCRIPTIONS[r]}
                        </Typography>
                      </Box>
                    </Box>
                  ))}
                </RadioGroup>
              </Box>
            </Stack>
          </DialogContent>
          <DialogActions sx={{ px: 3, pb: 2 }}>
            <Button onClick={onClose}>Cancelar</Button>
            <SubmitButton loading={pending} loadingLabel="Enviando…">
              Enviar convite
            </SubmitButton>
          </DialogActions>
        </form>
      )}
    </Dialog>
  );
}

/** Admin troca o e-mail de login (o próprio ou o de alguém da equipe), confirmando com a própria senha. */
function ChangeEmailDialog({ member, onClose, onChanged }) {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [pending, setPending] = useState(false);
  const [errors, setErrors] = useState({});
  const [error, setError] = useState(null);
  const toast = useToast();
  const { refresh } = useSession();
  async function submit(e) {
    e.preventDefault();
    setPending(true);
    setError(null);
    setErrors({});
    try {
      const res = await api("/api/members?action=change-email", { body: { id: member.id, email, password } });
      toast({ message: res.message });
      onChanged();
      if (member.isMe) refresh();
      onClose();
    } catch (err) {
      setErrors(err.fields ?? {});
      if (!err.fields) setError(err.message);
    }
    setPending(false);
  }
  return (
    <Dialog open onClose={pending ? undefined : onClose} fullWidth maxWidth="xs" component="form" onSubmit={submit}>
      <DialogTitle>Trocar e-mail de login</DialogTitle>
      <DialogContent>
        <Stack spacing={2} sx={{ pt: 1 }}>
          <Typography color="text.secondary">
            {member.isMe ? "Seu e-mail atual" : `E-mail atual de ${member.name}`}: <b>{member.email}</b>
          </Typography>
          <TextField label="Novo e-mail" type="email" required autoFocus value={email} onChange={(e) => setEmail(e.target.value)} error={Boolean(errors.email)} helperText={errors.email} autoComplete="off" />
          <TextField label="Sua senha" type="password" required value={password} onChange={(e) => setPassword(e.target.value)} error={Boolean(errors.password)} helperText={errors.password ?? "Para confirmar que é você."} autoComplete="current-password" />
          <Typography variant="body2" color="text.secondary">
            O próximo login já usa o novo e-mail. A senha continua a mesma{member.isMe ? "" : " e a pessoa recebe um aviso no e-mail antigo"}.
          </Typography>
          {error && <Alert severity="error">{error}</Alert>}
        </Stack>
      </DialogContent>
      <DialogActions sx={{ px: 3, pb: 2 }}>
        <Button onClick={onClose} disabled={pending}>
          Cancelar
        </Button>
        <Button type="submit" variant="contained" disabled={pending}>
          {pending ? "Trocando…" : "Trocar e-mail"}
        </Button>
      </DialogActions>
    </Dialog>
  );
}

function MemberActions({ member, onChanged, canEmail }) {
  const [anchor, setAnchor] = useState(null);
  const [confirm, setConfirm] = useState(null);
  const [emailOpen, setEmailOpen] = useState(false);
  const toast = useToast();
  async function run(action, body) {
    try {
      const res = await api(`/api/members?action=${action}`, { body: { id: member.id, ...body } });
      toast({ message: res.message });
      onChanged();
    } catch (err) {
      toast({ message: err.message, severity: "error" });
    }
  }
  const pick = (fn) => () => {
    setAnchor(null);
    fn();
  };
  const CONFIRM = {
    block: { title: `Bloquear ${member.name}?`, text: "A pessoa sai na hora de todos os aparelhos e não consegue mais entrar até ser desbloqueada.", label: "Bloquear", color: "warning" },
    remove: { title: `Remover ${member.name} da empresa?`, text: "Perde o acesso a esta empresa. O histórico de ações continua registrado.", label: "Remover", color: "error" },
    "delete-account": { title: `Excluir a conta de ${member.name}?`, text: "A conta é apagada e a pessoa não consegue mais entrar. Os registros que ela fez continuam, sem o nome dela. Não dá para desfazer.", label: "Excluir conta", color: "error" },
  };
  const c = confirm ? CONFIRM[confirm] : null;
  return (
    <>
      <IconButton aria-label={`Ações para ${member.name}`} onClick={(e) => setAnchor(e.currentTarget)}>
        <MoreVertRounded />
      </IconButton>
      <Menu anchorEl={anchor} open={Boolean(anchor)} onClose={() => setAnchor(null)}>
        {canEmail && <MenuItem onClick={pick(() => setEmailOpen(true))}>Trocar e-mail de login</MenuItem>}
        {!member.isMe && (member.blocked ? (
          <MenuItem onClick={pick(() => run("unblock"))}>Desbloquear conta</MenuItem>
        ) : (
          <MenuItem onClick={pick(() => setConfirm("block"))}>Bloquear conta</MenuItem>
        ))}
        {!member.isMe && !member.blocked && (
          <MenuItem onClick={pick(() => run("update", { status: member.status === "active" ? "disabled" : "active" }))}>
            {member.status === "active" ? "Pausar acesso a esta empresa" : "Reativar acesso"}
          </MenuItem>
        )}
        {!member.isMe && <MenuItem onClick={pick(() => setConfirm("remove"))}>Remover da empresa</MenuItem>}
        {!member.isMe && (
          <MenuItem sx={{ color: "error.main" }} onClick={pick(() => setConfirm("delete-account"))}>
            Excluir conta
          </MenuItem>
        )}
      </Menu>
      {emailOpen && <ChangeEmailDialog member={member} onClose={() => setEmailOpen(false)} onChanged={onChanged} />}
      <Dialog open={Boolean(c)} onClose={() => setConfirm(null)}>
        <DialogTitle>{c?.title}</DialogTitle>
        <DialogContent>
          <Typography>{c?.text}</Typography>
        </DialogContent>
        <DialogActions sx={{ px: 3, pb: 2 }}>
          <Button onClick={() => setConfirm(null)}>Cancelar</Button>
          <Button
            color={c?.color}
            variant="contained"
            onClick={() => {
              const a = confirm;
              setConfirm(null);
              run(a);
            }}
          >
            {c?.label}
          </Button>
        </DialogActions>
      </Dialog>
    </>
  );
}

export function MembersPage() {
  const { me } = useSession();
  const [params, setParams] = useSearchParams();
  const allowed = can(me.role, "usuarios", "write");
  const { data, error, reload } = useApi(allowed ? "/api/members?action=list" : "/api/auth?action=status");
  const [dialog, setDialog] = useState(params.get("convidar") === "1" ? { key: 0 } : null);
  const toast = useToast();

  if (!allowed) return <NoAccess />;
  if (error) return <Alert severity="error">{error.message}</Alert>;
  if (!data?.members) return <Loading />;

  async function changeRole(member, role) {
    try {
      await api("/api/members?action=update", { body: { id: member.id, role } });
      toast({ message: "Função atualizada." });
      reload();
    } catch (err) {
      toast({ message: err.message, severity: "error" });
    }
  }

  async function revoke(id) {
    try {
      const res = await api("/api/members?action=revoke", { body: { id } });
      toast({ message: res.message });
      reload();
    } catch (err) {
      toast({ message: err.message, severity: "error" });
    }
  }

  return (
    <Stack spacing={3}>
      <Stack direction={{ xs: "column", sm: "row" }} spacing={2} sx={{ justifyContent: "space-between", alignItems: { sm: "center" } }}>
        <Box>
          <Typography variant="h2">Equipe</Typography>
          <Typography color="text.secondary" variant="body2">
            Cada pessoa vê só o que a função permite. As permissões também são conferidas no servidor.
          </Typography>
        </Box>
        <Button variant="contained" startIcon={<PersonAddRounded />} onClick={() => setDialog({ key: Date.now() })}>
          Convidar
        </Button>
      </Stack>

      <Card>
        {data.members.map((m, i) => (
          <Fragment key={m.id}>
            {i > 0 && <Divider />}
            <Stack direction={{ xs: "column", sm: "row" }} spacing={2} sx={{ p: 2, alignItems: { sm: "center" }, opacity: m.status === "active" && !m.blocked ? 1 : 0.6 }}>
              <Stack direction="row" spacing={1.5} sx={{ alignItems: "center", flex: 1, minWidth: 0 }}>
                <Avatar src={m.image ?? undefined} sx={{ bgcolor: "secondary.main" }}>
                  {initials(m.name)}
                </Avatar>
                <Box sx={{ minWidth: 0 }}>
                  <Stack direction="row" spacing={1} sx={{ alignItems: "center" }}>
                    <Typography noWrap sx={{ fontWeight: 600 }}>
                      {m.name}
                    </Typography>
                    {m.isMe && <Chip size="small" label="Você" />}
                    {m.blocked ? <Chip size="small" color="error" label="Bloqueado" /> : m.status === "disabled" && <Chip size="small" color="warning" label="Pausado" />}
                  </Stack>
                  <Typography noWrap variant="body2" color="text.secondary">
                    {m.email}
                    {m.lastSeenAt ? ` · último acesso ${formatDate(m.lastSeenAt)}` : " · nunca entrou"}
                  </Typography>
                </Box>
              </Stack>
              <Stack direction="row" spacing={1} sx={{ alignItems: "center" }}>
                <TextField
                  select
                  size="small"
                  value={m.role}
                  disabled={m.isMe}
                  sx={{ width: { xs: "100%", sm: 180 } }}
                  slotProps={{ htmlInput: { "aria-label": `Função de ${m.name}` } }}
                  onChange={(e) => changeRole(m, e.target.value)}
                >
                  {ROLES.map((r) => (
                    <MenuItem key={r} value={r}>
                      {ROLE_LABELS[r]}
                    </MenuItem>
                  ))}
                </TextField>
                {!m.isMe || me.role === "proprietario" ? <MemberActions member={m} onChanged={reload} canEmail={me.role === "proprietario"} /> : <Box sx={{ width: 40 }} />}
              </Stack>
            </Stack>
          </Fragment>
        ))}
      </Card>

      <Box>
        <Typography variant="h3" sx={{ mb: 1.5 }}>
          Convites pendentes
        </Typography>
        <Card>
          {data.invites.length === 0 ? (
            <Typography color="text.secondary" sx={{ p: 3 }}>
              Nenhum convite pendente.
            </Typography>
          ) : (
            data.invites.map((inv, i) => (
              <Fragment key={inv.id}>
                {i > 0 && <Divider />}
                <Stack direction={{ xs: "column", sm: "row" }} spacing={1.5} sx={{ p: 2, alignItems: { sm: "center" } }}>
                  <Box sx={{ flex: 1, minWidth: 0 }}>
                    <Typography noWrap sx={{ fontWeight: 600 }}>
                      {inv.email}
                    </Typography>
                    <Typography variant="body2" color={inv.expired ? "error" : "text.secondary"}>
                      {ROLE_LABELS[inv.role]} · {inv.expired ? "expirou em" : "vale até"} {formatDate(inv.expires_at)}
                    </Typography>
                  </Box>
                  <Stack direction="row" spacing={1.5}>
                    <Button size="small" variant="outlined" onClick={() => setDialog({ key: Date.now(), preset: { email: inv.email, role: inv.role } })}>
                      Reenviar
                    </Button>
                    <Button size="small" color="inherit" onClick={() => revoke(inv.id)}>
                      Cancelar
                    </Button>
                  </Stack>
                </Stack>
              </Fragment>
            ))
          )}
        </Card>
      </Box>

      {dialog && (
        <InviteDialog
          key={dialog.key}
          preset={dialog.preset}
          onCreated={reload}
          onClose={() => {
            setDialog(null);
            if (params.get("convidar")) setParams({}, { replace: true });
          }}
        />
      )}
    </Stack>
  );
}

/* ================================================================== */
/* Categorias                                                          */
/* ================================================================== */

const KIND_HELP = {
  despesa: "Cada categoria de despesa aponta para uma linha da DRE. Compras de mercadoria não entram aqui: viram estoque e chegam à DRE pelo CMV.",
  receita: "Categorias de receita usadas nos lançamentos e no faturamento diário.",
  fornecedor: "Agrupam fornecedores para filtros e relatórios de compras.",
  produto: "Agrupam produtos, insumos e materiais no cadastro e no estoque.",
};

function CategoryDialog({ kind, editing, all, onClose, onSaved }) {
  const toast = useToast();
  const [name, setName] = useState(editing?.name ?? "");
  const [parentId, setParentId] = useState(editing?.parentId ?? "");
  const [dreLine, setDreLine] = useState(editing?.dreLine ?? "");
  const [fields, setFields] = useState({});
  const [error, setError] = useState(null);
  const [pending, setPending] = useState(false);
  const lines = dreLinesFor(kind);
  const hasChildren = editing ? all.some((c) => c.parentId === editing.id) : false;

  const fillDemo = () => {
    setName(demoPick(kind === "receita" ? ["Eventos privados", "Vale-presente", "Cursos e oficinas"] : kind === "despesa" ? ["Dedetização", "Música ao vivo", "Uniformes"] : kind === "produto" ? ["Frutos do mar", "Cafés especiais", "Descartáveis"] : ["Peixaria", "Cafeteria", "Gráfica"]) + ` ${demoInt(2, 99)}`);
    if (lines.length) setDreLine(demoPick(lines.filter((l) => l.id !== "cmv")).id);
    setFields({});
  };
  async function submit(e) {
    e.preventDefault();
    setPending(true);
    setError(null);
    try {
      const res = await api("/api/catalog?action=category-save", { body: { id: editing?.id, kind, name, parentId, dreLine } });
      toast({ message: res.message });
      onSaved();
      onClose();
    } catch (err) {
      setError(err.message);
      setFields(err.fields ?? {});
      setPending(false);
    }
  }

  return (
    <Dialog open onClose={onClose} fullWidth maxWidth="xs">
      <form onSubmit={submit} noValidate>
        <DialogTitle>{editing ? "Editar categoria" : `Nova categoria de ${CATEGORY_KIND_LABELS[kind].toLowerCase()}`}</DialogTitle>
        <DialogContent>
          <Stack spacing={2} sx={{ pt: 1 }}>
            {!editing && <DemoFill onFill={fillDemo} sx={{ mt: -1 }} />}
            {error && <Alert severity="error">{error}</Alert>}
            <TextField label="Nome" required autoFocus value={name} onChange={(e) => setName(e.target.value)} error={Boolean(fields.name)} helperText={fields.name} />
            {!hasChildren && (
              <TextField
                select
                label="Subcategoria de"
                value={parentId}
                onChange={(e) => setParentId(e.target.value)}
                error={Boolean(fields.parentId)}
                helperText={fields.parentId ?? "Opcional"}
              >
                <MenuItem value="">
                  <em>Nenhuma (categoria principal)</em>
                </MenuItem>
                {all
                  .filter((c) => c.kind === kind && !c.parentId && c.id !== editing?.id)
                  .map((c) => (
                    <MenuItem key={c.id} value={c.id}>
                      {c.name}
                    </MenuItem>
                  ))}
              </TextField>
            )}
            {lines.length > 0 && (
              <TextField
                select
                label="Linha da DRE"
                value={dreLine}
                onChange={(e) => setDreLine(e.target.value)}
                required={!parentId}
                error={Boolean(fields.dreLine)}
                helperText={fields.dreLine ?? (parentId ? "Se vazio, usa a linha da categoria principal" : undefined)}
              >
                {parentId && (
                  <MenuItem value="">
                    <em>Igual à principal</em>
                  </MenuItem>
                )}
                {lines.map((l) => (
                  <MenuItem key={l.id} value={l.id}>
                    {l.label}
                  </MenuItem>
                ))}
              </TextField>
            )}
          </Stack>
        </DialogContent>
        <DialogActions sx={{ px: 3, pb: 2 }}>
          <Button onClick={onClose}>Cancelar</Button>
          <SubmitButton loading={pending}>Salvar</SubmitButton>
        </DialogActions>
      </form>
    </Dialog>
  );
}

function CategoryRow({ row, child, canEdit, onEdit, onChanged }) {
  const toast = useToast();
  const [pending, setPending] = useState(false);
  async function toggle(isActive) {
    setPending(true);
    try {
      const res = await api("/api/catalog?action=category-set-active", { body: { id: row.id, isActive } });
      toast({ message: res.message });
      onChanged();
    } catch (err) {
      toast({ message: err.message, severity: "error" });
    }
    setPending(false);
  }
  return (
    <Stack direction="row" spacing={1.5} sx={{ alignItems: "center", px: 2, py: 1.25, pl: child ? 5 : 2, opacity: row.isActive ? 1 : 0.55 }}>
      {child && <SubdirectoryArrowRightRounded fontSize="small" sx={{ color: "text.disabled" }} />}
      <Box sx={{ flex: 1, minWidth: 0 }}>
        <Typography sx={{ fontWeight: child ? 400 : 600 }}>{row.name}</Typography>
        {row.dreLine && (
          <Typography variant="caption" color="text.secondary">
            DRE: {DRE_LINE_LABEL[row.dreLine] ?? row.dreLine}
          </Typography>
        )}
      </Box>
      {!row.isActive && <Chip size="small" label="Inativa" />}
      {canEdit && (
        <>
          <IconButton aria-label={`Editar ${row.name}`} onClick={onEdit} size="small">
            <EditRounded fontSize="small" />
          </IconButton>
          <Switch
            size="small"
            checked={row.isActive}
            disabled={pending}
            slotProps={{ input: { "aria-label": row.isActive ? `Desativar ${row.name}` : `Ativar ${row.name}` } }}
            onChange={(e) => toggle(e.target.checked)}
          />
        </>
      )}
    </Stack>
  );
}

export function CategoriesPage() {
  const { me } = useSession();
  const [params, setParams] = useSearchParams();
  const allowed = can(me.role, "categorias");
  const canEdit = can(me.role, "categorias", "write");
  const { data, error, reload } = useApi(allowed ? "/api/catalog?action=categories" : "/api/auth?action=status");
  const [kind, setKind] = useState("despesa");
  const [showInactive, setShowInactive] = useState(false);
  const [dialog, setDialog] = useState(params.get("nova") === "1" && canEdit ? { editing: null, key: 0 } : null);

  if (!allowed) return <NoAccess />;
  if (error) return <Alert severity="error">{error.message}</Alert>;
  if (!data?.categories) return <Loading />;

  const rows = data.categories;
  const visible = rows.filter((r) => r.kind === kind && (showInactive || r.isActive));
  const tops = visible.filter((r) => !r.parentId);

  return (
    <Stack spacing={2}>
      <Tabs value={kind} onChange={(_, v) => setKind(v)} variant="scrollable" allowScrollButtonsMobile>
        {CATEGORY_KINDS.map((k) => (
          <Tab key={k} value={k} label={`${CATEGORY_KIND_LABELS[k]} (${rows.filter((r) => r.kind === k && r.isActive).length})`} />
        ))}
      </Tabs>
      <Stack direction={{ xs: "column", sm: "row" }} spacing={2} sx={{ justifyContent: "space-between", alignItems: { sm: "center" } }}>
        <Typography variant="body2" color="text.secondary" sx={{ flex: 1 }}>
          {KIND_HELP[kind]}
        </Typography>
        <Stack direction="row" spacing={1.5} sx={{ alignItems: "center", flexShrink: 0 }}>
          <FormControlLabel control={<Switch checked={showInactive} onChange={(e) => setShowInactive(e.target.checked)} />} label="Mostrar inativas" />
          {canEdit && (
            <Button variant="contained" startIcon={<AddRounded />} onClick={() => setDialog({ editing: null, key: Date.now() })}>
              Nova
            </Button>
          )}
        </Stack>
      </Stack>
      {!canEdit && <Alert severity="info">Sua função permite consultar as categorias, mas não alterá-las.</Alert>}
      <Card>
        {tops.length === 0 ? (
          <EmptyState title="Nenhuma categoria" description="Crie a primeira categoria deste tipo." />
        ) : (
          tops.map((top, i) => (
            <Fragment key={top.id}>
              {i > 0 && <Divider />}
              <CategoryRow row={top} canEdit={canEdit} onChanged={reload} onEdit={() => setDialog({ editing: top, key: Date.now() })} />
              {visible
                .filter((c) => c.parentId === top.id)
                .map((c) => (
                  <CategoryRow key={c.id} row={c} child canEdit={canEdit} onChanged={reload} onEdit={() => setDialog({ editing: c, key: Date.now() })} />
                ))}
            </Fragment>
          ))
        )}
      </Card>
      {dialog && (
        <CategoryDialog
          key={dialog.key}
          kind={kind}
          editing={dialog.editing}
          all={rows}
          onSaved={reload}
          onClose={() => {
            setDialog(null);
            if (params.get("nova")) setParams({}, { replace: true });
          }}
        />
      )}
    </Stack>
  );
}

/* ================================================================== */
/* Aparência: logo e cores da marca                                    */
/* ================================================================== */

const PRIMARY_PRESETS = [
  ["Azul Mokka", "#223883"],
  ["Grafite", "#2b2f36"],
  ["Verde", "#1f6b4f"],
  ["Petróleo", "#0f5c6e"],
  ["Vinho", "#7a1f3d"],
  ["Terracota", "#b4532a"],
  ["Roxo", "#5b3cc4"],
  ["Mostarda", "#a8740a"],
];
const BACKGROUND_PRESETS = [
  ["Azul claro", "#eef1f8"],
  ["Cinza", "#f1f2f4"],
  ["Areia", "#f5f1ea"],
  ["Verde claro", "#eef4f0"],
  ["Rosa claro", "#f8eff1"],
  ["Branco", "#fafafa"],
];
const DARK_PRESETS = [
  ["Creme Mokka", "#e9e1d0"],
  ["Azul claro", "#a9b8ee"],
  ["Verde claro", "#9fd8bd"],
  ["Rosa claro", "#f1b6c6"],
  ["Laranja claro", "#f5c29f"],
  ["Branco", "#f4f4f4"],
];

/** Escolha de cor: amostra que abre o seletor, código #RRGGBB e sugestões prontas. */
function ColorField({ label, description, value, onChange, presets, autoValue, disabled }) {
  const swatch = useRef(null);
  const [open, setOpen] = useState(false);
  const [text, setText] = useState(value || "");
  const shown = value || autoValue;
  const set = (v) => {
    setText(v);
    onChange(v);
  };
  return (
    <Box>
      <Typography variant="subtitle2">{label}</Typography>
      {description && (
        <Typography variant="body2" color="text.secondary" sx={{ mt: 0.25 }}>
          {description}
        </Typography>
      )}
      <Stack direction="row" spacing={1.5} sx={{ mt: 1.5, alignItems: "center", flexWrap: "wrap", rowGap: 1.5 }}>
        <ButtonBase
          ref={swatch}
          aria-label={`Escolher ${label.toLowerCase()}`}
          disabled={disabled}
          onClick={() => setOpen(true)}
          sx={{ width: 52, height: 52, borderRadius: "10.5px", bgcolor: shown, border: 1, borderColor: "divider", flexShrink: 0 }}
        />
        <Popover
          open={open}
          anchorEl={swatch.current}
          onClose={() => setOpen(false)}
          anchorOrigin={{ vertical: "bottom", horizontal: "left" }}
          transformOrigin={{ vertical: "top", horizontal: "left" }}
          slotProps={{ paper: { sx: { mt: 1 } } }}
        >
          <HexColorPicker value={shown} onChange={set} />
        </Popover>
        <TextField
          label="HEX"
          value={text}
          disabled={disabled}
          placeholder={autoValue ? `${autoValue} (automática)` : "#RRGGBB"}
          onChange={(e) => {
            const v = `#${e.target.value.replace(/[^0-9a-f]/gi, "").slice(0, 6)}`.toLowerCase();
            setText(v === "#" ? "" : v);
            if (isHex(v)) onChange(v);
            else if (v === "#" && autoValue) onChange("");
          }}
          error={text.length > 0 && !isHex(text)}
          sx={{ width: 190 }}
          slotProps={{ htmlInput: { maxLength: 7, spellCheck: false, style: { fontFeatureSettings: '"tnum" 1' } }, inputLabel: autoValue ? { shrink: true } : undefined }}
        />
        {autoValue && value && (
          <Button size="small" disabled={disabled} onClick={() => set("")}>
            Usar automática
          </Button>
        )}
      </Stack>
      <Stack direction="row" sx={{ mt: 1.5, flexWrap: "wrap", gap: 1.5 }}>
        {presets.map(([name, hex]) => {
          const active = (shown || "").toLowerCase() === hex;
          return (
            <ButtonBase
              key={hex}
              disabled={disabled}
              aria-label={name}
              title={name}
              onClick={() => set(hex)}
              sx={{
                width: 36,
                height: 36,
                borderRadius: "50%",
                bgcolor: hex,
                border: 1,
                borderColor: "divider",
                outline: active ? "2px solid" : "none",
                outlineColor: "text.primary",
                outlineOffset: 2,
                color: contrastOn(hex),
              }}
            >
              {active && <CheckRounded sx={{ fontSize: 18 }} />}
            </ButtonBase>
          );
        })}
      </Stack>
    </Box>
  );
}

/** Largura e altura da imagem escolhida (SVG pelo viewBox; demais pelo navegador). */
async function imageDimensions(file, svg) {
  if (svg) {
    const tag = (await file.text()).match(/<svg\b[^>]*>/i)?.[0] ?? "";
    const vb = tag.match(/viewBox\s*=\s*["']\s*[-\d.]+[\s,]+[-\d.]+[\s,]+([\d.]+)[\s,]+([\d.]+)/i);
    if (vb) return { width: Number(vb[1]), height: Number(vb[2]) };
    const w = tag.match(/\bwidth\s*=\s*["']([\d.]+)/i);
    const h = tag.match(/\bheight\s*=\s*["']([\d.]+)/i);
    return w && h ? { width: Number(w[1]), height: Number(h[1]) } : null;
  }
  try {
    const bitmap = await createImageBitmap(file);
    const size = { width: bitmap.width, height: bitmap.height };
    bitmap.close?.();
    return size;
  } catch {
    return null;
  }
}

/** Logo da empresa: sempre quadrado (SVG, PNG, JPG ou WEBP). */
function LogoUpload({ src, background, disabled, onDone }) {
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
    <Stack direction={{ xs: "column", sm: "row" }} spacing={2.5} sx={{ alignItems: { sm: "center" } }}>
      <Box sx={{ width: { xs: "100%", sm: 180 }, height: 140, borderRadius: "12.8px", bgcolor: background, border: 1, borderColor: "divider", display: "grid", placeItems: "center", flexShrink: 0 }}>
        <BrandSquare src={src} alt="Logo da empresa" size={96} />
      </Box>
      <Stack spacing={1}>
        <Stack direction="row" spacing={1.5}>
          <Button variant="outlined" startIcon={<FileUploadOutlined />} disabled={disabled || pending} onClick={() => input.current?.click()}>
            {src ? "Trocar logo" : "Enviar logo"}
          </Button>
          {src && (
            <Button color="inherit" disabled={disabled || pending} onClick={() => run(() => api("/api/companies?action=remove-logo", { body: {} }))}>
              Remover
            </Button>
          )}
        </Stack>
        <Typography variant="body2" color="text.secondary">
          {src ? "Logo da empresa." : "Sem logo enviado, o sistema mostra o ícone Mokka."}
        </Typography>
        <Typography variant="caption" color="text.secondary" sx={{ display: "block" }}>
          Só aceita imagem quadrada (mesma largura e altura). Recomendado: 512 × 512 px, SVG ou PNG, até 1 MB. Aparece com cantos arredondados, no mesmo formato no celular, tablet e computador.
        </Typography>
      </Stack>
      <input
        ref={input}
        type="file"
        accept="image/svg+xml,image/png,image/jpeg,image/webp"
        hidden
        onChange={(e) => {
          const file = e.target.files?.[0];
          e.target.value = "";
          if (!file) return;
          run(async () => {
            const svg = file.type === "image/svg+xml" || /\.svg$/i.test(file.name);
            const size = await imageDimensions(file, svg);
            if (!size || Math.abs(size.width - size.height) > Math.max(1, size.width * 0.01)) {
              throw new Error(size ? `O logo precisa ser quadrado. Esta imagem tem ${Math.round(size.width)} × ${Math.round(size.height)} px; use, por exemplo, 512 × 512 px.` : "Não consegui ler o tamanho da imagem. Use um SVG ou PNG quadrado.");
            }
            const blob = svg ? file : await shrink(file, 900).catch(() => file);
            const form = new FormData();
            form.set("file", new File([blob], svg ? "logo.svg" : "logo.webp", { type: svg ? "image/svg+xml" : blob.type || file.type }));
            return api("/api/companies?action=logo", { form });
          });
        }}
      />
    </Stack>
  );
}

/** Miniatura do sistema com as cores escolhidas, antes de salvar. */
function BrandPreview({ primary, background, logoUrl }) {
  const on = contrastOn(primary);
  return (
    <Box sx={{ borderRadius: "12.8px", bgcolor: background, border: 1, borderColor: "divider", p: { xs: 2, sm: 2.5 }, color: "#111a1c" }}>
      <Stack direction="row" spacing={1.5} sx={{ alignItems: "center", justifyContent: "space-between" }}>
        <BrandSquare src={logoUrl} alt="" size={40} />
        <Box sx={{ width: 36, height: 36, borderRadius: "50%", bgcolor: primary, color: on, display: "grid", placeItems: "center", fontSize: 22, lineHeight: 1 }}>+</Box>
      </Stack>
      <Stack direction="row" sx={{ mt: 2.5, gap: 1.5, flexWrap: "wrap" }}>
        {["Este mês", "Mês passado", "Ano"].map((t, i) => (
          <Box key={t} sx={{ px: 2, py: 0.75, borderRadius: "9.8px", fontSize: 14, whiteSpace: "nowrap", bgcolor: i === 0 ? primary : "#ffffff", color: i === 0 ? on : "#111a1c", border: 1, borderColor: i === 0 ? primary : "rgba(17,26,28,.12)" }}>
            {t}
          </Box>
        ))}
      </Stack>
      <Box sx={{ mt: 2, bgcolor: "#ffffff", borderRadius: "10.5px", p: 2 }}>
        <Typography sx={{ fontSize: 13.5, color: "#5f6b73" }}>Receita bruta</Typography>
        <Typography sx={{ fontSize: 22, fontWeight: 600, whiteSpace: "nowrap" }}>R$ 78.135,77</Typography>
        <Stack direction="row" sx={{ mt: 1.5, gap: 1.5, flexWrap: "wrap" }}>
          <Box sx={{ px: 2, py: 0.75, borderRadius: "9px", fontSize: 14, bgcolor: primary, color: on }}>Salvar</Box>
          <Box sx={{ px: 2, py: 0.75, borderRadius: "9px", fontSize: 14, color: luminanceText(primary), border: 1, borderColor: "rgba(17,26,28,.12)" }}>Ver detalhes</Box>
        </Stack>
      </Box>
    </Box>
  );
}
/** Cor principal como texto sobre branco; se for clara demais, escurece para continuar legível. */
const luminanceText = (hex) => (contrastOn(hex) === "#ffffff" ? hex : mix(hex, "#000000", 0.45));

function SystemAppearance() {
  const { me, refresh } = useSession();
  const setBrand = useSetBrand();
  const toast = useToast();
  const saved = me.company.settings?.brand ?? {};
  const [primary, setPrimary] = useState(saved.primary || BRAND_DEFAULTS.primary);
  const [background, setBackground] = useState(saved.background || BRAND_DEFAULTS.background);
  const [darkPrimary, setDarkPrimary] = useState(saved.darkPrimary || "");
  const [pending, setPending] = useState(false);
  const [resetKey, setResetKey] = useState(0);
  if (!can(me.role, "empresa", "write")) return <NoAccess />;
  const autoDark = primary === BRAND_DEFAULTS.primary ? BRAND_DEFAULTS.darkPrimary : mix(primary, "#ffffff", 0.55);

  async function save(body) {
    setPending(true);
    try {
      const res = await api("/api/companies?action=brand", { body });
      setBrand(res.brand);
      toast({ message: res.message });
      await refresh();
      return res;
    } catch (error) {
      toast({ message: error.message, severity: "error" });
    } finally {
      setPending(false);
    }
  }

  return (
    <Stack spacing={2}>
      <FormSection title="Logo" description="Aparece no canto superior esquerdo do sistema, para toda a equipe.">
        <LogoUpload src={me.company.logoUrl} background={background} onDone={refresh} />
      </FormSection>
      <FormSection
        title="Cores"
        description="Valem para todo o sistema e para toda a equipe desta empresa."
        footer={
          <>
            <Button
              color="inherit"
              disabled={pending}
              onClick={async () => {
                const res = await save({});
                if (!res) return;
                setPrimary(BRAND_DEFAULTS.primary);
                setBackground(BRAND_DEFAULTS.background);
                setDarkPrimary("");
                setResetKey((k) => k + 1);
              }}
            >
              Restaurar cores do Mokka
            </Button>
            <Button variant="contained" disabled={pending} onClick={() => save({ primary, background, darkPrimary: darkPrimary || null })}>
              Salvar cores
            </Button>
          </>
        }
      >
        <Box sx={{ display: "grid", gridTemplateColumns: { xs: "1fr", lg: "minmax(0, 1fr) minmax(0, 0.9fr)" }, gap: { xs: 3, lg: 4 } }}>
          <Stack spacing={3.5} key={resetKey}>
            <ColorField
              label="Cor principal"
              description="Botões, abas e itens selecionados do menu."
              value={primary}
              onChange={(v) => setPrimary(v || BRAND_DEFAULTS.primary)}
              presets={PRIMARY_PRESETS}
            />
            <ColorField label="Cor de fundo" description="Fundo das páginas no tema claro." value={background} onChange={(v) => setBackground(v || BRAND_DEFAULTS.background)} presets={BACKGROUND_PRESETS} />
            <ColorField
              label="Cor principal no tema escuro"
              description="Use um tom claro. Sem escolher, o sistema calcula a partir da cor principal."
              value={darkPrimary}
              onChange={setDarkPrimary}
              presets={DARK_PRESETS}
              autoValue={autoDark}
            />
          </Stack>
          <Box>
            <Typography variant="subtitle2" sx={{ mb: 1.5 }}>
              Prévia
            </Typography>
            <BrandPreview primary={primary} background={background} logoUrl={me.company.logoUrl} />
          </Box>
        </Box>
      </FormSection>
    </Stack>
  );
}

/* ---------- Aparência da tela de login (vale para todo o sistema, antes de entrar) ---------- */

const LOGIN_DEFAULTS = { primary: BRAND_DEFAULTS.primary, background: BRAND_DEFAULTS.background };

/** Logo da tela de login: livre (horizontal recomendado), SVG, PNG, JPG ou WEBP. */
function LoginLogoUpload({ src, background, onDone }) {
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
    <Stack direction={{ xs: "column", sm: "row" }} spacing={2.5} sx={{ alignItems: { sm: "center" } }}>
      <Box sx={{ width: { xs: "100%", sm: 320 }, height: 160, borderRadius: "13px", bgcolor: background, border: 1, borderColor: "divider", display: "flex", alignItems: "center", justifyContent: "center", p: 2.5, flexShrink: 0, overflow: "hidden", boxSizing: "border-box" }}>
        {src ? (
          <LoginLogo src={src} alt="Logo da tela de login" wide={88} square={110} />
        ) : (
          <Box sx={{ width: 220, maxWidth: "100%", aspectRatio: "1047 / 190", bgcolor: LOGIN_DEFAULTS.primary, maskImage: "url(/logo.svg)", WebkitMaskImage: "url(/logo.svg)", maskSize: "contain", WebkitMaskSize: "contain", maskRepeat: "no-repeat", WebkitMaskRepeat: "no-repeat" }} />
        )}
      </Box>
      <Stack spacing={1}>
        <Stack direction="row" spacing={1.5}>
          <Button variant="outlined" startIcon={<FileUploadOutlined />} disabled={pending} onClick={() => input.current?.click()}>
            {src ? "Trocar logo" : "Enviar logo"}
          </Button>
          {src && (
            <Button color="inherit" disabled={pending} onClick={() => run(() => api("/api/companies?action=login-logo-remove", { body: {} }))}>
              Remover
            </Button>
          )}
        </Stack>
        <Typography variant="body2" color="text.secondary">
          {src ? "Logo da tela de login." : "Sem logo enviado, a tela de login mostra o logo Mokka."}
        </Typography>
        <Typography variant="caption" color="text.secondary" sx={{ display: "block" }}>
          Recomendado: horizontal 800 × 200 px ou quadrado 512 × 512 px, SVG ou PNG com fundo transparente, até 1 MB. O tamanho se ajusta sozinho ao formato.
        </Typography>
      </Stack>
      <input
        ref={input}
        type="file"
        accept="image/svg+xml,image/png,image/jpeg,image/webp"
        hidden
        onChange={(e) => {
          const file = e.target.files?.[0];
          e.target.value = "";
          if (!file) return;
          run(async () => {
            const svg = file.type === "image/svg+xml" || /\.svg$/i.test(file.name);
            const blob = svg ? file : await shrink(file, 1200).catch(() => file);
            const form = new FormData();
            form.set("file", new File([blob], svg ? "logo-login.svg" : "logo-login.webp", { type: svg ? "image/svg+xml" : blob.type || file.type }));
            return api("/api/companies?action=login-logo", { form });
          });
        }}
      />
    </Stack>
  );
}

/** Miniatura da tela de login com as cores e o logo escolhidos. */
function LoginPreview({ primary, background, logoUrl }) {
  const onBg = contrastOn(background);
  return (
    <Box style={loginColorVars(primary)} sx={{ borderRadius: "13px", bgcolor: background, border: 1, borderColor: "divider", px: 3, py: 4, display: "grid", placeItems: "center" }}>
      <Box sx={{ width: "100%", maxWidth: 300 }}>
        <Box sx={{ display: "flex", justifyContent: "center", mb: 3 }}>
          {logoUrl ? (
            <LoginLogo src={logoUrl} wide={52} square={76} />
          ) : (
            <Box sx={{ width: 170, aspectRatio: "1047 / 190", bgcolor: primary, maskImage: "url(/logo.svg)", WebkitMaskImage: "url(/logo.svg)", maskSize: "contain", WebkitMaskSize: "contain", maskRepeat: "no-repeat", WebkitMaskRepeat: "no-repeat" }} />
          )}
        </Box>
        {["E-mail", "Senha"].map((t) => (
          <Box key={t} sx={{ height: 40, borderRadius: "8px", border: 1, borderColor: "rgba(17,26,28,.18)", bgcolor: "#ffffff", mb: 1.5, px: 1.5, display: "flex", alignItems: "center", color: "#5f6b73", fontSize: 13 }}>
            {t}
          </Box>
        ))}
        <Box sx={{ height: 40, borderRadius: "9px", bgcolor: primary, color: contrastOn(primary), display: "grid", placeItems: "center", fontSize: 14, fontWeight: 500, mt: 2 }}>Entrar</Box>
        <Typography sx={{ fontSize: 12, textAlign: "center", mt: 1.5, color: onBg === "#ffffff" ? "#ffffff" : "#5f6b73" }}>Novos acessos são feitos por convite do responsável.</Typography>
      </Box>
    </Box>
  );
}

function LoginAppearance() {
  const toast = useToast();
  const { data, reload } = useApi("/api/auth?action=branding");
  const [primary, setPrimary] = useState(null);
  const [background, setBackground] = useState(null);
  const [pending, setPending] = useState(false);
  const [resetKey, setResetKey] = useState(0);
  if (!data) return <Loading />;
  const p = primary ?? data.primary ?? LOGIN_DEFAULTS.primary;
  const bg = background ?? data.background ?? LOGIN_DEFAULTS.background;
  const remember = () => {
    try {
      localStorage.removeItem("mokka-login-marca");
    } catch {
      /* sem armazenamento */
    }
  };

  async function save(body) {
    setPending(true);
    try {
      const res = await api("/api/companies?action=login-brand", { body });
      toast({ message: res.message });
      remember();
      await reload();
      return true;
    } catch (error) {
      toast({ message: error.message, severity: "error" });
      return false;
    } finally {
      setPending(false);
    }
  }

  return (
    <Stack spacing={2}>
      <Alert severity="info">A tela de login aparece antes de qualquer pessoa entrar, por isso estas cores e este logo valem para todo o sistema, não só para esta empresa.</Alert>
      <FormSection title="Logo da tela de login" description="Fica centralizado acima dos campos de e-mail e senha.">
        <LoginLogoUpload
          src={data.logoUrl}
          background={bg}
          onDone={() => {
            remember();
            reload();
          }}
        />
      </FormSection>
      <FormSection
        title="Cores da tela de login"
        description="Só a tela de login muda. Dentro do sistema valem as cores da aba Sistema."
        footer={
          <>
            <Button
              color="inherit"
              disabled={pending}
              onClick={async () => {
                if (!(await save({}))) return;
                setPrimary(null);
                setBackground(null);
                setResetKey((k) => k + 1);
              }}
            >
              Restaurar cores do Mokka
            </Button>
            <Button variant="contained" disabled={pending} onClick={() => save({ primary: p, background: bg })}>
              Salvar cores
            </Button>
          </>
        }
      >
        <Box sx={{ display: "grid", gridTemplateColumns: { xs: "1fr", lg: "minmax(0, 1fr) minmax(0, 0.9fr)" }, gap: { xs: 3, lg: 4 } }}>
          <Stack spacing={3.5} key={resetKey}>
            <ColorField label="Cor principal" description="Botão Entrar, links e campos selecionados." value={p} onChange={(v) => setPrimary(v || LOGIN_DEFAULTS.primary)} presets={PRIMARY_PRESETS} />
            <ColorField label="Cor de fundo" description="Fundo da tela de login (no tema claro)." value={bg} onChange={(v) => setBackground(v || LOGIN_DEFAULTS.background)} presets={BACKGROUND_PRESETS} />
          </Stack>
          <Box>
            <Typography variant="subtitle2" sx={{ mb: 1.5 }}>
              Prévia
            </Typography>
            <LoginPreview primary={p} background={bg} logoUrl={data.logoUrl} />
          </Box>
        </Box>
      </FormSection>
    </Stack>
  );
}

/* ---------- Aba do navegador: favicon e texto (vale para todo o sistema) ---------- */

/** Converte uma imagem para PNG quadrado (máx. 256 px), formato que todo navegador aceita como favicon. */
async function faviconPng(file) {
  const bitmap = await createImageBitmap(file);
  const size = Math.min(256, bitmap.width, bitmap.height);
  const canvas = document.createElement("canvas");
  canvas.width = size;
  canvas.height = size;
  const g = canvas.getContext("2d");
  g.imageSmoothingQuality = "high";
  g.drawImage(bitmap, 0, 0, size, size);
  bitmap.close?.();
  return new Promise((resolve, reject) => canvas.toBlob((b) => (b ? resolve(b) : reject(new Error("Não consegui processar a imagem."))), "image/png"));
}

/** Miniatura de uma aba de navegador com o favicon e o texto escolhidos. */
function TabPreview({ icon, title, dark }) {
  return (
    <Box sx={{ bgcolor: dark ? "#1f2328" : "#dfe3ea", borderRadius: "10px", pt: 1.25, px: 1.25, overflow: "hidden" }}>
      <Box sx={{ display: "flex", alignItems: "flex-end", gap: 1.5 }}>
        <Box sx={{ width: { xs: "100%", sm: 280 }, minWidth: 0, height: 38, px: 1.5, display: "flex", alignItems: "center", gap: 1.25, bgcolor: dark ? "#35393f" : "#ffffff", borderRadius: "9px 9px 0 0" }}>
          <Box component="img" src={icon} alt="" sx={{ width: 16, height: 16, flexShrink: 0, objectFit: "contain" }} />
          <Typography noWrap sx={{ fontSize: 13, color: dark ? "#e8eaed" : "#1f2328", flex: 1, minWidth: 0 }}>
            {title}
          </Typography>
          <Box component="span" aria-hidden sx={{ fontSize: 15, lineHeight: 1, color: dark ? "#9aa0a6" : "#5f6368", flexShrink: 0 }}>
            ×
          </Box>
        </Box>
      </Box>
    </Box>
  );
}

function BrowserAppearance() {
  const toast = useToast();
  const { data, reload } = useApi("/api/auth?action=branding");
  const [title, setTitle] = useState(null);
  const [pending, setPending] = useState(false);
  const input = useRef(null);
  if (!data) return <Loading />;
  const text = title ?? data.title ?? "";
  const icon = data.faviconUrl || TAB_DEFAULT.icon;
  const shown = text.trim() || TAB_DEFAULT.title;

  async function run(fn) {
    setPending(true);
    try {
      const res = await fn();
      if (res?.message) toast({ message: res.message });
      const fresh = await refreshBrowserTab().catch(() => null);
      if (!fresh) applyBrowserTab(null);
      await reload();
      return true;
    } catch (error) {
      toast({ message: error.message, severity: "error" });
      return false;
    } finally {
      setPending(false);
    }
  }

  return (
    <Stack spacing={2}>
      <Alert severity="info">O favicon e o texto da aba aparecem para todo mundo que abre o sistema, inclusive na tela de login, por isso valem para o sistema inteiro.</Alert>
      <FormSection title="Favicon" description="O ícone pequeno que aparece na aba do navegador e nos favoritos.">
        <Stack direction={{ xs: "column", sm: "row" }} spacing={2.5} sx={{ alignItems: { sm: "center" } }}>
          <Stack direction="row" spacing={1.5} sx={{ alignItems: "flex-end", flexShrink: 0 }}>
            {[
              { size: 72, bg: "#ffffff" },
              { size: 40, bg: "#1f2328" },
              { size: 24, bg: "#ffffff" },
            ].map(({ size, bg }) => (
              <Box key={size} sx={{ width: size + 24, height: size + 24, borderRadius: "10px", bgcolor: bg, border: 1, borderColor: "divider", display: "grid", placeItems: "center" }}>
                <Box component="img" src={icon} alt={size === 72 ? "Favicon atual" : ""} sx={{ width: size, height: size, objectFit: "contain" }} />
              </Box>
            ))}
          </Stack>
          <Stack spacing={1}>
            <Stack direction="row" spacing={1.5}>
              <Button variant="outlined" startIcon={<FileUploadOutlined />} disabled={pending} onClick={() => input.current?.click()}>
                {data.faviconUrl ? "Trocar favicon" : "Enviar favicon"}
              </Button>
              {data.faviconUrl && (
                <Button color="inherit" disabled={pending} onClick={() => run(() => api("/api/companies?action=favicon-remove", { body: {} }))}>
                  Remover
                </Button>
              )}
            </Stack>
            <Typography variant="body2" color="text.secondary">
              {data.faviconUrl ? "Favicon próprio." : "Sem favicon enviado, aparece o do Mokka."}
            </Typography>
            <Typography variant="caption" color="text.secondary" sx={{ display: "block" }}>
              Só aceita imagem quadrada. Recomendado: 512 × 512 px, SVG ou PNG com fundo transparente, até 1 MB. Desenhos simples funcionam melhor, porque o ícone aparece bem pequeno.
            </Typography>
          </Stack>
        </Stack>
        <input
          ref={input}
          type="file"
          accept="image/svg+xml,image/png,image/jpeg,image/webp"
          hidden
          onChange={(e) => {
            const file = e.target.files?.[0];
            e.target.value = "";
            if (!file) return;
            run(async () => {
              const svg = file.type === "image/svg+xml" || /\.svg$/i.test(file.name);
              const size = await imageDimensions(file, svg);
              if (!size || Math.abs(size.width - size.height) > Math.max(1, size.width * 0.01)) {
                throw new Error(size ? `O favicon precisa ser quadrado. Esta imagem tem ${Math.round(size.width)} × ${Math.round(size.height)} px; use, por exemplo, 512 × 512 px.` : "Não consegui ler o tamanho da imagem. Use um SVG ou PNG quadrado.");
              }
              const blob = svg ? file : await faviconPng(file).catch(() => file);
              const form = new FormData();
              form.set("file", new File([blob], svg ? "favicon.svg" : "favicon.png", { type: svg ? "image/svg+xml" : blob.type || file.type }));
              return api("/api/companies?action=favicon", { form });
            });
          }}
        />
      </FormSection>
      <FormSection
        title="Texto da aba"
        description="O nome que aparece na aba do navegador, no histórico e nos favoritos."
        footer={
          <>
            <Button
              color="inherit"
              disabled={pending || !data.title}
              onClick={async () => {
                if (await run(() => api("/api/companies?action=browser-title", { body: { title: "" } }))) setTitle(null);
              }}
            >
              Restaurar padrão
            </Button>
            <Button
              variant="contained"
              disabled={pending || text.trim().length > 70}
              onClick={async () => {
                if (await run(() => api("/api/companies?action=browser-title", { body: { title: text } }))) setTitle(null);
              }}
            >
              Salvar texto
            </Button>
          </>
        }
      >
        <Stack spacing={2.5}>
          <TextField
            label="Texto da aba"
            placeholder={TAB_DEFAULT.title}
            value={text}
            disabled={pending}
            onChange={(e) => setTitle(e.target.value)}
            error={text.trim().length > 70}
            helperText={`${text.trim().length}/70. Vazio usa "${TAB_DEFAULT.title}".`}
            slotProps={{ htmlInput: { maxLength: 90 } }}
          />
          <Box>
            <Typography variant="subtitle2" sx={{ mb: 1.5 }}>
              Prévia
            </Typography>
            <Box sx={{ display: "grid", gridTemplateColumns: { xs: "1fr", md: "1fr 1fr" }, gap: 1.5 }}>
              <TabPreview icon={icon} title={shown} />
              <TabPreview icon={icon} title={shown} dark />
            </Box>
          </Box>
        </Stack>
      </FormSection>
    </Stack>
  );
}

function AppearancePage() {
  const { me } = useSession();
  const [tab, setTab] = useState("sistema");
  if (!can(me.role, "empresa", "write")) return <NoAccess />;
  return (
    <Stack spacing={2}>
      <Tabs value={tab} onChange={(_, v) => setTab(v)} aria-label="Aparência">
        <Tab value="sistema" label="Sistema" />
        {me.role === "proprietario" && <Tab value="login" label="Tela de login" />}
        {me.role === "proprietario" && <Tab value="navegador" label="Navegador" />}
      </Tabs>
      {me.role !== "proprietario" || tab === "sistema" ? <SystemAppearance /> : tab === "login" ? <LoginAppearance /> : <BrowserAppearance />}
    </Stack>
  );
}

/* ================================================================== */
/* Página de configurações                                             */
/* ================================================================== */

export function Settings() {
  const { me } = useSession();
  const { pathname } = useLocation();
  const tabs = [
    { to: "/configuracoes", label: "Empresa" },
    ...(can(me.role, "usuarios") ? [{ to: "/configuracoes/usuarios", label: "Usuários" }] : []),
    { to: "/configuracoes/categorias", label: "Categorias" },
    ...(can(me.role, "empresa", "write") ? [{ to: "/configuracoes/aparencia", label: "Aparência" }] : []),
  ];
  const value = tabs.find((t) => t.to !== "/configuracoes" && pathname.startsWith(t.to))?.to ?? "/configuracoes";
  return (
    <>
      <PageHeader title="Configurações" subtitle="Dados da empresa, equipe, categorias e a aparência do sistema." />
      <Tabs value={value} variant="scrollable" allowScrollButtonsMobile sx={{ mb: 3, borderBottom: 1, borderColor: "divider" }}>
        {tabs.map((t) => (
          <Tab key={t.to} value={t.to} label={t.label} component={Link} to={t.to} />
        ))}
      </Tabs>
      <Routes>
        <Route index element={<CompanyPage />} />
        <Route path="usuarios" element={<MembersPage />} />
        <Route path="categorias" element={<CategoriesPage />} />
        <Route path="aparencia" element={<AppearancePage />} />
      </Routes>
    </>
  );
}
