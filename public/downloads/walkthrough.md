# DealPilot walkthrough

1. In the Shopping Assistant, choose **Demo Catalog** and search “Find a phone under ₹35,000 with a good camera and battery.” The demo uses simulated products/offers and deterministic rules.
2. Follow the six measured tools. The agent validates exact variants, stock, completeness, duplicate offers, shipping, coupons/card eligibility, then ranks by effective cost. The payable-today amount is kept separate from eventual cashback.
3. Try brand/budget filters; use Compare Offers to inspect exact-variant purchasing scenarios and payment conditions.
4. Explore the animated Ask → Research → Compare chapters, selectable sample cards, layered price breakdown and motion pause.
5. Use Evaluation Lab to rerun the 14 curated cases and export JSON/CSV. Fixture baseline 7/14; improved 14/14. This is not an estimate of general model accuracy.
6. In a local configured checkout, Settings can check Ollama and optional live provider status. Choose Local AI Agent for Qwen3:4b catalog tool calls; Live Search (IN) for optional shopping API snippets; or Live AI Agent for a bounded local model → live search tool call. SerpApi listings are unverified and use quota.
7. Local Supabase persistence requires your own RLS-configured project and an account. Public showcase disables personal saving and external services.

No mode performs purchases. The public hosted showcase only runs sample-data search, comparison and evaluation.
