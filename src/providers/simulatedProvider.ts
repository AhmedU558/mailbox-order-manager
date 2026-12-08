import { sleep } from "@/lib/concurrency";
import type { ProviderName } from "@/domain/schemas";
import { ProviderError, type CreateMailboxRequest, type CreateMailboxResult, type MailboxProvider } from "./types";

export interface SimulationOptions {
  /** Average latency per call; actual latency is 50%-150% of this. */
  delayMs: number;
  /** Probability (0-1) that a call fails. */
  failureRate: number;
  /** Injectable for deterministic tests. */
  random?: () => number;
}

/**
 * Shared behaviour for the mocked vendors: latency, random failures and
 * idempotency (same key -> same mailbox, like real provisioning APIs).
 * Subclasses only supply vendor-specific ids and error messages.
 */
export abstract class SimulatedProvider implements MailboxProvider {
  abstract readonly name: ProviderName;
  protected abstract readonly failureMessages: readonly string[];
  protected abstract externalIdFor(request: CreateMailboxRequest): string;

  private readonly created = new Map<string, string>();
  private readonly random: () => number;

  constructor(private readonly options: SimulationOptions) {
    this.random = options.random ?? Math.random;
  }

  async createMailbox(request: CreateMailboxRequest): Promise<CreateMailboxResult> {
    const existing = this.created.get(request.idempotencyKey);
    if (existing) return { externalId: existing };

    const jitter = 0.5 + this.random();
    await sleep(Math.round(this.options.delayMs * jitter));

    if (this.random() < this.options.failureRate) {
      const msg = this.failureMessages[Math.floor(this.random() * this.failureMessages.length)];
      throw new ProviderError(this.name, msg ?? "Unknown provider error");
    }

    const externalId = this.externalIdFor(request);
    this.created.set(request.idempotencyKey, externalId);
    return { externalId };
  }
}
