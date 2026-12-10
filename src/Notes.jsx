// Comentários e "especial" em lançamentos, compras, fornecedores, produtos e tarefas.
import DeleteOutlineRounded from "@mui/icons-material/DeleteOutlineRounded";
import SendRounded from "@mui/icons-material/SendRounded";
import StarRounded from "@mui/icons-material/StarRounded";
import StarBorderRounded from "@mui/icons-material/StarBorderRounded";
import Avatar from "@mui/material/Avatar";
import Box from "@mui/material/Box";
import Button from "@mui/material/Button";
import IconButton from "@mui/material/IconButton";
import InputAdornment from "@mui/material/InputAdornment";
import Stack from "@mui/material/Stack";
import TextField from "@mui/material/TextField";
import Tooltip from "@mui/material/Tooltip";
import Typography from "@mui/material/Typography";
import { useState } from "react";
import { api } from "./api";
import { formatDateTime, initials } from "./shared";
import { Section, useApi, useToast } from "./ui";

/** Estrela pequena para listas. */
export function SpecialStar({ show, sx }) {
  if (!show) return null;
  return (
    <Tooltip title="Especial">
      <StarRounded aria-label="Especial" sx={{ fontSize: 18, color: "#e0a100", verticalAlign: "-3px", ml: 0.5, ...sx }} />
    </Tooltip>
  );
}

/** Botão do administrador para marcar/desmarcar como especial. */
export function SpecialButton({ entity, id, special, canMark, onChange }) {
  const toast = useToast();
  const [pending, setPending] = useState(false);
  if (!canMark && !special) return null;
  async function toggle() {
    setPending(true);
    try {
      const res = await api("/api/tasks?action=mark", { body: { entity, id, special: !special } });
      toast({ message: res.message });
      onChange?.();
    } catch (e) {
      toast({ message: e.message, severity: "error" });
    }
    setPending(false);
  }
  if (!canMark) {
    return (
      <Stack direction="row" spacing={0.75} sx={{ alignItems: "center", color: "#b07f00" }}>
        <StarRounded fontSize="small" />
        <Typography variant="body2" sx={{ fontWeight: 600 }}>
          Especial
        </Typography>
      </Stack>
    );
  }
  return (
    <Button
      variant={special ? "contained" : "outlined"}
      disabled={pending}
      onClick={toggle}
      startIcon={special ? <StarRounded /> : <StarBorderRounded />}
      sx={special ? { bgcolor: "#f3b300", color: "#2a1f00", "&:hover": { bgcolor: "#e0a100" } } : undefined}
    >
      {special ? "Especial" : "Marcar como especial"}
    </Button>
  );
}

/** Painel completo: especial (admin) + comentários. */
export function NotesPanel({ entity, id, title = "Comentários", hideSpecial = false }) {
  const { data, reload } = useApi(`/api/tasks?action=comments&entity=${entity}&id=${id}`);
  const [text, setText] = useState("");
  const [pending, setPending] = useState(false);
  const toast = useToast();
  async function send(e) {
    e?.preventDefault();
    if (!text.trim()) return;
    setPending(true);
    try {
      await api("/api/tasks?action=comment", { body: { entity, id, body: text } });
      setText("");
      reload();
    } catch (err) {
      toast({ message: err.message, severity: "error" });
    }
    setPending(false);
  }
  async function remove(commentId) {
    try {
      await api("/api/tasks?action=comment-delete", { body: { id: commentId } });
      reload();
    } catch (err) {
      toast({ message: err.message, severity: "error" });
    }
  }
  return (
    <Section title={title} action={!hideSpecial && data ? <SpecialButton entity={entity} id={id} special={data.special} canMark={data.canMark} onChange={reload} /> : null}>
      <Stack spacing={1.5}>
        {data?.comments?.length === 0 && (
          <Typography variant="body2" color="text.secondary">
            Nenhum comentário ainda.
          </Typography>
        )}
        {data?.comments?.map((c) => (
          <Stack key={c.id} direction="row" spacing={1.5} sx={{ alignItems: "flex-start" }}>
            <Avatar src={c.image ?? undefined} sx={{ width: 32, height: 32, fontSize: 13, bgcolor: "secondary.main" }}>
              {initials(c.name)}
            </Avatar>
            <Box sx={{ flex: 1, minWidth: 0, bgcolor: "action.hover", borderRadius: "8.2px", px: 1.5, py: 1 }}>
              <Stack direction="row" spacing={1} sx={{ alignItems: "baseline", justifyContent: "space-between" }}>
                <Typography variant="body2" sx={{ fontWeight: 600 }}>
                  {c.name}
                </Typography>
                <Typography variant="caption" color="text.secondary" sx={{ whiteSpace: "nowrap" }}>
                  {formatDateTime(c.createdAt)}
                </Typography>
              </Stack>
              <Typography variant="body2" sx={{ whiteSpace: "pre-wrap", mt: 0.25 }}>
                {c.body}
              </Typography>
            </Box>
            {c.canDelete && (
              <IconButton size="small" aria-label="Apagar comentário" onClick={() => remove(c.id)}>
                <DeleteOutlineRounded fontSize="small" />
              </IconButton>
            )}
          </Stack>
        ))}
        <Box component="form" onSubmit={send}>
          <TextField
            placeholder="Escreva um comentário"
            value={text}
            onChange={(e) => setText(e.target.value)}
            multiline
            maxRows={6}
            onKeyDown={(e) => {
              if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) send(e);
            }}
            slotProps={{
              input: {
                endAdornment: (
                  <InputAdornment position="end">
                    <IconButton aria-label="Enviar comentário" type="submit" disabled={pending || !text.trim()} color="primary">
                      <SendRounded />
                    </IconButton>
                  </InputAdornment>
                ),
              },
            }}
          />
        </Box>
      </Stack>
    </Section>
  );
}
