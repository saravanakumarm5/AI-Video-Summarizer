import { Brand } from "@/components/Brand";
import { GitHubIcon } from "@/components/GitHubIcon";
import { ThemeToggle } from "@/components/ThemeToggle";
import { GITHUB_URL } from "@/lib/site";
import { cn } from "@/lib/utils";

export function SiteHeader({ wide = false }: { wide?: boolean }) {
  return (
    <header className="sticky top-0 z-40 border-b border-border/70 bg-background/80 backdrop-blur-xl supports-[backdrop-filter]:bg-background/65">
      <div
        className={cn(
          "mx-auto flex h-16 items-center justify-between px-4 sm:px-6",
          wide ? "max-w-[1500px] lg:px-8" : "max-w-6xl lg:px-8",
        )}
      >
        <Brand />
        <div className="flex items-center gap-1">
          <a
            href={GITHUB_URL}
            target="_blank"
            rel="noreferrer noopener"
            aria-label="VidGist on GitHub"
            className="inline-flex h-9 items-center gap-2 rounded-xl px-2.5 text-sm font-medium text-muted-foreground transition-colors hover:bg-surface-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            <GitHubIcon className="h-4 w-4" />
            <span className="hidden sm:inline">GitHub</span>
          </a>
          <ThemeToggle />
        </div>
      </div>
    </header>
  );
}
