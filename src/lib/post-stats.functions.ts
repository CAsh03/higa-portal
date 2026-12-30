import { createServerFn } from '@tanstack/react-start';
import { z } from 'zod';
import { requireSupabaseAuth } from '@/integrations/supabase/auth-middleware';

export const refreshPostStats = createServerFn({ method: 'POST' })
  .middleware([requireSupabaseAuth])
  .inputValidator(z.object({ deliverableId: z.uuid() }))
  .handler(async ({ data, context }) => {
    const { data: allowed, error } = await (context.supabase as any).rpc('is_team', { write_access: true });
    if (error || allowed !== true) throw new Error('Write access required');
    const { refreshPosts } = await import('./post-stats.server');
    return refreshPosts(data.deliverableId);
  });
