import { createFileRoute } from '@tanstack/react-router';
import { Auth } from '@/components/portal/auth';
export const Route=createFileRoute('/')({
 validateSearch:(search:Record<string,unknown>):{tab?:string;invite?:string;as?:string}=>({...(['agency','creator','brand'].includes(String(search['as']))?{as:String(search['as'])}:{}),...(typeof search['tab']==='string'?{tab:search['tab']}:{}),...(typeof search['invite']==='string'?{invite:search['invite']}:{})}),
 head:()=>({meta:[{title:'Influ · Review & pay'},{name:'description',content:'A calm workspace for creator campaigns, content reviews, brand performance, and manual payouts.'},{property:'og:title',content:'Influ'},{property:'og:description',content:'Great content. Clear collaboration. One connected workspace.'},{property:'og:type',content:'website'},{name:'twitter:card',content:'summary_large_image'}]}),component:Index
});
function Index(){const {as,invite}=Route.useSearch();return <Auth area={as} invite={invite}/>}
