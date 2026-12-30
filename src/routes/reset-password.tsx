import { createFileRoute } from '@tanstack/react-router';
import { Auth } from '@/components/portal/auth';
export const Route=createFileRoute('/reset-password')({validateSearch:(s:Record<string,unknown>):{as?:string}=>typeof s['as']==='string'?{as:s['as']}:{},head:()=>({meta:[{title:'Set a new password · Influ'},{name:'description',content:'Securely reset your Influ password.'},{property:'og:title',content:'Password recovery · Influ'},{property:'og:description',content:'Secure password recovery.'},{property:'og:type',content:'website'},{name:'twitter:card',content:'summary'}]}),component:Page});
function Page(){const {as}=Route.useSearch();return <Auth area={as} recovery/>}
