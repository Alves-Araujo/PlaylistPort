import type { Metadata } from "next";
import { SettingsForm } from "@/components/settings/settings-form";
import { PageHeader } from "@/components/ui/feedback";
import { getEnv } from "@/lib/env";
import { requireUser } from "@/server/auth/session";
import { getAiStatus } from "@/server/services/account-service";

export const metadata: Metadata = { title: "Configurações" };

export default async function SettingsPage() {
  const user = await requireUser();
  return (
    <div className="mx-auto max-w-3xl space-y-8">
      <PageHeader title="Configurações" />
      <SettingsForm user={user} ai={getAiStatus()} retentionDays={getEnv().DATA_RETENTION_DAYS} />
    </div>
  );
}
