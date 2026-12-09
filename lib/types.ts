export type Player = { id: string; name: string };
export type Result = { id: string; name: string; votes: number };
export type RoomState = {
  code: string;
  phase: "lobby" | "voting" | "results" | "end";
  current: number;
  total: number;
  hostId: string;
  players: Player[];
  inRoom: boolean;
  question?: string;
  votedCount?: number;
  votedIds?: string[];
  myVote?: string | null;
  results?: Result[] | null;
  summary?: { question: string; winners: string[]; votes: number }[];
};

/** Cuenta coronas por jugador a partir del resumen final. */
export function crownRanking(summary: RoomState["summary"] = []) {
  const crowns: Record<string, number> = {};
  for (const s of summary) for (const w of s.winners) crowns[w] = (crowns[w] ?? 0) + 1;
  return Object.entries(crowns).sort((a, b) => b[1] - a[1]);
}
