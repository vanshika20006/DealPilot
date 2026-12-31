-- FOR OWNER APPROVAL. Additive only: creates 7 new tables and touches nothing that already exists.
-- If any of these names is already taken, the whole transaction rolls back unchanged.
-- Run in a transaction. Amounts are whole INR in v1, never floating point.
begin;
create table public.products (
 id text primary key, name text not null, brand text not null,
 category text not null check (category in ('phone','laptop','headphones')),
 variant text not null, features jsonb not null default '[]'::jsonb,
 description text not null default '', color text not null default 'sage',
 simulated boolean not null default true,
 created_at timestamptz not null default now(), updated_at timestamptz not null default now(),
 unique (brand,name,variant)
);
create table public.stores (
 id text primary key, name text not null unique, simulated boolean not null default true,
 created_at timestamptz not null default now(), updated_at timestamptz not null default now()
);
create table public.offers (
 id text primary key, product_id text not null references public.products(id) on delete cascade,
 store_id text not null references public.stores(id), variant text not null,
 price integer check(price>=0), shipping integer check(shipping>=0), in_stock boolean not null,
 coupon integer not null default 0 check(coupon>=0), coupon_min integer not null default 0 check(coupon_min>=0),
 coupon_expiry timestamptz not null, card_discount integer not null default 0 check(card_discount>=0),
 card text not null default '', cashback integer not null default 0 check(cashback>=0),
 source text not null, observed_at timestamptz not null, simulated boolean not null default true,
 created_at timestamptz not null default now(), updated_at timestamptz not null default now(),
 unique(product_id,store_id,variant)
);
create table public.agent_runs (
 id uuid primary key default gen_random_uuid(), user_id uuid not null default auth.uid(),
 query text not null check(length(query) between 1 and 1000),
 label text check(length(label) between 1 and 80), clarification text, constraints jsonb not null,
 mode text not null default 'rule-based-demo' check(mode='rule-based-demo'), results jsonb not null default '[]', rejected jsonb not null default '[]',
 elapsed_ms double precision check(elapsed_ms>=0), created_at timestamptz not null default now(), updated_at timestamptz not null default now(),
 unique(id,user_id)
);
create table public.tool_execution_logs (
 id uuid primary key default gen_random_uuid(), run_id uuid not null, user_id uuid not null default auth.uid(), step integer not null check(step>=0),
 tool text not null, detail jsonb not null, elapsed_ms double precision not null check(elapsed_ms>=0),
 created_at timestamptz not null default now(), updated_at timestamptz not null default now(),
 foreign key(run_id,user_id) references public.agent_runs(id,user_id) on delete cascade,
 unique(run_id,step)
);
create table public.evaluation_cases (
 id text primary key, name text not null, category text not null, fixture jsonb not null, expected_output text not null,
 fixture_version text not null default 'v1', created_at timestamptz not null default now(), updated_at timestamptz not null default now()
);
create table public.evaluation_results (
 id uuid primary key default gen_random_uuid(), user_id uuid not null default auth.uid(),
 case_id text not null references public.evaluation_cases(id), suite_id uuid not null,
 strategy text not null check(strategy in ('baseline','improved')), actual_output text not null,
 expected_output text not null, passed boolean not null, elapsed_ms double precision not null check(elapsed_ms>=0),
 tool_calls integer not null check(tool_calls>=0), invalid_count integer not null check(invalid_count>=0), trace jsonb not null,
 created_at timestamptz not null default now(), updated_at timestamptz not null default now(),
 unique(user_id,suite_id,case_id,strategy)
);
create index products_category_brand_idx on public.products(category,brand);
create index offers_product_idx on public.offers(product_id);
create index offers_store_idx on public.offers(store_id);
create index offers_stock_price_idx on public.offers(in_stock,price);
create index agent_runs_user_created_idx on public.agent_runs(user_id,created_at desc);
create index tool_logs_run_user_idx on public.tool_execution_logs(run_id,user_id);
create index tool_logs_user_idx on public.tool_execution_logs(user_id);
create index evaluation_results_case_idx on public.evaluation_results(case_id);
create index evaluation_results_user_suite_idx on public.evaluation_results(user_id,suite_id);
-- Drop any project-wide default privileges on these new tables before granting the minimum.
revoke all on public.products, public.stores, public.offers, public.agent_runs, public.tool_execution_logs, public.evaluation_cases, public.evaluation_results from anon, authenticated;
-- Public read-only fixtures; no anonymous writes, no client catalog writes.
grant select on public.products, public.stores, public.offers, public.evaluation_cases to anon, authenticated;
grant select,insert,update,delete on public.agent_runs, public.tool_execution_logs, public.evaluation_results to authenticated;
grant all on public.products, public.stores, public.offers, public.agent_runs, public.tool_execution_logs, public.evaluation_cases, public.evaluation_results to service_role;
alter table public.products enable row level security;
alter table public.stores enable row level security;
alter table public.offers enable row level security;
alter table public.agent_runs enable row level security;
alter table public.tool_execution_logs enable row level security;
alter table public.evaluation_cases enable row level security;
alter table public.evaluation_results enable row level security;
create policy "Read simulated products" on public.products for select to anon,authenticated using(simulated);
create policy "Read simulated stores" on public.stores for select to anon,authenticated using(simulated);
create policy "Read simulated offers" on public.offers for select to anon,authenticated using(simulated);
create policy "Read reproducible cases" on public.evaluation_cases for select to anon,authenticated using(true);
create policy "Own runs only" on public.agent_runs for all to authenticated using((select auth.uid())=user_id) with check((select auth.uid())=user_id);
create policy "Own tool logs only" on public.tool_execution_logs for all to authenticated using((select auth.uid())=user_id) with check((select auth.uid())=user_id);
create policy "Own evaluation results only" on public.evaluation_results for all to authenticated using((select auth.uid())=user_id) with check((select auth.uid())=user_id);
create function public.dealpilot_set_updated_at() returns trigger language plpgsql set search_path=public as $$ begin new.updated_at=now(); return new; end; $$;
revoke all on function public.dealpilot_set_updated_at() from public, anon, authenticated;
create trigger products_updated before update on public.products for each row execute function public.dealpilot_set_updated_at();
create trigger stores_updated before update on public.stores for each row execute function public.dealpilot_set_updated_at();
create trigger offers_updated before update on public.offers for each row execute function public.dealpilot_set_updated_at();
create trigger runs_updated before update on public.agent_runs for each row execute function public.dealpilot_set_updated_at();
create trigger logs_updated before update on public.tool_execution_logs for each row execute function public.dealpilot_set_updated_at();
create trigger cases_updated before update on public.evaluation_cases for each row execute function public.dealpilot_set_updated_at();
create trigger results_updated before update on public.evaluation_results for each row execute function public.dealpilot_set_updated_at();
notify pgrst, 'reload schema';
commit;
