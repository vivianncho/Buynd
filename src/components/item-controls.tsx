"use client";

import { useActionState, useState, useTransition } from "react";
import {
  deleteItemAction,
  refreshNowAction,
  setActiveAction,
  updateTargetPriceAction,
  type FormState,
} from "@/app/(app)/items-actions";
import { buttonClass } from "./button";

export function RefreshButton({ itemId, disabled }: { itemId: string; disabled?: boolean }) {
  const [pending, start] = useTransition();
  const [msg, setMsg] = useState<string | null>(null);
  return (
    <div>
      <button
        type="button"
        disabled={pending || disabled}
        onClick={() =>
          start(async () => {
            const r = await refreshNowAction(itemId);
            setMsg(r.error ?? "Price checked.");
          })
        }
        className={buttonClass("secondary", "h-9")}
      >
        {pending ? "Checking…" : "Check price now"}
      </button>
      <p aria-live="polite" className="mt-2 max-w-xs text-sm text-ink-muted">
        {msg}
      </p>
    </div>
  );
}

export function TrackingToggle({ itemId, active }: { itemId: string; active: boolean }) {
  const [pending, start] = useTransition();
  return (
    <button
      type="button"
      disabled={pending}
      onClick={() => start(() => setActiveAction(itemId, !active))}
      className={buttonClass("secondary", "h-9")}
    >
      {pending ? "Saving…" : active ? "Pause tracking" : "Resume tracking"}
    </button>
  );
}

export function TargetPriceForm({ itemId, current }: { itemId: string; current: string }) {
  const [state, action, pending] = useActionState<FormState, FormData>(updateTargetPriceAction.bind(null, itemId), {});
  return (
    <form action={action} className="flex flex-wrap items-end gap-2">
      <div>
        <label htmlFor="targetPrice" className="text-sm font-medium">
          Target price <span className="font-normal text-ink-faint">(USD, optional)</span>
        </label>
        <input
          id="targetPrice"
          name="targetPrice"
          defaultValue={current}
          inputMode="decimal"
          placeholder="—"
          className="mt-1.5 block h-9 w-32 rounded-md border border-line-strong bg-surface px-3 text-[15px] focus:border-ink focus:outline-none"
          aria-invalid={state.fieldErrors?.targetPrice ? true : undefined}
        />
      </div>
      <button type="submit" disabled={pending} className={buttonClass("secondary", "h-9")}>
        {pending ? "Saving…" : "Save"}
      </button>
      {state.fieldErrors?.targetPrice && <p className="w-full text-sm text-negative">{state.fieldErrors.targetPrice}</p>}
    </form>
  );
}

export function DeleteItem({ itemId, name }: { itemId: string; name: string }) {
  const [confirming, setConfirming] = useState(false);
  const [pending, start] = useTransition();
  if (!confirming)
    return (
      <button type="button" onClick={() => setConfirming(true)} className="text-sm text-negative hover:underline">
        Delete item
      </button>
    );
  return (
    <div role="alertdialog" aria-labelledby="del-title" className="rounded-md border border-negative/30 bg-negative-bg p-4">
      <p id="del-title" className="text-sm font-medium text-negative">
        Delete “{name}” and its entire price history?
      </p>
      <p className="mt-1 text-sm text-ink-muted">This can’t be undone. To stop checking without losing history, pause tracking instead.</p>
      <div className="mt-3 flex gap-2">
        <button
          type="button"
          disabled={pending}
          onClick={() => start(() => deleteItemAction(itemId))}
          className="h-9 rounded-md bg-negative px-3 text-sm font-medium text-white disabled:opacity-50"
        >
          {pending ? "Deleting…" : "Delete permanently"}
        </button>
        <button type="button" onClick={() => setConfirming(false)} className={buttonClass("secondary", "h-9")}>
          Cancel
        </button>
      </div>
    </div>
  );
}
