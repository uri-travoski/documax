"use client";

import { WarningCircle } from "@phosphor-icons/react";
import { EmptyState } from "@/components/states";

// honest states: show the actual message, offer a retry
export default function AppError({ error, reset }: { error: Error; reset: () => void }) {
  return (
    <EmptyState icon={<WarningCircle size={26} />} title="Something failed">
      <span className="block">{error.message || "Unknown error."}</span>
      <button className="btn btn--secondary mt-3" onClick={reset}>
        Try again
      </button>
    </EmptyState>
  );
}
