import { Link } from "@tanstack/react-router";
import { Check, CloudOff, Database, LoaderCircle } from "lucide-react";
import type { SaveState } from "@/hooks/use-supabase";
import type { Catalog } from "@/lib/dealpilot/catalog";

export function SaveStatus({ state }: { state: SaveState }) {
  if (state.status === "idle") return null;
  return (
    <div className="save-status" role="status" data-status={state.status}>
      {state.status === "saving" && (
        <>
          <LoaderCircle size={14} /> Saving…
        </>
      )}
      {state.status === "saved" && (
        <>
          <Check size={14} /> Saved to your Supabase project. <Link to="/history">View saved</Link>
        </>
      )}
      {state.status === "signed-out" && (
        <>
          <CloudOff size={14} /> Not saved. <Link to="/history">Sign in to keep your results</Link>
        </>
      )}
      {state.status === "error" && (
        <>
          <CloudOff size={14} /> Not saved: {state.message}
        </>
      )}
    </div>
  );
}
export function CatalogSource({ source }: { source: Catalog["source"] | undefined }) {
  if (!source) return null;
  return (
    <span className="neutral-badge">
      <Database size={11} />
      {source === "supabase" ? "CATALOGUE: SUPABASE" : "CATALOGUE: BUILT-IN DEMO DATA"}
    </span>
  );
}
