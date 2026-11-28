"use client";

import { useEffect, useState, useActionState } from "react";
import { Loader2, Pencil } from "lucide-react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";

import { Dialog } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import {
  updateCustomerProfileAction,
  type ActionResult,
} from "@/lib/actions/sales";

const inputCls =
  "h-11 w-full rounded-xl border border-border bg-background px-3 text-sm outline-none transition-colors focus-visible:border-primary focus-visible:ring-2 focus-visible:ring-ring";

export function CustomerProfileEdit({
  saleId,
  name,
  phone,
}: {
  saleId: number;
  name: string;
  phone: string | null;
}) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [state, formAction, pending] = useActionState<ActionResult | null, FormData>(
    updateCustomerProfileAction,
    null,
  );

  useEffect(() => {
    if (!state) return;
    if (state.ok) {
      toast.success("Customer profile updated");
      const frame = requestAnimationFrame(() => setOpen(false));
      router.refresh();
      return () => cancelAnimationFrame(frame);
    } else if (state.error) {
      toast.error(state.error);
    }
  }, [state, router]);

  return (
    <>
      <Button type="button" variant="outline" size="sm" onClick={() => setOpen(true)}>
        <Pencil className="h-4 w-4" /> Edit Profile
      </Button>
      <Dialog open={open} onClose={() => setOpen(false)} title="Edit Customer Profile">
        <form action={formAction} className="space-y-4">
          <input type="hidden" name="saleId" value={saleId} />
          <div className="space-y-1.5">
            <label htmlFor="customerName" className="text-sm font-medium">Customer Name</label>
            <input
              id="customerName"
              name="name"
              required
              maxLength={100}
              defaultValue={name}
              className={inputCls}
            />
          </div>
          <div className="space-y-1.5">
            <label htmlFor="customerPhone" className="text-sm font-medium">Phone Number</label>
            <input
              id="customerPhone"
              name="phone"
              type="tel"
              defaultValue={phone ?? ""}
              placeholder="Phone number"
              pattern="[0-9+\-\s]{6,15}"
              className={inputCls}
            />
          </div>
          <div className="flex gap-2">
            <Button type="button" variant="outline" className="flex-1" onClick={() => setOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" className="flex-1" disabled={pending}>
              {pending ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
              Save Changes
            </Button>
          </div>
        </form>
      </Dialog>
    </>
  );
}
