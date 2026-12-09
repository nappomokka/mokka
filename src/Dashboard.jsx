// Visão geral e páginas dos módulos das próximas fases.
import CheckCircleRounded from "@mui/icons-material/CheckCircleRounded";
import ChevronRightRounded from "@mui/icons-material/ChevronRightRounded";
import ConstructionRounded from "@mui/icons-material/ConstructionRounded";
import RadioButtonUncheckedRounded from "@mui/icons-material/RadioButtonUncheckedRounded";
import SearchOffRounded from "@mui/icons-material/SearchOffRounded";
import Alert from "@mui/material/Alert";
import Box from "@mui/material/Box";
import Button from "@mui/material/Button";
import Card from "@mui/material/Card";
import Chip from "@mui/material/Chip";
import LinearProgress from "@mui/material/LinearProgress";
import List from "@mui/material/List";
import ListItemButton from "@mui/material/ListItemButton";
import ListItemIcon from "@mui/material/ListItemIcon";
import ListItemText from "@mui/material/ListItemText";
import Stack from "@mui/material/Stack";
import Typography from "@mui/material/Typography";
import { Link, useParams } from "react-router-dom";
import { useSession } from "./App";
import { can, NAV_ITEMS, PHASE_LABELS, ROLE_LABELS } from "./shared";
import { EmptyState, Loading, NoAccess, PageHeader, useApi } from "./ui";

function greeting(timeZone) {
  let hour = new Date().getHours();
  try {
    hour = Number(new Intl.DateTimeFormat("pt-BR", { hour: "numeric", hourCycle: "h23", timeZone }).format(new Date()));
  } catch {
    /* fuso inválido: usa o do aparelho */
  }
  if (hour < 12) return "Bom dia";
  if (hour < 18) return "Boa tarde";
  return "Boa noite";
}

export function Dashboard() {
  const { me } = useSession();
  const { data, error } = useApi("/api/companies?action=overview");
  if (error) return <Alert severity="error">{error.message}</Alert>;
  if (!data) return <Loading />;

  const c = data.company;
  const role = me.role;
  const owner = can(role, "usuarios", "write");
  const editsCompany = can(role, "empresa", "write");
  const steps = [
    { done: true, label: "Empresa criada", hint: c.tradeName, to: "/configuracoes" },
    ...(editsCompany
      ? [
          {
            done: Boolean(c.document && c.postalCode && (c.phone || c.whatsapp)),
            label: "Completar dados da empresa",
            hint: "CNPJ, endereço e contato",
            to: "/configuracoes",
          },
          { done: Boolean(c.logoUrl), label: "Enviar o logotipo", hint: "Aparece no menu e nos relatórios", to: "/configuracoes" },
        ]
      : []),
    ...(owner
      ? [
          {
            done: data.members > 1 || data.pending > 0,
            label: "Convidar a equipe",
            hint: data.members > 1 ? `${data.members} pessoas com acesso` : "Gerente, financeiro e estoque",
            to: "/configuracoes/usuarios",
          },
        ]
      : []),
    {
      done: data.categories > 0,
      label: can(role, "categorias", "write") ? "Revisar categorias" : "Conhecer as categorias",
      hint: data.categories > 0 ? `${data.categories} categorias ativas` : "Despesas, receitas, fornecedores e produtos",
      to: "/configuracoes/categorias",
    },
  ];
  const doneCount = steps.filter((s) => s.done).length;
  const modules = NAV_ITEMS.filter((i) => i.phase > 1 && (!i.module || can(role, i.module)));

  return (
    <>
      <Stack spacing={0.5} sx={{ mb: 3 }}>
        <Typography variant="h1">
          {greeting(me.company.timezone)}, {me.user.name.split(" ")[0]}
        </Typography>
        <Stack direction="row" spacing={1} sx={{ alignItems: "center", flexWrap: "wrap" }}>
          <Typography color="text.secondary">{c.tradeName}</Typography>
          <Chip size="small" label={ROLE_LABELS[role]} />
        </Stack>
      </Stack>

      <Box sx={{ display: "grid", gap: 2, gridTemplateColumns: { xs: "1fr", lg: "minmax(0, 3fr) minmax(0, 2fr)" } }}>
        <Card sx={{ p: { xs: 2, sm: 3 } }}>
          <Stack direction="row" sx={{ justifyContent: "space-between", alignItems: "baseline", gap: 2 }}>
            <Typography variant="h2">Primeiros passos</Typography>
            <Typography color="text.secondary" variant="body2">
              {doneCount} de {steps.length}
            </Typography>
          </Stack>
          <LinearProgress
            variant="determinate"
            value={(doneCount / steps.length) * 100}
            sx={{ my: 2, height: 8, borderRadius: 4 }}
            aria-label="Progresso da configuração"
          />
          <List disablePadding>
            {steps.map((s) => (
              <ListItemButton key={s.label} component={Link} to={s.to} sx={{ px: 1.5, borderRadius: 3 }}>
                <ListItemIcon sx={{ minWidth: 40, color: s.done ? "success.main" : "text.disabled" }}>
                  {s.done ? <CheckCircleRounded /> : <RadioButtonUncheckedRounded />}
                </ListItemIcon>
                <ListItemText primary={s.label} secondary={s.hint} slotProps={{ primary: { sx: { fontWeight: 600 } } }} />
                <ChevronRightRounded sx={{ color: "text.secondary" }} />
              </ListItemButton>
            ))}
          </List>
        </Card>

        <Card sx={{ p: { xs: 2, sm: 3 } }}>
          <Typography variant="h2">O que vem a seguir</Typography>
          <Typography variant="body2" color="text.secondary" sx={{ mt: 0.5, mb: 2 }}>
            Os indicadores do painel (receita, despesas, CMV, margem e saldo) passam a aparecer aqui conforme os módulos forem liberados. Nenhum número é
            exibido sem dado real por trás.
          </Typography>
          <Stack spacing={1.5}>
            {[2, 3, 4].map((phase) => {
              const list = modules.filter((m) => m.phase === phase);
              if (!list.length) return null;
              return (
                <Box key={phase} sx={{ p: 2, borderRadius: 2, bgcolor: "action.hover" }}>
                  <Typography variant="overline" color="text.secondary">
                    Fase {phase} · {PHASE_LABELS[phase]}
                  </Typography>
                  <Stack direction="row" sx={{ flexWrap: "wrap", gap: 1, mt: 0.5 }}>
                    {list.map((m) => (
                      <Chip key={m.key} label={m.label} component={Link} to={m.href} clickable variant="outlined" />
                    ))}
                  </Stack>
                </Box>
              );
            })}
          </Stack>
        </Card>
      </Box>
    </>
  );
}

export function ModulePage() {
  const { modulo } = useParams();
  const { me } = useSession();
  const item = NAV_ITEMS.find((i) => i.href === `/${modulo}` && i.phase > 1);
  if (!item) {
    return (
      <Card>
        <EmptyState
          icon={<SearchOffRounded />}
          title="Página não encontrada"
          description="O endereço pode estar errado ou a página foi removida."
          action={
            <Button component={Link} to="/inicio" variant="contained">
              Voltar ao início
            </Button>
          }
        />
      </Card>
    );
  }
  if (item.module && !can(me.role, item.module)) return <NoAccess />;
  return (
    <>
      <PageHeader title={item.label} subtitle={item.description} />
      <Card>
        <EmptyState
          icon={<ConstructionRounded />}
          title={`Em construção · Fase ${item.phase}`}
          description={`Este módulo faz parte da fase "${PHASE_LABELS[item.phase]}" e será liberado na próxima entrega. Enquanto isso, deixe empresa, equipe e categorias prontas.`}
          action={
            <Button component={Link} to="/configuracoes/categorias" variant="outlined">
              Revisar categorias
            </Button>
          }
        />
      </Card>
    </>
  );
}
