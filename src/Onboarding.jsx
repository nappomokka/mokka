// Configuração inicial (primeira empresa) e criação de outras empresas.
import CategoryRounded from "@mui/icons-material/CategoryRounded";
import GroupAddRounded from "@mui/icons-material/GroupAddRounded";
import Alert from "@mui/material/Alert";
import Box from "@mui/material/Box";
import Button from "@mui/material/Button";
import Card from "@mui/material/Card";
import Chip from "@mui/material/Chip";
import FormControlLabel from "@mui/material/FormControlLabel";
import LinearProgress from "@mui/material/LinearProgress";
import Stack from "@mui/material/Stack";
import Switch from "@mui/material/Switch";
import TextField from "@mui/material/TextField";
import Typography from "@mui/material/Typography";
import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { api } from "./api";
import { signOut, useSession } from "./App";
import { BrandMark } from "./AuthPages";
import { CompanyIdentityFields, EMPTY_COMPANY, useCompanyValues } from "./Settings";
import { CATEGORY_KIND_LABELS, DEFAULT_CATEGORIES, mask, ROLE_LABELS } from "./shared";
import { FieldGrid, SubmitButton } from "./ui";

const PERSON_FIELDS = ["personName", "personPhone"];
const COMPANY_FIELDS = ["tradeName", "legalName", "document", "stateRegistration", "segment", "taxRegime"];

function InvitesBox({ invites, onAccepted }) {
  const [pending, setPending] = useState(false);
  const [error, setError] = useState(null);
  async function accept(id) {
    setPending(true);
    try {
      await api("/api/members?action=accept", { body: { id } });
      await onAccepted();
    } catch (err) {
      setError(err.message);
      setPending(false);
    }
  }
  return (
    <Card sx={{ p: 2.5, mb: 3, bgcolor: "action.hover", borderColor: "transparent" }}>
      <Stack direction="row" spacing={1.5} sx={{ alignItems: "center", mb: 1.5 }}>
        <GroupAddRounded color="primary" />
        <Typography variant="h3">Você tem {invites.length === 1 ? "um convite" : "convites"}</Typography>
      </Stack>
      {error && (
        <Alert severity="error" sx={{ mb: 1.5 }}>
          {error}
        </Alert>
      )}
      <Stack spacing={1}>
        {invites.map((inv) => (
          <Stack key={inv.id} direction="row" spacing={2} sx={{ alignItems: "center", justifyContent: "space-between" }}>
            <Box sx={{ minWidth: 0 }}>
              <Typography noWrap sx={{ fontWeight: 600 }}>
                {inv.company}
              </Typography>
              <Typography variant="body2" color="text.secondary">
                {ROLE_LABELS[inv.role]}
              </Typography>
            </Box>
            <Button variant="contained" disabled={pending} onClick={() => accept(inv.id)}>
              Entrar na equipe
            </Button>
          </Stack>
        ))}
      </Stack>
      <Typography variant="body2" color="text.secondary" sx={{ mt: 2 }}>
        Ou crie a sua própria empresa abaixo.
      </Typography>
    </Card>
  );
}

function Wizard({ mode }) {
  const { me, refresh } = useSession();
  const navigate = useNavigate();
  const steps = mode === "onboarding" ? ["Você", "Empresa", "Categorias"] : ["Empresa", "Categorias"];
  const [step, setStep] = useState(0);
  const { values, set } = useCompanyValues(EMPTY_COMPANY);
  const [person, setPerson] = useState({ name: me.user.name ?? "", phone: mask.phone(me.user.phone ?? "") });
  const [defaults, setDefaults] = useState(true);
  const [errors, setErrors] = useState({});
  const [error, setError] = useState(null);
  const [pending, setPending] = useState(false);
  const [invites, setInvites] = useState([]);
  const current = steps[step];

  useEffect(() => {
    if (mode !== "onboarding") return;
    let active = true;
    api("/api/members?action=pending")
      .then((d) => active && setInvites(d.invites))
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [mode]);

  function next() {
    const errs = {};
    if (current === "Você" && person.name.trim().length < 2) errs.personName = "Informe seu nome";
    if (current === "Empresa") {
      if (values.tradeName.trim().length < 2) errs.tradeName = "Informe o nome fantasia";
      if (!values.segment) errs.segment = "Escolha o segmento";
    }
    setErrors(errs);
    if (!Object.keys(errs).length) setStep((s) => s + 1);
  }

  async function submit(e) {
    e.preventDefault();
    if (step < steps.length - 1) return next();
    setPending(true);
    setError(null);
    try {
      await api("/api/companies?action=create", {
        body: {
          ...values,
          defaultCategories: defaults,
          ...(mode === "onboarding" ? { personName: person.name, personPhone: person.phone } : {}),
        },
      });
      await refresh();
      navigate("/inicio", { replace: true });
    } catch (err) {
      setPending(false);
      setError(err.message);
      const keys = Object.keys(err.fields ?? {});
      setErrors(err.fields ?? {});
      if (keys.some((k) => PERSON_FIELDS.includes(k)) && steps.includes("Você")) setStep(steps.indexOf("Você"));
      else if (keys.some((k) => COMPANY_FIELDS.includes(k))) setStep(steps.indexOf("Empresa"));
    }
  }

  return (
    <Box>
      {invites.length > 0 && (
        <InvitesBox
          invites={invites}
          onAccepted={async () => {
            await refresh();
            navigate("/inicio", { replace: true });
          }}
        />
      )}
      <Stack direction="row" sx={{ justifyContent: "space-between", alignItems: "baseline", mb: 1 }}>
        <Typography variant="overline" color="text.secondary">
          Passo {step + 1} de {steps.length}
        </Typography>
        <Typography variant="overline" color="text.secondary">
          {current}
        </Typography>
      </Stack>
      <LinearProgress variant="determinate" value={((step + 1) / steps.length) * 100} sx={{ height: 6, borderRadius: 3, mb: 3 }} />

      <form onSubmit={submit} noValidate>
        {error && (
          <Alert severity="error" sx={{ mb: 2 }}>
            {error}
          </Alert>
        )}

        {current === "Você" && (
          <Box>
            <Typography variant="h1">Vamos começar por você</Typography>
            <Typography color="text.secondary" sx={{ mt: 1, mb: 3 }}>
              Esses dados aparecem para a sua equipe.
            </Typography>
            <FieldGrid>
              <TextField
                label="Seu nome"
                value={person.name}
                onChange={(e) => setPerson((p) => ({ ...p, name: e.target.value }))}
                required
                error={Boolean(errors.personName)}
                helperText={errors.personName}
              />
              <TextField
                label="Telefone ou WhatsApp"
                value={person.phone}
                onChange={(e) => setPerson((p) => ({ ...p, phone: mask.phone(e.target.value) }))}
                slotProps={{ htmlInput: { inputMode: "tel" } }}
                error={Boolean(errors.personPhone)}
                helperText={errors.personPhone ?? "Opcional"}
              />
            </FieldGrid>
          </Box>
        )}

        {current === "Empresa" && (
          <Box>
            <Typography variant="h1">{mode === "onboarding" ? "Sua empresa" : "Nova empresa"}</Typography>
            <Typography color="text.secondary" sx={{ mt: 1, mb: 3 }}>
              Só o nome e o segmento são obrigatórios agora. O resto pode ser completado depois em Configurações.
            </Typography>
            <CompanyIdentityFields values={values} set={set} errors={errors} />
          </Box>
        )}

        {current === "Categorias" && (
          <Box>
            <Typography variant="h1">Categorias iniciais</Typography>
            <Typography color="text.secondary" sx={{ mt: 1, mb: 3 }}>
              Sugerimos categorias pensadas para bares e restaurantes, já ligadas às linhas da DRE. Você pode editar, criar e desativar
              quando quiser.
            </Typography>
            <Card sx={{ p: 2.5 }}>
              <FormControlLabel
                control={<Switch checked={defaults} onChange={(e) => setDefaults(e.target.checked)} />}
                label={<Typography sx={{ fontWeight: 600 }}>Criar categorias sugeridas (recomendado)</Typography>}
              />
              {defaults && (
                <Stack spacing={2} sx={{ mt: 2 }}>
                  {Object.keys(DEFAULT_CATEGORIES).map((kind) => (
                    <Box key={kind}>
                      <Stack direction="row" spacing={1} sx={{ alignItems: "center", mb: 1 }}>
                        <CategoryRounded fontSize="small" color="primary" />
                        <Typography variant="subtitle2">{CATEGORY_KIND_LABELS[kind]}</Typography>
                      </Stack>
                      <Stack direction="row" sx={{ flexWrap: "wrap", gap: 0.75 }}>
                        {DEFAULT_CATEGORIES[kind].map((c) => (
                          <Chip key={c.name} size="small" label={c.name} variant="outlined" />
                        ))}
                      </Stack>
                    </Box>
                  ))}
                </Stack>
              )}
            </Card>
          </Box>
        )}

        <Stack direction="row" spacing={1} sx={{ mt: 4, justifyContent: "space-between" }}>
          <Button onClick={() => setStep((s) => s - 1)} sx={{ visibility: step === 0 ? "hidden" : "visible" }}>
            Voltar
          </Button>
          {step < steps.length - 1 ? (
            <Button variant="contained" size="large" onClick={next}>
              Continuar
            </Button>
          ) : (
            <SubmitButton size="large" loading={pending} loadingLabel="Criando…">
              {mode === "onboarding" ? "Concluir e entrar" : "Criar empresa"}
            </SubmitButton>
          )}
        </Stack>
      </form>
    </Box>
  );
}

export function Onboarding({ mode }) {
  const { refresh } = useSession();
  const navigate = useNavigate();
  if (mode === "nova") return <Wizard mode="nova" />;
  return (
    <Box sx={{ minHeight: "100dvh", px: { xs: 2.5, sm: 4 }, py: { xs: 3, sm: 5 } }}>
      <Stack direction="row" sx={{ justifyContent: "space-between", alignItems: "center", mb: { xs: 4, sm: 6 } }}>
        <BrandMark />
        <Button color="inherit" onClick={() => signOut(navigate, refresh)}>
          Sair
        </Button>
      </Stack>
      <Box sx={{ maxWidth: 960, mx: "auto" }}>
        <Wizard mode="onboarding" />
      </Box>
    </Box>
  );
}
