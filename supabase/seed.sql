-- Local seed, run by `supabase db reset` after the migrations.
-- Intentionally empty: brands need an owner auth user, so they are created by
-- `pnpm db:owner <email>` (scripts/db-owner.ts), which also promotes that user to super_admin
-- and adds the two seed brands (Calmisu, Freelancer Instagram) with every module off.
select 1;
