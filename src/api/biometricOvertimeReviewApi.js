import { getSupabaseClient } from '../lib/supabase'
import {notifySundayEvidenceUpdate} from '../utils/sundayEvidenceUpdates'

export async function getBiometricOvertimeReviews(start, end = start) {
  if (!start || !end) return []
  const { data, error } = await getSupabaseClient().rpc('admin_get_biometric_overtime_review', { p_start: start, p_end: end })
  if (error) throw error
  return data || []
}
export async function decideBiometricOvertime(date, rows, decision) {
  const { data, error } = await getSupabaseClient().rpc('admin_decide_biometric_overtime', { p_date: date,
    p_entries: rows.map((row) => ({ worker_id: row.worker.id, minutes: row.payableMinutes ?? row.approvedMinutes ?? row.minutes, decision,
      original_biometric_minutes: row.minutes, note: row.adjustmentNote || '',
      source_fingerprint: row.source_fingerprint, expected_version: row.review?.version || 0 })) })
  if (error) throw error
  return data
}
export async function saveSundayEvidence(date,row,{first,last,minutes,note='',reset=false}){
 const {data,error}=await getSupabaseClient().rpc('admin_save_sunday_evidence',{
  p_worker:row.worker.id,p_date:date,p_first:first,p_last:last,p_minutes:minutes,p_reset:reset,p_note:note,
  p_expected_version:row.approved_evidence?.version||0,p_source_fingerprint:row.source_fingerprint,
 })
 if(error)throw error
 notifySundayEvidenceUpdate(date)
 return data
}

export async function transferBiometricToExtraDay(date,rows) {
 const {data,error}=await getSupabaseClient().rpc('admin_transfer_biometric_to_extra_day',{
  p_date:date,p_entries:rows.map(row=>({worker_id:row.worker.id,source_fingerprint:row.source_fingerprint,expected_version:row.review?.version||0})),
 })
 if(error)throw error
 return data
}
