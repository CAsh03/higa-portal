import { describe,it,expect } from 'vitest';
import { installmentDue,bonusDue,allowedSubmission,validHttps,payoutCsv } from '../lib/portal';
describe('creator campaign rules',()=>{
 it('split first half requires every draft',()=>{expect(installmentDue(1200,'split_50_50',['draft_received','awaiting_draft'],0)).toBe(0);expect(installmentDue(1200,'split_50_50',['draft_received','approved'],0)).toBe(600)});
 it('remainder requires every video live and subtracts done payments',()=>{expect(installmentDue(1200,'split_50_50',['live','approved'],600)).toBe(0);expect(installmentDue(1200,'split_50_50',['live','live'],600)).toBe(600)});
 it('completion and upfront milestones',()=>{expect(installmentDue(900,'on_completion',['approved'],0)).toBe(0);expect(installmentDue(900,'on_completion',['live'],0)).toBe(900);expect(installmentDue(900,'upfront',['awaiting_draft'],0)).toBe(900)});
 it('lost deals and no videos are not split-payable',()=>{expect(installmentDue(1000,'split_50_50',[],0)).toBe(0);expect(installmentDue(1000,'split_50_50',['live'],0,true)).toBe(0)});
 it('bonus takes highest reached tier per live video only',()=>{expect(bonusDue([{stage:'live',views:60000},{stage:'live',views:12000},{stage:'approved',views:80000}],[{min_views:10000,amount:50},{min_views:50000,amount:150}],50)).toBe(150)});
 it('draft stage and live approval gates',()=>{expect(allowedSubmission('revision_requested','draft')).toBe(true);expect(allowedSubmission('approved','draft')).toBe(false);expect(allowedSubmission('approved','live')).toBe(true);expect(allowedSubmission('draft_received','live')).toBe(false)});
 it('only https URLs accepted',()=>{expect(validHttps('http://example.com')).toBe(false);expect(validHttps('https://drive.google.com/file')).toBe(true);expect(validHttps('javascript:alert(1)')).toBe(false)});
 it('CSV includes payable deals only and escapes quotes',()=>{expect(payoutCsv([{id:'x',email:'a@example.com',installment_due:50,bonus_due:0,currency:'USD',deal_id:'d"1'}])).toContain('"d""1"')});
});
