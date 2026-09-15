"use client";

import { CircleAlert } from "lucide-react";
import { Button } from "@/components/ui/button";

export default function AppError({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  return (
    <div className="mx-auto flex max-w-md flex-col items-center py-20 text-center">
      <div className="grid size-12 place-items-center rounded-xl bg-danger-soft text-danger">
        <CircleAlert aria-hidden className="size-6" />
      </div>
      <h1 className="mt-5 text-lg font-semibold">Something went wrong</h1>
      <p className="mt-2 text-sm text-muted">
        We couldn&apos;t load this page. The problem has been logged{error.digest ? ` (ref ${error.digest})` : ""}.
      </p>
      <Button className="mt-6" onClick={reset}>
        Try again
      </Button>
    </div>
  );
}
