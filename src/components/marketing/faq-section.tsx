import { ChevronDown } from "lucide-react";
import { Section, SectionHeading } from "./section";

const FAQ = [
  {
    q: "Do you ask for or store my password?",
    a: "Never. You sign in on Spotify's or Google's own authorization page (OAuth). We only receive revocable access tokens, which are stored encrypted and never sent to your browser.",
  },
  {
    q: "Why can migrations to YouTube Music take more than a day?",
    a: "YouTube limits how many searches and playlist changes each app can make per day. TuneBridge tracks that quota, pauses when it runs out and resumes automatically when it resets. Tracks that were matched before are reused without new searches.",
  },
  {
    q: "Can I migrate any Spotify playlist?",
    a: "Spotify only lets apps read the tracks of playlists you own or collaborate on. Playlists you merely follow can be copied into a playlist of your own in Spotify first.",
  },
  {
    q: "Is sync instant?",
    a: "Neither platform notifies apps about playlist changes, so TuneBridge checks on a schedule you choose (for example every hour). Changes usually appear within that interval.",
  },
  {
    q: "What happens if a song isn't available on the other platform?",
    a: "The migration continues and the track is listed in the report. When there are several plausible options, you pick the right one — or paste a link.",
  },
  {
    q: "Do you use AI?",
    a: "Matching is deterministic. AI is an optional tie-breaker for near-identical candidates and is disabled for any platform whose developer terms don't allow sending its data to AI models — which currently includes Spotify.",
  },
  {
    q: "What happens when I disconnect a platform?",
    a: "We revoke access where the platform supports it and delete the data obtained through that connection, including related syncs and migration details.",
  },
];

export function FaqSection() {
  return (
    <Section id="faq" className="bg-surface-2/40">
      <SectionHeading eyebrow="FAQ" title="Questions, answered." />
      <div className="mx-auto mt-12 max-w-3xl divide-y divide-border rounded-2xl border border-border bg-surface">
        {FAQ.map(({ q, a }) => (
          <details key={q} className="group px-5 py-1 sm:px-6 [&_summary::-webkit-details-marker]:hidden">
            <summary className="flex cursor-pointer list-none items-center justify-between gap-4 py-4 font-medium">
              {q}
              <ChevronDown aria-hidden className="size-4 shrink-0 text-muted transition-transform duration-200 group-open:rotate-180" />
            </summary>
            <p className="pb-5 text-sm text-muted">{a}</p>
          </details>
        ))}
      </div>
    </Section>
  );
}
