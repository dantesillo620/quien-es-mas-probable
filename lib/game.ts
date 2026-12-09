import { Redis } from "@upstash/redis";

export type Phase = "lobby" | "voting" | "results" | "end";

export type Room = {
  code: string;
  hostId: string;
  hostKey: string;
  questions: string[];
  current: number;
  phase: Phase;
};

type StoredPlayer = { name: string; token: string };

export const TTL_SECONDS = 60 * 60 * 12; // las salas duran 12 horas

let _redis: Redis | null = null;
export function redis(): Redis {
  if (!_redis) {
    const url = process.env.KV_REST_API_URL ?? process.env.UPSTASH_REDIS_REST_URL;
    const token = process.env.KV_REST_API_TOKEN ?? process.env.UPSTASH_REDIS_REST_TOKEN;
    if (!url || !token) throw new Error("Faltan las variables de entorno de Redis");
    _redis = new Redis({ url, token });
  }
  return _redis;
}

export const keys = {
  room: (code: string) => `room:${code}`,
  players: (code: string) => `room:${code}:players`,
  votes: (code: string, q: number) => `room:${code}:votes:${q}`,
};

const CODE_CHARS = "ABCDEFGHJKLMNPQRSTUVWXYZ"; // sin I ni O para evitar confusiones
export function randomCode(): string {
  let s = "";
  for (let i = 0; i < 4; i++) s += CODE_CHARS[Math.floor(Math.random() * CODE_CHARS.length)];
  return s;
}

export function randomId(): string {
  return crypto.randomUUID();
}

export function cleanName(name: unknown): string | null {
  if (typeof name !== "string") return null;
  const n = name.trim().replace(/\s+/g, " ").slice(0, 24);
  return n.length ? n : null;
}

export function cleanCode(code: unknown): string | null {
  if (typeof code !== "string") return null;
  const c = code.trim().toUpperCase();
  return /^[A-Z]{4}$/.test(c) ? c : null;
}

export async function getRoom(code: string): Promise<Room | null> {
  return (await redis().get<Room>(keys.room(code))) ?? null;
}

export async function saveRoom(room: Room) {
  await redis().set(keys.room(room.code), room, { ex: TTL_SECONDS });
}

export async function getPlayers(code: string): Promise<Record<string, StoredPlayer>> {
  const raw = (await redis().hgetall<Record<string, StoredPlayer>>(keys.players(code))) ?? {};
  return raw;
}

export async function addPlayer(code: string, name: string) {
  const id = randomId();
  const token = randomId();
  const r = redis();
  await r.hset(keys.players(code), { [id]: { name, token } });
  await r.expire(keys.players(code), TTL_SECONDS);
  return { id, token };
}

export async function checkPlayer(code: string, playerId: string, token: string) {
  const p = await redis().hget<StoredPlayer>(keys.players(code), playerId);
  return !!p && p.token === token;
}

export async function getVotes(code: string, q: number): Promise<Record<string, string>> {
  return (await redis().hgetall<Record<string, string>>(keys.votes(code, q))) ?? {};
}

export function tally(votes: Record<string, string>, players: Record<string, StoredPlayer>) {
  const counts: Record<string, number> = {};
  for (const target of Object.values(votes)) counts[target] = (counts[target] ?? 0) + 1;
  return Object.entries(players)
    .map(([id, p]) => ({ id, name: p.name, votes: counts[id] ?? 0 }))
    .sort((a, b) => b.votes - a.votes || a.name.localeCompare(b.name));
}
