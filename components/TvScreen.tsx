"use client";

import { useEffect, useState } from "react";
import QRCode from "qrcode";
import { crownRanking, type RoomState } from "@/lib/types";

/** Pantalla de solo lectura para la tele: se abre en el navegador de la TV o se transmite. */
export default function TvScreen({ code }: { code: string }) {
  const [state, setState] = useState<RoomState | null>(null);
  const [error, setError] = useState("");

  // Consulta el estado de la sala cada 1.5 s
  useEffect(() => {
    let alive = true;
    let timer: ReturnType<typeof setTimeout>;
    const loop = async () => {
      try {
        const res = await fetch(`/api/room/${code}`, { cache: "no-store" });
        const data = await res.json();
        if (!alive) return;
        if (res.ok) {
          setState(data);
          setError("");
        } else {
          setError(data.error ?? "Error");
          if (res.status === 404) setState(null);
        }
      } catch {
        if (alive) setError("Sin conexión, reintentando…");
      }
      if (alive) timer = setTimeout(loop, 1500);
    };
    loop();
    return () => {
      alive = false;
      clearTimeout(timer);
    };
  }, [code]);

  // Evita que la pantalla se apague mientras se juega
  useEffect(() => {
    let lock: { release: () => Promise<void> } | null = null;
    const nav = navigator as Navigator & {
      wakeLock?: {
        request: (t: "screen") => Promise<{ release: () => Promise<void> }>;
      };
    };
    const request = () =>
      nav.wakeLock
        ?.request("screen")
        .then((l) => (lock = l))
        .catch(() => {});
    request();
    const onVisible = () => document.visibilityState === "visible" && request();
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      document.removeEventListener("visibilitychange", onVisible);
      lock?.release().catch(() => {});
    };
  }, []);

  return (
    <main className="tv h-dvh w-full overflow-hidden flex flex-col px-[4vw] py-[3vw] cursor-none">
      <header className="flex items-center justify-between text-[1.6vw] text-white/70 mb-[2vw]">
        <span className="font-black text-white text-[2vw]">
          ¿Quién es más probable<span className="text-amber-300">…</span>?
        </span>
        <span>
          Sala <b className="text-amber-300 tracking-widest">{code}</b>
          {state && (state.phase === "voting" || state.phase === "results") && (
            <>
              {" "}
              · Pregunta {state.current + 1} de {state.total}
            </>
          )}
        </span>
      </header>

      <section className="flex-1 min-h-0 flex flex-col">
        {!state ? (
          <Centered>
            <p className="text-[3vw] text-white/80">{error || "Conectando…"}</p>
          </Centered>
        ) : state.phase === "lobby" ? (
          <Lobby state={state} />
        ) : state.phase === "voting" ? (
          <Voting state={state} />
        ) : state.phase === "results" ? (
          <Results state={state} />
        ) : (
          <End state={state} />
        )}
      </section>
    </main>
  );
}

function Centered({ children }: { children: React.ReactNode }) {
  return (
    <div className="flex-1 flex flex-col items-center justify-center text-center">
      {children}
    </div>
  );
}

function Lobby({ state }: { state: RoomState }) {
  const [qr, setQr] = useState("");
  const host = window.location.host;
  const joinUrl = `${window.location.origin}/?sala=${state.code}`;

  useEffect(() => {
    QRCode.toDataURL(joinUrl, {
      margin: 1,
      width: 600,
      color: { dark: "#2e1065", light: "#ffffff" },
    })
      .then(setQr)
      .catch(() => {});
  }, [joinUrl]);

  return (
    <div className="flex-1 min-h-0 grid grid-cols-[auto_1fr] gap-[4vw] items-center">
      <div className="flex flex-col items-center text-center">
        <p className="text-[1.6vw] text-white/70">Escanea o entra a</p>
        <p className="text-[2vw] font-bold mb-[1.5vw]">{host}</p>
        {qr && (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src={qr}
            alt={`QR para unirse a la sala ${state.code}`}
            className="w-[22vw] rounded-[1.5vw] shadow-2xl"
          />
        )}
        <p className="text-[1.6vw] text-white/70 mt-[1.5vw]">Código</p>
        <p className="text-[7vw] leading-none font-black tracking-[0.25em] text-amber-300 pl-[0.25em]">
          {state.code}
        </p>
      </div>
      <div className="h-full min-h-0 flex flex-col">
        <p className="text-[2.2vw] font-bold mb-[1.5vw]">
          Jugadores{" "}
          <span className="text-amber-300">({state.players.length})</span>
        </p>
        <ul className="flex flex-wrap content-start gap-[1vw] overflow-hidden">
          {state.players.map((p) => (
            <li
              key={p.id}
              className="pop rounded-full bg-white/15 px-[1.6vw] py-[0.6vw] text-[2.2vw] font-bold"
            >
              {p.name}
              {p.id === state.hostId && " 👑"}
            </li>
          ))}
        </ul>
        <p className="mt-auto text-[1.8vw] text-white/60 animate-pulse">
          Esperando a que el organizador empiece…
        </p>
      </div>
    </div>
  );
}

function Voting({ state }: { state: RoomState }) {
  const voted = new Set(state.votedIds ?? []);
  const total = state.players.length;
  const count = state.votedCount ?? 0;
  return (
    <div className="flex-1 min-h-0 flex flex-col">
      <Centered>
        <h2
          key={state.current}
          className="pop text-[5vw] leading-[1.1] font-black max-w-[85vw] text-balance"
        >
          {state.question}
        </h2>
      </Centered>
      <div className="mt-[2vw]">
        <div className="flex justify-between text-[1.8vw] mb-[0.8vw]">
          <span className="text-white/70">Vota desde tu celular</span>
          <span className="font-bold">
            {count}/{total} votaron
          </span>
        </div>
        <div className="h-[0.8vw] rounded-full bg-white/10 overflow-hidden mb-[1.5vw]">
          <div
            className="h-full bg-amber-300 transition-[width] duration-500"
            style={{ width: `${total ? (count / total) * 100 : 0}%` }}
          />
        </div>
        <ul className="flex flex-wrap justify-center gap-[0.8vw]">
          {state.players.map((p) => (
            <li
              key={p.id}
              className={`rounded-full px-[1.3vw] py-[0.4vw] text-[1.6vw] font-bold transition ${
                voted.has(p.id)
                  ? "bg-amber-300 text-violet-950"
                  : "bg-white/10 text-white/50"
              }`}
            >
              {voted.has(p.id) ? "✓ " : ""}
              {p.name}
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}

function Results({ state }: { state: RoomState }) {
  const results = (state.results ?? []).filter((r) => r.votes > 0).slice(0, 6);
  const max = Math.max(1, ...results.map((r) => r.votes));
  const top = results[0]?.votes ?? 0;
  const winners = results.filter((r) => r.votes === top);
  return (
    <div className="flex-1 min-h-0 flex flex-col">
      <p className="text-center text-[2vw] text-white/70 text-balance">
        {state.question}
      </p>
      <h2 className="pop text-center text-[6vw] leading-tight font-black text-amber-300 my-[1.5vw]">
        {winners.length
          ? `👑 ${winners.map((w) => w.name).join(" y ")}`
          : "Nadie votó 🤷"}
      </h2>
      <ul className="flex flex-col gap-[0.8vw] max-w-[70vw] w-full mx-auto">
        {results.map((r) => (
          <li
            key={r.id}
            className="relative rounded-[1vw] overflow-hidden bg-white/5"
          >
            <div
              className={`absolute inset-y-0 left-0 grow-bar ${r.votes === top ? "bg-amber-300/40" : "bg-white/15"}`}
              style={{ width: `${(r.votes / max) * 100}%` }}
            />
            <div className="relative flex justify-between px-[1.5vw] py-[0.7vw] text-[2vw] font-bold">
              <span>{r.name}</span>
              <span>
                {r.votes} {r.votes === 1 ? "voto" : "votos"}
              </span>
            </div>
          </li>
        ))}
      </ul>
    </div>
  );
}

function End({ state }: { state: RoomState }) {
  const summary = (state.summary ?? []).filter((s) => s.winners.length);
  const ranking = crownRanking(summary).slice(0, 5);
  return (
    <div className="flex-1 min-h-0 grid grid-cols-[2fr_3fr] gap-[4vw]">
      <div className="flex flex-col">
        <h2 className="pop text-[3.6vw] font-black mb-[2vw] whitespace-nowrap">
          🎉 ¡Fin del juego!
        </h2>
        <ul className="flex flex-col gap-[0.8vw]">
          {ranking.map(([name, n], i) => {
            const isTop = n === ranking[0][1];
            return (
              <li
                key={name}
                className={`flex justify-between items-center rounded-[1vw] px-[1.5vw] py-[0.8vw] font-bold ${
                  isTop
                    ? "bg-amber-300 text-violet-950 text-[2.6vw]"
                    : "bg-white/10 text-[2vw]"
                }`}
              >
                <span>
                  {isTop ? "🏆 " : `${i + 1}. `}
                  {name}
                </span>
                <span>{n} 👑</span>
              </li>
            );
          })}
          {!ranking.length && (
            <p className="text-[2vw] text-white/70">No hubo votos.</p>
          )}
        </ul>
      </div>
      <div className="min-h-0 overflow-hidden">
        <p className="text-[1.6vw] font-bold uppercase tracking-wider text-white/60 mb-[1vw]">
          Resumen
        </p>
        <ul className="columns-2 gap-[1.5vw]">
          {summary.map((s, i) => (
            <li
              key={i}
              className="break-inside-avoid mb-[0.8vw] rounded-[0.8vw] bg-white/5 px-[1.2vw] py-[0.6vw]"
            >
              <p className="text-[1.1vw] text-white/70 leading-snug">
                {s.question}
              </p>
              <p className="text-[1.5vw] font-bold text-amber-300">
                {s.winners.join(" y ")}
              </p>
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}
