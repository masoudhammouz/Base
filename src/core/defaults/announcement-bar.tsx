import type { AnnouncementBarProps } from "@/core/custom-types";
import { RotatingText } from "./rotating-text";

/** Base announcement bar (default of src/custom/AnnouncementBar.tsx). Several messages rotate. */
export function DefaultAnnouncementBar({ messages }: AnnouncementBarProps) {
  return (
    <div className="bg-primary px-4 py-2 text-center text-xs font-medium text-white sm:text-sm">
      {messages.length > 1 ? <RotatingText items={messages} /> : messages[0]}
    </div>
  );
}
