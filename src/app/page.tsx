import { ArrowRight, Sparkles } from "lucide-react";
import { BridgeVisual } from "@/components/marketing/bridge-visual";
import { FaqSection } from "@/components/marketing/faq-section";
import { MatchingSection, MigrationSection, SyncSection } from "@/components/marketing/feature-sections";
import { HowItWorks } from "@/components/marketing/how-it-works";
import { PlatformsSection } from "@/components/marketing/platforms-section";
import { FinalCta, SiteFooter } from "@/components/marketing/site-footer";
import { SiteHeader } from "@/components/marketing/site-header";
import { Badge } from "@/components/ui/badge";
import { ButtonLink } from "@/components/ui/button";
import { APP_DESCRIPTION, APP_TAGLINE } from "@/lib/brand";
import { getCurrentUser } from "@/server/auth/session";

export default async function LandingPage() {
  const user = await getCurrentUser();

  return (
    <>
      <SiteHeader signedIn={Boolean(user)} />
      <main id="main">
        <section className="relative overflow-hidden px-4 sm:px-6">
          <div aria-hidden className="pointer-events-none absolute inset-0 -z-10 [background:radial-gradient(55%_45%_at_50%_0%,var(--accent-soft),transparent_75%)]" />
          <div
            aria-hidden
            className="pointer-events-none absolute inset-0 -z-10 bg-[linear-gradient(to_right,var(--border)_1px,transparent_1px),linear-gradient(to_bottom,var(--border)_1px,transparent_1px)] bg-[size:56px_56px] opacity-50 [mask-image:radial-gradient(ellipse_60%_55%_at_50%_0%,black,transparent)]"
          />
          <div className="mx-auto max-w-6xl pt-16 pb-20 text-center sm:pt-24 sm:pb-28">
            <Badge tone="accent" className="animate-fade-in">
              <Sparkles aria-hidden className="size-3" /> Spotify ↔ YouTube Music já disponível
            </Badge>
            <h1 className="mt-6 animate-slide-up text-balance text-[42px] leading-[1.05] font-semibold tracking-tight sm:text-6xl lg:text-7xl">
              {APP_TAGLINE}
            </h1>
            <p className="mx-auto mt-5 max-w-xl animate-slide-up text-pretty text-lg text-muted [animation-delay:80ms] sm:text-xl">
              {APP_DESCRIPTION}
            </p>
            <div className="mt-9 flex animate-slide-up flex-col justify-center gap-3 [animation-delay:160ms] sm:flex-row">
              <ButtonLink href={user ? "/dashboard" : "/login"} size="lg">
                Começar <ArrowRight />
              </ButtonLink>
              <ButtonLink href="#how-it-works" variant="outline" size="lg">
                Veja como funciona
              </ButtonLink>
            </div>
            <BridgeVisual className="mt-16 sm:mt-20" />
          </div>
        </section>
        <HowItWorks />
        <PlatformsSection />
        <MigrationSection />
        <SyncSection />
        <MatchingSection />
        <FaqSection />
        <FinalCta />
      </main>
      <SiteFooter />
    </>
  );
}
