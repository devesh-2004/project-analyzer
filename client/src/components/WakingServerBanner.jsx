import { Loader2 } from "lucide-react";
import { useAuthStore } from "../store/authStore.js";

export function WakingServerBanner() {
  const isWakingServer = useAuthStore((s) => s.isWakingServer);

  if (!isWakingServer) return null;

  return (
    <div className="mb-4 rounded-xl border border-amber-200 bg-amber-50/90 px-4 py-2.5 text-xs text-amber-800 flex items-center gap-2.5 shadow-sm">
      <Loader2 className="h-3.5 w-3.5 animate-spin shrink-0 text-amber-700" />
      <span>
        Connecting to server... First request may take a moment to warm up.
      </span>
    </div>
  );
}
