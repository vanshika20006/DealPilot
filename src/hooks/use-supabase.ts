import { queryOptions, useQueryClient } from "@tanstack/react-query";
import type { Session } from "@supabase/supabase-js";
import { useCallback, useEffect, useState } from "react";
import { getSupabase, isSupabaseConfigured } from "@/lib/supabase";
import { fetchCatalog, fixtureCatalog, type Catalog } from "@/lib/dealpilot/catalog";
import { describeError } from "@/lib/dealpilot/persistence";

/** undefined while the stored session is being read. */
export function useSession(): Session | null | undefined {
  const [session, setSession] = useState<Session | null>();
  useEffect(() => {
    if (!isSupabaseConfigured) {
      setSession(null);
      return;
    }
    const { data } = getSupabase().auth.onAuthStateChange((_event, next) => setSession(next));
    return () => data.subscription.unsubscribe();
  }, []);
  return session;
}

/** Browser only. Falls back to the bundled fixtures, and says so through `source`. */
export const catalogQuery = queryOptions({
  queryKey: ["catalog"],
  queryFn: async (): Promise<Catalog> => {
    if (!isSupabaseConfigured) return fixtureCatalog;
    try {
      return await fetchCatalog(getSupabase());
    } catch {
      return fixtureCatalog;
    }
  },
  // A fallback is retried soon, so a brief outage or a newly created schema is picked up.
  staleTime: (query) => (query.state.data?.source === "supabase" ? 5 * 60_000 : 30_000),
  retry: false,
});

export type SaveState =
  { status: "idle" | "saving" | "saved" | "signed-out" } | { status: "error"; message: string };

export function useSave() {
  const queryClient = useQueryClient();
  const [state, setState] = useState<SaveState>({ status: "idle" });
  const save = useCallback(
    async (task: () => Promise<unknown>) => {
      if (!isSupabaseConfigured) {
        setState({ status: "error", message: "Saving is disabled in this demo workspace." });
        return;
      }
      setState({ status: "saving" });
      try {
        const { data } = await getSupabase().auth.getSession();
        if (!data.session) {
          setState({ status: "signed-out" });
          return;
        }
        await task();
        setState({ status: "saved" });
        await queryClient.invalidateQueries({ queryKey: ["saved"] });
      } catch (e) {
        setState({ status: "error", message: describeError(e) });
      }
    },
    [queryClient],
  );
  return { state, save };
}
