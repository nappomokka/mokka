// App: tema, sessão, rotas e o "casco" (menu lateral, barra de cima e navegação inferior).
import AccountBalanceWalletRounded from "@mui/icons-material/AccountBalanceWalletRounded";
import AddRounded from "@mui/icons-material/AddRounded";
import BusinessRounded from "@mui/icons-material/BusinessRounded";
import CalendarMonthRounded from "@mui/icons-material/CalendarMonthRounded";
import CategoryRounded from "@mui/icons-material/CategoryRounded";
import CheckRounded from "@mui/icons-material/CheckRounded";
import DocumentScannerRounded from "@mui/icons-material/DocumentScannerRounded";
import ExpandMoreRounded from "@mui/icons-material/ExpandMoreRounded";
import InsertChartRounded from "@mui/icons-material/InsertChartRounded";
import Inventory2Rounded from "@mui/icons-material/Inventory2Rounded";
import LocalShippingRounded from "@mui/icons-material/LocalShippingRounded";
import LogoutRounded from "@mui/icons-material/LogoutRounded";
import MenuRounded from "@mui/icons-material/MenuRounded";
import NotificationsNoneRounded from "@mui/icons-material/NotificationsNoneRounded";
import PersonAddRounded from "@mui/icons-material/PersonAddRounded";
import PersonRounded from "@mui/icons-material/PersonRounded";
import ReceiptLongRounded from "@mui/icons-material/ReceiptLongRounded";
import SearchRounded from "@mui/icons-material/SearchRounded";
import SettingsRounded from "@mui/icons-material/SettingsRounded";
import ShoppingCartRounded from "@mui/icons-material/ShoppingCartRounded";
import SpaceDashboardRounded from "@mui/icons-material/SpaceDashboardRounded";
import WarehouseRounded from "@mui/icons-material/WarehouseRounded";
import Avatar from "@mui/material/Avatar";
import Badge from "@mui/material/Badge";
import BottomNavigation from "@mui/material/BottomNavigation";
import BottomNavigationAction from "@mui/material/BottomNavigationAction";
import Box from "@mui/material/Box";
import Button from "@mui/material/Button";
import ButtonBase from "@mui/material/ButtonBase";
import Chip from "@mui/material/Chip";
import CssBaseline from "@mui/material/CssBaseline";
import Dialog from "@mui/material/Dialog";
import Divider from "@mui/material/Divider";
import Drawer from "@mui/material/Drawer";
import IconButton from "@mui/material/IconButton";
import InitColorSchemeScript from "@mui/material/InitColorSchemeScript";
import InputAdornment from "@mui/material/InputAdornment";
import List from "@mui/material/List";
import ListItemButton from "@mui/material/ListItemButton";
import ListItemIcon from "@mui/material/ListItemIcon";
import ListItemText from "@mui/material/ListItemText";
import ListSubheader from "@mui/material/ListSubheader";
import Menu from "@mui/material/Menu";
import MenuItem from "@mui/material/MenuItem";
import Paper from "@mui/material/Paper";
import Popover from "@mui/material/Popover";
import Stack from "@mui/material/Stack";
import { ThemeProvider, useColorScheme } from "@mui/material/styles";
import TextField from "@mui/material/TextField";
import Tooltip from "@mui/material/Tooltip";
import Typography from "@mui/material/Typography";
import { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";
import { Link, Navigate, Route, Routes, useLocation, useNavigate } from "react-router-dom";
import { api } from "./api";
import { AuthRoutes } from "./AuthPages";
import { Dashboard, ModulePage } from "./Dashboard";
import { Onboarding } from "./Onboarding";
import { Profile } from "./Profile";
import { Settings } from "./Settings";
import { can, formatDateTime, initials, NAV_ITEMS, ROLE_LABELS } from "./shared";
import { theme } from "./theme";
import { Loading, ThemeToggle, ToastProvider } from "./ui";

/* ---------- Sessão ---------- */

const SessionContext = createContext(null);
export const useSession = () => useContext(SessionContext);

function SessionProvider({ children }) {
  const [state, setState] = useState({ loading: true, me: null, error: null });
  const refresh = useCallback(async () => {
    try {
      const me = await api("/api/auth?action=me");
      setState({ loading: false, me, error: null });
      return me;
    } catch (error) {
      setState({ loading: false, me: null, error });
      return null;
    }
  }, []);
  useEffect(() => {
    let active = true;
    api("/api/auth?action=me")
      .then((me) => active && setState({ loading: false, me, error: null }))
      .catch((error) => active && setState({ loading: false, me: null, error }));
    return () => {
      active = false;
    };
  }, []);
  const value = useMemo(() => ({ ...state, refresh }), [state, refresh]);
  return <SessionContext value={value}>{children}</SessionContext>;
}

/** Sai da conta e recarrega a página de login (limpa todo o estado da sessão). */
export async function signOut(_navigate, _refresh, to = "/entrar") {
  await api("/api/auth?action=logout", { body: {} }).catch(() => {});
  window.location.replace(to);
}

/* ---------- Rotas ---------- */

export default function App() {
  return (
    <ThemeProvider theme={theme} defaultMode="system" disableTransitionOnChange>
      <InitColorSchemeScript attribute="class" defaultMode="system" />
      <CssBaseline enableColorScheme />
      <ToastProvider>
        <SessionProvider>
          <AppRoutes />
        </SessionProvider>
      </ToastProvider>
    </ThemeProvider>
  );
}

function AppRoutes() {
  const { loading, me } = useSession();
  const location = useLocation();
  if (loading) return <Loading />;
  const user = me?.user;
  const hasCompany = Boolean(me?.company);
  const publicPaths = ["/entrar", "/criar-conta", "/verificar", "/verificar-email", "/esqueci-senha", "/redefinir-senha", "/convite"];
  const isPublic = publicPaths.some((p) => location.pathname === p || location.pathname.startsWith(`${p}/`));

  if (isPublic) return <AuthRoutes />;
  if (!user) {
    const next = location.pathname === "/" || location.pathname === "/inicio" ? "" : `?next=${encodeURIComponent(location.pathname + location.search)}`;
    return <Navigate to={`/entrar${next}`} replace />;
  }
  if (location.pathname === "/onboarding") return hasCompany ? <Navigate to="/inicio" replace /> : <Onboarding mode="onboarding" />;
  if (!hasCompany) return <Navigate to="/onboarding" replace />;

  return (
    <AppShell>
      <Routes>
        <Route path="/" element={<Navigate to="/inicio" replace />} />
        <Route path="/inicio" element={<Dashboard />} />
        <Route path="/configuracoes/*" element={<Settings />} />
        <Route path="/perfil" element={<Profile />} />
        <Route path="/empresas/nova" element={<Onboarding mode="nova" />} />
        <Route path="/:modulo" element={<ModulePage />} />
        <Route path="*" element={<NotFound />} />
      </Routes>
    </AppShell>
  );
}

function NotFound() {
  return (
    <Stack spacing={2} sx={{ alignItems: "center", textAlign: "center", py: 8 }}>
      <Typography variant="h1">Página não encontrada</Typography>
      <Button component={Link} to="/inicio" variant="contained">
        Ir para o início
      </Button>
    </Stack>
  );
}

/* ---------- Casco do app ---------- */

const ICONS = {
  inicio: <SpaceDashboardRounded />,
  fornecedores: <LocalShippingRounded />,
  financeiro: <AccountBalanceWalletRounded />,
  calendario: <CalendarMonthRounded />,
  compras: <ShoppingCartRounded />,
  produtos: <Inventory2Rounded />,
  estoque: <WarehouseRounded />,
  relatorios: <InsertChartRounded />,
  configuracoes: <SettingsRounded />,
};
const BOTTOM_PREFERENCE = ["inicio", "financeiro", "estoque", "calendario", "produtos", "compras", "fornecedores"];
const SIDEBAR = 272;
const isActive = (pathname, href) => pathname === href || pathname.startsWith(`${href}/`);

function NavList({ items, pathname, onNavigate }) {
  return (
    <List component="nav" aria-label="Menu principal" sx={{ px: 1.5, display: "grid", gap: 0.5 }}>
      {items.map((item) => {
        const active = isActive(pathname, item.href);
        return (
          <ListItemButton
            key={item.key}
            component={Link}
            to={item.href}
            selected={active}
            onClick={onNavigate}
            aria-current={active ? "page" : undefined}
            sx={{
              minHeight: 48,
              px: 2,
              "&.Mui-selected": { bgcolor: "action.selected", color: "primary.main", fontWeight: 650 },
              "&.Mui-selected .MuiListItemIcon-root": { color: "primary.main" },
            }}
          >
            <ListItemIcon sx={{ minWidth: 40 }}>{ICONS[item.key]}</ListItemIcon>
            <ListItemText primary={item.label} slotProps={{ primary: { sx: { fontWeight: "inherit", fontSize: 15 } } }} />
            {item.phase > 1 && <Chip label={`Fase ${item.phase}`} size="small" variant="outlined" sx={{ height: 22, fontSize: 11 }} />}
          </ListItemButton>
        );
      })}
    </List>
  );
}

function AppShell({ children }) {
  const { me, refresh } = useSession();
  const { pathname } = useLocation();
  const navigate = useNavigate();
  const { setMode } = useColorScheme();
  const [moreOpen, setMoreOpen] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);
  const role = me.role;

  const savedTheme = me.user.theme;
  useEffect(() => {
    if (["light", "dark", "system"].includes(savedTheme)) setMode(savedTheme);
  }, [savedTheme, setMode]);

  const items = NAV_ITEMS.filter((i) => !i.module || can(role, i.module));
  const bottomKeys = BOTTOM_PREFERENCE.filter((k) => items.some((i) => i.key === k)).slice(0, 4);
  const bottomItems = bottomKeys.map((k) => items.find((i) => i.key === k));
  const bottomValue = bottomItems.find((i) => isActive(pathname, i.href))?.key ?? "mais";
  const moreItems = items.filter((i) => !bottomKeys.includes(i.key));

  return (
    <Box sx={{ minHeight: "100dvh", bgcolor: "background.default" }}>
      <Box
        component="aside"
        sx={{
          display: { xs: "none", md: "flex" },
          flexDirection: "column",
          position: "fixed",
          inset: "0 auto 0 0",
          width: SIDEBAR,
          bgcolor: "background.paper",
          borderRight: 1,
          borderColor: "divider",
        }}
      >
        <Box sx={{ p: 1.5, pt: 2 }}>
          <CompanySwitcher />
        </Box>
        <Box sx={{ flex: 1, overflowY: "auto", pb: 2 }}>
          <NavList items={items} pathname={pathname} />
        </Box>
      </Box>

      <Box sx={{ ml: { md: `${SIDEBAR}px` }, minWidth: 0 }}>
        <Box
          component="header"
          sx={{ position: "sticky", top: 0, zIndex: (t) => t.zIndex.appBar, bgcolor: "background.default", borderBottom: 1, borderColor: "divider", pt: "env(safe-area-inset-top)" }}
        >
          <Stack direction="row" spacing={1} sx={{ alignItems: "center", height: 64, px: { xs: 1, sm: 2, md: 3 } }}>
            <Box sx={{ display: { xs: "flex", md: "none" }, minWidth: 0, flex: 1 }}>
              <CompanySwitcher compact />
            </Box>
            <Box sx={{ display: { xs: "none", md: "flex" }, flex: 1 }}>
              <SearchBar onOpen={() => setSearchOpen(true)} />
            </Box>
            <Box sx={{ display: { xs: "none", sm: "flex", md: "none" } }}>
              <IconButton aria-label="Buscar" onClick={() => setSearchOpen(true)}>
                <SearchRounded />
              </IconButton>
            </Box>
            <QuickCreate role={role} />
            <NotificationsButton />
            <UserMenu />
          </Stack>
        </Box>
        <Box component="main" sx={{ px: { xs: 2, sm: 3, md: 4 }, pt: { xs: 2.5, md: 4 }, pb: { xs: "calc(96px + env(safe-area-inset-bottom))", md: 6 } }}>
          {children}
        </Box>
      </Box>

      <Paper
        elevation={0}
        sx={{ display: { xs: "block", md: "none" }, position: "fixed", left: 0, right: 0, bottom: 0, zIndex: (t) => t.zIndex.appBar, borderTop: 1, borderColor: "divider", pb: "env(safe-area-inset-bottom)" }}
      >
        <BottomNavigation showLabels value={bottomValue} sx={{ height: 72, bgcolor: "background.paper" }}>
          {bottomItems.map((item) => (
            <BottomNavigationAction
              key={item.key}
              value={item.key}
              label={item.short ?? item.label}
              icon={ICONS[item.key]}
              component={Link}
              to={item.href}
              sx={{ minWidth: 0, "& .MuiBottomNavigationAction-label": { fontSize: 12, mt: 0.5 } }}
            />
          ))}
          <BottomNavigationAction
            value="mais"
            label="Mais"
            icon={<MenuRounded />}
            onClick={() => setMoreOpen(true)}
            sx={{ minWidth: 0, "& .MuiBottomNavigationAction-label": { fontSize: 12, mt: 0.5 } }}
          />
        </BottomNavigation>
      </Paper>

      <Drawer
        anchor="bottom"
        open={moreOpen}
        onClose={() => setMoreOpen(false)}
        slotProps={{ paper: { sx: { borderTopLeftRadius: 24, borderTopRightRadius: 24, maxHeight: "85dvh", pb: "env(safe-area-inset-bottom)" } } }}
      >
        <Box sx={{ width: 40, height: 4, borderRadius: 2, bgcolor: "divider", mx: "auto", mt: 1.5, mb: 1 }} />
        <Typography variant="subtitle1" sx={{ px: 3, py: 1 }}>
          Menu
        </Typography>
        <NavList items={moreItems} pathname={pathname} onNavigate={() => setMoreOpen(false)} />
        <Divider sx={{ my: 1 }} />
        <List sx={{ px: 1.5 }}>
          <ListItemButton
            onClick={() => {
              setMoreOpen(false);
              setSearchOpen(true);
            }}
            sx={{ minHeight: 48 }}
          >
            <ListItemIcon sx={{ minWidth: 40 }}>
              <SearchRounded />
            </ListItemIcon>
            <ListItemText primary="Buscar" />
          </ListItemButton>
          <ListItemButton component={Link} to="/perfil" onClick={() => setMoreOpen(false)} sx={{ minHeight: 48 }}>
            <ListItemIcon sx={{ minWidth: 40 }}>
              <PersonRounded />
            </ListItemIcon>
            <ListItemText primary="Meu perfil" />
          </ListItemButton>
          <ListItemButton onClick={() => signOut(navigate, refresh)} sx={{ minHeight: 48 }}>
            <ListItemIcon sx={{ minWidth: 40 }}>
              <LogoutRounded />
            </ListItemIcon>
            <ListItemText primary="Sair" />
          </ListItemButton>
        </List>
        <Box sx={{ px: 3, pb: 3, pt: 1 }}>
          <ThemeToggle />
        </Box>
      </Drawer>

      <SearchDialog open={searchOpen} onClose={() => setSearchOpen(false)} role={role} />
    </Box>
  );
}

function CompanySwitcher({ compact }) {
  const { me, refresh } = useSession();
  const navigate = useNavigate();
  const [anchor, setAnchor] = useState(null);
  const active = me.company;

  async function choose(id) {
    setAnchor(null);
    if (id === active.id) return;
    await api("/api/companies?action=switch", { body: { companyId: id } });
    await refresh();
    navigate("/inicio");
  }

  return (
    <>
      <ButtonBase
        onClick={(e) => setAnchor(e.currentTarget)}
        aria-label="Trocar empresa"
        sx={{ borderRadius: 3, px: 1, py: 0.75, gap: 1.25, justifyContent: "flex-start", textAlign: "left", minWidth: 0, maxWidth: "100%", width: compact ? "auto" : "100%" }}
      >
        <Avatar src={active.logoUrl ?? undefined} variant="rounded" sx={{ width: compact ? 32 : 40, height: compact ? 32 : 40, bgcolor: "primary.main", fontSize: 15 }}>
          {initials(active.tradeName)}
        </Avatar>
        <Box sx={{ minWidth: 0, flex: 1 }}>
          <Typography noWrap sx={{ fontWeight: 650, fontSize: compact ? 15 : 16, lineHeight: 1.25 }}>
            {active.tradeName}
          </Typography>
          {!compact && (
            <Typography noWrap variant="caption" color="text.secondary" component="div">
              {ROLE_LABELS[active.role]}
            </Typography>
          )}
        </Box>
        <ExpandMoreRounded fontSize="small" sx={{ color: "text.secondary", flexShrink: 0 }} />
      </ButtonBase>
      <Menu anchorEl={anchor} open={Boolean(anchor)} onClose={() => setAnchor(null)} slotProps={{ paper: { sx: { minWidth: 280 } } }}>
        <ListSubheader sx={{ lineHeight: "36px" }}>Suas empresas</ListSubheader>
        {me.companies.map((c) => (
          <MenuItem key={c.id} selected={c.id === active.id} onClick={() => choose(c.id)}>
            <ListItemIcon>
              <Avatar src={c.logoUrl ?? undefined} variant="rounded" sx={{ width: 28, height: 28, fontSize: 12, bgcolor: "primary.main" }}>
                {initials(c.tradeName)}
              </Avatar>
            </ListItemIcon>
            <ListItemText primary={c.tradeName} secondary={ROLE_LABELS[c.role]} />
            {c.id === active.id && <CheckRounded fontSize="small" color="primary" sx={{ ml: 1 }} />}
          </MenuItem>
        ))}
        <Divider />
        <MenuItem component={Link} to="/empresas/nova" onClick={() => setAnchor(null)}>
          <ListItemIcon>
            <AddRounded />
          </ListItemIcon>
          Criar outra empresa
        </MenuItem>
      </Menu>
    </>
  );
}

function QuickCreate({ role }) {
  const [anchor, setAnchor] = useState(null);
  const actions = [
    ...(can(role, "usuarios", "write") ? [{ label: "Convidar usuário", icon: <PersonAddRounded />, to: "/configuracoes/usuarios?convidar=1" }] : []),
    ...(can(role, "categorias", "write") ? [{ label: "Nova categoria", icon: <CategoryRounded />, to: "/configuracoes/categorias?nova=1" }] : []),
    { label: "Nova empresa", icon: <BusinessRounded />, to: "/empresas/nova" },
    ...(can(role, "financeiro", "write") ? [{ label: "Registrar despesa", icon: <ReceiptLongRounded />, phase: 2 }] : []),
    ...(can(role, "compras", "write") ? [{ label: "Registrar compra", icon: <ShoppingCartRounded />, phase: 3 }] : []),
    ...(can(role, "produtos", "write") ? [{ label: "Cadastrar produto", icon: <Inventory2Rounded />, phase: 3 }] : []),
    ...(can(role, "estoque", "write") ? [{ label: "Escanear código", icon: <DocumentScannerRounded />, phase: 3 }] : []),
  ];
  return (
    <>
      <Box sx={{ display: { xs: "none", md: "block" } }}>
        <Button variant="contained" startIcon={<AddRounded />} onClick={(e) => setAnchor(e.currentTarget)}>
          Novo
        </Button>
      </Box>
      <IconButton
        aria-label="Criar"
        onClick={(e) => setAnchor(e.currentTarget)}
        sx={{ display: { md: "none" }, bgcolor: "primary.main", color: "primary.contrastText", "&:hover": { bgcolor: "primary.dark" } }}
      >
        <AddRounded />
      </IconButton>
      <Menu anchorEl={anchor} open={Boolean(anchor)} onClose={() => setAnchor(null)} slotProps={{ paper: { sx: { minWidth: 260 } } }}>
        {actions.map((a) =>
          a.to ? (
            <MenuItem key={a.label} component={Link} to={a.to} onClick={() => setAnchor(null)}>
              <ListItemIcon>{a.icon}</ListItemIcon>
              {a.label}
            </MenuItem>
          ) : (
            <MenuItem key={a.label} disabled>
              <ListItemIcon>{a.icon}</ListItemIcon>
              <ListItemText primary={a.label} />
              <Chip size="small" label={`Fase ${a.phase}`} sx={{ ml: 1 }} />
            </MenuItem>
          ),
        )}
      </Menu>
    </>
  );
}

function NotificationsButton() {
  const { me, refresh } = useSession();
  const [anchor, setAnchor] = useState(null);
  const { items, unread } = me.notifications;
  const markRead = async (id) => {
    await api("/api/profile?action=notifications-read", { body: id ? { id } : {} }).catch(() => {});
    refresh();
  };
  return (
    <>
      <Tooltip title="Notificações">
        <IconButton aria-label={`Notificações${unread ? `, ${unread} não lidas` : ""}`} onClick={(e) => setAnchor(e.currentTarget)}>
          <Badge badgeContent={unread} color="error" max={9}>
            <NotificationsNoneRounded />
          </Badge>
        </IconButton>
      </Tooltip>
      <Popover
        anchorEl={anchor}
        open={Boolean(anchor)}
        onClose={() => setAnchor(null)}
        anchorOrigin={{ vertical: "bottom", horizontal: "right" }}
        transformOrigin={{ vertical: "top", horizontal: "right" }}
        slotProps={{ paper: { sx: { width: 360, maxWidth: "calc(100vw - 24px)", borderRadius: 4 } } }}
      >
        <Stack direction="row" sx={{ px: 2, py: 1.5, alignItems: "center", justifyContent: "space-between" }}>
          <Typography variant="subtitle1">Notificações</Typography>
          {unread > 0 && (
            <Button size="small" onClick={() => markRead()}>
              Marcar como lidas
            </Button>
          )}
        </Stack>
        <Divider />
        {items.length === 0 ? (
          <Typography color="text.secondary" sx={{ p: 3, textAlign: "center" }}>
            Nada por aqui ainda. Alertas de vencimentos, entregas e estoque aparecem aqui.
          </Typography>
        ) : (
          <List dense sx={{ maxHeight: 420, overflow: "auto" }}>
            {items.map((n) => (
              <ListItemButton
                key={n.id}
                component={n.link ? Link : "div"}
                to={n.link ?? undefined}
                onClick={() => {
                  setAnchor(null);
                  if (!n.read_at) markRead(n.id);
                }}
                sx={{ borderRadius: 0, alignItems: "flex-start", gap: 1 }}
              >
                <Box sx={{ width: 8, height: 8, mt: 1, borderRadius: "50%", flexShrink: 0, bgcolor: n.read_at ? "transparent" : "primary.main" }} />
                <ListItemText
                  primary={n.title}
                  secondary={
                    <>
                      {n.body && <span style={{ display: "block" }}>{n.body}</span>}
                      {formatDateTime(n.created_at)}
                    </>
                  }
                />
              </ListItemButton>
            ))}
          </List>
        )}
      </Popover>
    </>
  );
}

function UserMenu() {
  const { me, refresh } = useSession();
  const navigate = useNavigate();
  const [anchor, setAnchor] = useState(null);
  const user = me.user;
  return (
    <>
      <IconButton aria-label="Menu do perfil" onClick={(e) => setAnchor(e.currentTarget)} sx={{ p: 0.5 }}>
        <Avatar src={user.image ?? undefined} sx={{ width: 36, height: 36, fontSize: 15, bgcolor: "secondary.main" }}>
          {initials(user.name)}
        </Avatar>
      </IconButton>
      <Menu
        anchorEl={anchor}
        open={Boolean(anchor)}
        onClose={() => setAnchor(null)}
        anchorOrigin={{ vertical: "bottom", horizontal: "right" }}
        transformOrigin={{ vertical: "top", horizontal: "right" }}
        slotProps={{ paper: { sx: { width: 300 } } }}
      >
        <Box sx={{ px: 2, py: 1.5 }}>
          <Typography noWrap sx={{ fontWeight: 650 }}>
            {user.name}
          </Typography>
          <Typography noWrap variant="body2" color="text.secondary">
            {user.email}
          </Typography>
        </Box>
        <Divider />
        <MenuItem component={Link} to="/perfil" onClick={() => setAnchor(null)}>
          <ListItemIcon>
            <PersonRounded />
          </ListItemIcon>
          Meu perfil
        </MenuItem>
        <Box sx={{ px: 2, py: 1.5 }}>
          <Typography variant="caption" color="text.secondary" sx={{ display: "block", mb: 1 }}>
            Tema
          </Typography>
          <ThemeToggle />
        </Box>
        <Divider />
        <MenuItem
          onClick={() => {
            setAnchor(null);
            signOut(navigate, refresh);
          }}
        >
          <ListItemIcon>
            <LogoutRounded />
          </ListItemIcon>
          Sair
        </MenuItem>
      </Menu>
    </>
  );
}

function SearchBar({ onOpen }) {
  useEffect(() => {
    const onKey = (e) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        onOpen();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onOpen]);
  return (
    <ButtonBase
      onClick={onOpen}
      sx={{ flex: 1, maxWidth: 520, justifyContent: "flex-start", gap: 1, px: 2, height: 44, borderRadius: 6, bgcolor: "action.hover", color: "text.secondary" }}
    >
      <SearchRounded fontSize="small" />
      <Typography sx={{ flex: 1, textAlign: "left" }}>Buscar…</Typography>
      <Typography variant="caption" sx={{ border: 1, borderColor: "divider", borderRadius: 1, px: 0.75 }}>
        Ctrl K
      </Typography>
    </ButtonBase>
  );
}

const normalize = (s) => s.toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "");

function SearchDialog({ open, onClose, role }) {
  const [query, setQuery] = useState("");
  const navigate = useNavigate();
  const destinations = useMemo(() => {
    const list = NAV_ITEMS.filter((i) => !i.module || can(role, i.module)).map((i) => ({ label: i.label, href: i.href, hint: i.description }));
    list.push({ label: "Dados da empresa", href: "/configuracoes", hint: "Configurações" });
    if (can(role, "usuarios")) list.push({ label: "Usuários e convites", href: "/configuracoes/usuarios", hint: "Configurações" });
    list.push({ label: "Categorias", href: "/configuracoes/categorias", hint: "Configurações" });
    list.push({ label: "Meu perfil", href: "/perfil", hint: "Foto, senha, tema e sessões" });
    return list;
  }, [role]);
  const results = destinations.filter((d) => normalize(`${d.label} ${d.hint}`).includes(normalize(query.trim())));
  const go = (href) => {
    onClose();
    setQuery("");
    navigate(href);
  };
  return (
    <Dialog open={open} onClose={onClose} fullWidth maxWidth="sm">
      <Box sx={{ p: 2 }}>
        <TextField
          autoFocus
          placeholder="Para onde você quer ir?"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          onKeyDown={(e) => e.key === "Enter" && results[0] && go(results[0].href)}
          slotProps={{ input: { startAdornment: <InputAdornment position="start"><SearchRounded /></InputAdornment> } }}
        />
      </Box>
      <List sx={{ pt: 0, maxHeight: 420, overflow: "auto" }}>
        {results.map((r) => (
          <ListItemButton key={r.href + r.label} onClick={() => go(r.href)} sx={{ mx: 1 }}>
            <ListItemText primary={r.label} secondary={r.hint} />
          </ListItemButton>
        ))}
        {results.length === 0 && (
          <Typography color="text.secondary" sx={{ p: 3, textAlign: "center" }}>
            Nenhum resultado. A busca por fornecedores, produtos e lançamentos chega junto com esses módulos.
          </Typography>
        )}
      </List>
    </Dialog>
  );
}
