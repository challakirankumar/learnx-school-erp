"use client";
// Live Classroom transport — join / SSE tickets / event stream / commands.
//
// All requests are same-origin: the Next.js catch-all proxy (or the gateway's
// XTransformPort rule) forwards /api/* to Express :3001. SSE frames stream
// through both hops (the proxy passes the upstream body untouched).
//
// Identity: staff/students authenticate with the standard Bearer token; a
// guest who holds only the join link gets a per-participant live token issued
// at join. SSE needs a URL-safe secret, so every stream opens with a fresh
// 60-second one-time ticket — the bearer never lands in a URL or log line.

export type JoinResult = {
  participant_id: number;
  token: string;
  status: "waiting" | "admitted";
  role: string;
  display_name: string;
  reused?: boolean;
};

export type PublicRoom = {
  code: string; title: string; status: string;
  host_name: string; waiting_room: boolean; locked: boolean;
  chat_open: boolean; presenting: boolean;
  grade?: string | null; subject?: string | null;
  started_at?: string | null; ended_at?: string | null;
  admitted: number; waiting: number;
};

const PORT_Q = "XTransformPort=3001";
const sesKey = (code: string) => `live:${code}`;

export function savedSession(code: string): { participant_id: number; token: string; status: string; role: string; display_name: string } | null {
  try {
    const raw = sessionStorage.getItem(sesKey(code));
    return raw ? JSON.parse(raw) : null;
  } catch { return null; }
}
function saveSession(code: string, j: JoinResult) {
  try {
    sessionStorage.setItem(sesKey(code), JSON.stringify({
      participant_id: j.participant_id, token: j.token, status: j.status,
      role: j.role, display_name: j.display_name,
    }));
  } catch { /* private mode — reconnect falls back to fresh join */ }
}
function clearSession(code: string) { try { sessionStorage.removeItem(sesKey(code)); } catch { } }

function authHeaders(): Record<string, string> {
  const h: Record<string, string> = { "Content-Type": "application/json" };
  try {
    const t = localStorage.getItem("learnx_token");
    if (t) h["Authorization"] = `Bearer ${t}`;
  } catch { /* noop */ }
  return h;
}

async function livePost<T = any>(code: string, path: string, body?: any, extraHeaders?: Record<string, string>): Promise<T> {
  const url = `/api/live/rooms/${code}${path}?${PORT_Q}&_=${Date.now()}`;
  const res = await fetch(url, {
    method: "POST",
    headers: { ...authHeaders(), ...(extraHeaders || {}) },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  let payload: any = null;
  try { payload = await res.json(); } catch { payload = null; }
  if (!res.ok || payload?.ok === false) throw new Error(payload?.error || `Request failed (${res.status})`);
  return payload as T;
}

export async function fetchRoomInfo(code: string): Promise<PublicRoom | null> {
  try {
    const res = await fetch(`/api/live/rooms/${encodeURIComponent(code)}?${PORT_Q}&_=${Date.now()}`, { cache: "no-store" });
    if (res.status === 404) return null;
    const payload = await res.json();
    if (payload?.ok === false) return null;
    return payload.room as PublicRoom;
  } catch { return null; }
}

export async function joinRoom(code: string, displayName?: string): Promise<JoinResult> {
  const out = await livePost<JoinResult>(code, "/join", displayName ? { display_name: displayName } : {});
  saveSession(code, out);
  return out;
}

async function fetchTicket(code: string): Promise<string> {
  const ses = savedSession(code);
  const extra: Record<string, string> = {};
  if (ses?.token) extra["x-live-token"] = ses.token;
  const out = await livePost<{ ticket: string }>(code, "/ticket", undefined, extra);
  return out.ticket;
}

/** In-room command (chat/state/vote/signal/host powers). Uses the live token
 *  from this tab's session (plus the Bearer for staff). */
export function cmd<T = any>(code: string, path: string, body?: any): Promise<T> {
  const ses = savedSession(code);
  const extra: Record<string, string> = {};
  if (ses?.token) extra["x-live-token"] = ses.token;
  return livePost<T>(code, path, body, extra);
}

export const LIVE_EVENTS = [
  "hello", "participants", "me", "chat", "qa", "qa_update", "qa_new",
  "poll", "poll_live", "poll_results", "quiz", "quiz_question", "quiz_results",
  "quiz_final", "signal", "presentation", "room", "hand_raised", "speaking", "ping",
] as const;
export type LiveEventName = (typeof LIVE_EVENTS)[number];

export type StreamHandle = {
  close: () => void;
  /** re-join fresh (used after deny/leave) */
  reset: () => void;
};

export function clearLiveSession(code: string) { clearSession(code); }

/** Opens the SSE stream with automatic reconnect: each (re)connect fetches a
 *  fresh one-time ticket, then the server's `hello` resyncs full state. The
 *  browser's built-in EventSource retry would reuse a dead ticket, so the
 *  loop is managed here instead. */
export function openEvents(
  code: string,
  onEvent: (name: LiveEventName, data: any) => void,
  onStatus: (s: "connecting" | "online" | "reconnecting" | "offline") => void,
): StreamHandle {
  let es: EventSource | null = null;
  let closed = false;
  let attempts = 0;
  let timer: any = null;
  let lastEventAt = Date.now();

  const markAlive = () => { lastEventAt = Date.now(); };

  const attach = (es0: EventSource) => {
    for (const name of LIVE_EVENTS) {
      es0.addEventListener(name, (ev: MessageEvent) => {
        attempts = 0;
        markAlive();
        if (name === "ping") return; // liveness only — nothing to reduce
        try {
          const w = window as any;
          if (!w.__liveEvents) w.__liveEvents = [];
          w.__liveEvents.push([name, Date.now()]);
          if (w.__liveEvents.length > 200) w.__liveEvents.splice(0, w.__liveEvents.length - 200);
        } catch { /* diag only */ }
        try { onEvent(name as LiveEventName, JSON.parse((ev as MessageEvent).data)); }
        catch { /* malformed frame — skip */ }
      });
    }
    es0.onopen = () => { attempts = 0; markAlive(); onStatus("online"); };
    es0.onerror = () => {
      try { es0.close(); } catch { /* noop */ }
      if (closed) return;
      onStatus("reconnecting");
      attempts += 1;
      if (attempts > 20) { onStatus("offline"); attempts = 8; }
      timer = setTimeout(attach, Math.min(1500 * attempts, 5000));
    };
  };

  // Silence watchdog: a stream that dies silently (half-open socket, a proxy
  // that stops forwarding) never fires onerror — EventSource just sits there.
  // The server pings every 8s, so >11s of silence means the stream is dead:
  // force-close and re-enter through the normal reconnect path (hello resyncs).
  const watchdog = setInterval(() => {
    if (closed) { clearInterval(watchdog); return; }
    if (Date.now() - lastEventAt > 11_000) {
      try { es?.close(); } catch { /* noop */ }
      if (closed) return;
      onStatus("reconnecting");
      start();
    }
  }, 3_000);

  const start = () => {
    if (closed) return;
    onStatus("connecting");
    markAlive();
    fetchTicket(code)
      .then((ticket) => {
        if (closed) return;
        es = new EventSource(`/api/live/rooms/${code}/events?${PORT_Q}&ticket=${encodeURIComponent(ticket)}`);
        attach(es);
      })
      .catch(() => {
        if (closed) return;
        attempts += 1;
        onStatus(attempts > 6 ? "offline" : "reconnecting");
        timer = setTimeout(start, Math.min(1500 * attempts, 5000));
      });
  };
  start();

  return {
    close: () => {
      closed = true;
      clearInterval(watchdog);
      if (timer) clearTimeout(timer);
      try { es?.close(); } catch { /* noop */ }
    },
    reset: () => { attempts = 0; },
  };
}
