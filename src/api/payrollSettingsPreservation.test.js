import {expect,it,vi} from 'vitest'
import {saveWorkerPayrollSettingsRequest} from './payrollSettingsApi'
const m=vi.hoisted(()=>({upsert:vi.fn(),profile:vi.fn()}))
vi.mock('./workersApi',()=>({getWorkersRequest:vi.fn(),saveWorkerPayrollProfileRequest:m.profile}))
vi.mock('../lib/supabase',()=>({getSupabaseClient:()=>({from:table=>{
 const q={select:()=>q,eq:()=>q,lte:()=>q,or:()=>q,order:()=>q,limit:()=>q,
 maybeSingle:async()=>({data:table==='worker_payroll_compensation'?{payment_type:'monthly',effective_from:'2026-01-01',monthly_salary:750000,monthly_payroll_cycle_start_date:'2026-09-01',currency_code:'CDF'}:{monthly_salary:750000},error:null}),
 upsert:async body=>{m.upsert(body);return {error:null}}};return q
}})}))
it('fresh persistent salary/anchor replace stale weekly display inputs before the write',async()=>{
 await saveWorkerPayrollSettingsRequest({id:'reference',payment_type:'monthly',monthly_salary:0},{payment_type:'monthly',currency_code:'CDF',monthly_salary:0,monthly_salary_edited:false,monthly_cycle_edited:false,monthly_payroll_cycle_start_date:'',daily_transport_allowance:40000})
 expect(m.upsert.mock.calls[0][0]).toMatchObject({monthly_salary:750000,monthly_payroll_cycle_start_date:'2026-09-01',daily_transport_allowance:40000})
 expect(m.profile).toHaveBeenCalledWith('reference',expect.objectContaining({payment_type:'monthly',monthly_salary:750000}))
})
