import { ListMusic, Plug, Workflow } from "lucide-react";
import { Section, SectionHeading } from "./section";

const STEPS = [
  {
    icon: Plug,
    title: "Connect your accounts",
    body: "Sign in with each platform through its official authorization page. We never see or store your password.",
  },
  {
    icon: ListMusic,
    title: "Pick a playlist",
    body: "Choose where it comes from and where it should go — a new playlist or one you already have.",
  },
  {
    icon: Workflow,
    title: "Move it, or keep it in sync",
    body: "Migrations run in the background. Turn on sync and changes on either side are carried over on a schedule.",
  },
];

export function HowItWorks() {
  return (
    <Section id="how-it-works">
      <SectionHeading eyebrow="How it works" title="Three steps. No spreadsheets." description="From two separate libraries to one playlist that lives everywhere." />
      <ol className="mt-14 grid gap-4 md:grid-cols-3">
        {STEPS.map(({ icon: Icon, title, body }, index) => (
          <li key={title} className="relative rounded-2xl border border-border bg-surface p-6 shadow-xs">
            <div className="flex items-center justify-between">
              <span className="grid size-10 place-items-center rounded-xl bg-accent-soft text-accent">
                <Icon aria-hidden className="size-5" />
              </span>
              <span className="font-mono text-xs text-muted">0{index + 1}</span>
            </div>
            <h3 className="mt-5 font-semibold">{title}</h3>
            <p className="mt-2 text-sm text-muted">{body}</p>
          </li>
        ))}
      </ol>
    </Section>
  );
}
