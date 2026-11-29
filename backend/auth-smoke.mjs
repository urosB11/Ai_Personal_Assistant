// Diagnóstico rápido: prueba el handshake de autenticación del WebSocket
import WebSocket from "ws";

const code = process.argv[2] ?? "123456";
const ws = new WebSocket("ws://127.0.0.1:8787/api/voice");
const timeout = setTimeout(() => {
  console.log("TIMEOUT: no hubo respuesta en 5s");
  process.exit(1);
}, 5000);
ws.on("open", () => {
  ws.send(JSON.stringify({ type: "authenticate", pairingCode: code }));
});
ws.on("message", (data) => {
  const parsed = JSON.parse(data.toString());
  console.log("Respuesta:", data.toString());
  if (parsed.type === "auth.required") return; // saludo inicial, seguir esperando
  clearTimeout(timeout);
  process.exit(parsed.type === "authenticated" ? 0 : 2);
});
ws.on("error", (err) => {
  console.log("ERROR de conexión WS:", err.message);
  clearTimeout(timeout);
  process.exit(1);
});
