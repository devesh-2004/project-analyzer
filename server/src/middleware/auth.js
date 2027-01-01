import { User, formatSafeUser } from "../models/User.js";
import { verifyAccessToken } from "../utils/jwt.js";
import { AppError } from "../utils/errors.js";

export async function requireAuth(req, _res, next) {
  try {
    const token = req.cookies?.accessToken;
    if (!token) {
      throw new AppError(401, "Authentication required");
    }

    let decoded;
    try {
      decoded = verifyAccessToken(token);
    } catch {
      throw new AppError(401, "Invalid or expired session");
    }

    const userDoc = await User.findById(decoded.sub).select("-passwordHash");
    if (!userDoc) {
      throw new AppError(401, "User account not found");
    }

    if (Number(userDoc.tokenVersion) !== Number(decoded.tokenVersion)) {
      throw new AppError(401, "Session has been revoked");
    }

    req.user = formatSafeUser(userDoc);
    req.authUser = userDoc;
    next();
  } catch (err) {
    next(err);
  }
}
