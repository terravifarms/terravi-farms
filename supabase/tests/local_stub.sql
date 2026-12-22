-- Stand-ins for what a Supabase project already has, so the migrations and tests
-- can run on plain PostgreSQL (your laptop or GitHub Actions). Never run this on Supabase.
do $$ begin create role anon nologin; exception when duplicate_object then null; end $$;
do $$ begin create role authenticated nologin; exception when duplicate_object then null; end $$;
do $$ begin create role service_role nologin bypassrls; exception when duplicate_object then null; end $$;
create schema if not exists auth;
create schema if not exists extensions;
grant usage on schema auth, public to anon, authenticated, service_role;
create publication supabase_realtime;
create table auth.users (id uuid primary key default gen_random_uuid(), email text, raw_user_meta_data jsonb default '{}');
create function auth.uid() returns uuid language sql stable as
  $$ select (nullif(current_setting('request.jwt.claims', true), '')::json->>'sub')::uuid $$;
create function auth.jwt() returns jsonb language sql stable as
  $$ select coalesce(nullif(current_setting('request.jwt.claims', true), ''), '{}')::jsonb $$;
-- Supabase keeps each person's authenticator app here. 'verified' means set up and working.
create table auth.mfa_factors (id uuid primary key, user_id uuid not null, friendly_name text, factor_type text not null,
  status text not null, created_at timestamptz not null, updated_at timestamptz not null);
