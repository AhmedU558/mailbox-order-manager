import { describe, expect, it } from "vitest";
import { createOrderSchema, idempotencyKeySchema, listOrdersQuerySchema } from "@/domain/schemas";

describe("createOrderSchema", () => {
  it("normalizes domain and provider", () => {
    expect(createOrderSchema.parse({ domain: "  Example.COM ", provider: "google", mailboxCount: "3" })).toEqual({
      domain: "example.com",
      provider: "GOOGLE",
      mailboxCount: 3,
    });
  });

  it.each([
    [{ domain: "not a domain", provider: "google", mailboxCount: 1 }],
    [{ domain: "example.com", provider: "yahoo", mailboxCount: 1 }],
    [{ domain: "example.com", provider: "microsoft", mailboxCount: 0 }],
    [{ domain: "example.com", provider: "microsoft", mailboxCount: 51 }],
    [{ domain: "example.com", provider: "microsoft", mailboxCount: 2.5 }],
  ])("rejects %j", (input) => {
    expect(createOrderSchema.safeParse(input).success).toBe(false);
  });
});

describe("idempotencyKeySchema", () => {
  it("accepts a uuid and rejects short or missing keys", () => {
    expect(idempotencyKeySchema.safeParse("3f0c7a1e-8a4b-4e8e-9a40-6b7b1f2f9c11").success).toBe(true);
    expect(idempotencyKeySchema.safeParse("short").success).toBe(false);
    expect(idempotencyKeySchema.safeParse(undefined).success).toBe(false);
  });
});

describe("listOrdersQuerySchema", () => {
  it("defaults paging and ignores empty filters", () => {
    expect(listOrdersQuerySchema.parse({ status: "", provider: "" })).toEqual({ page: 1, pageSize: 10 });
    expect(listOrdersQuerySchema.parse({ status: "FAILED", provider: "google", page: "2" })).toMatchObject({
      status: "FAILED",
      provider: "GOOGLE",
      page: 2,
    });
  });
});
