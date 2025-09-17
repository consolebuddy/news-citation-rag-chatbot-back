import Redis from "ioredis";

const redisUrl = process.env.REDIS_URL || "redis://localhost:6379";
export const redis = new Redis(redisUrl);

export const sessionKey = (id) => `session:${id}:messages`;
export const sessionTTL = () => Number(process.env.SESSION_TTL_SECONDS || 86400);

export async function pushMessage(sessionId, role, content) {
  const key = sessionKey(sessionId);
  await redis.rpush(key, JSON.stringify({ role, content, ts: Date.now() }));
  await redis.expire(key, sessionTTL());
}

export async function getHistory(sessionId) {
  const key = sessionKey(sessionId);
  const arr = await redis.lrange(key, 0, -1);
  return arr.map(x => JSON.parse(x));
}

export async function clearSession(sessionId) {
  const key = sessionKey(sessionId);
  return redis.del(key);
}
