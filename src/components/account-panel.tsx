import { useQueryClient } from "@tanstack/react-query";
import { LogOut, UserRound } from "lucide-react";
import { useState } from "react";
import type { Session } from "@supabase/supabase-js";
import { getSupabase, isSupabaseConfigured } from "@/lib/supabase";
import { describeError } from "@/lib/dealpilot/persistence";

export function AccountPanel({ session }: { session: Session | null }) {
  const queryClient = useQueryClient();
  const [mode, setMode] = useState<"in" | "up">("in");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ error: boolean; text: string } | null>(null);
  const submit = async () => {
    setBusy(true);
    setMessage(null);
    try {
      const auth = getSupabase().auth;
      if (mode === "in") {
        const { error } = await auth.signInWithPassword({ email, password });
        if (error) throw error;
      } else {
        const { data, error } = await auth.signUp({
          email,
          password,
          options: { emailRedirectTo: `${window.location.origin}/history` },
        });
        if (error) throw error;
        if (!data.session) {
          setMode("in");
          setMessage({
            error: false,
            text: "Check your email and confirm the address, then sign in here.",
          });
        }
      }
      setPassword("");
    } catch (e) {
      setMessage({ error: true, text: describeError(e) });
    } finally {
      setBusy(false);
    }
  };
  const signOut = async () => {
    setBusy(true);
    setMessage(null);
    await queryClient.cancelQueries({ queryKey: ["saved"] });
    queryClient.removeQueries({ queryKey: ["saved"] });
    const { error } = await getSupabase().auth.signOut({ scope: "local" });
    if (error) setMessage({ error: true, text: describeError(error) });
    setBusy(false);
  };
  if (!isSupabaseConfigured)
    return (
      <section className="settings-card account-card">
        <UserRound size={22} />
        <div>
          <strong>Personal saving is disabled</strong>
          <p>
            Explore the demo freely without an account. Configure your own Supabase project locally
            to save work.
          </p>
        </div>
      </section>
    );
  if (session)
    return (
      <section className="settings-card account-card">
        <UserRound size={22} />
        <div>
          <strong>{session.user.email}</strong>
          <p>New searches and evaluation runs are saved to your account.</p>
        </div>
        <button className="secondary-button" disabled={busy} onClick={() => void signOut()}>
          <LogOut size={14} />
          Sign out
        </button>
        {message && <p role="alert">{message.text}</p>}
      </section>
    );
  return (
    <section className="settings-card account-form">
      <UserRound size={22} />
      <h2>{mode === "in" ? "Sign in to save your work" : "Create your account"}</h2>
      <p>Only you can see your saved searches and evaluation runs.</p>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          void submit();
        }}
      >
        <label>
          Email
          <input
            type="email"
            autoComplete="email"
            required
            value={email}
            onChange={(e) => setEmail(e.target.value)}
          />
        </label>
        <label>
          Password
          <input
            type="password"
            autoComplete={mode === "in" ? "current-password" : "new-password"}
            required
            minLength={mode === "up" ? 8 : undefined}
            value={password}
            onChange={(e) => setPassword(e.target.value)}
          />
        </label>
        <button className="primary-button" disabled={busy}>
          {busy ? "Please wait…" : mode === "in" ? "Sign in" : "Create account"}
        </button>
      </form>
      {message && <p role={message.error ? "alert" : "status"}>{message.text}</p>}
      <button
        className="text-button"
        onClick={() => {
          setMode(mode === "in" ? "up" : "in");
          setMessage(null);
        }}
      >
        {mode === "in" ? "New here? Create an account" : "Already have an account? Sign in"}
      </button>
    </section>
  );
}
