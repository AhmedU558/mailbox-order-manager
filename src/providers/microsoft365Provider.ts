import { randomUUID } from "node:crypto";
import { SimulatedProvider } from "./simulatedProvider";
import type { CreateMailboxRequest } from "./types";

/** Mock of Microsoft Graph (POST /users + license assignment). */
export class Microsoft365Provider extends SimulatedProvider {
  readonly name = "MICROSOFT" as const;
  protected readonly failureMessages = [
    "Microsoft Graph: 429 TooManyRequests",
    "Microsoft Graph: 503 ServiceUnavailable",
    "Microsoft Graph: license assignment failed",
  ];
  protected externalIdFor(_request: CreateMailboxRequest): string {
    return randomUUID();
  }
}
