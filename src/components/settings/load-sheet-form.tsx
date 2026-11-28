"use client";

import { useActionState, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { Loader2, Save } from "lucide-react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { updateSettingAction } from "@/lib/actions/settings";

export function LoadSheetForm({ enabled }: { enabled: boolean }) {
  const router = useRouter();
  const [checked, setChecked] = useState(enabled);
  const [state, formAction, pending] = useActionState(updateSettingAction, null);

  useEffect(() => {
    if (state?.ok) {
      toast.success("Delivery load sheet setting saved.");
      router.refresh();
    }
  }, [router, state]);

  return (
    <form action={formAction} className="space-y-4">
      <input type="hidden" name="key" value="delivery_load_sheet" />
      <input type="hidden" name="value" value={checked ? "on" : "off"} />
      <label className="flex cursor-pointer items-center gap-3 text-sm font-medium">
        <input
          type="checkbox"
          checked={checked}
          onChange={(event) => setChecked(event.currentTarget.checked)}
          className="h-4 w-4 accent-primary"
        />
        Include load sheets in combined delivery PDFs
      </label>
      <p className="text-xs text-muted-foreground">
        When off, packet me customer bills aur payment checklist rahega; load-sheet pages add nahi honge.
      </p>
      {state?.error ? (
        <p role="alert" className="rounded-xl bg-destructive/10 px-3 py-2 text-sm font-medium text-destructive">
          {state.error}
        </p>
      ) : null}
      <Button type="submit" disabled={pending}>
        {pending ? <Loader2 className="animate-spin" /> : <Save />}
        Save load sheet setting
      </Button>
    </form>
  );
}
