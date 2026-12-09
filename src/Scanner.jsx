// Leitura de código de barras pela câmera do celular.
// Usa o leitor nativo do navegador quando existe (Android/Chrome) e o ZXing nos demais (iPhone/Safari).
// Só funciona em HTTPS ou localhost; sem câmera ou sem permissão, a tela oferece a digitação.
import CameraswitchRounded from "@mui/icons-material/CameraswitchRounded";
import Alert from "@mui/material/Alert";
import Box from "@mui/material/Box";
import Card from "@mui/material/Card";
import IconButton from "@mui/material/IconButton";
import Typography from "@mui/material/Typography";
import { useEffect, useRef, useState } from "react";

const FORMATS = ["ean_13", "ean_8", "upc_a", "upc_e", "code_128", "code_39", "itf", "qr_code"];

export default function Scanner({ paused, onCode, onUnavailable }) {
  const video = useRef(null);
  const [error, setError] = useState(null);
  const [facing, setFacing] = useState("environment");
  const [ready, setReady] = useState(false);
  const pausedRef = useRef(paused);
  const lastRef = useRef({ code: "", at: 0 });
  const onCodeRef = useRef(onCode);
  const onUnavailableRef = useRef(onUnavailable);
  pausedRef.current = paused;
  onCodeRef.current = onCode;
  onUnavailableRef.current = onUnavailable;

  useEffect(() => {
    let stream;
    let stopped = false;
    let timer;
    let zxingControls;

    const emit = (code) => {
      if (!code || pausedRef.current) return;
      const now = Date.now();
      // Evita leitura duplicada do mesmo código em sequência.
      if (code === lastRef.current.code && now - lastRef.current.at < 2500) return;
      lastRef.current = { code, at: now };
      if (navigator.vibrate) navigator.vibrate(60);
      onCodeRef.current(code);
    };

    async function start() {
      setError(null);
      setReady(false);
      if (!window.isSecureContext || !navigator.mediaDevices?.getUserMedia) {
        setError("A câmera só funciona com o site em HTTPS. Digite o código abaixo.");
        onUnavailableRef.current?.();
        return;
      }
      try {
        stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: facing }, width: { ideal: 1280 }, height: { ideal: 720 } }, audio: false });
      } catch (e) {
        const denied = e?.name === "NotAllowedError" || e?.name === "SecurityError";
        setError(denied ? "Permissão da câmera negada. Libere nas configurações do navegador ou digite o código abaixo." : "Não foi possível abrir a câmera neste aparelho. Digite o código abaixo.");
        onUnavailableRef.current?.();
        return;
      }
      if (stopped) return stream.getTracks().forEach((t) => t.stop());
      video.current.srcObject = stream;
      await video.current.play().catch(() => {});
      setReady(true);

      if ("BarcodeDetector" in window) {
        let supported = FORMATS;
        try {
          const available = await window.BarcodeDetector.getSupportedFormats();
          supported = FORMATS.filter((f) => available.includes(f));
        } catch {
          /* usa a lista padrão */
        }
        const detector = new window.BarcodeDetector({ formats: supported });
        const tick = async () => {
          if (stopped) return;
          if (!pausedRef.current && video.current?.readyState >= 2) {
            try {
              const codes = await detector.detect(video.current);
              if (codes[0]?.rawValue) emit(codes[0].rawValue);
            } catch {
              /* quadro sem código */
            }
          }
          timer = setTimeout(tick, 180);
        };
        tick();
        return;
      }

      const { BrowserMultiFormatReader } = await import("@zxing/browser");
      if (stopped) return;
      const reader = new BrowserMultiFormatReader();
      zxingControls = await reader.decodeFromVideoElement(video.current, (result) => {
        if (result) emit(result.getText());
      });
    }

    start();
    return () => {
      stopped = true;
      clearTimeout(timer);
      zxingControls?.stop();
      stream?.getTracks().forEach((t) => t.stop());
    };
  }, [facing]);

  if (error) return <Alert severity="warning">{error}</Alert>;

  return (
    <Card sx={{ position: "relative", overflow: "hidden", bgcolor: "#000", aspectRatio: "4 / 3" }}>
      <Box component="video" ref={video} muted playsInline sx={{ width: "100%", height: "100%", objectFit: "cover", display: "block", opacity: paused ? 0.35 : 1 }} />
      <Box
        aria-hidden
        sx={{
          position: "absolute",
          left: "12%",
          right: "12%",
          top: "34%",
          bottom: "34%",
          border: "3px solid rgba(255,255,255,.9)",
          borderRadius: 3,
          boxShadow: "0 0 0 9999px rgba(0,0,0,.28)",
        }}
      />
      <Typography sx={{ position: "absolute", left: 0, right: 0, bottom: 12, textAlign: "center", color: "#fff", fontWeight: 600, textShadow: "0 1px 4px rgba(0,0,0,.6)" }}>
        {!ready ? "Abrindo a câmera…" : paused ? "Leitura pausada" : "Centralize o código no quadro"}
      </Typography>
      <IconButton
        aria-label="Trocar câmera"
        onClick={() => setFacing((f) => (f === "environment" ? "user" : "environment"))}
        sx={{ position: "absolute", top: 8, right: 8, bgcolor: "rgba(0,0,0,.45)", color: "#fff", "&:hover": { bgcolor: "rgba(0,0,0,.6)" } }}
      >
        <CameraswitchRounded />
      </IconButton>
    </Card>
  );
}
