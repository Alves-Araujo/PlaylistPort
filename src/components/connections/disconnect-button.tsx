"use client";

import { Unplug } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { apiFetch, ApiClientError } from "@/lib/api-client";
import type { PlatformDto } from "@/lib/api-types";
import { Button } from "../ui/button";
import { ConfirmDialog } from "../ui/dialog";
import { Alert } from "../ui/feedback";

export function DisconnectButton({ platform }: { platform: PlatformDto }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [manualUrl, setManualUrl] = useState<string | null>(null);

  const disconnect = async () => {
    setBusy(true);
    setError(null);
    try {
      const result = await apiFetch<{ revokedAtProvider: boolean; manualRevocationUrl: string | null }>(
        `/api/connections/${platform.slug}`,
        { method: "DELETE" },
      );
      setOpen(false);
      if (!result.revokedAtProvider && result.manualRevocationUrl) setManualUrl(result.manualRevocationUrl);
      router.refresh();
    } catch (caught) {
      setError(caught instanceof ApiClientError ? caught.message : "Couldn't disconnect.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      <Button variant="ghost" size="sm" onClick={() => setOpen(true)}>
        <Unplug /> Disconnect
      </Button>
      {manualUrl && (
        <Alert tone="info" className="mt-3 w-full">
          Disconnected. {platform.name} doesn&apos;t let apps revoke access automatically — you can also remove it{" "}
          <a href={manualUrl} target="_blank" rel="noreferrer">
            in your account settings
          </a>
          .
        </Alert>
      )}
      <ConfirmDialog
        open={open}
        onOpenChange={setOpen}
        title={`Disconnect ${platform.name}?`}
        confirmLabel={busy ? "Disconnecting…" : "Disconnect"}
        busy={busy}
        onConfirm={disconnect}
        description={
          <>
            <p>Access will be revoked where possible and all data obtained from {platform.name} will be deleted, including syncs that use it.</p>
            {error && <p className="mt-2 font-medium text-danger">{error}</p>}
          </>
        }
      />
    </>
  );
}
