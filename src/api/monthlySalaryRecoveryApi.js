import {getSupabaseClient} from '../lib/supabase'
export async function getMonthlySalaryRecovery(){
 const {data,error}=await getSupabaseClient().rpc('admin_get_monthly_salary_recovery')
 if(error)throw error
 return data||[]
}
export async function decideMonthlySalaryRecovery(row,decision,restoreCycle=false,confirmed=false){
 const {data,error}=await getSupabaseClient().rpc('admin_decide_monthly_salary_recovery',{
  p_worker:row.worker_id,p_decision:decision,p_fingerprint:row.fingerprint,p_version:row.review?.version||0,p_restore_cycle:restoreCycle,p_confirm:confirmed,
 })
 if(error)throw error
 return data
}
