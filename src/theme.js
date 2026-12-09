import { createTheme } from "@mui/material/styles";
import ExpandMoreRounded from "@mui/icons-material/ExpandMoreRounded";

/**
 * Design system inspirado no Material Design 3:
 * cores tonais, superfícies em camadas, cantos arredondados e
 * tipografia Inter com números tabulares para valores.
 */
export const theme = createTheme({
  cssVariables: { colorSchemeSelector: "class" },
  colorSchemes: {
    light: {
      palette: {
        primary: { main: "#1b6b5a", light: "#4f9a86", dark: "#0f4c3f", contrastText: "#ffffff" },
        secondary: { main: "#4b635c", contrastText: "#ffffff" },
        error: { main: "#ba1a1a" },
        warning: { main: "#9a6200" },
        success: { main: "#2e7d32" },
        info: { main: "#2f6690" },
        background: { default: "#f5f8f6", paper: "#ffffff" },
        text: { primary: "#17201d", secondary: "#56635e" },
        divider: "rgba(23, 32, 29, 0.10)",
      },
    },
    dark: {
      palette: {
        primary: { main: "#84d6c0", light: "#a6e6d4", dark: "#4f9a86", contrastText: "#003829" },
        secondary: { main: "#b2ccc3", contrastText: "#1d352f" },
        error: { main: "#ffb4ab" },
        warning: { main: "#ffb95c" },
        success: { main: "#8bd68f" },
        info: { main: "#9ccaff" },
        background: { default: "#0e1412", paper: "#161d1b" },
        text: { primary: "#dee4e1", secondary: "#a3b0ab" },
        divider: "rgba(222, 228, 225, 0.12)",
      },
    },
  },
  shape: { borderRadius: 12 },
  typography: {
    fontFamily: '"Inter Variable", Inter, system-ui, -apple-system, "Segoe UI", Roboto, sans-serif',
    h1: { fontSize: "1.75rem", fontWeight: 650, letterSpacing: "-0.02em" },
    h2: { fontSize: "1.375rem", fontWeight: 650, letterSpacing: "-0.01em" },
    h3: { fontSize: "1.125rem", fontWeight: 600 },
    h4: { fontSize: "1rem", fontWeight: 600 },
    subtitle1: { fontWeight: 600 },
    button: { textTransform: "none", fontWeight: 600, letterSpacing: 0 },
  },
  components: {
    MuiCssBaseline: {
      styleOverrides: {
        body: { fontFeatureSettings: '"tnum" 1, "cv11" 1' },
      },
    },
    MuiButton: {
      defaultProps: { disableElevation: true },
      styleOverrides: { root: { borderRadius: 20, paddingInline: 20, minHeight: 40 } },
    },
    MuiIconButton: { styleOverrides: { root: { borderRadius: 12 } } },
    MuiFab: { styleOverrides: { root: { borderRadius: 16, boxShadow: "none" } } },
    MuiPaper: {
      defaultProps: { elevation: 0 },
      styleOverrides: { root: { backgroundImage: "none" } },
    },
    MuiCard: {
      defaultProps: { variant: "outlined" },
      styleOverrides: { root: { borderRadius: 16 } },
    },
    MuiDialog: { styleOverrides: { paper: { borderRadius: 24 } } },
    MuiChip: { styleOverrides: { root: { borderRadius: 8, fontWeight: 500 } } },
    MuiTextField: { defaultProps: { fullWidth: true } },
    MuiFormControl: { defaultProps: { fullWidth: true } },
    MuiOutlinedInput: { styleOverrides: { root: { borderRadius: 12 } } },
    // Seta própria nos selects, com respiro da borda (nunca a nativa colada no canto).
    MuiSelect: {
      defaultProps: { IconComponent: ExpandMoreRounded },
      styleOverrides: {
        select: { paddingRight: "48px !important" },
        icon: { right: 14, fontSize: 22, color: "var(--mui-palette-text-secondary)", transition: "transform .15s" },
        iconOpen: { transform: "rotate(180deg)" },
      },
    },
    MuiNativeSelect: {
      defaultProps: { IconComponent: ExpandMoreRounded },
      styleOverrides: {
        select: { paddingRight: "48px !important", appearance: "none" },
        icon: { right: 14, fontSize: 22, color: "var(--mui-palette-text-secondary)" },
      },
    },
    MuiTab: { styleOverrides: { root: { textTransform: "none", fontWeight: 600, minHeight: 48 } } },
    MuiListItemButton: { styleOverrides: { root: { borderRadius: 24 } } },
    MuiTooltip: { defaultProps: { arrow: true } },
    MuiAlert: { styleOverrides: { root: { borderRadius: 12 } } },
  },
});
