-- Each project keeps its accounts in one currency (Settings → Currency). Existing projects are in rupees.
-- Run once in the Supabase SQL editor before deploying the code that reads it; safe to run again.
alter table public.projects add column if not exists currency text not null default 'INR';
