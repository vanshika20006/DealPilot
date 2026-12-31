import { createFileRoute, Link } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { FlaskConical, Pencil, RotateCcw, Search, Trash2 } from "lucide-react";
import { useState, type ReactNode } from "react";
import { AccountPanel } from "@/components/account-panel";
import { Shell, PageTitle, money } from "@/components/dealpilot";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "@/components/ui/alert-dialog";
import { useSession } from "@/hooks/use-supabase";
import { metrics } from "@/lib/dealpilot/evaluations";
import { pageHead } from "@/lib/dealpilot/meta";
import {
  deleteRun,
  deleteSuite,
  describeError,
  listRuns,
  listSuites,
  renameRun,
  type SavedRun,
} from "@/lib/dealpilot/persistence";
import { getSupabase } from "@/lib/supabase";

export const Route = createFileRoute("/history")({
  head: () => pageHead("Saved Activity", "Your saved DealPilot searches and evaluation runs."),
  component: History,
});
const when = (iso: string) =>
  new Date(iso).toLocaleString("en-IN", { dateStyle: "medium", timeStyle: "short" });

function History() {
  const session = useSession();
  return (
    <Shell>
      <PageTitle
        eyebrow="YOUR EVIDENCE, KEPT"
        title="Pick up where you left off."
        description="Saved searches keep their results and tool activity. Evaluation runs keep every measured outcome."
      />
      {session === undefined ? (
        <div className="empty-state" role="status">
          Checking your account…
        </div>
      ) : (
        <>
          <AccountPanel session={session} />
          {session && <Saved userId={session.user.id} />}
        </>
      )}
    </Shell>
  );
}

function Saved({ userId }: { userId: string }) {
  const queryClient = useQueryClient();
  const runs = useQuery({
    queryKey: ["saved", userId, "runs"],
    queryFn: () => listRuns(getSupabase()),
    retry: false,
  });
  const suites = useQuery({
    queryKey: ["saved", userId, "suites"],
    queryFn: () => listSuites(getSupabase()),
    retry: false,
  });
  const change = useMutation({
    mutationFn: (task: () => Promise<void>) => task(),
    onSettled: () => queryClient.invalidateQueries({ queryKey: ["saved", userId] }),
  });
  return (
    <>
      {change.error && (
        <div className="notice" role="alert">
          {describeError(change.error)}
        </div>
      )}
      <section className="table-panel saved-panel" aria-labelledby="saved-searches">
        <div className="panel-title">
          <div>
            <h2 id="saved-searches">Saved searches</h2>
            <p>The 30 most recent, exactly as they were measured.</p>
          </div>
        </div>
        <ListState
          query={runs}
          icon={<Search size={26} />}
          empty="No saved searches yet. Run one and it appears here."
        />
        {runs.data?.map((r) => (
          <RunRow
            key={r.id}
            run={r}
            busy={change.isPending}
            onRename={(label) => change.mutate(() => renameRun(getSupabase(), r.id, label))}
            onDelete={() => change.mutate(() => deleteRun(getSupabase(), r.id))}
          />
        ))}
      </section>
      <section className="table-panel saved-panel" aria-labelledby="saved-evaluations">
        <div className="panel-title">
          <div>
            <h2 id="saved-evaluations">Saved evaluation runs</h2>
            <p>Accuracy is recalculated from the saved case results.</p>
          </div>
        </div>
        <ListState
          query={suites}
          icon={<FlaskConical size={26} />}
          empty="No saved evaluation runs yet. Run the suite in the Evaluation Lab."
        />
        {suites.data?.map((s) => {
          const improved = metrics(s.results, "improved");
          const baseline = metrics(s.results, "baseline");
          return (
            <article className="saved-row" key={s.id}>
              <div>
                <strong>
                  {improved.count} {improved.count === 1 ? "case" : "cases"}
                </strong>
                <small>{when(s.createdAt)}</small>
              </div>
              <p>
                Improved {improved.passed}/{improved.count} · Baseline {baseline.passed}/
                {baseline.count} · {(improved.elapsed + baseline.elapsed).toFixed(1)} ms
              </p>
              <DeleteButton
                name="evaluation run"
                busy={change.isPending}
                onDelete={() => change.mutate(() => deleteSuite(getSupabase(), s.id))}
              />
            </article>
          );
        })}
      </section>
    </>
  );
}

function ListState({
  query,
  icon,
  empty,
}: {
  query: { isPending: boolean; error: unknown; data?: unknown[] | undefined };
  icon: ReactNode;
  empty: string;
}) {
  if (query.isPending) return <p className="saved-message">Loading…</p>;
  if (query.error)
    return (
      <p className="saved-message" role="alert">
        {describeError(query.error)}
      </p>
    );
  if (query.data?.length) return null;
  return (
    <div className="saved-message">
      {icon}
      <p>{empty}</p>
    </div>
  );
}

function RunRow({
  run,
  busy,
  onRename,
  onDelete,
}: {
  run: SavedRun;
  busy: boolean;
  onRename: (label: string) => void;
  onDelete: () => void;
}) {
  const [editing, setEditing] = useState(false);
  const [label, setLabel] = useState(run.label ?? "");
  const best = run.results[0];
  const title = run.label ?? run.query;
  return (
    <article className="saved-row">
      <div>
        {editing ? (
          <form
            onSubmit={(e) => {
              e.preventDefault();
              onRename(label);
              setEditing(false);
            }}
          >
            <input
              aria-label="Search name"
              autoFocus
              maxLength={80}
              value={label}
              onChange={(e) => setLabel(e.target.value)}
            />
            <button className="secondary-button" disabled={busy}>
              Save name
            </button>
          </form>
        ) : (
          <strong>{title}</strong>
        )}
        {run.label && <small>{run.query}</small>}
        <small>{when(run.created_at)}</small>
      </div>
      <p>
        {best
          ? `${best.product.name} at ${best.offer.store}: ${money(best.price.payable)} today, ${money(best.price.effective)} effective`
          : (run.clarification ?? "No verified matches")}
      </p>
      <div className="case-actions">
        <Link
          className="icon-button"
          to="/"
          search={{ q: run.query, payment: run.constraints.payment }}
          aria-label={`Run ${title} again`}
        >
          <RotateCcw size={14} />
        </Link>
        <button
          className="icon-button"
          aria-label={`Rename ${title}`}
          onClick={() => {
            setLabel(run.label ?? "");
            setEditing(!editing);
          }}
        >
          <Pencil size={14} />
        </button>
        <DeleteButton name={title} busy={busy} onDelete={onDelete} />
      </div>
      <details className="recommendation-evidence">
        <summary>Tool activity ({run.tool_execution_logs.length} steps)</summary>
        {run.tool_execution_logs.map((t) => (
          <p key={t.step}>
            <code>{t.tool}</code> {t.detail} ({t.elapsed_ms.toFixed(2)} ms)
          </p>
        ))}
      </details>
    </article>
  );
}

function DeleteButton({
  name,
  busy,
  onDelete,
}: {
  name: string;
  busy: boolean;
  onDelete: () => void;
}) {
  return (
    <AlertDialog>
      <AlertDialogTrigger asChild>
        <button className="icon-button" aria-label={`Delete ${name}`} disabled={busy}>
          <Trash2 size={14} />
        </button>
      </AlertDialogTrigger>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>Delete this saved item?</AlertDialogTitle>
          <AlertDialogDescription>
            “{name}” and its recorded results will be removed permanently.
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel>Keep it</AlertDialogCancel>
          <AlertDialogAction onClick={onDelete}>Delete</AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
