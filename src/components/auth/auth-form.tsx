"use client";

import { CircleAlert, LoaderCircle } from "lucide-react";
import { type FormEvent, type ReactNode, useState } from "react";
import { Button } from "@/components/ui/button";

type Props = {
  submitLabel: string;
  pendingLabel: string;
  /** Returns the message to show, or nothing when it worked. */
  onSubmit: (field: (name: string) => string, form: HTMLFormElement) => Promise<string | undefined>;
  children: ReactNode;
};

export function AuthForm({ submitLabel, pendingLabel, onSubmit, children }: Props) {
  const [error, setError] = useState<string>();
  const [pending, setPending] = useState(false);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const data = new FormData(form);
    setPending(true);
    setError(undefined);
    setError(await onSubmit((name) => String(data.get(name) ?? ""), form));
    setPending(false);
  }

  return (
    // "post" keeps passwords out of the address if the form is sent before the script loads.
    <form method="post" onSubmit={submit} className="flex flex-col gap-4">
      {children}
      {error && (
        <p role="alert" className="flex items-start gap-2 text-sm text-destructive">
          <CircleAlert aria-hidden className="mt-0.5 size-4 shrink-0" />
          {error}
        </p>
      )}
      <Button type="submit" size="lg" disabled={pending}>
        {pending && <LoaderCircle aria-hidden className="animate-spin" />}
        {pending ? pendingLabel : submitLabel}
      </Button>
    </form>
  );
}
