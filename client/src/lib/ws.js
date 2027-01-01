import { api } from "./api.js";

const WS_BASE = (import.meta.env.VITE_WS_URL || "").replace(/\/$/, "");
const MAX_RECONNECT_ATTEMPTS = 5;

function buildWsUrl(interviewId, ticket) {
  const path = `/ws/interviews/${encodeURIComponent(interviewId)}?ticket=${encodeURIComponent(ticket)}`;
  if (WS_BASE) {
    return `${WS_BASE}${path}`;
  }
  const protocol = window.location.protocol === "https:" ? "wss:" : "ws:";
  return `${protocol}//${window.location.host}${path}`;
}

export function createInterviewSocket({
  interviewId,
  onStatusChange,
  onMessage,
  onError,
}) {
  let ws = null;
  let closedManually = false;
  let reconnectAttempts = 0;
  let reconnectTimer = null;

  const setStatus = (status) => {
    if (onStatusChange) onStatusChange(status);
  };

  const scheduleReconnect = () => {
    if (closedManually || reconnectAttempts >= MAX_RECONNECT_ATTEMPTS) {
      setStatus("disconnected");
      if (!closedManually && onError) {
        onError("Live connection lost. Click Reconnect to resume your session.");
      }
      return;
    }
    const delayMs = Math.min(1000 * Math.pow(2, reconnectAttempts), 10000);
    reconnectAttempts += 1;
    setStatus("reconnecting");
    reconnectTimer = setTimeout(() => {
      connect();
    }, delayMs);
  };

  async function connect() {
    if (closedManually) return;
    clearTimeout(reconnectTimer);
    setStatus(reconnectAttempts > 0 ? "reconnecting" : "connecting");

    let ticket;
    try {
      const data = await api.post(`/api/interviews/${interviewId}/ws-ticket`);
      ticket = data.ticket;
    } catch (err) {
      setStatus("disconnected");
      if (onError) {
        onError(err?.message || "Failed to authenticate live interview socket.");
      }
      if (err?.status !== 401 && err?.status !== 404) {
        scheduleReconnect();
      }
      return;
    }

    if (closedManually) return;

    const url = buildWsUrl(interviewId, ticket);
    ws = new WebSocket(url);

    ws.onopen = () => {
      reconnectAttempts = 0;
      setStatus("connected");
    };

    ws.onmessage = (event) => {
      try {
        const parsed = JSON.parse(event.data);
        if (onMessage) onMessage(parsed);
      } catch {
        if (onError) onError("Received malformed message from interview server.");
      }
    };

    ws.onerror = () => {
      // Transient disconnects are handled cleanly by onclose + reconnect backoff
    };

    ws.onclose = (event) => {
      ws = null;
      if (closedManually) {
        setStatus("disconnected");
        return;
      }
      // Do not retry on intentional server rejection or clean close
      if (event.code === 1000 || event.code === 1008 || event.code === 4001 || event.code === 4003) {
        setStatus("disconnected");
        return;
      }
      scheduleReconnect();
    };
  }

  connect();

  return {
    send(payload) {
      if (!ws || ws.readyState !== WebSocket.OPEN) {
        return false;
      }
      ws.send(JSON.stringify(payload));
      return true;
    },
    reconnect() {
      reconnectAttempts = 0;
      if (ws) {
        ws.onclose = null;
        ws.close();
        ws = null;
      }
      connect();
    },
    close() {
      closedManually = true;
      clearTimeout(reconnectTimer);
      if (ws) {
        ws.close(1000, "Client closed");
        ws = null;
      }
      setStatus("disconnected");
    },
  };
}
