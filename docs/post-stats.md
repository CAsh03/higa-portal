# Automatic post stats: installation

New files go in at the paths they already have. Three existing files need small edits.

## 1. `src/components/portal/workspace.tsx`
- Import: `import { PostStats } from './post-stats';`
- In `refresh`, also call `void qc.invalidateQueries({queryKey:['post-stats']});`
- Directly after `<Agency data={data} demo={false} canWrite={canWrite} onRefresh={refresh}/>` add
  `<PostStats data={data} canWrite={canWrite} onRefresh={refresh}/>`

## 2. `src/components/portal/agency.tsx`
- Import: `import { refreshPostStats } from '@/lib/post-stats.functions';`
- In `action`, right after the `await rpc(...)` call add
  `if(kind==='approve'&&row['kind']==='live')void refreshPostStats({data:{deliverableId:row['deliverable_id']}}).catch(()=>{}).finally(onRefresh);`

If this first check fails, the hourly job picks the post up.

## 3. `drizzle/migrations/meta/_journal.json`
Register `0006_post_stats` the way the project's migration tooling expects.

## 4. Lovable Cloud
- Apply `drizzle/migrations/0006_post_stats.sql`.
- Add the secret `SCRAPECREATORS_API_KEY`.
- Schedule an hourly `POST /api/cron/refresh-post-stats` with `Authorization: Bearer <LOVABLE_CRON_SECRET>`.

Each run checks up to 20 due posts (480 a day). Raise the limit in `refreshPosts` if you track more.

## Before relying on it for bonuses
Check about 10 real links, including short links and a post with hidden likes, against the apps.
