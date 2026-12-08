import type { ProviderName } from "@/domain/schemas";

export interface CreateMailboxRequest {
  domain: string;
  address: string;
  /** Stable per mailbox, so a retried call never creates a second mailbox at the provider. */
  idempotencyKey: string;
}

export interface CreateMailboxResult {
  externalId: string;
}

/** Strategy interface: one implementation per mailbox vendor. */
export interface MailboxProvider {
  readonly name: ProviderName;
  createMailbox(request: CreateMailboxRequest): Promise<CreateMailboxResult>;
}

export class ProviderError extends Error {
  constructor(
    readonly provider: ProviderName,
    message: string,
  ) {
    super(message);
    this.name = "ProviderError";
  }
}

export interface ProviderRegistry {
  get(name: ProviderName): MailboxProvider;
}
