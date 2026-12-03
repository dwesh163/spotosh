import { AlertTriangle } from "lucide-react";
import { messageFor } from "@/constants/messages";

/** A section failed to load while the rest of the page still works. */
export const ErrorCard = ({ error }: { error: string }) => (
  <div
    role="alert"
    className="flex items-center gap-3 rounded-xl border border-[#ff6b6b]/30 bg-[#ff6b6b]/10 px-4 py-3 text-[13px] text-[#ff9a9a]"
  >
    <AlertTriangle size={16} className="shrink-0" />
    <span>{messageFor(error)}</span>
  </div>
);
