import { PLATFORMS, PLATFORM_INFO } from "@/domain/platform";
import { PlatformMark } from "../platform/platform-mark";
import { Badge } from "../ui/badge";
import { Section, SectionHeading } from "./section";

export function PlatformsSection() {
  return (
    <Section id="platforms" className="bg-surface-2/40">
      <SectionHeading
        eyebrow="Supported platforms"
        title="Starting with two. Built for many."
        description="Every integration plugs into the same engine, so new platforms get migration, sync and matching from day one."
      />
      <ul className="mt-14 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {PLATFORMS.map((platform) => {
          const info = PLATFORM_INFO[platform];
          return (
            <li key={platform} className="flex items-center gap-4 rounded-2xl border border-border bg-surface p-5">
              <PlatformMark platform={platform} size="lg" />
              <div className="min-w-0 flex-1">
                <p className="font-medium">{info.name}</p>
                <p className="truncate text-sm text-muted">{info.available ? "Migration & sync" : `Planned · ${info.roadmap}`}</p>
              </div>
              {info.available ? (
                <Badge tone="success" dot>
                  Available
                </Badge>
              ) : (
                <Badge>Coming soon</Badge>
              )}
            </li>
          );
        })}
      </ul>
      <p className="mx-auto mt-6 max-w-2xl text-center text-xs text-muted">
        Platform names are trademarks of their respective owners. TuneBridge is an independent product and is not affiliated with, endorsed or sponsored by them.
      </p>
    </Section>
  );
}
