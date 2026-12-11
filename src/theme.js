import { createTheme } from "@mui/material/styles";
import { createElement } from "react";
import ExpandMoreRounded from "@mui/icons-material/ExpandMoreRounded";

/**
 * Visual do painel: fundo cinza-azulado claro, cartões brancos bem arredondados,
 * botões e filtros em pílula, ativo no azul da marca Mokka e ícones em círculos.
 */
const DARK_INK = "#223883"; // azul Mokka
const CREAM = "#e9e1d0"; // creme Mokka

export const BRAND_DEFAULTS = { primary: DARK_INK, background: "#eef1f8", darkPrimary: CREAM };
export const isHex = (v) => typeof v === "string" && /^#[0-9a-f]{6}$/i.test(v);

const rgb = (hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
const toHex = (c) => `#${c.map((v) => Math.round(Math.max(0, Math.min(255, v))).toString(16).padStart(2, "0")).join("")}`;
/** Mistura duas cores (t = 0 fica na primeira, 1 na segunda). */
export const mix = (a, b, t) => toHex(rgb(a).map((v, i) => v + (rgb(b)[i] - v) * t));
/** Luminância relativa (0 = preto, 1 = branco). */
export function luminance(hex) {
  const [r, g, b] = rgb(hex).map((v) => {
    const c = v / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}
/** Texto que fica legível em cima da cor (branco ou quase preto). */
export const contrastOn = (hex) => (luminance(hex) > 0.4 ? "#111a1c" : "#ffffff");

/** Tema com as cores da empresa (Configurações › Aparência). Sem cores salvas, usa o azul e o creme Mokka. */
export function makeTheme(brand) {
  const primary = isHex(brand?.primary) ? brand.primary : DARK_INK;
  const background = isHex(brand?.background) ? brand.background : BRAND_DEFAULTS.background;
  const darkPrimary = isHex(brand?.darkPrimary) ? brand.darkPrimary : isHex(brand?.primary) ? mix(primary, "#ffffff", 0.55) : CREAM;
  const tooltipBg = luminance(primary) < 0.3 ? primary : "#1d2330";
  return createTheme({
  cssVariables: { colorSchemeSelector: "class" },
  colorSchemes: {
    light: {
      palette: {
        primary: { main: primary, light: mix(primary, "#ffffff", 0.16), dark: mix(primary, "#000000", 0.3), contrastText: contrastOn(primary) },
        secondary: { main: "#5b6b77", contrastText: "#ffffff" },
        error: { main: "#e5484d" },
        warning: { main: "#f2911b", contrastText: "#ffffff" },
        success: { main: "#1fa463" },
        info: { main: "#1e8ef0" },
        background: { default: background, paper: "#ffffff" },
        text: { primary: "#111a1c", secondary: "#5f6b73" },
        divider: "rgba(17, 26, 28, 0.08)",
        action: { hover: "rgba(17, 26, 28, 0.04)", selected: "rgba(17, 26, 28, 0.06)" },
      },
    },
    dark: {
      palette: {
        primary: { main: darkPrimary, light: mix(darkPrimary, "#ffffff", 0.4), dark: mix(darkPrimary, "#000000", 0.12), contrastText: contrastOn(darkPrimary) === "#ffffff" ? "#ffffff" : luminance(primary) < 0.3 ? primary : "#111a1c" },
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
  shape: { borderRadius: 6.3 },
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
        root: { borderRadius: 11.2, padding: "5px 20px", minHeight: 42, whiteSpace: "nowrap", flexShrink: 0, border: "1px solid transparent" },
        sizeSmall: { minHeight: 34, padding: "3px 14px", borderRadius: 9 },
        contained: { borderColor: "transparent" },
        outlined: { borderColor: "var(--mui-palette-divider)", color: "var(--mui-palette-text-primary)", backgroundColor: "var(--mui-palette-background-paper)" },
        text: { paddingInline: 14 },
        sizeLarge: { borderRadius: 12.8 },
      },
    },
    MuiIconButton: { styleOverrides: { root: { borderRadius: 999 } } },
    MuiFab: { styleOverrides: { root: { borderRadius: 13.5, boxShadow: "none" } } },
    MuiPaper: {
      defaultProps: { elevation: 0 },
      styleOverrides: { root: { backgroundImage: "none" } },
    },
    MuiCard: {
      defaultProps: { variant: "outlined" },
      styleOverrides: { root: { borderRadius: 15, borderColor: "rgba(17, 26, 28, 0.06)" } },
    },
    MuiDialog: { styleOverrides: { paper: { borderRadius: 15 } } },
    // Botões do rodapé nunca quebram o texto: se não couberem lado a lado, descem para a linha de baixo.
    MuiDialogActions: {
      styleOverrides: {
        root: ({ theme }) => ({
          flexWrap: "wrap",
          gap: 12,
          "& > :not(style) ~ :not(style)": { marginLeft: 0 },
          [theme.breakpoints.down("sm")]: { "& > .MuiButton-root": { flex: "1 1 auto" } },
        }),
      },
    },
    MuiDialogTitle: { styleOverrides: { root: { fontSize: "1.35rem", fontWeight: 500, paddingTop: 22 } } },
    MuiMenu: { styleOverrides: { paper: { borderRadius: 10.5, marginTop: 6, boxShadow: "0 12px 40px rgba(15, 30, 40, 0.12)" } } },
    MuiPopover: { styleOverrides: { paper: { borderRadius: 12.8, boxShadow: "0 12px 40px rgba(15, 30, 40, 0.12)" } } },
    MuiChip: { styleOverrides: { root: { borderRadius: 8.2, fontWeight: 500 }, sizeSmall: { borderRadius: 6.8 } } },
    MuiTextField: { defaultProps: { fullWidth: true } },
    // Campos sem o "mini título" em cima: o rótulo fica dentro do campo como texto de apoio
    // e some quando o campo tem valor (ou quando aparece o placeholder do próprio campo).
    MuiFormControl: {
      defaultProps: { fullWidth: true },
      styleOverrides: {
        root: {
          "& > .MuiInputLabel-outlined.MuiInputLabel-shrink": { transform: "translate(14px, 16px) scale(1)", maxWidth: "calc(100% - 28px)", color: "var(--mui-palette-text-secondary)" },
          "& > .MuiInputLabel-outlined.MuiInputLabel-sizeSmall.MuiInputLabel-shrink": { transform: "translate(14px, 9px) scale(1)" },
          "& > .MuiInputLabel-outlined.MuiInputLabel-shrink.Mui-error": { color: "var(--mui-palette-error-main)" },
          "&:has(.MuiInputBase-adornedStart) > .MuiInputLabel-outlined.MuiInputLabel-shrink": { transform: "translate(44px, 16px) scale(1)", maxWidth: "calc(100% - 58px)" },
          "&:has(.MuiInputBase-adornedStart) > .MuiInputLabel-outlined.MuiInputLabel-sizeSmall.MuiInputLabel-shrink": { transform: "translate(44px, 9px) scale(1)" },
          "& > .MuiInputLabel-outlined.MuiFormLabel-filled, & > .MuiInputLabel-outlined.Mui-filled": { opacity: 0, visibility: "hidden" },
          "&:has(input[placeholder]:not([placeholder='']):placeholder-shown) > .MuiInputLabel-outlined.MuiInputLabel-shrink":
            { opacity: 0, visibility: "hidden" },
          "& .MuiOutlinedInput-notchedOutline > legend": { maxWidth: "0.01px !important", padding: "0 !important" },
          "& input:placeholder-shown, & textarea:placeholder-shown": { textOverflow: "ellipsis" },
        },
      },
    },
    MuiOutlinedInput: {
      styleOverrides: {
        root: { borderRadius: 8.2, backgroundColor: "var(--mui-palette-background-paper)" },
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
        paper: { borderRadius: 8.2, marginTop: 6, boxShadow: "0 12px 32px rgba(15,30,40,.14)" },
        listbox: { padding: 6, maxHeight: "min(50vh, 360px)" },
        option: { borderRadius: 5.2, minHeight: "44px !important" },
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
        list: { gap: 12 },
        scrollButtons: { borderRadius: 11.2 },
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
          borderRadius: 11.2,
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
        root: { gap: 12, borderRadius: 9.8 },
        grouped: { border: "1px solid var(--mui-palette-divider) !important", borderRadius: "9.8px !important", margin: "0 !important" },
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
    MuiListItemButton: { styleOverrides: { root: { borderRadius: 12.8 } } },
    MuiTooltip: { defaultProps: { arrow: true }, styleOverrides: { tooltip: { borderRadius: 5.2, fontSize: 13, backgroundColor: tooltipBg } } },
    MuiAlert: { styleOverrides: { root: { borderRadius: 10.5 } } },
    MuiLinearProgress: { styleOverrides: { root: { borderRadius: 999 }, bar: { borderRadius: 999 } } },
    MuiTableCell: { styleOverrides: { root: { borderColor: "var(--mui-palette-divider)" }, head: { fontSize: "0.85rem" } } },
    MuiSnackbarContent: { styleOverrides: { root: { borderRadius: 11.2 } } },
  },
});
}

export const theme = makeTheme();

export const INK = DARK_INK;

/** Fundos suaves dos cartões de tarefa (pêssego, azul, rosa, menta), em claro e escuro. */
export const PASTELS = [
  { light: "#fff3ea", dark: "rgba(255, 150, 80, 0.10)" },
  { light: "#ebf5fe", dark: "rgba(80, 160, 255, 0.10)" },
  { light: "#fdeefa", dark: "rgba(240, 110, 210, 0.10)" },
  { light: "#ebfaf1", dark: "rgba(60, 210, 140, 0.10)" },
];
