import { describe, expect, it } from "vitest";
import { GoogleWorkspaceProvider } from "@/providers/googleWorkspaceProvider";
import { Microsoft365Provider } from "@/providers/microsoft365Provider";
import { createSimulatedRegistry } from "@/providers/registry";
import { ProviderError } from "@/providers/types";

const req = { domain: "example.com", address: "mailbox01@example.com", idempotencyKey: "mb-1" };

describe("simulated providers", () => {
  it("fails when the random draw is below the failure rate", async () => {
    const p = new GoogleWorkspaceProvider({ delayMs: 0, failureRate: 0.2, random: () => 0.1 });
    await expect(p.createMailbox(req)).rejects.toBeInstanceOf(ProviderError);
  });

  it("succeeds otherwise and is idempotent per key", async () => {
    const p = new Microsoft365Provider({ delayMs: 0, failureRate: 0.2, random: () => 0.9 });
    const first = await p.createMailbox(req);
    const second = await p.createMailbox(req);
    expect(second.externalId).toBe(first.externalId);
  });

  it("registry picks the strategy by provider name", () => {
    const registry = createSimulatedRegistry({ delayMs: 0, failureRate: 0 });
    expect(registry.get("GOOGLE")).toBeInstanceOf(GoogleWorkspaceProvider);
    expect(registry.get("MICROSOFT")).toBeInstanceOf(Microsoft365Provider);
  });
});
