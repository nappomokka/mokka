// Conta sem acesso à empresa: aceita convites pendentes ou orienta a pedir um.
import GroupAddRounded from "@mui/icons-material/GroupAddRounded";
import Alert from "@mui/material/Alert";
import Box from "@mui/material/Box";
import Button from "@mui/material/Button";
import Card from "@mui/material/Card";
import Stack from "@mui/material/Stack";
import Typography from "@mui/material/Typography";
import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { api } from "./api";
import { signOut, useSession } from "./App";
import { BrandMark } from "./AuthPages";
import { ROLE_LABELS } from "./shared";

export function NoCompany() {
  const { me, refresh } = useSession();
  const navigate = useNavigate();
  const [invites, setInvites] = useState(null);
  const [error, setError] = useState(null);
  const [pending, setPending] = useState(false);
  useEffect(() => {
    api("/api/members?action=pending")
      .then((d) => setInvites(d.invites))
      .catch(() => setInvites([]));
  }, []);
  async function accept(id) {
    setPending(true);
    try {
      await api("/api/members?action=accept", { body: { id } });
      await refresh();
      navigate("/inicio", { replace: true });
    } catch (e) {
      setError(e.message);
      setPending(false);
    }
  }
  return (
    <Box sx={{ minHeight: "100dvh", px: { xs: 2.5, sm: 4 }, py: { xs: 3, sm: 5 } }}>
      <Stack direction="row" sx={{ justifyContent: "space-between", alignItems: "center", mb: { xs: 4, sm: 6 } }}>
        <BrandMark />
        <Button color="inherit" onClick={() => signOut()}>
          Sair
        </Button>
      </Stack>
      <Box sx={{ maxWidth: 560, mx: "auto" }}>
        <Typography variant="h1">Olá, {me.user.name.split(" ")[0]}</Typography>
        {error && (
          <Alert severity="error" sx={{ mt: 2 }}>
            {error}
          </Alert>
        )}
        {invites === null ? null : invites.length > 0 ? (
          <Card sx={{ p: 2.5, mt: 3 }}>
            <Stack direction="row" spacing={1.5} sx={{ alignItems: "center", mb: 1.5 }}>
              <GroupAddRounded color="primary" />
              <Typography variant="h3">Você tem um convite</Typography>
            </Stack>
            <Stack spacing={1.5}>
              {invites.map((inv) => (
                <Stack key={inv.id} direction="row" spacing={2} sx={{ alignItems: "center", justifyContent: "space-between" }}>
                  <Box>
                    <Typography sx={{ fontWeight: 600 }}>{inv.company}</Typography>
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
          </Card>
        ) : (
          <Typography color="text.secondary" sx={{ mt: 2 }}>
            Sua conta ainda não tem acesso. Peça ao responsável para enviar um convite para <strong>{me.user.email}</strong> e abra o link recebido.
          </Typography>
        )}
      </Box>
    </Box>
  );
}
