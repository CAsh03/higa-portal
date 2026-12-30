# Higa Portal

Creator campaign portal: draft reviews, live posts, automatic post stats, payouts, and separate agency, creator and brand logins.

Built with TanStack Start, React, Tailwind and Supabase.

## Run it locally

```bash
bun install
cp .env.example .env   # then fill in the values
bun run dev
```

Checks: `bun run typecheck`, `bun run test`, `bun run build`. GitHub runs them on every push.

## Database

The schema is in `supabase/migrations`. To apply it to a new Supabase project:

```bash
bunx supabase login
bunx supabase link --project-ref <project-ref>
bunx supabase db push
```

`supabase/seed.sql` is sample data for local use only.

In Supabase, set **Authentication > URL Configuration** to the live site address, and keep email confirmation on. **The first person to sign up becomes the workspace owner**, so sign up yourself before sharing the link.

## Hosting

Any host that Nitro supports works, including Vercel and Netlify. Add the values in `.env.example` to the host's environment variables.

## Post stats

- New live posts are checked when approved, then daily for 30 days, then weekly.
- `.github/workflows/post-stats.yml` triggers the check every hour. It needs two GitHub Actions secrets: `APP_URL` (such as `https://portal.example.com`) and `CRON_SECRET`.
- Each run checks up to 20 due posts, or 480 a day. Raise the limit in `refreshPosts` to track more.
- Compare about 10 real posts with the apps before paying bonuses from these numbers.
