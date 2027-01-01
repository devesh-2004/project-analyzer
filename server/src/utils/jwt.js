import jwt from "jsonwebtoken";
import { env } from "../config/env.js";
import { AppError } from "./errors.js";

const ACCESS_TTL_MS = 15 * 60 * 1000;
const REFRESH_TTL_MS = 7 * 24 * 60 * 60 * 1000;

function getAccessSecret() {
  const secret = process.env.JWT_ACCESS_SECRET || env.jwtAccessSecret;
  if (!secret) {
    throw new AppError(500, "JWT access secret is not configured", { expose: false });
  }
  return secret;
}

function getRefreshSecret() {
  const secret = process.env.JWT_REFRESH_SECRET || env.jwtRefreshSecret;
  if (!secret) {
    throw new AppError(500, "JWT refresh secret is not configured", { expose: false });
  }
  return secret;
}

export function signAccessToken(user) {
  return jwt.sign(
    {
      sub: String(user._id),
      tokenVersion: Number(user.tokenVersion || 0),
      type: "access",
    },
    getAccessSecret(),
    { expiresIn: "15m" }
  );
}

export function signRefreshToken(user) {
  return jwt.sign(
    {
      sub: String(user._id),
      tokenVersion: Number(user.tokenVersion || 0),
      type: "refresh",
    },
    getRefreshSecret(),
    { expiresIn: "7d" }
  );
}

export function signWsTicket({ userId, interviewId }) {
  return jwt.sign(
    {
      sub: String(userId),
      interviewId: String(interviewId),
      purpose: "ws_interview",
    },
    getAccessSecret(),
    { expiresIn: "60s" }
  );
}

export function verifyWsTicket(token) {
  const decoded = jwt.verify(token, getAccessSecret());
  if (
    !decoded ||
    typeof decoded !== "object" ||
    decoded.purpose !== "ws_interview" ||
    !decoded.sub ||
    !decoded.interviewId
  ) {
    throw new Error("Invalid WebSocket ticket");
  }
  return decoded;
}

export function verifyAccessToken(token) {
  const decoded = jwt.verify(token, getAccessSecret());
  if (!decoded || typeof decoded !== "object" || decoded.type !== "access") {
    throw new Error("Invalid access token type");
  }
  return decoded;
}

export function verifyRefreshToken(token) {
  const decoded = jwt.verify(token, getRefreshSecret());
  if (!decoded || typeof decoded !== "object" || decoded.type !== "refresh") {
    throw new Error("Invalid refresh token type");
  }
  return decoded;
}

function getCookieBaseOptions() {
  return {
    httpOnly: true,
    secure: env.isProd || env.isVercel || env.cookieSameSite === "none",
    sameSite: env.cookieSameSite,
    path: "/",
  };
}

export function setAuthCookies(res, accessToken, refreshToken) {
  const base = getCookieBaseOptions();
  res.cookie("accessToken", accessToken, {
    ...base,
    maxAge: ACCESS_TTL_MS,
  });
  res.cookie("refreshToken", refreshToken, {
    ...base,
    maxAge: REFRESH_TTL_MS,
  });
}

export function clearAuthCookies(res) {
  const base = getCookieBaseOptions();
  res.clearCookie("accessToken", base);
  res.clearCookie("refreshToken", base);
}
