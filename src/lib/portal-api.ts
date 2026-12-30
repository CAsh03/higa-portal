import { supabase } from '@/integrations/supabase/client';
import type { PortalData, Row } from './portal';
// The generated client supplies the runtime connection; these typed DTOs are shared by all portal screens.
const db = supabase as any;
export async function rpc<T>(name: string, args: Record<string, unknown> = {}): Promise<T> { const { data, error } = await db.rpc(name, args); if (error) throw new Error(error.message); return data as T; }
export async function loadAgency(): Promise<PortalData> {
 const names = ['clients','creators','deals','deliverables','payout_queue','payments','team_members','ugc_creators','ugc_posts','deal_allocations','deal_bonus_tiers'];
 const results = await Promise.all(names.map(async name => { const rows: Row[]=[]; for(let offset=0;;) { const {data,error}=await db.from(name).select('*').order(name==='payout_queue'?'deal_id':name==='team_members'?'user_id':'id').range(offset,offset+999); if(error) throw new Error(error.message); rows.push(...data); if(!data.length) break; offset+=data.length; } return rows; }));
 const [clients=[],creators=[],deals=[],videos=[],payouts=[],payments=[],team=[],ugc=[],ugcPosts=[],allocations=[],tiers=[]] = results;
 const reviews=await rpc<Row[]>('review_queue');
 return {clients,creators,deals:deals.map(d=>({...d,allocations:allocations.filter(a=>a['deal_id']===d.id).map(a=>({...a,brand:clients.find(c=>c.id===a['client_id'])?.['name']})),tiers:tiers.filter(t=>t['deal_id']===d.id)})),videos,payouts, payments,team,ugc,ugcPosts,reviews};
}
export async function saveRecord(table:string, value:Record<string,unknown>, id?:string) { const {error}=id?await db.from(table).update(value).eq(table==='team_members'?'user_id':'id',id):await db.from(table).insert(value); if(error)throw new Error(error.message); }
export async function signedUpload(path:string) { const {data,error}=await supabase.storage.from('creator-uploads').createSignedUrl(path,300); if(error)throw error; return data.signedUrl; }
export async function uploadDraft(creatorId:string,file:File) { if(file.size>50*1024*1024)throw new Error('Files must be 50 MB or smaller.'); const path=`${creatorId}/${crypto.randomUUID()}-${file.name.replace(/[^a-zA-Z0-9._-]/g,'_')}`; const {error}=await supabase.storage.from('creator-uploads').upload(path,file); if(error)throw error; return path; }
