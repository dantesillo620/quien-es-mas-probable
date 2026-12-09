"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { DEFAULT_QUESTIONS } from "@/lib/questions";
import { crownRanking, type RoomState } from "@/lib/types";

type State = RoomState;
type Session = { code: string; playerId: string; token: string; hostKey?: string; name: string };

const storageKey = (code: string) => `qmp:${code}`;

async function api(body: unknown) {
  const res = await fetch("/api/room", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error ?? "Algo salió mal");
  return data;
}

export default function App() {
  const [initialCode, setInitialCode] = useState(
    () => new URLSearchParams(window.location.search).get("sala")?.toUpperCase() ?? "",
  );
  const [session, setSession] = useState<Session | null>(() => {
    const saved = initialCode ? localStorage.getItem(storageKey(initialCode)) : null;
    return saved ? (JSON.parse(saved) as Session) : null;
  });

  const enter = (s: Session) => {
    localStorage.setItem(storageKey(s.code), JSON.stringify(s));
    window.history.replaceState(null, "", `/?sala=${s.code}`);
    setSession(s);
  };

  const leave = () => {
    if (session) localStorage.removeItem(storageKey(session.code));
    window.history.replaceState(null, "", "/");
    setInitialCode("");
    setSession(null);
  };

  return (
    <main className="flex-1 w-full max-w-xl mx-auto px-4 py-8 flex flex-col">
      <header className="text-center mb-8">
        <h1 className="text-3xl sm:text-4xl font-black tracking-tight">
          ¿Quién es más probable<span className="text-amber-300">…</span>?
        </h1>
      </header>
      {session ? (
        <Game session={session} onLeave={leave} />
      ) : (
        <Start initialCode={initialCode} onEnter={enter} />
      )}
    </main>
  );
}

/* ---------------- Inicio: crear o unirse ---------------- */

function Start({ initialCode, onEnter }: { initialCode: string; onEnter: (s: Session) => void }) {
  const [mode, setMode] = useState<"join" | "create">("join");
  const [name, setName] = useState(() => localStorage.getItem("qmp:name") ?? "");
  const [code, setCode] = useState(initialCode);
  const [questions, setQuestions] = useState(DEFAULT_QUESTIONS.join("\n"));
  const [shuffle, setShuffle] = useState(true);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError("");
    setBusy(true);
    localStorage.setItem("qmp:name", name.trim());
    try {
      if (mode === "create") {
        let qs = questions.split("\n").map((q) => q.trim()).filter(Boolean);
        if (shuffle) qs = [...qs].sort(() => Math.random() - 0.5);
        const d = await api({ action: "create", name, questions: qs });
        onEnter({ code: d.code, playerId: d.playerId, token: d.token, hostKey: d.hostKey, name: name.trim() });
      } else {
        const d = await api({ action: "join", name, code });
        onEnter({ code: d.code, playerId: d.playerId, token: d.token, name: name.trim() });
      }
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="card">
      <div className="grid grid-cols-2 gap-1 p-1 rounded-2xl bg-black/30 mb-6">
        {(["join", "create"] as const).map((m) => (
          <button
            key={m}
            type="button"
            onClick={() => setMode(m)}
            className={`py-2.5 rounded-xl font-bold transition ${
              mode === m ? "bg-white text-violet-900" : "text-white/70 hover:text-white"
            }`}
          >
            {m === "join" ? "Unirme" : "Crear sala"}
          </button>
        ))}
      </div>

      <form onSubmit={submit} className="flex flex-col gap-4">
        <label className="flex flex-col gap-1.5">
          <span className="label">Tu nombre</span>
          <input
            className="input"
            value={name}
            onChange={(e) => setName(e.target.value)}
            maxLength={24}
            placeholder="Ej. Dante"
            required
          />
        </label>

        {mode === "join" ? (
          <label className="flex flex-col gap-1.5">
            <span className="label">Código de la sala</span>
            <input
              className="input text-center text-3xl tracking-[0.4em] pl-[0.4em] uppercase font-black"
              value={code}
              onChange={(e) => setCode(e.target.value.toUpperCase().replace(/[^A-Z]/g, "").slice(0, 4))}
              placeholder="ABCD"
              inputMode="text"
              autoCapitalize="characters"
              required
            />
          </label>
        ) : (
          <>
            <label className="flex flex-col gap-1.5">
              <span className="label">Preguntas (una por línea)</span>
              <textarea
                className="input min-h-56 text-sm leading-relaxed"
                value={questions}
                onChange={(e) => setQuestions(e.target.value)}
              />
            </label>
            <label className="flex items-center gap-2 text-sm text-white/80">
              <input type="checkbox" checked={shuffle} onChange={(e) => setShuffle(e.target.checked)} className="size-4 accent-amber-300" />
              Revolver el orden de las preguntas
            </label>
          </>
        )}

        {error && <p className="text-rose-200 bg-rose-500/20 rounded-xl px-3 py-2 text-sm">{error}</p>}

        <button className="btn-primary" disabled={busy}>
          {busy ? "Un momento…" : mode === "join" ? "Entrar" : "Crear sala"}
        </button>
      </form>
    </div>
  );
}

/* ---------------- Juego ---------------- */

function Game({ session, onLeave }: { session: Session; onLeave: () => void }) {
  const [state, setState] = useState<State | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const isHost = !!session.hostKey;
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const refresh = useCallback(async () => {
    try {
      const res = await fetch(`/api/room/${session.code}?playerId=${session.playerId}`, { cache: "no-store" });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error ?? "Error");
        if (res.status === 404) setState(null);
        return;
      }
      setError("");
      setState(data);
    } catch {
      setError("Sin conexión, reintentando…");
    }
  }, [session.code, session.playerId]);

  useEffect(() => {
    let alive = true;
    const loop = async () => {
      if (!alive) return;
      if (document.visibilityState === "visible") await refresh();
      timer.current = setTimeout(loop, 1500);
    };
    loop();
    return () => {
      alive = false;
      if (timer.current) clearTimeout(timer.current);
    };
  }, [refresh]);

  const act = async (body: Record<string, unknown>) => {
    setBusy(true);
    try {
      await api({ code: session.code, ...body });
      await refresh();
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  };
  const host = (op: string, extra: Record<string, unknown> = {}) =>
    act({ action: "host", hostKey: session.hostKey, op, ...extra });
  const vote = (targetId: string) =>
    act({ action: "vote", playerId: session.playerId, token: session.token, targetId });

  if (!state) {
    return (
      <div className="card text-center">
        <p className="text-white/80">{error || "Cargando sala…"}</p>
        {error && (
          <button className="btn-secondary mt-4" onClick={onLeave}>
            Volver al inicio
          </button>
        )}
      </div>
    );
  }

  if (!state.inRoom) {
    return (
      <div className="card text-center">
        <p className="text-white/80">Ya no estás en esta sala.</p>
        <button className="btn-secondary mt-4" onClick={onLeave}>
          Volver al inicio
        </button>
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-4">
      <div className="flex items-center justify-between text-sm text-white/70">
        <span>
          Sala <b className="text-white tracking-widest">{state.code}</b> · {session.name}
          {isHost && " (organizador)"}
        </span>
        {state.phase !== "lobby" && state.phase !== "end" && (
          <span>
            {state.current + 1}/{state.total}
          </span>
        )}
      </div>

      {isHost && <TvButton code={state.code} />}

      {error && <p className="text-rose-200 bg-rose-500/20 rounded-xl px-3 py-2 text-sm">{error}</p>}

      {state.phase === "lobby" && <Lobby state={state} isHost={isHost} busy={busy} host={host} />}
      {state.phase === "voting" && (
        <Voting state={state} session={session} isHost={isHost} busy={busy} vote={vote} host={host} />
      )}
      {state.phase === "results" && <Results state={state} isHost={isHost} busy={busy} host={host} />}
      {state.phase === "end" && <End state={state} isHost={isHost} busy={busy} host={host} />}

      <button className="text-white/50 text-sm underline mt-4 self-center" onClick={onLeave}>
        Salir de la sala
      </button>
    </div>
  );
}

type HostFn = (op: string, extra?: Record<string, unknown>) => void;

function Lobby({ state, isHost, busy, host }: { state: State; isHost: boolean; busy: boolean; host: HostFn }) {
  const [copied, setCopied] = useState(false);
  const link = typeof window !== "undefined" ? `${window.location.origin}/?sala=${state.code}` : "";

  const share = async () => {
    if (navigator.share) {
      try {
        await navigator.share({ title: "¿Quién es más probable…?", text: `Únete a la sala ${state.code}`, url: link });
        return;
      } catch {
        /* cancelado */
      }
    }
    await navigator.clipboard.writeText(link);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  return (
    <div className="card text-center">
      <p className="label">Código para unirse</p>
      <p className="text-6xl font-black tracking-[0.3em] my-3 text-amber-300">{state.code}</p>
      <button className="btn-secondary" onClick={share}>
        {copied ? "¡Link copiado!" : "Compartir link"}
      </button>

      <div className="mt-6 text-left">
        <p className="label mb-2">Jugadores ({state.players.length})</p>
        <ul className="flex flex-wrap gap-2">
          {state.players.map((p) => (
            <li key={p.id} className="chip">
              {p.name}
              {p.id === state.hostId && " 👑"}
              {isHost && p.id !== state.hostId && (
                <button
                  className="ml-1.5 text-white/50 hover:text-white"
                  onClick={() => host("kick", { playerId: p.id })}
                  aria-label={`Sacar a ${p.name}`}
                >
                  ×
                </button>
              )}
            </li>
          ))}
        </ul>
      </div>

      {isHost ? (
        <button
          className="btn-primary w-full mt-6"
          disabled={busy || state.players.length < 2}
          onClick={() => host("start")}
        >
          {state.players.length < 2 ? "Esperando a más jugadores…" : "¡Empezar!"}
        </button>
      ) : (
        <p className="mt-6 text-white/70 animate-pulse">Esperando a que el organizador empiece…</p>
      )}
    </div>
  );
}

function Voting({
  state,
  session,
  isHost,
  busy,
  vote,
  host,
}: {
  state: State;
  session: Session;
  isHost: boolean;
  busy: boolean;
  vote: (id: string) => void;
  host: HostFn;
}) {
  return (
    <div className="card">
      <h2 className="text-2xl sm:text-3xl font-black text-center leading-tight mb-6">{state.question}</h2>
      <div className="grid grid-cols-2 gap-2">
        {state.players.map((p) => {
          const selected = state.myVote === p.id;
          return (
            <button
              key={p.id}
              disabled={busy}
              onClick={() => vote(p.id)}
              className={`py-4 px-3 rounded-2xl font-bold text-lg transition active:scale-95 break-words ${
                selected
                  ? "bg-amber-300 text-violet-950 ring-4 ring-amber-200/50"
                  : "bg-white/10 hover:bg-white/20"
              }`}
            >
              {p.name}
              {p.id === session.playerId && <span className="block text-xs font-normal opacity-70">(tú)</span>}
            </button>
          );
        })}
      </div>
      <p className="text-center text-white/70 mt-5">
        {state.myVote ? "¡Voto registrado! Puedes cambiarlo. " : ""}
        {state.votedCount}/{state.players.length} han votado
      </p>
      {isHost && (
        <button className="btn-secondary w-full mt-4" disabled={busy} onClick={() => host("reveal")}>
          Revelar resultados ya
        </button>
      )}
    </div>
  );
}

function Results({ state, isHost, busy, host }: { state: State; isHost: boolean; busy: boolean; host: HostFn }) {
  const results = state.results ?? [];
  const max = Math.max(1, ...results.map((r) => r.votes));
  const top = results[0]?.votes ?? 0;
  const winners = top > 0 ? results.filter((r) => r.votes === top) : [];
  const last = state.current + 1 >= state.total;

  return (
    <div className="card">
      <p className="text-center text-white/70 text-sm mb-1">{state.question}</p>
      <h2 className="text-3xl sm:text-4xl font-black text-center text-amber-300 mb-6 pop">
        {winners.length ? `👑 ${winners.map((w) => w.name).join(" y ")}` : "Nadie votó 🤷"}
      </h2>
      <ul className="flex flex-col gap-2">
        {results
          .filter((r) => r.votes > 0)
          .map((r) => (
            <li key={r.id} className="relative rounded-xl overflow-hidden bg-white/5">
              <div
                className={`absolute inset-y-0 left-0 grow-bar ${r.votes === top ? "bg-amber-300/40" : "bg-white/15"}`}
                style={{ width: `${(r.votes / max) * 100}%` }}
              />
              <div className="relative flex justify-between px-4 py-3 font-bold">
                <span>{r.name}</span>
                <span>
                  {r.votes} {r.votes === 1 ? "voto" : "votos"}
                </span>
              </div>
            </li>
          ))}
      </ul>
      {isHost ? (
        <div className="flex flex-col gap-2 mt-6">
          <button className="btn-primary w-full" disabled={busy} onClick={() => host("next")}>
            {last ? "Ver resumen final" : "Siguiente pregunta →"}
          </button>
          {!last && (
            <button className="text-white/60 text-sm underline" disabled={busy} onClick={() => host("end")}>
              Terminar juego aquí
            </button>
          )}
        </div>
      ) : (
        <p className="mt-6 text-center text-white/70 animate-pulse">Esperando la siguiente pregunta…</p>
      )}
    </div>
  );
}

function End({ state, isHost, busy, host }: { state: State; isHost: boolean; busy: boolean; host: HostFn }) {
  const summary = (state.summary ?? []).filter((s) => s.winners.length);
  const ranking = crownRanking(summary);

  return (
    <div className="card">
      <h2 className="text-3xl font-black text-center mb-6">🎉 ¡Fin del juego!</h2>
      {ranking.length > 0 && (
        <div className="mb-6">
          <p className="label mb-2">Coronas 👑</p>
          <ul className="flex flex-col gap-1">
            {ranking.map(([name, n]) => (
              <li key={name} className="flex justify-between bg-white/5 rounded-xl px-4 py-2 font-bold">
                <span>
                  {n === ranking[0][1] ? "🏆 " : ""}
                  {name}
                </span>
                <span>{"👑".repeat(Math.min(n, 10))}{n > 10 ? ` ×${n}` : ""}</span>
              </li>
            ))}
          </ul>
        </div>
      )}
      <p className="label mb-2">Resumen</p>
      <ul className="flex flex-col gap-2">
        {summary.map((s, i) => (
          <li key={i} className="bg-white/5 rounded-xl px-4 py-3">
            <p className="text-sm text-white/70">{s.question}</p>
            <p className="font-bold text-amber-300">{s.winners.join(" y ")}</p>
          </li>
        ))}
        {!summary.length && <p className="text-white/70">No hubo votos.</p>}
      </ul>
      {isHost && (
        <button className="btn-primary w-full mt-6" disabled={busy} onClick={() => host("restart")}>
          Jugar otra vez
        </button>
      )}
    </div>
  );
}

/* ---------------- Transmitir a la TV ---------------- */

type PresentationConnection = { terminate: () => void; addEventListener: (t: string, fn: () => void) => void };
type PresentationRequestCtor = new (urls: string[]) => { start: () => Promise<PresentationConnection> };

// Se guarda fuera del componente para que la transmisión siga aunque se cierre el panel
let castConnection: PresentationConnection | null = null;

function TvButton({ code }: { code: string }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button className="btn-secondary w-full" onClick={() => setOpen(true)}>
        📺 Ver en la TV
      </button>
      {open && <TvPanel code={code} onClose={() => setOpen(false)} />}
    </>
  );
}

function TvPanel({ code, onClose }: { code: string; onClose: () => void }) {
  const host = window.location.host;
  const tvUrl = `${window.location.origin}/tv/${code}`;
  const Presentation = (window as unknown as { PresentationRequest?: PresentationRequestCtor }).PresentationRequest;
  const [casting, setCasting] = useState(!!castConnection);
  const [castError, setCastError] = useState("");
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  const cast = async () => {
    if (!Presentation) return;
    setCastError("");
    try {
      const conn = await new Presentation([tvUrl]).start();
      castConnection = conn;
      setCasting(true);
      const ended = () => {
        if (castConnection === conn) castConnection = null;
        setCasting(false);
      };
      conn.addEventListener("terminate", ended);
      conn.addEventListener("close", ended);
    } catch (err) {
      const name = (err as Error).name;
      if (name === "NotAllowedError" || name === "AbortError") return; // el usuario cerró el diálogo
      setCastError(
        name === "NotFoundError"
          ? "No encontramos ninguna tele para transmitir. Revisa que esté en la misma red Wi-Fi o usa otra opción de abajo."
          : "No se pudo transmitir desde aquí. Usa otra opción de abajo.",
      );
    }
  };

  const stop = () => {
    castConnection?.terminate();
    castConnection = null;
    setCasting(false);
  };

  const copy = async () => {
    await navigator.clipboard.writeText(tvUrl);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-black/60 backdrop-blur-sm flex items-end sm:items-center justify-center p-3"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label="Ver en la TV"
    >
      <div
        className="card bg-violet-950/95 w-full max-w-lg max-h-[90dvh] overflow-y-auto"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between mb-4">
          <h2 className="text-2xl font-black">📺 Ver en la TV</h2>
          <button className="text-white/60 hover:text-white text-2xl leading-none" onClick={onClose} aria-label="Cerrar">
            ×
          </button>
        </div>
        <p className="text-white/80 text-sm mb-4">
          La TV muestra el código con un QR para unirse, la pregunta, quién ya votó y los resultados. Los votos se siguen
          haciendo desde cada celular.
        </p>

        <div className="flex flex-col gap-2">
          {Presentation &&
            (casting ? (
              <button className="btn-primary" onClick={stop}>
                Dejar de transmitir
              </button>
            ) : (
              <button className="btn-primary" onClick={cast}>
                📡 Transmitir a Chromecast
              </button>
            ))}
          {castError && <p className="text-rose-200 bg-rose-500/20 rounded-xl px-3 py-2 text-sm">{castError}</p>}
          <div className="grid grid-cols-2 gap-2">
            <a className="btn-secondary text-center" href={tvUrl} target="_blank" rel="noreferrer">
              Abrir pantalla
            </a>
            <button className="btn-secondary" onClick={copy}>
              {copied ? "¡Copiado!" : "Copiar link"}
            </button>
          </div>
        </div>

        <p className="label mt-6 mb-2">¿Cómo ponerlo en tu tele?</p>
        <ul className="flex flex-col gap-3 text-sm text-white/85">
          <li>
            <b className="text-white">Tele con navegador</b> (Samsung, LG, Fire TV…): abre el navegador de la tele, entra a{" "}
            <b className="text-amber-300 break-words">{host}/tv</b> y escribe el código{" "}
            <b className="text-amber-300 tracking-widest">{code}</b>.
          </li>
          <li>
            <b className="text-white">Chromecast / Google TV desde la compu:</b> abre la pantalla de TV en Chrome → menú ⋮ →{" "}
            <b>Transmitir…</b> → elige tu tele.
          </li>
          <li>
            <b className="text-white">Android → Chromecast, Roku o Smart TV:</b> abre la pantalla de TV y en los ajustes
            rápidos usa <b>Transmitir pantalla</b>, <b>Smart View</b> o <b>Duplicar pantalla</b>.
          </li>
          <li>
            <b className="text-white">iPhone o Mac → Apple TV, Roku o tele con AirPlay:</b> abre la pantalla de TV y en el
            Centro de control toca <b>Duplicar pantalla</b>.
          </li>
          <li>
            <b className="text-white">Cable HDMI:</b> conecta una laptop a la tele y abre la pantalla de TV en pantalla
            completa.
          </li>
        </ul>
        <p className="mt-4 text-xs text-amber-200/90 bg-amber-300/10 rounded-xl px-3 py-2">
          💡 Si duplicas la pantalla de tu celular, todos verán por quién votas. Mejor pon la pantalla de TV en otro
          aparato (laptop, tablet o un celular viejo) y usa tu celular para votar.
        </p>
      </div>
    </div>
  );
}
