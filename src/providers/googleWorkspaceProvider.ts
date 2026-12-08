import { randomUUID } from "node:crypto";
import { SimulatedProvider } from "./simulatedProvider";

/** Mock of the Google Workspace Admin SDK (users.insert). */
export class GoogleWorkspaceProvider extends SimulatedProvider {
  readonly name = "GOOGLE" as const;
  protected readonly failureMessages = [
    "Google: 429 rateLimitExceeded",
    "Google: 503 backendError",
    "Google: domain not verified",
  ];
  protected externalIdFor(): string {
    return `gws_${randomUUID().replace(/-/g, "").slice(0, 21)}`;
  }
}
