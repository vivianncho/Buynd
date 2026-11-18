import type { Metadata } from "next";
import { AddItemForms } from "@/components/add-item-forms";
import { requireUser } from "@/lib/auth/session";
import { demoModeEnabled } from "@/server/providers/registry";

export const metadata: Metadata = { title: "Add to Buy List" };

export default async function AddPage() {
  await requireUser();
  return (
    <>
      <h1 className="text-2xl font-semibold tracking-tight">What are you thinking about buying?</h1>
      <p className="mb-8 mt-1 text-[15px] text-ink-muted">
        {demoModeEnabled()
          ? "In demo mode, prices come from generated demonstration data and are labelled DEMO DATA."
          : "We’ll check the current price right away and keep checking on a schedule."}
      </p>
      <AddItemForms />
    </>
  );
}
