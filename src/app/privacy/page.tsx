import type { Metadata } from "next";
import { SiteFooter } from "@/components/marketing/site-footer";
import { SiteHeader } from "@/components/marketing/site-header";
import { APP_NAME } from "@/lib/brand";
import { getEnv } from "@/lib/env";

export const metadata: Metadata = { title: "Privacy" };

/**
 * Template privacy policy covering the disclosures required by the YouTube API Services
 * policies and the Spotify Developer Policy. Review with legal counsel before launch.
 */
export default function PrivacyPage() {
  const retention = getEnv().DATA_RETENTION_DAYS;
  return (
    <>
      <SiteHeader signedIn={false} />
      <main id="main" className="px-4 py-16 sm:px-6">
        <article className="mx-auto max-w-2xl space-y-6 text-[15px] leading-relaxed text-muted [&_h2]:mt-10 [&_h2]:text-lg [&_h2]:font-semibold [&_h2]:text-foreground [&_a]:text-foreground [&_a]:underline">
          <h1 className="text-3xl font-semibold tracking-tight text-foreground">Privacy policy</h1>
          <p>
            {APP_NAME} helps you copy and synchronize playlists between music services. This page explains what we access, why, and how you stay in control.
          </p>

          <h2>What we access</h2>
          <ul className="list-disc space-y-1 pl-5">
            <li>Basic profile information (display name, profile picture, and email when the platform provides it).</li>
            <li>Your playlists and their tracks on the platforms you connect, and the ability to create playlists and add or remove tracks on your behalf.</li>
            <li>OAuth access and refresh tokens, stored encrypted (AES-256-GCM) and never exposed to your browser.</li>
          </ul>
          <p>We never ask for, receive or store your platform passwords.</p>

          <h2>How we use it</h2>
          <p>
            Only to perform the migrations and syncs you request: reading source playlists, finding matching tracks on the destination platform and updating the destination playlist. We do not sell data, show ads, or build profiles.
          </p>

          <h2>YouTube API Services</h2>
          <p>
            {APP_NAME} uses YouTube API Services. By connecting a Google account you agree to the{" "}
            <a href="https://www.youtube.com/t/terms" rel="noreferrer">YouTube Terms of Service</a>, and your data is also subject to the{" "}
            <a href="https://policies.google.com/privacy" rel="noreferrer">Google Privacy Policy</a>. You can revoke access at any time in your{" "}
            <a href="https://myaccount.google.com/permissions" rel="noreferrer">Google security settings</a>.
          </p>

          <h2>Spotify</h2>
          <p>
            You can remove {APP_NAME}&apos;s access at any time from your <a href="https://www.spotify.com/account/apps/" rel="noreferrer">Spotify account apps page</a>. Spotify content is never used to train or feed AI models.
          </p>

          <h2>Retention and deletion</h2>
          <ul className="list-disc space-y-1 pl-5">
            <li>Data obtained from YouTube is kept for at most {retention} days and is refreshed or deleted after that.</li>
            <li>Disconnecting a platform deletes its tokens and the data obtained through it, including related syncs and migration details. Deleting your account removes everything.</li>
            <li>If you revoke access directly on the platform, related data is deleted within 7 days of us detecting it.</li>
          </ul>

          <h2>AI</h2>
          <p>
            Matching is deterministic by default. If you enable AI assistance, only minimal track metadata (title, artists, album, duration) may be sent to the configured AI provider, and never data from platforms whose terms forbid it.
          </p>

          <h2>Cookies</h2>
          <p>We use strictly necessary cookies: a session cookie and a short-lived cookie that protects the sign-in flow. No third-party tracking cookies.</p>

          <h2>Contact</h2>
          <p>Questions or deletion requests: privacy@your-domain.example (replace before launch).</p>
        </article>
      </main>
      <SiteFooter />
    </>
  );
}
