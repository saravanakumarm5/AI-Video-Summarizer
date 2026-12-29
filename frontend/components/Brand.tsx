import { Play } from "lucide-react";
import Link from "next/link";

import { SITE_NAME } from "@/lib/site";
import { cn } from "@/lib/utils";

export function Brand({ className }: { className?: string }) {
  return (
    <Link
      href="/"
      aria-label={`${SITE_NAME} home`}
      className={cn(
        "group inline-flex items-center gap-2.5 rounded-xl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background",
        className,
      )}
    >
      <span className="flex h-8 w-8 items-center justify-center rounded-[10px] bg-foreground text-background shadow-sm transition-transform duration-200 group-hover:scale-105">
        <Play className="h-3.5 w-3.5 translate-x-px fill-current" aria-hidden />
      </span>
      <span className="text-[17px] font-semibold tracking-tight">
        {SITE_NAME}
      </span>
    </Link>
  );
}
