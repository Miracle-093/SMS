import { afterEach, describe, expect, it } from "vitest";
import { PasswordService } from "../src/auth/password.service.js";

describe("PasswordService", () => {
  const service = new PasswordService();
  const originalNodeEnv = process.env.NODE_ENV;

  afterEach(() => {
    process.env.NODE_ENV = originalNodeEnv;
  });

  it("hashes and verifies passwords with PBKDF2", () => {
    const hash = service.hash("StrongPass123!");
    expect(hash.startsWith("pbkdf2$")).toBe(true);
    expect(service.verify("StrongPass123!", hash)).toBe(true);
    expect(service.verify("WrongPass123!", hash)).toBe(false);
  });

  it("rejects dev: plaintext hashes outside development mode", () => {
    process.env.NODE_ENV = "production";
    expect(service.verify("AdminPass123", "dev:AdminPass123")).toBe(false);

    process.env.NODE_ENV = "test";
    expect(service.verify("AdminPass123", "dev:AdminPass123")).toBe(false);

    process.env.NODE_ENV = "development";
    expect(service.verify("AdminPass123", "dev:AdminPass123")).toBe(true);
    expect(service.verify("WrongPass", "dev:AdminPass123")).toBe(false);
  });

  it("rejects malformed hashes or invalid iteration counts without throwing", () => {
    expect(service.verify("secret", "pbkdf2$NaN$salt$hash")).toBe(false);
    expect(service.verify("secret", "pbkdf2$-10$salt$hash")).toBe(false);
    expect(service.verify("secret", "pbkdf2$0$salt$hash")).toBe(false);
    expect(service.verify("secret", "bcrypt$10$salt$hash")).toBe(false);
    expect(service.verify("secret", "")).toBe(false);
  });
});
