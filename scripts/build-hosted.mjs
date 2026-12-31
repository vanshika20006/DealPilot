import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";

// Clear any local integration environment even if the owner's .env.local exists.
const result = spawnSync(
  process.execPath,
  [fileURLToPath(new URL("../node_modules/vite/bin/vite.js", import.meta.url)), "build"],
  {
    stdio: "inherit",
    env: {
      ...process.env,
      ...(process.argv.includes("--vercel") ? { NITRO_PRESET: "vercel" } : {}),
      VITE_DEALPILOT_HOSTED_DEMO: "true",
      VITE_SUPABASE_URL: "",
      VITE_SUPABASE_PUBLISHABLE_KEY: "",
      SERPAPI_API_KEY: "",
      GROQ_API_KEY: "",
    },
  },
);
process.exit(result.status ?? 1);
