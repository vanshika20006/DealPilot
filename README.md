# DealPilot

**A transparent AI shopping assistant that compares offers, explains tool decisions, and evaluates its recommendations against known cases.**

[**Try the live DealPilot showcase →**](https://deal-pilot-ten.vercel.app/) · [Evaluation results](docs/evaluation-results.json) · [Architecture notes](docs/PHASE2.md)

> **Public demo:** Explore simulated products, offer comparisons, animated decision traces, and the evaluation lab. Local Qwen3 and optional real shopping-search integration run only in a separately configured local checkout. The hosted showcase does not call those services or store personal data.

## Features

- **Natural-language shopping queries:** Interpret product category, price budget, brand, and desired features.
- **Transparent offer comparisons:** Show shipping, coupon/card eligibility, payable-today price, and effective cost separately. Validate variants and stock before ranking the sample offers.
- **Optional local AI:** Use the open-weight Qwen3:4b model through Ollama as a bounded read-only tool-calling assistant. Deterministic validation and price calculations remain authoritative.
- **Optional live India search:** Retrieve unverified INR shopping listings through a server-side SerpApi adapter, with uncertainty and anomaly labels.
- **Evaluation lab:** Compare a simple baseline and improved deterministic strategy, rerun individual cases, inspect measured tool traces, and export results as JSON/CSV.
- **Designed for clarity:** Responsive editorial interface, accessible motion controls, interactive Ask / Research / Compare chapters, and layered price-breakdown reveals.

## Local vs hosted experience

| Capability              | Hosted portfolio demo         | Configured local checkout                           |
| ----------------------- | ----------------------------- | --------------------------------------------------- |
| Demo Catalog            | ✅ Sample products and offers | ✅ Samples or optional Supabase catalog             |
| Compare Offers          | ✅ Simulated comparisons      | ✅ Simulated comparisons                            |
| Evaluation Lab          | ✅ Curated fixture evaluation | ✅ Curated fixture evaluation                       |
| Local AI Agent          | Disabled                      | Optional Qwen3:4b using Ollama                      |
| Live Search (IN)        | Disabled                      | Optional SerpApi search                             |
| Live AI Agent           | Disabled                      | Optional Qwen3 + SerpApi, one live call per request |
| Personal saved activity | Disabled                      | Optional owner-controlled Supabase with RLS         |

The bundled catalog contains 16 simulated products, four fictional stores and 64 offers. Live search results, when enabled locally, are external snippets, not confirmed stock, discounts or checkout prices.

## Architecture

```mermaid
flowchart TD
    UI["React / TanStack Start UI"] --> Mode{"Execution mode"}
    Mode -->|"Demo Catalog"| Rules["Deterministic shopping engine"]
    Mode -->|"Local AI (optional)"| Gateway["Server-only integration gateway"]
    Mode -->|"Live search (optional)"| Gateway
    Gateway -->|"Loopback only"| Qwen["Ollama / Qwen3:4b"]
    Qwen -->|"Allowlisted read-only tools"| Rules
    Qwen -->|"At most one live call"| Live["SerpApi adapter"]
    Gateway --> Live
    Rules --> Validate["Zod validation + eligibility"]
    Validate --> Price["Payable-now / effective-cost ranking"]
    Price --> Result["Results, explanations and tool trace"]
    Live --> Unverified["Unverified listing labels"]
    Unverified --> Result
    Result --> Eval["Evaluation / export"]
    Result -.->|"Optional signed-in local persistence"| DB["Supabase with RLS"]
```

The model can propose an allowlisted tool call, not prescribe prices or make purchases. Deterministic rules validate inputs, calculate pricing, filter eligible offers and rank results. The architecture preserves an explicit distinction between model-assisted execution, deterministic fallback and outside-source uncertainty.

### Tech stack

| Layer                  | Technology                                                           |
| ---------------------- | -------------------------------------------------------------------- |
| UI                     | React 19, TypeScript, Tailwind CSS, TanStack Router, shadcn/Radix UI |
| Full-stack runtime     | TanStack Start, Vite, Nitro                                          |
| Local model            | Qwen3:4b and Ollama (loopback only)                                  |
| Optional services      | SerpApi and Supabase                                                 |
| Validation and testing | Zod, Vitest, Testing Library, ESLint                                 |
| Hosted showcase        | Vercel Hobby, credential-free demo profile                           |

### Project structure

```text
src/
  components/       UI, motion showcase, trace and comparison cards
  routes/           Shopping, Compare, Evaluation, Settings, History
  lib/dealpilot/    Deterministic engine, local agent, live provider, evaluation
  lib/supabase.ts   Optional configured persistence client
  test/             Engine, model adapter, safety and evaluation tests
docs/
  sql/              Reviewed schema and simulated seed data
  PHASE2.md         Local integration evidence and limitations
scripts/
  build-hosted.mjs  Secret-free public showcase build
```

## Run locally

**Prerequisites:** Bun, Node.js 22+, Git.

```sh
git clone https://github.com/vanshika20006/DealPilot.git
cd DealPilot
bun install --frozen-lockfile
bun run dev --host 127.0.0.1 --port 4174
```

Open [http://127.0.0.1:4174/](http://127.0.0.1:4174/). Demo Catalog runs without model, database, or API configuration.

### Optional local integrations

1. Copy `.env.example` to `.env.local` **only if it does not exist** and fill only the options you need. Never commit or overwrite an existing secret environment file.
2. Install [Ollama](https://ollama.com/download), run `ollama pull qwen3:4b`, then check `ollama list`. Start Ollama on its default loopback endpoint. Cold model loading may take time; the agent reports when it uses fallback.
3. For live India shopping results, configure your own permitted [SerpApi](https://serpapi.com/) key as server-only `SERPAPI_API_KEY`. Searches consume the provider quota.
4. For optional Supabase persistence, create your own dedicated Supabase project, use its public URL and publishable key, and review [schema](docs/sql/001_schema.sql) and [seed data](docs/sql/002_seed.sql). Owner-specific rows are protected by row-level security. Never use an elevated database key in the browser.

```sh
bun --env-file=.env.local run dev --host 127.0.0.1 --port 4174
```

## Evaluation and verification

| Check                             | Verified result                                                   |
| --------------------------------- | ----------------------------------------------------------------- |
| Automated test suite              | 82/82 tests passed                                                |
| TypeScript                        | Passed                                                            |
| ESLint                            | Zero errors (existing fast-refresh warnings)                      |
| Production build                  | Passed                                                            |
| Local Qwen3 + SerpApi integration | One verified local run retrieved six **unverified** live listings |
| Hosted showcase                   | Published on Vercel; demo tool trace and search smoke-tested      |

The curated v1 evaluation uses 14 explicit cases:

| Strategy                                         | Passed cases | Invalid recommendations |
| ------------------------------------------------ | -----------: | ----------------------: |
| Baseline (listed price only)                     |   7/14 (50%) |                       4 |
| Improved (constraint and eligibility validation) | 14/14 (100%) |                       0 |

These are results on the **defined sample fixtures**, not measurements of general shopping reliability or real-world model accuracy. See [captured evaluation results](docs/evaluation-results.json).

```sh
bun run test
bunx tsc --noEmit
bun run lint
bun run build
```

## Deploy the public showcase

The deployed site uses the public showcase profile, with no live provider or database credentials:

```sh
bun run build:vercel
```

Import the GitHub repo into a compatible Vercel Hobby workspace (TanStack Start preset, Node.js 22.x). `vercel.json` sets the install/build commands. Leave integration environment variables unset. The hosted build explicitly disables local Ollama access, live search and account persistence. Its production build runs without the local checkout's secrets.

A separate generic hosted build (`bun run build:hosted`) targets the default Nitro Cloudflare Worker output; see the [Nitro Cloudflare guide](https://nitro.build/deploy/providers/cloudflare) if deploying to that platform.

## Limitations and safety

- This is a portfolio prototype, not a production retail recommendation service.
- Simulated products and offers are illustrative; external shopping listings remain unverified.
- No checkout automation, scraping, public model server, or hidden paid LLM services.
- Local Qwen3 is intentionally not exposed to the web. The hosted version demonstrates the deterministic workflow.
- Personal persistence is optional; review row-level security and rotate any previously exposed credentials before storing personal information.
- Evaluation results apply only to defined fixtures and should not be generalized.

[Demo walkthrough](docs/walkthrough.md) · [Live showcase](https://deal-pilot-ten.vercel.app/)
