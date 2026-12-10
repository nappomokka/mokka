// Assistente de IA: perguntas em português sobre os dados da empresa (contas, estoque, compras, DRE…).
import AddCommentOutlined from "@mui/icons-material/AddCommentOutlined";
import ArrowUpwardRounded from "@mui/icons-material/ArrowUpwardRounded";
import CloseRounded from "@mui/icons-material/CloseRounded";
import SmartToyOutlined from "@mui/icons-material/SmartToyOutlined";
import Alert from "@mui/material/Alert";
import Avatar from "@mui/material/Avatar";
import Box from "@mui/material/Box";
import Chip from "@mui/material/Chip";
import Drawer from "@mui/material/Drawer";
import IconButton from "@mui/material/IconButton";
import Stack from "@mui/material/Stack";
import TextField from "@mui/material/TextField";
import Tooltip from "@mui/material/Tooltip";
import Typography from "@mui/material/Typography";
import { Fragment, useEffect, useRef, useState } from "react";
import { api } from "./api";
import { useSession } from "./App";
import { can } from "./shared";

const KEY = "gestao-assistente";
const load = () => {
  try {
    return JSON.parse(sessionStorage.getItem(KEY) ?? "[]");
  } catch {
    return [];
  }
};

/** Markdown simples: parágrafos, listas com "-", e **negrito**. */
function Rich({ text }) {
  const blocks = [];
  let list = null;
  for (const raw of String(text).split("\n")) {
    const line = raw.trimEnd();
    const item = line.match(/^\s*[-•*]\s+(.*)$/) || line.match(/^\s*\d+[.)]\s+(.*)$/);
    if (item) {
      if (!list) {
        list = [];
        blocks.push({ type: "ul", items: list });
      }
      list.push(item[1]);
    } else {
      list = null;
      if (line.trim()) blocks.push({ type: "p", text: line.replace(/^#+\s*/, "") });
    }
  }
  const inline = (t) =>
    t.split(/(\*\*[^*]+\*\*)/g).map((part, i) =>
      part.startsWith("**") && part.endsWith("**") ? (
        <b key={i}>{part.slice(2, -2)}</b>
      ) : (
        <Fragment key={i}>{part}</Fragment>
      ),
    );
  return (
    <Box sx={{ "& p": { m: 0 }, "& p + p, & ul + p, & p + ul": { mt: 1 }, "& ul": { m: 0, pl: 2.5 }, "& li": { my: 0.25 } }}>
      {blocks.map((b, i) =>
        b.type === "ul" ? (
          <ul key={i}>
            {b.items.map((it, j) => (
              <li key={j}>{inline(it)}</li>
            ))}
          </ul>
        ) : (
          <p key={i}>{inline(b.text)}</p>
        ),
      )}
    </Box>
  );
}

function suggestions(role) {
  const s = [];
  if (can(role, "financeiro")) s.push("Quais contas estão atrasadas?", "Quanto vou pagar nos próximos 7 dias?");
  if (can(role, "relatorios") && can(role, "financeiro")) s.push("Como foi o resultado do mês passado?");
  if (can(role, "estoque")) s.push("O que está abaixo do mínimo?", "Quanto perdemos de estoque este mês?");
  if (can(role, "compras")) s.push("Quem vendeu picanha mais barato?");
  if (can(role, "fornecedores")) s.push("Quais fornecedores entregam na sexta?");
  return s.slice(0, 5);
}

export function AssistantDrawer({ open, onClose }) {
  const { me } = useSession();
  const [messages, setMessages] = useState(load);
  const [text, setText] = useState("");
  const [pending, setPending] = useState(false);
  const [error, setError] = useState(null);
  const [status, setStatus] = useState(null);
  const end = useRef(null);

  useEffect(() => {
    if (open && !status) api("/api/ai?action=status").then(setStatus).catch(() => setStatus({ configured: false }));
  }, [open, status]);
  useEffect(() => {
    try {
      sessionStorage.setItem(KEY, JSON.stringify(messages.slice(-30)));
    } catch {
      /* segue só em memória */
    }
    end.current?.scrollIntoView({ block: "end" });
  }, [messages, pending]);

  async function ask(question) {
    const q = (question ?? text).trim();
    if (!q || pending) return;
    const next = [...messages, { role: "user", content: q }];
    setMessages(next);
    setText("");
    setError(null);
    setPending(true);
    try {
      const r = await api("/api/ai?action=chat", { body: { messages: next } });
      setMessages((m) => [...m, { role: "assistant", content: r.answer }]);
    } catch (e) {
      setError(e.message);
    }
    setPending(false);
  }

  return (
    <Drawer anchor="right" open={open} onClose={onClose} slotProps={{ paper: { sx: { width: { xs: "100%", sm: 480 }, borderTopLeftRadius: { sm: 15 }, borderBottomLeftRadius: { sm: 15 } } } }}>
      <Stack sx={{ height: "100%" }}>
        <Stack direction="row" spacing={1.5} sx={{ alignItems: "center", px: 2, pt: "calc(12px + env(safe-area-inset-top))", pb: 1.5, borderBottom: 1, borderColor: "divider" }}>
          <Avatar sx={{ bgcolor: "primary.main", width: 38, height: 38 }}>
            <SmartToyOutlined fontSize="small" />
          </Avatar>
          <Box sx={{ flex: 1, minWidth: 0 }}>
            <Typography sx={{ fontWeight: 650 }}>Assistente</Typography>
            <Typography variant="body2" color="text.secondary" noWrap>
              Pergunte sobre contas, estoque, compras e resultado
            </Typography>
          </Box>
          {messages.length > 0 && (
            <Tooltip title="Nova conversa">
              <IconButton aria-label="Nova conversa" onClick={() => setMessages([])}>
                <AddCommentOutlined />
              </IconButton>
            </Tooltip>
          )}
          <IconButton aria-label="Fechar assistente" onClick={onClose}>
            <CloseRounded />
          </IconButton>
        </Stack>

        <Box sx={{ flex: 1, overflowY: "auto", px: 2, py: 2 }}>
          {status && !status.configured && (
            <Alert severity="warning" sx={{ mb: 2 }}>
              A IA ainda não está ligada. O administrador precisa colocar a chave ANTHROPIC_API_KEY nas variáveis de ambiente da Vercel.
            </Alert>
          )}
          {messages.length === 0 && (
            <Stack spacing={1.5}>
              <Typography color="text.secondary">Respondo com os números reais do sistema, dentro do que a sua função pode ver. Experimente:</Typography>
              <Stack direction="row" sx={{ flexWrap: "wrap", gap: 1.5 }}>
                {suggestions(me.role).map((s) => (
                  <Chip key={s} label={s} variant="outlined" onClick={() => ask(s)} disabled={status && !status.configured} />
                ))}
              </Stack>
            </Stack>
          )}
          <Stack spacing={1.5}>
            {messages.map((m, i) =>
              m.role === "user" ? (
                <Box key={i} sx={{ alignSelf: "flex-end", maxWidth: "85%", bgcolor: "primary.main", color: "primary.contrastText", px: 1.75, py: 1.1, borderRadius: "10.5px", borderBottomRightRadius: "3px" }}>
                  <Typography sx={{ whiteSpace: "pre-wrap" }}>{m.content}</Typography>
                </Box>
              ) : (
                <Box key={i} sx={{ alignSelf: "flex-start", maxWidth: "92%", bgcolor: "background.default", px: 1.75, py: 1.25, borderRadius: "10.5px", borderBottomLeftRadius: "3px" }}>
                  <Rich text={m.content} />
                </Box>
              ),
            )}
            {pending && (
              <Box sx={{ alignSelf: "flex-start", bgcolor: "background.default", px: 1.75, py: 1.25, borderRadius: "10.5px" }}>
                <Typography color="text.secondary">Consultando os dados…</Typography>
              </Box>
            )}
            {error && <Alert severity="error">{error}</Alert>}
            <div ref={end} />
          </Stack>
        </Box>

        <Box
          component="form"
          onSubmit={(e) => {
            e.preventDefault();
            ask();
          }}
          sx={{ p: 1.5, pb: "calc(12px + env(safe-area-inset-bottom))", borderTop: 1, borderColor: "divider" }}
        >
          <Stack direction="row" spacing={1.5} sx={{ alignItems: "flex-end" }}>
            <TextField
              placeholder="Pergunte algo…"
              value={text}
              multiline
              maxRows={5}
              onChange={(e) => setText(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter" && !e.shiftKey) {
                  e.preventDefault();
                  ask();
                }
              }}
              disabled={status && !status.configured}
            />
            <IconButton type="submit" aria-label="Enviar pergunta" disabled={pending || !text.trim()} sx={{ width: 48, height: 48, bgcolor: "primary.main", color: "primary.contrastText", "&:hover": { bgcolor: "primary.light" }, "&.Mui-disabled": { bgcolor: "action.disabledBackground" } }}>
              <ArrowUpwardRounded />
            </IconButton>
          </Stack>
        </Box>
      </Stack>
    </Drawer>
  );
}
