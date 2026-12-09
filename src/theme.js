import { createTheme } from "@mui/material/styles";
import { createElement } from "react";
import ExpandMoreRounded from "@mui/icons-material/ExpandMoreRounded";

/**
 * Visual do painel: fundo cinza-azulado claro, cartões brancos bem arredondados,
 * botões e filtros em pílula, ativo no azul da marca Mokka e ícones em círculos.
 */
const DARK_INK = "#223883"; // azul Mokka
const CREAM = "#e9e1d0"; // creme Mokka

export const theme = createTheme({
  cssVariables: { colorSchemeSelector: "class" },
  colorSchemes: {
    light: {
      palette: {
        primary: { main: DARK_INK, light: "#3a51a3", dark: "#17285f", contrastText: "#ffffff" },
        secondary: { main: "#5b6b77", contrastText: "#ffffff" },
        error: { main: "#e5484d" },
        warning: { main: "#f2911b", contrastText: "#ffffff" },
        success: { main: "#1fa463" },
        info: { main: "#1e8ef0" },
        background: { default: "#eef1f8", paper: "#ffffff" },
        text: { primary: "#111a1c", secondary: "#5f6b73" },
        divider: "rgba(17, 26, 28, 0.08)",
        action: { hover: "rgba(17, 26, 28, 0.04)", selected: "rgba(17, 26, 28, 0.06)" },
      },
    },
    dark: {
      palette: {
        primary: { main: CREAM, light: "#f6f1e6", dark: "#cfc4ad", contrastText: DARK_INK },
        secondary: { main: "#9fb0bb", contrastText: "#0d1417" },
        error: { main: "#ff7b80" },
        warning: { main: "#ffb45c", contrastText: "#1a1205" },
        success: { main: "#4cd38f" },
        info: { main: "#62b2ff" },
        background: { default: "#0c1215", paper: "#151d21" },
        text: { primary: "#e8eef0", secondary: "#9aa8af" },
        divider: "rgba(232, 238, 240, 0.10)",
      },
    },
  },
  // Cantos 30% menores que a versão anterior (12 → 8,4). Valores numéricos em sx multiplicam esta base.
  shape: { borderRadius: 8.4 },
  typography: {
    fontFamily: '"Figtree Variable", Figtree, system-ui, -apple-system, "Segoe UI", Roboto, sans-serif',
    h1: { fontSize: "clamp(2rem, 1.4rem + 2.4vw, 3.25rem)", fontWeight: 500, letterSpacing: "-0.03em", lineHeight: 1.08 },
    h2: { fontSize: "1.5rem", fontWeight: 500, letterSpacing: "-0.015em" },
    h3: { fontSize: "1.3rem", fontWeight: 500, letterSpacing: "-0.01em" },
    h4: { fontSize: "1.05rem", fontWeight: 600 },
    subtitle1: { fontWeight: 600 },
    subtitle2: { fontWeight: 600 },
    body1: { fontSize: "0.975rem" },
    button: { textTransform: "none", fontWeight: 500, letterSpacing: 0, fontSize: "0.95rem" },
  },
  components: {
    MuiCssBaseline: {
      styleOverrides: {
        body: { fontFeatureSettings: '"tnum" 1', WebkitFontSmoothing: "antialiased", overflowWrap: "normal", wordBreak: "normal", hyphens: "manual" },
      },
    },
    MuiButton: {
      defaultProps: { disableElevation: true },
      styleOverrides: {
        // Mesma borda de 1px em todas as variantes: trocar de contido para contorno não muda a largura (sem pulo no menu).
        root: { borderRadius: 15, padding: "5px 20px", minHeight: 42, whiteSpace: "nowrap", flexShrink: 0, border: "1px solid transparent" },
        sizeSmall: { minHeight: 34, padding: "3px 14px", borderRadius: 12 },
        contained: { borderColor: "transparent" },
        outlined: { borderColor: "var(--mui-palette-divider)", color: "var(--mui-palette-text-primary)", backgroundColor: "var(--mui-palette-background-paper)" },
        text: { paddingInline: 14 },
        sizeLarge: { borderRadius: 17 },
      },
    },
    MuiIconButton: { styleOverrides: { root: { borderRadius: 999 } } },
    MuiFab: { styleOverrides: { root: { borderRadius: 18, boxShadow: "none" } } },
    MuiPaper: {
      defaultProps: { elevation: 0 },
      styleOverrides: { root: { backgroundImage: "none" } },
    },
    MuiCard: {
      defaultProps: { variant: "outlined" },
      styleOverrides: { root: { borderRadius: 20, borderColor: "rgba(17, 26, 28, 0.06)" } },
    },
    MuiDialog: { styleOverrides: { paper: { borderRadius: 20 } } },
    // Botões do rodapé nunca quebram o texto: se não couberem lado a lado, descem para a linha de baixo.
    MuiDialogActions: {
      styleOverrides: {
        root: ({ theme }) => ({
          flexWrap: "wrap",
          gap: 8,
          "& > :not(style) ~ :not(style)": { marginLeft: 0 },
          [theme.breakpoints.down("sm")]: { "& > .MuiButton-root": { flex: "1 1 auto" } },
        }),
      },
    },
    MuiDialogTitle: { styleOverrides: { root: { fontSize: "1.35rem", fontWeight: 500, paddingTop: 22 } } },
    MuiMenu: { styleOverrides: { paper: { borderRadius: 14, marginTop: 6, boxShadow: "0 12px 40px rgba(15, 30, 40, 0.12)" } } },
    MuiPopover: { styleOverrides: { paper: { borderRadius: 17, boxShadow: "0 12px 40px rgba(15, 30, 40, 0.12)" } } },
    MuiChip: { styleOverrides: { root: { borderRadius: 11, fontWeight: 500 }, sizeSmall: { borderRadius: 9 } } },
    MuiTextField: { defaultProps: { fullWidth: true } },
    MuiFormControl: { defaultProps: { fullWidth: true } },
    MuiOutlinedInput: {
      styleOverrides: {
        root: { borderRadius: 11, backgroundColor: "var(--mui-palette-background-paper)" },
        notchedOutline: { borderColor: "rgba(17, 26, 28, 0.12)" },
      },
    },
    // Seta própria nos selects, com respiro da borda (nunca a nativa colada no canto).
    MuiSelect: {
      defaultProps: { IconComponent: ExpandMoreRounded },
      styleOverrides: {
        select: { paddingRight: "48px !important" },
        icon: { right: 16, fontSize: 22, color: "var(--mui-palette-text-secondary)", transition: "transform .15s" },
        iconOpen: { transform: "rotate(180deg)" },
      },
    },
    // Campo com busca (produto etc.): mesma seta, com respiro da borda.
    MuiAutocomplete: {
      defaultProps: { popupIcon: createElement(ExpandMoreRounded), noOptionsText: "Nada encontrado", openText: "Abrir lista", closeText: "Fechar", clearText: "Limpar" },
      styleOverrides: {
        inputRoot: { paddingRight: "76px !important" },
        endAdornment: { right: "14px !important" },
        popupIndicator: { color: "var(--mui-palette-text-secondary)" },
        paper: { borderRadius: 11, marginTop: 6, boxShadow: "0 12px 32px rgba(15,30,40,.14)" },
        listbox: { padding: 6, maxHeight: "min(50vh, 360px)" },
        option: { borderRadius: 7, minHeight: "44px !important" },
      },
    },
    MuiNativeSelect: {
      defaultProps: { IconComponent: ExpandMoreRounded },
      styleOverrides: {
        select: { paddingRight: "48px !important", appearance: "none" },
        icon: { right: 16, fontSize: 22, color: "var(--mui-palette-text-secondary)" },
      },
    },
    // Abas em pílulas: a ativa fica escura, as outras com contorno.
    MuiTabs: {
      styleOverrides: {
        root: { minHeight: 0, borderBottom: "0 !important" },
        indicator: { display: "none" },
        flexContainer: { gap: 8 },
        scrollButtons: { borderRadius: 15 },
      },
    },
    MuiTab: {
      styleOverrides: {
        root: {
          textTransform: "none",
          fontWeight: 500,
          fontSize: "0.95rem",
          minHeight: 42,
          paddingInline: 18,
          borderRadius: 15,
          border: "1px solid var(--mui-palette-divider)",
          backgroundColor: "var(--mui-palette-background-paper)",
          color: "var(--mui-palette-text-primary)",
          "&.Mui-selected": {
            backgroundColor: "var(--mui-palette-primary-main)",
            borderColor: "var(--mui-palette-primary-main)",
            color: "var(--mui-palette-primary-contrastText)",
          },
        },
      },
    },
    MuiToggleButtonGroup: {
      styleOverrides: {
        root: { gap: 6, borderRadius: 13 },
        grouped: { border: "1px solid var(--mui-palette-divider) !important", borderRadius: "13px !important", margin: "0 !important" },
      },
    },
    MuiToggleButton: {
      styleOverrides: {
        root: {
          textTransform: "none",
          fontWeight: 500,
          paddingInline: 16,
          backgroundColor: "var(--mui-palette-background-paper)",
          color: "var(--mui-palette-text-primary)",
          "&.Mui-selected, &.Mui-selected:hover": {
            backgroundColor: "var(--mui-palette-primary-main)",
            color: "var(--mui-palette-primary-contrastText)",
          },
        },
      },
    },
    MuiListItemButton: { styleOverrides: { root: { borderRadius: 17 } } },
    MuiTooltip: { defaultProps: { arrow: true }, styleOverrides: { tooltip: { borderRadius: 7, fontSize: 13, backgroundColor: DARK_INK } } },
    MuiAlert: { styleOverrides: { root: { borderRadius: 14 } } },
    MuiLinearProgress: { styleOverrides: { root: { borderRadius: 999 }, bar: { borderRadius: 999 } } },
    MuiTableCell: { styleOverrides: { root: { borderColor: "var(--mui-palette-divider)" }, head: { fontSize: "0.85rem" } } },
    MuiSnackbarContent: { styleOverrides: { root: { borderRadius: 15 } } },
  },
});

export const INK = DARK_INK;

/** Fundos suaves dos cartões de tarefa (pêssego, azul, rosa, menta), em claro e escuro. */
export const PASTELS = [
  { light: "#fff3ea", dark: "rgba(255, 150, 80, 0.10)" },
  { light: "#ebf5fe", dark: "rgba(80, 160, 255, 0.10)" },
  { light: "#fdeefa", dark: "rgba(240, 110, 210, 0.10)" },
  { light: "#ebfaf1", dark: "rgba(60, 210, 140, 0.10)" },
];
