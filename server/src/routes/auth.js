import express from "express";
import bcrypt from "bcryptjs";
import { z } from "zod";
import { User, formatSafeUser } from "../models/User.js";
import { requireAuth } from "../middleware/auth.js";
import { authLimiter } from "../middleware/rateLimit.js";
import { AppError, asyncHandler } from "../utils/errors.js";
import { encrypt } from "../utils/crypto.js";
import {
  signAccessToken,
  signRefreshToken,
  verifyRefreshToken,
  verifyAccessToken,
  setAuthCookies,
  clearAuthCookies,
} from "../utils/jwt.js";
import { validateGitHubPat } from "../services/github.js";
import { normalizeUserUsageDay } from "../services/quota.js";

const router = express.Router();

const BCRYPT_ROUNDS = 12;
const DUMMY_PASSWORD_HASH = "$2b$12$C6UzMDM.H6dfI/f/IKxGhu5f2e9YQfW9W9hO2z4pT7E5w5h6N6U5K";

const registerSchema = z.object({
  name: z.string().trim().min(2, "Name must be at least 2 characters").max(80),
  email: z.string().trim().email("Please enter a valid email address").toLowerCase(),
  password: z
    .string()
    .min(8, "Password must be at least 8 characters")
    .max(128, "Password must be at most 128 characters"),
});

const loginSchema = z.object({
  email: z.string().trim().email("Please enter a valid email address").toLowerCase(),
  password: z.string().min(1, "Password is required"),
});

const githubPatSchema = z.object({
  pat: z.string().trim().min(10, "Personal Access Token looks too short").max(300),
});

const geminiKeySchema = z.object({
  apiKey: z.string().trim().min(20, "Gemini API key looks too short").max(250),
});

const changePasswordSchema = z.object({
  currentPassword: z.string().min(1, "Current password is required"),
  newPassword: z
    .string()
    .min(8, "New password must be at least 8 characters")
    .max(128, "New password must be at most 128 characters"),
});

router.post(
  "/register",
  authLimiter,
  asyncHandler(async (req, res) => {
    const { name, email, password } = registerSchema.parse(req.body);

    const existing = await User.findOne({ email });
    if (existing) {
      throw new AppError(409, "An account with this email already exists");
    }

    const passwordHash = await bcrypt.hash(password, BCRYPT_ROUNDS);
    const user = await User.create({
      name,
      email,
      passwordHash,
      tokenVersion: 0,
    });

    const accessToken = signAccessToken(user);
    const refreshToken = signRefreshToken(user);
    setAuthCookies(res, accessToken, refreshToken);

    res.status(201).json({ user: formatSafeUser(user) });
  })
);

router.post(
  "/login",
  authLimiter,
  asyncHandler(async (req, res) => {
    const { email, password } = loginSchema.parse(req.body);

    const user = await User.findOne({ email });
    const hashToCompare = user ? user.passwordHash : DUMMY_PASSWORD_HASH;
    const isMatch = await bcrypt.compare(password, hashToCompare);

    if (!user || !isMatch) {
      throw new AppError(401, "Invalid email or password");
    }

    const accessToken = signAccessToken(user);
    const refreshToken = signRefreshToken(user);
    setAuthCookies(res, accessToken, refreshToken);

    res.json({ user: formatSafeUser(user) });
  })
);

router.post(
  "/refresh",
  asyncHandler(async (req, res) => {
    const refreshToken = req.cookies?.refreshToken;
    if (!refreshToken) {
      clearAuthCookies(res);
      throw new AppError(401, "Refresh token missing");
    }

    let decoded;
    try {
      decoded = verifyRefreshToken(refreshToken);
    } catch {
      clearAuthCookies(res);
      throw new AppError(401, "Invalid or expired refresh token");
    }

    const user = await User.findById(decoded.sub);
    if (!user || Number(user.tokenVersion) !== Number(decoded.tokenVersion)) {
      clearAuthCookies(res);
      throw new AppError(401, "Session has been revoked");
    }

    const newAccessToken = signAccessToken(user);
    const newRefreshToken = signRefreshToken(user);
    setAuthCookies(res, newAccessToken, newRefreshToken);

    res.json({ user: formatSafeUser(user) });
  })
);

router.post(
  "/logout",
  asyncHandler(async (req, res) => {
    const token = req.cookies?.refreshToken || req.cookies?.accessToken;
    if (token) {
      try {
        const decoded = req.cookies?.refreshToken
          ? verifyRefreshToken(req.cookies.refreshToken)
          : verifyAccessToken(req.cookies.accessToken);
        if (decoded?.sub) {
          await User.findByIdAndUpdate(decoded.sub, { $inc: { tokenVersion: 1 } });
        }
      } catch {
        // Token may already be expired; still clear cookies
      }
    }

    clearAuthCookies(res);
    res.json({ ok: true });
  })
);

router.get(
  "/me",
  requireAuth,
  asyncHandler(async (req, res) => {
    const userDoc = await normalizeUserUsageDay(req.user.id);
    res.json({ user: userDoc ? formatSafeUser(userDoc) : req.user });
  })
);

router.patch(
  "/gemini-key",
  requireAuth,
  asyncHandler(async (req, res) => {
    const { apiKey } = geminiKeySchema.parse(req.body);
    const encryptedGeminiApiKey = encrypt(apiKey);

    const updatedUser = await User.findByIdAndUpdate(
      req.user.id,
      { encryptedGeminiApiKey },
      { new: true }
    ).select("-passwordHash");

    res.json({ user: formatSafeUser(updatedUser) });
  })
);

router.delete(
  "/gemini-key",
  requireAuth,
  asyncHandler(async (req, res) => {
    const updatedUser = await User.findByIdAndUpdate(
      req.user.id,
      { encryptedGeminiApiKey: null },
      { new: true }
    ).select("-passwordHash");

    res.json({ user: formatSafeUser(updatedUser) });
  })
);

router.patch(
  "/github-token",
  requireAuth,
  asyncHandler(async (req, res) => {
    const { pat } = githubPatSchema.parse(req.body);
    const { username } = await validateGitHubPat(pat);
    const encryptedGithubPat = encrypt(pat);

    const updatedUser = await User.findByIdAndUpdate(
      req.user.id,
      {
        encryptedGithubPat,
        githubUsername: username,
      },
      { new: true }
    ).select("-passwordHash");

    res.json({ user: formatSafeUser(updatedUser) });
  })
);

router.delete(
  "/github-token",
  requireAuth,
  asyncHandler(async (req, res) => {
    const updatedUser = await User.findByIdAndUpdate(
      req.user.id,
      {
        encryptedGithubPat: null,
        githubUsername: null,
      },
      { new: true }
    ).select("-passwordHash");

    res.json({ user: formatSafeUser(updatedUser) });
  })
);

router.patch(
  "/password",
  requireAuth,
  asyncHandler(async (req, res) => {
    const { currentPassword, newPassword } = changePasswordSchema.parse(req.body);

    const user = await User.findById(req.user.id);
    if (!user) {
      throw new AppError(404, "User not found");
    }

    const valid = await bcrypt.compare(currentPassword, user.passwordHash);
    if (!valid) {
      throw new AppError(401, "Current password is incorrect");
    }

    user.passwordHash = await bcrypt.hash(newPassword, BCRYPT_ROUNDS);
    user.tokenVersion = Number(user.tokenVersion || 0) + 1;
    await user.save();

    const accessToken = signAccessToken(user);
    const refreshToken = signRefreshToken(user);
    setAuthCookies(res, accessToken, refreshToken);

    res.json({ message: "Password updated successfully" });
  })
);

export default router;
