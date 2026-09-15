import { ArrowRight } from "lucide-react";
import Link from "next/link";
import { APP_NAME } from "@/lib/brand";
import { Logo } from "../brand/logo";
import { ButtonLink } from "../ui/button";

export function FinalCta() {
  return (
    <section className="px-4 py-20 sm:px-6 sm:py-28">
      <div className="relative mx-auto max-w-4xl overflow-hidden rounded-3xl border border-border bg-surface px-6 py-14 text-center shadow-xs sm:px-12">
        <div aria-hidden className="pointer-events-none absolute inset-0 [background:radial-gradient(50%_60%_at_50%_0%,var(--accent-soft),transparent_70%)]" />
        <div className="relative">
          <h2 className="text-balance text-3xl font-semibold tracking-tight sm:text-4xl">Bring your music with you.</h2>
          <p className="mx-auto mt-4 max-w-md text-muted">Connect two accounts and move your first playlist in a couple of minutes.</p>
          <ButtonLink href="/login" size="lg" className="mt-8">
            Get Started <ArrowRight />
          </ButtonLink>
        </div>
      </div>
    </section>
  );
}

export function SiteFooter() {
  return (
    <footer className="border-t border-border px-4 py-10 sm:px-6">
      <div className="mx-auto flex max-w-6xl flex-col gap-6 sm:flex-row sm:items-center sm:justify-between">
        <div className="space-y-2">
          <Logo />
          <p className="max-w-md text-xs text-muted">
            Spotify, YouTube and YouTube Music are trademarks of their respective owners. {APP_NAME} is not affiliated with or endorsed by them.
          </p>
        </div>
        <nav aria-label="Footer">
          <ul className="flex flex-wrap gap-x-6 gap-y-2 text-sm text-muted">
            <li>
              <a href="#faq" className="hover:text-foreground">
                FAQ
              </a>
            </li>
            <li>
              <Link href="/privacy" className="hover:text-foreground">
                Privacy
              </Link>
            </li>
            <li>
              <Link href="/login" className="hover:text-foreground">
                Sign in
              </Link>
            </li>
          </ul>
        </nav>
      </div>
      <p className="mx-auto mt-8 max-w-6xl text-xs text-muted">© {new Date().getFullYear()} {APP_NAME}</p>
    </footer>
  );
}
