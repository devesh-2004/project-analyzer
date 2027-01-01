import crypto from "node:crypto";
import { env } from "../config/env.js";
import { AppError } from "./errors.js";

const ALGORITHM = "aes-256-gcm";
const IV_BYTES = 12;

function getEncryptionKeyBuffer(overrideKey) {
  const rawKey = String(overrideKey ?? (process.env.ENCRYPTION_KEY || env.encryptionKey) ?? "").trim();
  if (/^[0-9a-fA-F]{64}$/.test(rawKey)) {
    return Buffer.from(rawKey, "hex");
  }
  if (rawKey.length >= 16) {
    return crypto.createHash("sha256").update(rawKey, "utf8").digest();
  }
  throw new AppError(
    500,
    "Server encryption key is not configured properly (requires at least 16 characters or 64-char hex)",
    { expose: false }
  );
}

export function encrypt(plaintext, overrideKey) {
  if (typeof plaintext !== "string" || plaintext.length === 0) {
    throw new AppError(400, "Value to encrypt must be a non-empty string");
  }
  const key = getEncryptionKeyBuffer(overrideKey);
  const iv = crypto.randomBytes(IV_BYTES);
  const cipher = crypto.createCipheriv(ALGORITHM, key, iv);
  const encrypted = Buffer.concat([cipher.update(plaintext, "utf8"), cipher.final()]);
  const tag = cipher.getAuthTag();

  return {
    iv: iv.toString("hex"),
    tag: tag.toString("hex"),
    ciphertext: encrypted.toString("hex"),
  };
}

export function decrypt(payload, overrideKey) {
  if (
    !payload ||
    typeof payload.iv !== "string" ||
    typeof payload.tag !== "string" ||
    typeof payload.ciphertext !== "string"
  ) {
    throw new AppError(500, "Invalid encrypted payload", { expose: false });
  }
  const key = getEncryptionKeyBuffer(overrideKey);
  const iv = Buffer.from(payload.iv, "hex");
  const tag = Buffer.from(payload.tag, "hex");
  const ciphertext = Buffer.from(payload.ciphertext, "hex");

  const decipher = crypto.createDecipheriv(ALGORITHM, key, iv);
  decipher.setAuthTag(tag);
  const decrypted = Buffer.concat([decipher.update(ciphertext), decipher.final()]);
  return decrypted.toString("utf8");
}
