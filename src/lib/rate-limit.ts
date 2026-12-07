import { prisma } from "@/lib/db";

/** Best-effort client IP from the proxy headers set by Vercel and most hosts. */
export function clientIp(request: Request): string {
  const forwarded = request.headers.get("x-forwarded-for");
  if (forwarded) return forwarded.split(",")[0].trim();
  return request.headers.get("x-real-ip") || "unknown";
}

/**
 * Fixed-window rate limit backed by the database. Returns true if the call is
 * allowed, false once `limit` calls have been made for `key` within the
 * window.
 */
export async function rateLimit(
  key: string,
  limit: number,
  windowMs: number
): Promise<boolean> {
  const now = new Date();
  const resetAt = new Date(now.getTime() + windowMs);

  // Start a new window if the old one has ended, otherwise count this call.
  const restarted = await prisma.rateLimit.updateMany({
    where: { key, resetAt: { lte: now } },
    data: { count: 1, resetAt },
  });
  if (restarted.count > 0) return true;

  const row = await prisma.rateLimit.upsert({
    where: { key },
    create: { key, count: 1, resetAt },
    update: { count: { increment: 1 } },
  });
  return row.count <= limit;
}

export const RATE_LIMIT_WINDOW_MS = 15 * 60 * 1000;
