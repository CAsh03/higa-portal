import { createFileRoute } from '@tanstack/react-router';
import { Auth } from '@/components/portal/auth';
export const Route=createFileRoute('/auth')({validateSearch:(s:Record<string,unknown>):{as?:string;invite?:string}=>({...(['agency','creator','brand'].includes(String(s['as']))?{as:String(s['as'])}:{}),...(typeof s['invite']==='string'?{invite:s['invite']}:{})}),head:()=>({meta:[{title:'Sign in · Influ'},{name:'description',content:'Sign in to your Influ agency, creator or brand space.'},{property:'og:title',content:'Sign in · Influ'},{property:'og:description',content:'Your work, connected.'},{property:'og:type',content:'website'},{name:'twitter:card',content:'summary'}]}),component:Page});
function Page(){const {as,invite}=Route.useSearch();return <Auth area={as} invite={invite}/>}
