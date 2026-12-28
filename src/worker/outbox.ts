import { createTargetPrisma } from "../server/platform/db";
import {
  DEFAULT_BACKOFF_MS,
  DEFAULT_LEASE_MS,
  DEFAULT_MAX_ATTEMPTS,
  processNextOutboxEvent,
} from "../server/worker/outboxWorker";

function envInt(name: string, fallback: number): number {
  const raw = process.env[name];
  if (!raw) return fallback;
  const parsed = Number(raw);
  return Number.isFinite(parsed) && parsed >= 0 ? Math.floor(parsed) : fallback;
}

async function main() {
  const prisma = createTargetPrisma();
  const pollMs = envInt("OUTBOX_POLL_MS", 1_000);
  const leaseMs = envInt("OUTBOX_LEASE_MS", DEFAULT_LEASE_MS);
  const maxAttempts = envInt("OUTBOX_MAX_ATTEMPTS", DEFAULT_MAX_ATTEMPTS);
  const backoffMs = envInt("OUTBOX_BACKOFF_MS", DEFAULT_BACKOFF_MS);

  let stopping = false;
  const stop = () => {
    stopping = true;
  };
  process.on("SIGINT", stop);
  process.on("SIGTERM", stop);

  try {
    while (!stopping) {
      const result = await processNextOutboxEvent(prisma, {
        leaseMs,
        maxAttempts,
        backoffMs,
      });
      if (!result.processed) {
        await new Promise((resolve) => setTimeout(resolve, pollMs));
      }
    }
  } finally {
    await prisma.$disconnect();
  }
}

void main().catch((error) => {
  console.error(
    JSON.stringify({
      level: "error",
      service: "outbox-worker",
      errorName: error instanceof Error ? error.name : "UnknownError",
    }),
  );
  process.exitCode = 1;
});
