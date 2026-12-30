import { createFileRoute } from '@tanstack/react-router';

// Run hourly. Each run checks up to 20 posts that are due, so one post is still only checked daily.
export const Route = createFileRoute('/api/cron/refresh-post-stats')({
  server: {
    handlers: {
      POST: async ({ request }) => {
        const { authenticateCronRequest } = await import('@/integrations/supabase/cron-auth');
        const denied = await authenticateCronRequest(request);
        if (denied) return denied;
        const { refreshPosts } = await import('@/lib/post-stats.server');
        return Response.json(await refreshPosts());
      },
    },
  },
});
