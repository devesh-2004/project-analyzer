import bcrypt from "bcryptjs";
import { beforeAll, describe, expect, it, vi } from "vitest";
import { decrypt, encrypt } from "../src/utils/crypto.js";
import {
  signAccessToken,
  signRefreshToken,
  signWsTicket,
  verifyAccessToken,
  verifyRefreshToken,
  verifyWsTicket,
} from "../src/utils/jwt.js";
import { requireAuth } from "../src/middleware/auth.js";
import { errorHandler } from "../src/middleware/errorHandler.js";
import { User } from "../src/models/User.js";

describe("AES-256-GCM crypto, JWT tokens, password hashing, and requireAuth middleware", () => {
  beforeAll(() => {
    process.env.ENCRYPTION_KEY = "a".repeat(64);
    process.env.JWT_ACCESS_SECRET = "test_access_secret_key_for_vitest_only_32chars";
    process.env.JWT_REFRESH_SECRET = "test_refresh_secret_key_for_vitest_only_32chars";
  });

  it("encrypts and decrypts secrets with both 64-hex and passphrase keys and detects tampering", () => {
    const secret = "ghp_ExampleSecretTokenValue12345";
    const encryptedHex = encrypt(secret, "b".repeat(64));
    expect(encryptedHex.ciphertext).not.toContain(secret);
    expect(decrypt(encryptedHex, "b".repeat(64))).toBe(secret);

    const encryptedPassphrase = encrypt(secret, "passphrase_at_least_16_chars_long");
    expect(decrypt(encryptedPassphrase, "passphrase_at_least_16_chars_long")).toBe(
      secret
    );

    const tampered = {
      ...encryptedHex,
      ciphertext:
        encryptedHex.ciphertext.slice(0, -2) +
        (encryptedHex.ciphertext.endsWith("00") ? "ff" : "00"),
    };
    expect(() => decrypt(tampered, "b".repeat(64))).toThrow();
    expect(() => encrypt(secret, "short")).toThrow();
  });

  it("hashes and verifies passwords cleanly with bcryptjs", async () => {
    const hash = await bcrypt.hash("MyStrongPass123!", 4);
    expect(hash).not.toBe("MyStrongPass123!");
    expect(await bcrypt.compare("MyStrongPass123!", hash)).toBe(true);
    expect(await bcrypt.compare("WrongPassword!", hash)).toBe(false);
  });

  it("signs, verifies, and isolates access tokens, refresh tokens, and ws tickets", () => {
    const user = { _id: "65f1a2b3c4d5e6f7a8b9c0d1", tokenVersion: 2 };
    const access = signAccessToken(user);
    const refresh = signRefreshToken(user);
    const wsTicket = signWsTicket({
      userId: user._id,
      interviewId: "65f1a2b3c4d5e6f7a8b9c0d2",
    });

    const decodedAccess = verifyAccessToken(access);
    expect(decodedAccess.sub).toBe(user._id);
    expect(decodedAccess.tokenVersion).toBe(2);

    const decodedRefresh = verifyRefreshToken(refresh);
    expect(decodedRefresh.sub).toBe(user._id);
    expect(decodedRefresh.tokenVersion).toBe(2);

    const decodedTicket = verifyWsTicket(wsTicket);
    expect(decodedTicket.interviewId).toBe("65f1a2b3c4d5e6f7a8b9c0d2");

    // Wrong token types / secrets must fail verification
    expect(() => verifyAccessToken(refresh)).toThrow();
    expect(() => verifyRefreshToken(access)).toThrow();
    expect(() => verifyWsTicket(access)).toThrow();
    expect(() => verifyAccessToken(`${access}tampered`)).toThrow();
  });

  it("gates protected requests in requireAuth based on httpOnly cookie and tokenVersion", async () => {
    const userId = "65f1a2b3c4d5e6f7a8b9c0d1";
    const validToken = signAccessToken({ _id: userId, tokenVersion: 1 });

    // Missing cookie -> 401
    const nextMissing = vi.fn();
    await requireAuth({ cookies: {} }, {}, nextMissing);
    expect(nextMissing).toHaveBeenCalledTimes(1);
    expect(nextMissing.mock.calls[0][0].statusCode).toBe(401);

    // Revoked tokenVersion -> 401
    const selectSpy = vi.spyOn(User, "findById");
    selectSpy.mockReturnValueOnce({
      select: vi.fn().mockResolvedValue({
        _id: userId,
        name: "Devesh",
        email: "devesh@example.com",
        tokenVersion: 2,
      }),
    });
    const nextRevoked = vi.fn();
    await requireAuth({ cookies: { accessToken: validToken } }, {}, nextRevoked);
    expect(nextRevoked.mock.calls[0][0].statusCode).toBe(401);

    // Valid token + matching tokenVersion -> attaches req.user & advances
    selectSpy.mockReturnValueOnce({
      select: vi.fn().mockResolvedValue({
        _id: userId,
        name: "Devesh",
        email: "devesh@example.com",
        tokenVersion: 1,
        usageDate: "2026-12-30",
        repoAnalysesToday: 1,
        interviewsToday: 1,
        aiTurnsToday: 5,
      }),
    });
    const req = { cookies: { accessToken: validToken } };
    const nextOk = vi.fn();
    await requireAuth(req, {}, nextOk);
    expect(nextOk).toHaveBeenCalledWith();
    expect(req.user.id).toBe(userId);
    expect(req.user.email).toBe("devesh@example.com");
    expect(req.user.passwordHash).toBeUndefined();

    selectSpy.mockRestore();
  });

  it("maps MongoDB auth/connection errors in errorHandler to safe 503 without leaking credentials", () => {
    const errSpy = vi.spyOn(console, "error").mockImplementation(() => {});
    const jsonMock = vi.fn();
    const res = {
      status: vi.fn(() => ({ json: jsonMock })),
    };

    const mongoAuthErr = Object.assign(
      new Error("bad auth : authentication failed for mongodb+srv://user:secret@cluster"),
      { name: "MongoServerError", code: 8000 }
    );
    errorHandler(mongoAuthErr, {}, res, vi.fn());

    expect(res.status).toHaveBeenCalledWith(503);
    const payload = jsonMock.mock.calls[0][0];
    expect(payload.code).toBe("DB_UNAVAILABLE");
    expect(payload.error).not.toContain("secret");
    expect(payload.error).not.toContain("mongodb+srv://");

    const parseRes = {
      status: vi.fn(() => ({ json: jsonMock })),
    };
    errorHandler(
      Object.assign(
        new Error('Invalid scheme, expected connection string to start with "mongodb://"'),
        { name: "MongoParseError" }
      ),
      {},
      parseRes,
      vi.fn()
    );
    expect(parseRes.status).toHaveBeenCalledWith(503);

    errSpy.mockRestore();
  });
});
