import { hostname } from "node:os";
import { randomUUID } from "node:crypto";
import { sleep } from "@/lib/concurrency";
import { createSimulatedRegistry, simulationOptionsFromEnv } from "@/providers/registry";
import { ProvisioningService } from "@/services/provisioningService";
import { prisma } from "@/server/db";

/**
 * Background worker: `npm run worker`. Safe to run several copies at once.
 * `npm run worker -- --once` processes at most one order and exits.
 */
async function main() {
  const workerId = `${hostname()}:${process.pid}:${randomUUID().slice(0, 8)}`;
  const pollMs = Number(process.env.WORKER_POLL_INTERVAL_MS ?? 1000);
  const once = process.argv.includes("--once");
  const sim = simulationOptionsFromEnv();

  const service = new ProvisioningService({
    db: prisma,
    providers: createSimulatedRegistry(sim),
    workerId,
    leaseMs: Number(process.env.WORKER_LEASE_MS ?? 60_000),
    log: (msg) => console.log(`[worker ${workerId}] ${msg}`),
  });

  let stopping = false;
  const stop = () => {
    if (!stopping) console.log(`[worker ${workerId}] finishing current order, then stopping...`);
    stopping = true;
  };
  process.on("SIGINT", stop);
  process.on("SIGTERM", stop);

  console.log(
    `[worker ${workerId}] started (poll ${pollMs}ms, provider delay ~${sim.delayMs}ms, failure rate ${sim.failureRate})`,
  );
  while (!stopping) {
    try {
      const didWork = await service.runOnce();
      if (once) break;
      if (!didWork) await sleep(pollMs);
    } catch (err) {
      console.error(`[worker ${workerId}] tick failed`, err);
      await sleep(pollMs);
    }
  }
  await prisma.$disconnect();
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
