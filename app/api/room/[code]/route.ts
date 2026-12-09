import { cleanCode, getPlayers, getRoom, getVotes, tally } from "@/lib/game";

export async function GET(req: Request, ctx: RouteContext<"/api/room/[code]">) {
  const { code: rawCode } = await ctx.params;
  const code = cleanCode(rawCode);
  if (!code) return Response.json({ error: "Código inválido" }, { status: 400 });

  const room = await getRoom(code);
  if (!room || typeof room !== "object") return Response.json({ error: "No existe esa sala" }, { status: 404 });

  const playerId = new URL(req.url).searchParams.get("playerId") ?? "";
  const playersRaw = await getPlayers(code);
  const players = Object.entries(playersRaw)
    .map(([id, p]) => ({ id, name: p.name }))
    .sort((a, b) => a.name.localeCompare(b.name));

  const base = {
    code,
    phase: room.phase,
    current: room.current,
    total: room.questions.length,
    hostId: room.hostId,
    players,
    inRoom: !!playersRaw[playerId],
  };

  if (room.phase === "lobby") return Response.json(base, { headers: noStore });

  if (room.phase === "end") {
    const summary = await Promise.all(
      room.questions.slice(0, room.current + 1).map(async (question, i) => {
        const results = tally(await getVotes(code, i), playersRaw);
        const top = results[0]?.votes ?? 0;
        return {
          question,
          winners: top > 0 ? results.filter((r) => r.votes === top).map((r) => r.name) : [],
          votes: top,
        };
      }),
    );
    return Response.json({ ...base, summary }, { headers: noStore });
  }

  const votes = await getVotes(code, room.current);
  return Response.json(
    {
      ...base,
      question: room.questions[room.current],
      votedCount: Object.keys(votes).filter((id) => playersRaw[id]).length,
      votedIds: Object.keys(votes),
      myVote: votes[playerId] ?? null,
      results: room.phase === "results" ? tally(votes, playersRaw) : null,
    },
    { headers: noStore },
  );
}

const noStore = { "Cache-Control": "no-store" };
