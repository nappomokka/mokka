// Admin: controle de todo o sistema (contas, fornecedores, categorias, especiais e registro de atividades).
import SettingsOutlined from "@mui/icons-material/SettingsOutlined";
import DeleteOutlineRounded from "@mui/icons-material/DeleteOutlineRounded";
import StarRounded from "@mui/icons-material/StarRounded";
import Alert from "@mui/material/Alert";
import Box from "@mui/material/Box";
import Button from "@mui/material/Button";
import Card from "@mui/material/Card";
import Divider from "@mui/material/Divider";
import IconButton from "@mui/material/IconButton";
import MenuItem from "@mui/material/MenuItem";
import Stack from "@mui/material/Stack";
import Tab from "@mui/material/Tab";
import Tabs from "@mui/material/Tabs";
import TextField from "@mui/material/TextField";
import Tooltip from "@mui/material/Tooltip";
import Typography from "@mui/material/Typography";
import { Fragment, useState } from "react";
import { Link, Route, Routes, useLocation, useNavigate } from "react-router-dom";
import { api } from "./api";
import { useSession } from "./App";
import { CategoriesPage, MembersPage } from "./Settings";
import { can, formatDate, formatDateTime, formatMoney, SUPPLIER_STATUS } from "./shared";
import { ConfirmDialog, DataTable, EmptyState, Loading, MobileRow, NoAccess, PageHeader, reloadOptions, StatusChip, useApi, useToast } from "./ui";

const SUPPLIER_CHIP = { ativo: { label: "Ativo", color: "success" }, inativo: { label: "Inativo", color: "default" }, bloqueado: { label: "Bloqueado", color: "error" } };

function SuppliersAdmin() {
  const toast = useToast();
  const navigate = useNavigate();
  const [q, setQ] = useState("");
  const { data, reload } = useApi(`/api/catalog?action=suppliers&q=${encodeURIComponent(q)}`);
  const [confirm, setConfirm] = useState(null);
  async function setStatus(s, status) {
    try {
      const res = await api("/api/catalog?action=supplier-status", { body: { id: s.id, status } });
      toast({ message: res.message });
      reload();
      reloadOptions();
    } catch (e) {
      toast({ message: e.message, severity: "error" });
    }
  }
  async function remove(s) {
    try {
      const res = await api("/api/catalog?action=supplier-delete", { body: { id: s.id } });
      toast({ message: res.message });
      reload();
      reloadOptions();
    } catch (e) {
      toast({ message: e.message, severity: e.code === "IN_USE" ? "warning" : "error" });
    }
  }
  const list = data?.suppliers ?? [];
  return (
    <Stack spacing={2}>
      <TextField size="small" placeholder="Buscar fornecedor" value={q} onChange={(e) => setQ(e.target.value)} sx={{ maxWidth: { md: 420 } }} />
      {!data ? (
        <Loading />
      ) : (
        <DataTable
          rows={list}
          onRowClick={(s) => navigate(`/fornecedores/${s.id}`)}
          columns={[
            { key: "name", label: "Fornecedor", render: (s) => <Typography sx={{ fontWeight: 600 }}>{s.tradeName ?? s.trade_name ?? s.name}</Typography> },
            { key: "category", label: "Categoria", render: (s) => s.categoryName ?? s.category_name ?? "—" },
            { key: "status", label: "Situação", render: (s) => <StatusChip status={s.status} map={SUPPLIER_CHIP} /> },
            {
              key: "actions",
              label: "",
              align: "right",
              render: (s) => (
                <Stack direction="row" spacing={1.5} sx={{ justifyContent: "flex-end" }} onClick={(e) => e.stopPropagation()}>
                  <TextField select size="small" value={s.status} onChange={(e) => setStatus(s, e.target.value)} sx={{ width: 150 }} slotProps={{ htmlInput: { "aria-label": "Situação" } }}>
                    {Object.entries(SUPPLIER_STATUS).map(([k, l]) => (
                      <MenuItem key={k} value={k}>
                        {l}
                      </MenuItem>
                    ))}
                  </TextField>
                  <Tooltip title="Excluir">
                    <IconButton aria-label="Excluir fornecedor" onClick={() => setConfirm(s)}>
                      <DeleteOutlineRounded />
                    </IconButton>
                  </Tooltip>
                </Stack>
              ),
            },
          ]}
          mobile={(s) => (
            <MobileRow
              title={s.tradeName ?? s.trade_name ?? s.name}
              subtitle={s.categoryName ?? s.category_name ?? ""}
              chip={<StatusChip status={s.status} map={SUPPLIER_CHIP} />}
              right={
                <IconButton
                  aria-label="Excluir fornecedor"
                  onClick={(e) => {
                    e.stopPropagation();
                    setConfirm(s);
                  }}
                >
                  <DeleteOutlineRounded />
                </IconButton>
              }
            />
          )}
        />
      )}
      <ConfirmDialog
        open={Boolean(confirm)}
        title={`Excluir ${confirm?.tradeName ?? confirm?.trade_name ?? confirm?.name ?? ""}?`}
        description="Só dá para excluir fornecedor sem compras no histórico. Com compras, use Bloqueado: some das listas de compra e mantém o histórico."
        confirmLabel="Excluir"
        color="error"
        onClose={() => setConfirm(null)}
        onConfirm={() => {
          const s = confirm;
          setConfirm(null);
          remove(s);
        }}
      />
    </Stack>
  );
}

function Specials() {
  const { data } = useApi("/api/tasks?action=specials");
  if (!data) return <Loading />;
  if (!data.specials.length)
    return (
      <Card>
        <EmptyState icon={<StarRounded />} title="Nada marcado ainda" description="Abra uma venda, despesa, compra, fornecedor ou produto e toque em Marcar como especial." />
      </Card>
    );
  const KIND = { receita: "Venda / receita", despesa: "Despesa", compra: "Compra", fornecedor: "Fornecedor", produto: "Produto" };
  return (
    <DataTable
      rows={data.specials}
      getKey={(r) => `${r.entity}-${r.id}`}
      onRowClick={(r) => (window.location.href = r.href)}
      columns={[
        { key: "title", label: "Registro", wrap: true, render: (r) => <Box><Typography sx={{ fontWeight: 600 }}><StarRounded sx={{ fontSize: 16, color: "#e0a100", verticalAlign: "-2px", mr: 0.5 }} />{r.title}</Typography>{r.note && <Typography variant="body2" color="text.secondary">{r.note}</Typography>}</Box> },
        { key: "kind", label: "Tipo", render: (r) => KIND[r.kind] ?? r.kind },
        { key: "date", label: "Data", render: (r) => formatDate(r.date) || "—" },
        { key: "amount", label: "Valor", align: "right", render: (r) => (r.amount !== null ? formatMoney(r.amount) : "—") },
        { key: "comments", label: "Comentários", align: "right" },
        { key: "markedBy", label: "Marcado", render: (r) => `${r.markedBy ?? "—"} · ${formatDate(r.markedAt)}` },
      ]}
      mobile={(r) => <MobileRow title={r.title} subtitle={`${KIND[r.kind] ?? r.kind}${r.date ? ` · ${formatDate(r.date)}` : ""}${r.comments ? ` · ${r.comments} comentário(s)` : ""}`} right={r.amount !== null ? <Typography sx={{ fontWeight: 650, whiteSpace: "nowrap" }}>{formatMoney(r.amount)}</Typography> : null} />}
    />
  );
}

const ACTION_LABEL = {
  create: "criou",
  update: "alterou",
  delete: "excluiu",
  cancel: "cancelou",
  confirm: "confirmou",
  receive: "recebeu",
  settle: "baixou",
  reverse: "estornou",
  comment: "comentou em",
  mark: "marcou como especial",
  unmark: "tirou o especial de",
  status: "mudou a situação de",
  block: "bloqueou a conta de",
  unblock: "desbloqueou a conta de",
  "delete-account": "excluiu a conta de",
  generate_barcodes: "gerou códigos internos de",
  compare: "fez uma",
  link_barcode: "ligou código de barras a",
  attach: "anexou documento em",
  delete_comment: "apagou comentário em",
  import_nfe: "importou NF-e em",
  login: "entrou",
};
const ENTITY_LABEL = { purchase: "compra", entry: "lançamento", supplier: "fornecedor", product: "produto", task: "tarefa", category: "categoria", membership: "acesso", account: "", company: "empresa", stock_movement: "estoque", supplier_catalog: "catálogo", invitation: "convite", quote: "cotação", produto: "produto" };

function Activity() {
  const { data } = useApi("/api/tasks?action=activity");
  if (!data) return <Loading />;
  return (
    <Card>
      {data.items.map((a, i) => (
        <Fragment key={a.id}>
          {i > 0 && <Divider />}
          <Stack direction="row" spacing={1.5} sx={{ px: { xs: 2, md: 2.5 }, py: 1.25, alignItems: "baseline" }}>
            <Typography variant="body2" color="text.secondary" sx={{ whiteSpace: "nowrap", minWidth: 128 }}>
              {formatDateTime(a.created_at)}
            </Typography>
            <Typography variant="body2" sx={{ minWidth: 0 }}>
              <b>{a.name ?? "Sistema"}</b> {ACTION_LABEL[a.action] ?? a.action} {ENTITY_LABEL[a.entity] ?? a.entity}
              {a.data?.name || a.data?.title || a.data?.number ? `${a.entity === "account" ? "" : " ·"} ${a.data.name ?? a.data.title ?? `#${a.data.number}`}` : ""}
            </Typography>
          </Stack>
        </Fragment>
      ))}
    </Card>
  );
}

export function Admin() {
  const { me } = useSession();
  const { pathname } = useLocation();
  if (!can(me.role, "admin")) return <NoAccess />;
  const tabs = [
    { to: "/admin", label: "Contas" },
    { to: "/admin/fornecedores", label: "Fornecedores" },
    { to: "/admin/categorias", label: "Categorias" },
    { to: "/admin/especiais", label: "Especiais" },
    { to: "/admin/atividade", label: "Atividade" },
  ];
  const value = tabs.find((t) => t.to !== "/admin" && pathname.startsWith(t.to))?.to ?? "/admin";
  return (
    <>
      <PageHeader
        title="Admin"
        subtitle="Controle de tudo: contas, fornecedores, categorias, registros especiais e quem fez o quê."
        actions={
          <Button variant="outlined" startIcon={<SettingsOutlined />} component={Link} to="/configuracoes">
            Dados da empresa
          </Button>
        }
      />
      <Tabs value={value} variant="scrollable" allowScrollButtonsMobile sx={{ mb: 3 }}>
        {tabs.map((t) => (
          <Tab key={t.to} value={t.to} label={t.label} component={Link} to={t.to} />
        ))}
      </Tabs>
      <Routes>
        <Route index element={<MembersPage />} />
        <Route path="fornecedores" element={<SuppliersAdmin />} />
        <Route path="categorias" element={<CategoriesPage />} />
        <Route path="especiais" element={<Specials />} />
        <Route path="atividade" element={<Activity />} />
      </Routes>
      <Alert severity="info" sx={{ mt: 3 }} className="no-print">
        Para marcar uma venda, despesa ou compra como especial, abra o registro e use o botão Marcar como especial. Os comentários ficam no fim de cada registro.
      </Alert>
    </>
  );
}
