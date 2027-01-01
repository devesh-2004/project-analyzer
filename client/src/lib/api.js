const API_BASE = (import.meta.env.VITE_API_URL || "").replace(/\/$/, "");
const SLOW_REQUEST_THRESHOLD_MS = 4000;

let refreshPromise = null;
let onUnauthorizedCallback = null;
let onSlowStatusChange = null;
let activeSlowRequests = 0;

export function registerUnauthorizedHandler(fn) {
  onUnauthorizedCallback = fn;
}

export function registerSlowServerHandler(fn) {
  onSlowStatusChange = fn;
}

const AUTH_NO_REFRESH_PATHS = new Set([
  "/api/auth/login",
  "/api/auth/register",
  "/api/auth/refresh",
  "/api/auth/logout",
]);

function buildUrl(path) {
  if (path.startsWith("http://") || path.startsWith("https://")) {
    return path;
  }
  if (!API_BASE) {
    return path;
  }
  return `${API_BASE}${path}`;
}

async function performRefresh() {
  if (!refreshPromise) {
    refreshPromise = fetch(buildUrl("/api/auth/refresh"), {
      method: "POST",
      credentials: "include",
    })
      .then(async (res) => {
        if (!res.ok) {
          throw new Error("Session refresh failed");
        }
        return res.json();
      })
      .finally(() => {
        refreshPromise = null;
      });
  }
  return refreshPromise;
}

export class ApiError extends Error {
  constructor(message, status, issues = null, code = null) {
    super(message);
    this.name = "ApiError";
    this.status = status;
    this.issues = issues;
    this.code = code;
  }
}

async function fetchWithColdStartNotice(url, fetchOptions) {
  let markedSlow = false;
  const timer = setTimeout(() => {
    markedSlow = true;
    activeSlowRequests += 1;
    if (onSlowStatusChange && activeSlowRequests === 1) {
      onSlowStatusChange(true);
    }
  }, SLOW_REQUEST_THRESHOLD_MS);

  try {
    return await fetch(url, fetchOptions);
  } finally {
    clearTimeout(timer);
    if (markedSlow) {
      activeSlowRequests = Math.max(0, activeSlowRequests - 1);
      if (onSlowStatusChange && activeSlowRequests === 0) {
        onSlowStatusChange(false);
      }
    }
  }
}

export async function apiRequest(path, options = {}) {
  const {
    method = "GET",
    body,
    headers = {},
    skipAuthRefresh = false,
    skipUnauthorizedRedirect = false,
  } = options;

  const fetchOptions = {
    method,
    credentials: "include",
    headers: {
      ...(body !== undefined ? { "Content-Type": "application/json" } : {}),
      ...headers,
    },
    ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
  };

  let res = await fetchWithColdStartNotice(buildUrl(path), fetchOptions);

  if (
    res.status === 401 &&
    !skipAuthRefresh &&
    !AUTH_NO_REFRESH_PATHS.has(path)
  ) {
    try {
      await performRefresh();
      res = await fetchWithColdStartNotice(buildUrl(path), fetchOptions);
    } catch {
      if (onUnauthorizedCallback && !skipUnauthorizedRedirect) {
        onUnauthorizedCallback();
      }
      throw new ApiError("Your session has expired. Please log in again.", 401);
    }
  }

  let data = null;
  const contentType = res.headers.get("content-type") || "";
  if (contentType.includes("application/json")) {
    data = await res.json();
  } else if (res.ok) {
    throw new ApiError(
      "API endpoint returned an unexpected response. Verify backend routing.",
      res.status || 502
    );
  }

  if (!res.ok) {
    if (res.status === 401 && onUnauthorizedCallback && !skipUnauthorizedRedirect) {
      onUnauthorizedCallback();
    }
    const message = data?.error || `Request failed with status ${res.status}`;
    throw new ApiError(message, res.status, data?.issues || null, data?.code || null);
  }

  return data;
}

export const api = {
  get: (path, opts) => apiRequest(path, { ...opts, method: "GET" }),
  post: (path, body, opts) => apiRequest(path, { ...opts, method: "POST", body }),
  patch: (path, body, opts) => apiRequest(path, { ...opts, method: "PATCH", body }),
  del: (path, opts) => apiRequest(path, { ...opts, method: "DELETE" }),
};
