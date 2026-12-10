import { persistConfirmedCompensations } from '../utils/confirmedWeeklyCompensations'
import { getSupabaseClient } from '../lib/supabase'
import { getAttendanceRequest, getAttendanceRowsRequest } from './attendanceApi'
import { getPayrollSettingsWorkersRequest } from './payrollSettingsApi'
import { applyPayrollAdjustments } from '../utils/payrollCalculations'
import { assertPayrollLineCurrencies, payrollLineCurrencySnapshot } from '../utils/payrollLineCurrency'
import { payrollDraftEligibleLines, removableStaleWeeklyPayrollLineIds } from '../utils/weeklyPayrollEligibility'
import { getWeeklyOvertimeOverrides } from './weeklyOvertimeApi'
import { getPayrollOutsideWork } from './payrollOutsideWorkApi'
import { assertWeeklyPayoutDraftReady, assertWeeklyPayoutSnapshotComplete, weeklyPayoutLines, weeklyPayoutSourceSnapshot } from '../utils/weeklyPayoutLines'
import { getPayrollOvertimeContext } from './payrollOvertimeContextApi'
import { assertBiometricReviewsResolved } from '../utils/biometricOvertimeReview'
import { weeklyDates, sundayBefore } from '../utils/payrollCalculations'
import { getBiometricLatenessReviews } from './biometricLatenessApi'

// Batch selected-period history at the database, including pagination. These
// reads are per family, never per worker/team. Undated monthly/history callers
// retain their existing contract.
const readPeriodRows = async (client, table, fields, period, first, last = first, order = 'id', ascending = true) => {
  const bounded = period.date_from && period.date_to
  const rows = []
  for (let offset = 0; ; offset += 500) {
    let query = client.from(table).select(fields).order(order, { ascending })
    if (bounded) query = query.lte(first, period.date_to).gte(last, period.date_from).range(offset, offset + 499)
    const result = await query
    if (result.error) return result
    if (!bounded) return result
    rows.push(...(result.data || []))
    if ((result.data || []).length < 500) return { data: rows, error: null }
  }
}

const isMissingSundayPaymentsError = (error) => (
  error?.code === '42P01'
  || error?.code === 'PGRST205'
  || /worker_sunday_payment/i.test(String(error?.message || ''))
)

const isMissingSundayCancellationColumnError = (error) => (
  error?.code === '42703'
  || error?.code === 'PGRST204'
  || /cancelled_at|cancelled_by|cancellation_reason/i.test(String(error?.message || ''))
)

const readSundayPayments = async (client, period = {}) => {
  // Weekly payroll may read Sunday metadata, but must never accrue Sunday pay.
  const bounded = query => period.date_from && period.date_to
    ? query.gte('work_date', sundayBefore(period.date_from)).lte('work_date', period.date_to) : query
  const result = await bounded(client
    .from('worker_sunday_payment')
    .select('id,worker_id,work_date,payment_type_snapshot,currency_code,daily_value,multiplier,amount,payment_status,settlement_method,settled_payroll_run_id,settled_payroll_line_id,paid_at,paid_by,cancelled_at,cancelled_by,cancellation_reason,confirmed_by,note,created_at,updated_at')
    .order('work_date', { ascending: false }))
  if (result.error && isMissingSundayPaymentsError(result.error)) return { data: [], available: false }
  if (result.error && isMissingSundayCancellationColumnError(result.error)) {
    const fallback = await bounded(client
      .from('worker_sunday_payment')
      .select('id,worker_id,work_date,payment_type_snapshot,currency_code,daily_value,multiplier,amount,payment_status,settlement_method,settled_payroll_run_id,settled_payroll_line_id,paid_at,paid_by,confirmed_by,note,created_at,updated_at')
      .order('work_date', { ascending: false }))
    if (fallback.error) throw fallback.error
    return { data: (fallback.data || []).map((payment) => ({ ...payment, cancelled_at: null, cancelled_by: null, cancellation_reason: null })), available: true }
  }
  if (result.error) throw result.error
  return { data: result.data || [], available: true }
}

const readPayrollOperationsData = async (attendanceParams = {}) => {
  const client = getSupabaseClient()
  const bounded = attendanceParams.date_from && attendanceParams.date_to
  const workersRead = getPayrollSettingsWorkersRequest(attendanceParams)
  const attendanceRead = bounded ? getAttendanceRowsRequest(attendanceParams).then(async result => {
    const workers = new Map((await workersRead).data.map(worker => [String(worker.id), worker]))
    return { data: result.data.map(row => {
      const worker = workers.get(String(row.worker_id)) || null
      return { ...row, worker, team: worker?.team || null, worker_name: worker?.full_name || '-',
        team_name: worker?.team_name || '-', staff_classification: worker?.staff_classification || 'normal', date: row.attendance_date }
    }) }
  }) : getAttendanceRequest(attendanceParams)
  const [workersResult, attendanceResult, rulesResult, holidaysResult, runsResult, linesResult, adjustmentsResult, sundayResult, weeklyOvertimeOverrides, outsideWorkMovements, overtimeContext, latenessReviews, populationResult, recoveryResult, netCorrectionResult] = await Promise.all([
    workersRead, attendanceRead,
    client.from('payroll_rule_set').select('*').eq('is_active', true).order('effective_from', { ascending: false }).limit(1).maybeSingle(),
    attendanceParams.date_from && attendanceParams.date_to
      ? client.from('company_holiday').select('holiday_date,name').eq('is_active', true).gte('holiday_date', attendanceParams.date_from).lte('holiday_date', attendanceParams.date_to)
      : client.from('company_holiday').select('holiday_date,name').eq('is_active', true),
    readPeriodRows(client, 'payroll_run', 'id,payment_type,status,scheduled_payment_date,weekly_period_start,weekly_period_end,currency_code,created_at,reviewed_by,reviewed_at,finalized_by,finalized_at,paid_by,paid_at', attendanceParams, 'weekly_period_start', 'weekly_period_end', 'created_at', false),
    readPeriodRows(client, 'payroll_line', 'id,payroll_run_id,worker_id,attendance_period_start,attendance_period_end,payment_due_date,worker_name_snapshot,payment_type_snapshot,currency_code_snapshot,compensation_snapshot,rule_snapshot,attendance_summary_snapshot,calculation_snapshot,present_days,half_days,absent_days,base_amount,transport_amount,overtime_hours,overtime_amount,holiday_amount,bonus_amount,deduction_amount,advance_amount,manual_adjustment_amount,final_amount', attendanceParams, 'attendance_period_start', 'attendance_period_end'),
    readPeriodRows(client, 'payroll_adjustment', 'id,payroll_line_id,adjustment_type,amount,reason,created_at,created_by,voided_at,voided_by,void_reason,payroll_line!inner(attendance_period_start,attendance_period_end)', attendanceParams, 'payroll_line.attendance_period_start', 'payroll_line.attendance_period_end', 'created_at', false),
    readSundayPayments(client, attendanceParams),
    attendanceParams.date_from ? getWeeklyOvertimeOverrides(attendanceParams.date_from) : Promise.resolve([]),
    getPayrollOutsideWork(attendanceParams.date_from, attendanceParams.date_to),
    getPayrollOvertimeContext(attendanceParams.date_from, attendanceParams.date_to),
    getBiometricLatenessReviews(attendanceParams.date_from, attendanceParams.date_to),
    attendanceParams.date_from && attendanceParams.date_to
      ? client.rpc('admin_get_weekly_payroll_population', { p_start: attendanceParams.date_from, p_end: attendanceParams.date_to })
      : Promise.resolve({ data: [], error: null }),
    attendanceParams.date_from && new Date(attendanceParams.date_from+'T12:00:00Z').getUTCDay()===1 ? client.rpc('admin_get_payroll_recoveries',{p_week: attendanceParams.date_from}) : Promise.resolve({data:[],error:null}),
    attendanceParams.date_from && new Date(attendanceParams.date_from+'T12:00:00Z').getUTCDay()===1 ? client.rpc('admin_get_weekly_net_corrections',{p_week:attendanceParams.date_from}) : Promise.resolve({data:[],error:null}),
  ])
  if (netCorrectionResult.error) throw netCorrectionResult.error
  if (rulesResult.error) throw rulesResult.error
  if (holidaysResult.error) throw holidaysResult.error
  if (runsResult.error) throw runsResult.error
  if (linesResult.error) throw linesResult.error
  if (adjustmentsResult.error) throw adjustmentsResult.error
  if (populationResult.error) throw populationResult.error
  if (recoveryResult.error) throw recoveryResult.error
  const { biometricOvertimeReviews, extraDayReviews } = overtimeContext
  return { weeklyNetCorrections: netCorrectionResult.data || [], payrollRecoveries: recoveryResult.data || [], workers: workersResult.data, attendance: attendanceResult.data, rules: rulesResult.data, holidays: holidaysResult.data || [], runs: runsResult.data || [], payrollLines: linesResult.data || [], payrollAdjustments: adjustmentsResult.data || [], sundayPayments: sundayResult.data, sundayPaymentsAvailable: sundayResult.available, weeklyOvertimeOverrides, outsideWorkMovements, biometricOvertimeReviews, latenessReviews, extraDayReviews, weeklyPayrollPopulation: populationResult.data || [] }
}

// Coalesce overlapping mounts/refreshes only while the read is running. Never
// retain a settled result: edits and explicit reloads always fetch current data.
const pendingPeriodReads = new Map()
export const getPayrollOperationsDataRequest = (params = {}) => {
  if (!params.date_from || !params.date_to || params.signal) return readPayrollOperationsData(params)
  const key = JSON.stringify(params)
  if (!pendingPeriodReads.has(key)) {
    const request = readPayrollOperationsData(params)
    pendingPeriodReads.set(key, request)
    const clear = () => { if (pendingPeriodReads.get(key) === request) pendingPeriodReads.delete(key) }
    request.then(clear, clear)
  }
  return pendingPeriodReads.get(key)
}

export const payrollDraftLinePayload = (runId, line, periodStart, periodEnd, dueDate) => ({
  payroll_run_id: runId, worker_id: line.worker.id, attendance_period_start: periodStart, attendance_period_end: periodEnd, payment_due_date: dueDate,
  worker_name_snapshot: line.worker.full_name || '-', payment_type_snapshot: line.paymentType, currency_code_snapshot: payrollLineCurrencySnapshot(line),
  monthly_payroll_cycle_start_date_snapshot: line.term?.monthly_payroll_cycle_start_date || null,
  compensation_snapshot: line.term || {}, rule_snapshot: line.rules || {},
  attendance_summary_snapshot: { ...(line.monthlySalaryOnly ? {monthly_salary_days:line.details.map(d=>({date:d.date,status:d.status,source:d.row?.attendance_source||null,medical:d.medical,outsideWork:d.outsideWork,salaryDeduction:d.salaryDeduction,conflict:d.conflict,isFuture:d.isFuture,row:d.row?{attendance_source:d.row.attendance_source}:null}))} : {}), ...weeklyPayoutSourceSnapshot(line), ...(line.manualOvertimeOnly && line.sundayPayments?.length?{sunday_snapshot_version:1,sunday_payments:line.sundayPayments}:{}), extra_day_premiums: line.extraDayPremiums || [], lateness_deductions: line.latenessDeductions || [], weekly_payout_source_version: line.payableOvertimeSourceVersion === 2 ? 3 : null, monthly_overtime_only: line.monthlyOvertimeOnly === true, worker_identity_snapshot: { employee_code: line.worker.employee_code, team_id: line.worker.team_id, team_name: line.worker.team_name || line.worker.team?.name }, payable_overtime_source_version: line.payableOvertimeSourceVersion || null, payable_overtime_days: line.payableOvertimeDays || [], manual_overtime_source_version: 1, weekly_manual_overtime_override_minutes: line.weeklyManualOverrideMinutes ?? null, manual_overtime_only: line.manualOvertimeOnly === true, present_days: line.presentDays, half_days: line.halfDays, absent_days: line.absentDays, unresolved_days: line.unresolvedDays, days: (line.details || []).map((detail) => ({
    date: detail.date,
    status: detail.status,
    manual_override: detail.row?.manual_override === true,
    emergency_overtime_mode: detail.row?.emergency_overtime_mode || null,
    emergency_overtime_minutes: detail.row?.emergency_overtime_minutes ?? null,
    check_in: detail.row?.check_in || null,
    check_out: detail.row?.check_out || null,
    // Preserve the evidence date for a real 00:00–02:00 checkout. A bare
    // clock alone is ambiguous when a saved payroll line is displayed later.
    check_out_event_timestamp: detail.row?.biometric_sync_metadata?.check_out_event_timestamp || null,
    review_approved_check_out_at: detail.row?.review_approved_check_out_at || null,
  })) },
  calculation_snapshot: { weekly_net_canonical_value: line.canonicalWeeklyNet ?? (line.finalAmount-Number(line.weeklyNetCorrectionAmount||0)), weekly_net_correction_amount: line.weeklyNetCorrectionAmount || 0, ...(line.monthlySalaryOnly ? {monthly_salary_mode:'monthly_base_salary_v1',monthly_salary_source:line.monthlySalarySource,monthly_medical_days:line.medicalDays,monthly_outside_days:line.outsideDays} : {}), recovery_amount: line.recoveryAmount || 0, recovery_allocations: line.recoveryAllocations || [], ...(line.manualOvertimeOnly && line.sundayPayments?.length?{sunday_carry_amount:line.sundayCarryAmount}:{}), extra_day_amount: line.extraDayAmount || 0, extra_days: line.extraDays || 0, late_deduction: line.lateDeduction || 0, late_before_amount: Math.round((line.finalAmount + Number(line.lateDeduction || 0)) * 100) / 100, daily_value: line.dailyValue, attendance_wage: line.attendanceWage, absence_deduction: line.absenceDeduction, half_day_deduction: line.halfDayDeduction, transport_days: line.transportDays, morning_overtime_minutes: line.morningOvertimeMinutes || 0, evening_overtime_minutes: line.eveningOvertimeMinutes || 0, overtime_hourly_rate: line.overtimeRate ?? null, overtime_pay: line.overtimeAmount || 0, unresolved_configuration: { daily_rate: line.term?.daily_rate == null, monthly_salary: line.paymentType === 'monthly' && line.term?.monthly_salary == null, transport: line.term?.daily_transport_allowance == null, overtime_rate: Number(line.eveningOvertimeMinutes || 0) > 0 && line.term?.overtime_rate_per_hour == null }, adjustment_summary: line.adjustmentSummary || {}, final_amount: line.finalAmount },
  present_days: line.presentDays, half_days: line.halfDays, absent_days: line.absentDays, base_amount: line.baseAmount, transport_amount: line.transportAmount,
  overtime_hours: line.overtimeHours, overtime_amount: line.overtimeAmount, holiday_amount: line.holidayAmount,
  // A Draft line is recalculable, but its persisted snapshot must still include
  // the active adjustments that produced its displayed final amount.  This is
  // especially important once the run moves to Reviewed/Finalized.
  bonus_amount: line.bonusAmount || 0,
  deduction_amount: line.deductionAmount || 0,
  advance_amount: line.advanceAmount || 0,
  manual_adjustment_amount: Number(line.manualAdjustmentAmount || 0) + Number(line.weeklyNetCorrectionAmount || 0),
  final_amount: line.finalAmount,
})

const persistPayrollDraftCore = async ({ paymentType, periodStart = null, periodEnd = null, dueDate, currency, ruleSetId, lines, preserveOtherLines = false }) => {
  const eligibleLines = payrollDraftEligibleLines(paymentType, lines, periodEnd)
  assertPayrollLineCurrencies(eligibleLines)
  const client = getSupabaseClient()
  let protectedRunQuery = client.from('payroll_run').select('id,status').eq('payment_type', paymentType).eq('scheduled_payment_date', dueDate).eq('currency_code', currency).neq('status', 'draft')
  protectedRunQuery = paymentType === 'weekly' ? protectedRunQuery.eq('weekly_period_start', periodStart).eq('weekly_period_end', periodEnd) : protectedRunQuery.is('weekly_period_start', null).is('weekly_period_end', null)
  const { data: protectedRuns, error: protectedRunError } = await protectedRunQuery.limit(1)
  if (protectedRunError) throw protectedRunError
  if (protectedRuns?.[0]) throw new Error('This payroll period is already reviewed, finalized, or paid and cannot be refreshed as Draft.')
  let query = client.from('payroll_run').select('id,status').eq('payment_type', paymentType).eq('scheduled_payment_date', dueDate).eq('currency_code', currency).eq('status', 'draft')
  query = paymentType === 'weekly' ? query.eq('weekly_period_start', periodStart).eq('weekly_period_end', periodEnd) : query.is('weekly_period_start', null).is('weekly_period_end', null)
  const { data: found, error: findError } = await query.limit(1)
  if (findError) throw findError
  let run = found?.[0]
  if (!run) {
    const { data, error } = await client.from('payroll_run').insert({ payment_type: paymentType, weekly_period_start: periodStart, weekly_period_end: periodEnd, scheduled_payment_date: dueDate, currency_code: currency, rule_set_id: ruleSetId, status: 'draft' }).select('id,status').single()
    if (error) throw error
    run = data
  }
  const { data: existingLines, error: existingLinesError } = await client.from('payroll_line').select('id,worker_id').eq('payroll_run_id', run.id)
  if (existingLinesError) throw existingLinesError
  const lineIdByWorkerId = new Map((existingLines || []).map((line) => [String(line.worker_id), line.id]))
  const existingLineIds = [...lineIdByWorkerId.values()]
  let adjustments = []
  if (existingLineIds.length) {
    const { data, error } = await client.from('payroll_adjustment').select('payroll_line_id,adjustment_type,amount,voided_at').in('payroll_line_id', existingLineIds)
    if (error) throw error
    adjustments = data || []
  }
  const adjustmentsByLineId = new Map()
  adjustments.forEach((adjustment) => {
    const items = adjustmentsByLineId.get(String(adjustment.payroll_line_id)) || []
    items.push(adjustment)
    adjustmentsByLineId.set(String(adjustment.payroll_line_id), items)
  })
  const payload = eligibleLines.map((line) => {
    const existingLineId = lineIdByWorkerId.get(String(line.worker.id))
    const adjustments = existingLineId ? adjustmentsByLineId.get(String(existingLineId)) || [] : []
    const adjustedLine = line.monthlyOvertimeOnly ? line : applyPayrollAdjustments(line, line.manualOvertimeOnly ? adjustments.filter((a) => a.adjustment_type !== 'overtime_correction') : adjustments)
    return payrollDraftLinePayload(run.id, adjustedLine, line.cycle?.start || periodStart, line.cycle?.end || periodEnd, line.cycle?.due || dueDate)
  })
  const { data: savedLines, error: lineError } = await client.from('payroll_line').upsert(payload, { onConflict: 'payroll_run_id,worker_id' }).select('id,worker_id')
  if (lineError) throw lineError
  const removableStaleLineIds = preserveOtherLines ? [] : removableStaleWeeklyPayrollLineIds(existingLines, eligibleLines, adjustmentsByLineId)
  if (removableStaleLineIds.length) {
    const { error: staleLineError } = await client.from('payroll_line').delete().in('id', removableStaleLineIds)
    if (staleLineError) throw staleLineError
  }
  return run
}

export const confirmSundayWorkRequest = async ({ workerId, workDate, note = null, compensationTermId = null }) => {
  const client = getSupabaseClient()
  const { data, error } = await client.rpc('confirm_worker_sunday_work', {
    p_worker_id: workerId,
    p_work_date: workDate,
    p_note: String(note || '').trim() || null,
    p_compensation_term_id: compensationTermId || null,
  })
  if (error) throw error
  return data
}

export const markSundayPaymentPaidRequest = async (sundayPaymentId) => {
  const client = getSupabaseClient()
  const { data, error } = await client.rpc('mark_sunday_payment_paid', { p_sunday_payment_id: sundayPaymentId })
  if (error) throw error
  return data
}

export const reversePaidSundayPaymentRequest = async ({ sundayPaymentId, reason }) => {
  const normalizedReason = String(reason || '').trim()
  if (!normalizedReason) throw new Error('A Sunday correction reason is required.')
  const client = getSupabaseClient()
  const { data, error } = await client.rpc('reverse_paid_sunday_payment', {
    p_sunday_payment_id: sundayPaymentId,
    p_reason: normalizedReason,
  })
  if (error) throw error
  return data
}

export const cancelSundayWorkRequest = async (sundayPaymentId) => {
  const client = getSupabaseClient()
  const { data, error } = await client.rpc('cancel_sunday_work', {
    p_sunday_payment_id: sundayPaymentId,
    p_reason: 'Marked absent in payroll review',
  })
  if (error) throw error
  return data
}

const requireDraftLine = async (client, payrollLineId) => {
  const { data, error } = await client
    .from('payroll_line')
    .select('id,payroll_run_id,payroll_run!inner(status,payment_type)')
    .eq('id', payrollLineId)
    .maybeSingle()
  if (error) throw error
  if (!data || data.payroll_run?.status !== 'draft' || !['weekly', 'monthly'].includes(data.payroll_run?.payment_type)) {
    throw new Error('Payroll adjustments are available only for a Draft payroll line.')
  }
  return data
}

const currentAdminId = async (client) => {
  const { data: { user }, error } = await client.auth.getUser()
  if (error) throw error
  if (!user?.id) throw new Error('An active admin session is required.')
  return user.id
}

export const createPayrollAdjustmentRequest = async ({ payrollLineId, adjustmentType, amount, reason }) => {
  const client = getSupabaseClient()
  const normalizedReason = String(reason || '').trim()
  const numericAmount = Number(amount)
  if (!normalizedReason || !Number.isFinite(numericAmount) || numericAmount === 0) {
    throw new Error('A non-zero adjustment amount and reason are required.')
  }
  await requireDraftLine(client, payrollLineId)
  const createdBy = await currentAdminId(client)
  const { data, error } = await client.from('payroll_adjustment').insert({
    payroll_line_id: payrollLineId,
    adjustment_type: adjustmentType,
    amount: numericAmount,
    reason: normalizedReason,
    created_by: createdBy,
  }).select('id').single()
  if (error) throw error
  return data
}

export const voidPayrollAdjustmentRequest = async ({ adjustmentId, reason }) => {
  const client = getSupabaseClient()
  const normalizedReason = String(reason || '').trim()
  if (!normalizedReason) throw new Error('A void reason is required.')
  const { data: adjustment, error: readError } = await client.from('payroll_adjustment').select('id,payroll_line_id,voided_at').eq('id', adjustmentId).maybeSingle()
  if (readError) throw readError
  if (!adjustment || adjustment.voided_at) throw new Error('This adjustment is already voided or unavailable.')
  await requireDraftLine(client, adjustment.payroll_line_id)
  const voidedBy = await currentAdminId(client)
  const { error } = await client.from('payroll_adjustment').update({ voided_at: new Date().toISOString(), voided_by: voidedBy, void_reason: normalizedReason }).eq('id', adjustmentId).is('voided_at', null)
  if (error) throw error
}

export const setWeeklyPayrollRunStatusRequest = async ({ runId, nextStatus }) => {
  const client = getSupabaseClient()
  const { data: run, error: readError } = await client
    .from('payroll_run')
    .select('id,payment_type,status,weekly_period_start,weekly_period_end')
    .eq('id', runId)
    .maybeSingle()
  if (readError) throw readError
  if (!run?.id || !['weekly', 'monthly'].includes(run.payment_type)) throw new Error('Payroll run not found.')
  const allowed = (run.status === 'draft' && nextStatus === 'reviewed')
    || (run.status === 'reviewed' && ['draft', 'finalized'].includes(nextStatus))
    || (run.status === 'finalized' && nextStatus === 'paid')
  if (!allowed) throw new Error('This payroll status transition is not allowed.')

  if (run.payment_type === 'weekly' && nextStatus === 'reviewed') {
    const fresh = await getPayrollOperationsDataRequest({ date_from: run.weekly_period_start, date_to: run.weekly_period_end, paginate: true })
    assertBiometricReviewsResolved(fresh, weeklyDates(run.weekly_period_start))
    const stored = (fresh.payrollLines || []).filter((line) => line.payroll_run_id === run.id)
    const calculated = weeklyPayoutLines(fresh, run.weekly_period_start).map((line) => {
      const old = stored.find((s) => String(s.worker_id) === String(line.worker.id))
      return line.monthlyOvertimeOnly ? line : applyPayrollAdjustments(line, (fresh.payrollAdjustments || []).filter((a) => a.payroll_line_id === old?.id && a.adjustment_type !== 'overtime_correction'))
    })
    assertWeeklyPayoutDraftReady(stored, calculated)
  }
  if (run.payment_type === 'weekly' && nextStatus === 'finalized') {
    const fresh = await getPayrollOperationsDataRequest({ date_from: run.weekly_period_start, date_to: run.weekly_period_end, paginate: true })
    assertBiometricReviewsResolved(fresh, weeklyDates(run.weekly_period_start))
    const { data: snapshots, error } = await client.from('payroll_line').select('attendance_summary_snapshot,calculation_snapshot,compensation_snapshot,base_amount,transport_amount,holiday_amount,overtime_amount,final_amount').eq('payroll_run_id', run.id)
    if (error) throw error
    assertWeeklyPayoutSnapshotComplete(snapshots || [])
  }

  const adminId = await currentAdminId(client)
  const audit = nextStatus === 'reviewed'
    ? { reviewed_by: adminId, reviewed_at: new Date().toISOString() }
    : nextStatus === 'finalized'
      ? { finalized_by: adminId, finalized_at: new Date().toISOString() }
      : nextStatus === 'paid'
        ? { paid_by: adminId, paid_at: new Date().toISOString() }
        : {}
  const { data, error } = await client
    .from('payroll_run')
    .update({ status: nextStatus, ...audit })
    .eq('id', runId)
    .select('id,status,reviewed_by,reviewed_at,finalized_by,finalized_at,paid_by,paid_at')
    .single()
  if (error) throw error
  return data
}

export async function saveWeeklyNetCorrection({lineId,amount,reason,version,expectedNet}) {
 const {data,error}=await getSupabaseClient().rpc('admin_set_weekly_net_correction',{p_line:lineId,p_amount:amount,p_reason:reason,p_version:version,p_expected_net:expectedNet})
 if(error) throw error
 return data
}

export const persistPayrollDraftRequest = args => persistConfirmedCompensations(args, {
 persist:persistPayrollDraftCore,
 readCorrections:async week=>{const {data,error}=await getSupabaseClient().rpc('admin_get_weekly_net_corrections',{p_week:week});if(error)throw error;return data||[]},
 readLines:async run=>{const {data,error}=await getSupabaseClient().from('payroll_line').select('id,worker_id,final_amount').eq('payroll_run_id',run);if(error)throw error;return data||[]},
 save:saveWeeklyNetCorrection,
})
