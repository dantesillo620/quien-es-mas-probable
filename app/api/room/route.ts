import {
  addPlayer,
  checkPlayer,
  cleanCode,
  cleanName,
  getPlayers,
  getRoom,
  keys,
  randomCode,
  randomId,
  redis,
  saveRoom,
  TTL_SECONDS,
  type Room,
} from "@/lib/game";

function bad(message: string, status = 400) {
  return Response.json({ error: message }, { status });
}

export async function POST(req: Request) {
  let body: Record<string, unknown>;
  try {
    body = await req.json();
  } catch {
    return bad("Petición inválida");
  }

  switch (body.action) {
    case "create": {
      const name = cleanName(body.name);
      if (!name) return bad("Escribe tu nombre");
      const questions = Array.isArray(body.questions)
        ? body.questions
            .filter((q): q is string => typeof q === "string")
            .map((q) => q.trim().slice(0, 200))
            .filter(Boolean)
            .slice(0, 100)
        : [];
      if (!questions.length) return bad("Agrega al menos una pregunta");

      // Busca un código libre
      let code = "";
      for (let i = 0; i < 10; i++) {
        const candidate = randomCode();
        const ok = await redis().set(keys.room(candidate), "reserving", { nx: true, ex: TTL_SECONDS });
        if (ok) {
          code = candidate;
          break;
        }
      }
      if (!code) return bad("No se pudo crear la sala, intenta de nuevo", 503);

      const player = await addPlayer(code, name);
      const room: Room = {
        code,
        hostId: player.id,
        hostKey: randomId(),
        questions,
        current: 0,
        phase: "lobby",
      };
      await saveRoom(room);
      return Response.json({ code, playerId: player.id, token: player.token, hostKey: room.hostKey });
    }

    case "join": {
      const code = cleanCode(body.code);
      const name = cleanName(body.name);
      if (!code) return bad("El código debe tener 4 letras");
      if (!name) return bad("Escribe tu nombre");
      const room = await getRoom(code);
      if (!room) return bad("No existe esa sala", 404);
      const players = await getPlayers(code);
      if (Object.keys(players).length >= 50) return bad("La sala está llena");
      if (Object.values(players).some((p) => p.name.toLowerCase() === name.toLowerCase()))
        return bad("Ya hay alguien con ese nombre en la sala");
      const player = await addPlayer(code, name);
      return Response.json({ code, playerId: player.id, token: player.token });
    }

    case "vote": {
      const code = cleanCode(body.code);
      const { playerId, token, targetId } = body;
      if (!code || typeof playerId !== "string" || typeof token !== "string" || typeof targetId !== "string")
        return bad("Petición inválida");
      const room = await getRoom(code);
      if (!room) return bad("No existe esa sala", 404);
      if (room.phase !== "voting") return bad("Ahorita no se puede votar");
      if (!(await checkPlayer(code, playerId, token))) return bad("No estás en esta sala", 403);
      const players = await getPlayers(code);
      if (!players[targetId]) return bad("Esa persona no está en la sala");

      const r = redis();
      const vk = keys.votes(code, room.current);
      await r.hset(vk, { [playerId]: targetId });
      await r.expire(vk, TTL_SECONDS);

      // Si ya votaron todos, revela automáticamente
      const voted = await r.hlen(vk);
      if (voted >= Object.keys(players).length) {
        const fresh = await getRoom(code);
        if (fresh && fresh.phase === "voting" && fresh.current === room.current) {
          await saveRoom({ ...fresh, phase: "results" });
        }
      }
      return Response.json({ ok: true });
    }

    case "host": {
      const code = cleanCode(body.code);
      if (!code) return bad("Petición inválida");
      const room = await getRoom(code);
      if (!room) return bad("No existe esa sala", 404);
      if (body.hostKey !== room.hostKey) return bad("Solo el organizador puede hacer eso", 403);

      switch (body.op) {
        case "start":
          await clearVotes(room);
          await saveRoom({ ...room, current: 0, phase: "voting" });
          break;
        case "reveal":
          if (room.phase === "voting") await saveRoom({ ...room, phase: "results" });
          break;
        case "next":
          if (room.current + 1 >= room.questions.length) await saveRoom({ ...room, phase: "end" });
          else await saveRoom({ ...room, current: room.current + 1, phase: "voting" });
          break;
        case "end":
          await saveRoom({ ...room, phase: "end" });
          break;
        case "restart":
          await clearVotes(room);
          await saveRoom({ ...room, current: 0, phase: "lobby" });
          break;
        case "kick": {
          const target = body.playerId;
          if (typeof target === "string" && target !== room.hostId) {
            await redis().hdel(keys.players(code), target);
          }
          break;
        }
        default:
          return bad("Operación desconocida");
      }
      return Response.json({ ok: true });
    }

    default:
      return bad("Acción desconocida");
  }
}

async function clearVotes(room: Room) {
  const ks = room.questions.map((_, i) => keys.votes(room.code, i));
  if (ks.length) await redis().del(...ks);
}
