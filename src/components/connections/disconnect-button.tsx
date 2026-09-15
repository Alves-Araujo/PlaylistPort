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
      const result = await apiFetch<{ revokedAtProvider: boolean; manualRevocationUrl: string | null }>(`/api/connections/${platform.slug}`, {
        method: "DELETE",
      });
      setOpen(false);
      if (!result.revokedAtProvider && result.manualRevocationUrl) setManualUrl(result.manualRevocationUrl);
      router.refresh();
    } catch (caught) {
      setError(caught instanceof ApiClientError ? caught.message : "Não foi possível desconectar.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      <Button variant="ghost" size="sm" onClick={() => setOpen(true)}>
        <Unplug /> Desconectar
      </Button>
      {manualUrl && (
        <Alert tone="info" className="mt-3 w-full">
          Desconectado. O {platform.name} não permite que apps revoguem o acesso automaticamente — você também pode removê-lo{" "}
          <a href={manualUrl} target="_blank" rel="noreferrer">
            nas configurações da sua conta
          </a>
          .
        </Alert>
      )}
      <ConfirmDialog
        open={open}
        onOpenChange={setOpen}
        title={`Desconectar o ${platform.name}?`}
        confirmLabel={busy ? "Desconectando…" : "Desconectar"}
        busy={busy}
        onConfirm={disconnect}
        description={
          <>
            <p>
              O acesso será revogado quando possível e todos os dados obtidos do {platform.name} serão apagados, incluindo as sincronizações que usam essa conta.
            </p>
            {error && <p className="mt-2 font-medium text-danger">{error}</p>}
          </>
        }
      />
    </>
  );
}
