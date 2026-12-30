import type { ReactNode } from 'react';
import { ArrowUpRight, ChevronDown } from 'lucide-react';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { statusLabel } from '@/lib/portal';
export function Pill({status}:{status:string}){return <span className={`status ${status==='live'||status==='done'||status==='approved'?'status-green':status==='revision_requested'||status==='changes_requested'?'status-amber':status==='draft_received'||status==='pending'?'status-violet':'status-neutral'}`}><i/>{statusLabel[status]??status}</span>}
export function Avatar({name,small=false}:{name:string;small?:boolean}) { return <span className={`person-avatar ${small?'small':''} tone-${name.length%3}`}>{name.split(' ').map(n=>n[0]).slice(0,2).join('')}</span> }
export function Stat({label,value,detail,icon,accent=false}:{label:string;value:ReactNode;detail:ReactNode;icon:ReactNode;accent?:boolean}){return <div className={`stat-card ${accent?'stat-accent':''}`}><div className="stat-top"><span>{label}</span><span className="stat-icon">{icon}</span></div><strong>{value}</strong><div className="stat-detail">{detail}</div></div>}
export function Progress({value,total}:{value:number;total:number}){return <div className="progress-track"><span style={{width:`${total?Math.min(100,value/total*100):0}%`}}/></div>}
export function Choice({value,onChange,options,label}:{value:string;onChange:(v:string)=>void;options:{value:string;label:string}[];label:string}){return <Select value={value} onValueChange={onChange}><SelectTrigger aria-label={label} className="choice"><SelectValue placeholder={label}/></SelectTrigger><SelectContent>{options.map(o=><SelectItem key={o.value} value={o.value}>{o.label}</SelectItem>)}</SelectContent></Select>}
export function Empty({title,description}:{title:string;description:string}){return <div className="empty"><span className="empty-symbol">✓</span><h3>{title}</h3><p>{description}</p></div>}
export function External({url,children}:{url:string;children:ReactNode}){return <a className="text-link" href={url} target="_blank" rel="noreferrer">{children}<ArrowUpRight size={14}/></a>}
