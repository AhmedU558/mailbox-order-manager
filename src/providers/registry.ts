import type { ProviderName } from "@/domain/schemas";
import { GoogleWorkspaceProvider } from "./googleWorkspaceProvider";
import { Microsoft365Provider } from "./microsoft365Provider";
import type { SimulationOptions } from "./simulatedProvider";
import type { MailboxProvider, ProviderRegistry } from "./types";

/** Factory that picks the Strategy for an order's provider. */
export function createProviderRegistry(providers: MailboxProvider[]): ProviderRegistry {
  const byName = new Map(providers.map((p) => [p.name, p] as const));
  return {
    get(name: ProviderName) {
      const provider = byName.get(name);
      if (!provider) throw new Error(`No mailbox provider registered for ${name}`);
      return provider;
    },
  };
}

export function createSimulatedRegistry(options: SimulationOptions): ProviderRegistry {
  return createProviderRegistry([new GoogleWorkspaceProvider(options), new Microsoft365Provider(options)]);
}

export function simulationOptionsFromEnv(env: NodeJS.ProcessEnv = process.env): SimulationOptions {
  const delayMs = Number(env.PROVIDER_DELAY_MS ?? 2000);
  const failureRate = Number(env.PROVIDER_FAILURE_RATE ?? 0.2);
  return {
    delayMs: Number.isFinite(delayMs) && delayMs >= 0 ? delayMs : 2000,
    failureRate: Number.isFinite(failureRate) ? Math.min(Math.max(failureRate, 0), 1) : 0.2,
  };
}
