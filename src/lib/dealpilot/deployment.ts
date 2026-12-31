/** Public showcase profile. This build cannot contact Ollama, live search, or the account database. */
export const HOSTED_DEMO = import.meta.env["VITE_DEALPILOT_HOSTED_DEMO"] === "true";
export const HOSTED_DEMO_MESSAGE =
  "Hosted showcase: only simulated fixtures and deterministic evaluation are available. Local AI, live search and saving require a configured local checkout.";
