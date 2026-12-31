/** Hosted profile: no local Ollama or personal database, optionally server-configured live providers. */
export const HOSTED_DEMO = import.meta.env["VITE_DEALPILOT_HOSTED_DEMO"] === "true";
export const HOSTED_DEMO_MESSAGE =
  "Hosted showcase: sample mode and evaluations are available. Live search requires explicit server configuration. Local Ollama and personal saving require a local checkout.";
