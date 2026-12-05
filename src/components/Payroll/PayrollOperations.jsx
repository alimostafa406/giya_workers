import WeeklyNetCorrectionEditor from './WeeklyNetCorrectionEditor'
import {saveWeeklyNetCorrection} from '../../api/payrollOperationsApi'
import { currentPayrollCompensation } from '../../utils/payrollSettings'
import PayrollRecoveryLedger from './PayrollRecoveryLedger'
import { useEffect, useMemo, useRef, useState } from 'react'
import { getErrorMessage } from '../../api/axios'
import { saveAttendanceManuallyRequest, updateAttendanceManuallyRequest } from '../../api/attendanceApi'
import { cancelSundayWorkRequest, confirmSundayWorkRequest, createPayrollAdjustmentRequest, getPayrollOperationsDataRequest, markSundayPaymentPaidRequest, persistPayrollDraftRequest, reversePaidSundayPaymentRequest, setWeeklyPayrollRunStatusRequest } from '../../api/payrollOperationsApi'
import { saveWorkerPayrollSettingsRequest } from '../../api/payrollSettingsApi'
import { applyPayrollAdjustments, mondayFor, sundayBefore, totalLines, weeklyDates } from '../../utils/payrollCalculations'
import { exportPayrollExcel } from '../../utils/payrollExports'
import { printRenderedPayrollTables } from '../../utils/printRenderedPayroll'
import { formatPayrollMoney } from '../../utils/payrollCurrency'
import { payrollWorkerLabel } from '../../utils/payrollLineCurrency'
import { positiveWeeklyPayrollCurrencyTotals, weeklyPayrollCurrencyTotalsMatch, weeklyPayrollTotalsByCurrency } from '../../utils/weeklyPayrollEligibility'
import { useTranslation } from '../../i18n/LanguageContext'
import AttendanceEditModal from '../Forms/AttendanceEditModal'
import WeeklyPayrollSheet from './WeeklyPayrollSheet'
import WeeklyPayrollWorkerEditPanel from './WeeklyPayrollWorkerEditPanel'
import WeeklyPayrollTeamSummary from './WeeklyPayrollTeamSummary'
import PayrollWorkerSearch from './PayrollWorkerSearch'
import PayrollNotes from './PayrollNotes'
import { findPayrollTeam } from '../../utils/payrollTeamSelection'
import { staleWeeklyPayrollWorkerIds } from '../../utils/weeklyPayrollDraftFreshness'
import { payrollConfigurationWarnings } from '../../utils/payrollWarnings'
import { saveWeeklyOvertime } from '../../api/weeklyOvertimeApi'
import { weeklyPayoutLines, weeklyPayoutSnapshotLines } from '../../utils/weeklyPayoutLines'
import { unresolvedBiometricOvertime } from '../../utils/biometricOvertimeReview'

const money = (amount, currency) => formatPayrollMoney(amount, { currency, paymentType: 'weekly' })

const weeklyLinesFor = (data, monday) => {
  const sundayDate = sundayBefore(monday)
  return weeklyPayoutLines(data, monday).map((line) => {
      const sundayPayment = line.monthlyOvertimeOnly ? null : (data?.sundayPayments || []).find((payment) => String(payment.worker_id) === String(line.worker.id) && payment.work_date === sundayDate) || null
      return { ...line, sundayDate, sundayPayment }
    })
}

const numeric = (value) => Math.round((Number(value) || 0) * 100) / 100

export default function PayrollOperations() {
  const selectedPrintRef = useRef(null), allTeamsPrintRef = useRef(null)
  const { t, language, direction } = useTranslation()
  const [netEdit,setNetEdit]=useState(null)
  const [data, setData] = useState(null); const [loading, setLoading] = useState(true); const [error, setError] = useState(''); const [monday, setMonday] = useState(mondayFor()); const [saving, setSaving] = useState(false); const [message, setMessage] = useState(''); const [selectedTeamId, setSelectedTeamId] = useState(''); const [workerSearch, setWorkerSearch] = useState(''); const [editingWorkerId, setEditingWorkerId] = useState(''); const [editingAttendance, setEditingAttendance] = useState(null); const [savingAttendance, setSavingAttendance] = useState(false); const [savingSheetWorkerId, setSavingSheetWorkerId] = useState(''); const [runActionSaving, setRunActionSaving] = useState(false); const [reviewErrors, setReviewErrors] = useState([])
  const load = async (weekStart = monday) => { setLoading(true); try { const result = await getPayrollOperationsDataRequest({ date_from: weekStart, date_to: weeklyDates(weekStart).at(-1), paginate: true }); setData(result); setError(''); return result } catch (e) { setError(getErrorMessage(e)); return null } finally { setLoading(false) } }
  useEffect(() => { load(monday) }, [monday])
  const saturday = weeklyDates(monday).at(-1)
  const weeklyRun = useMemo(() => data?.runs?.find((run) => run.payment_type === 'weekly' && run.weekly_period_start === monday && run.weekly_period_end === saturday && run.scheduled_payment_date === saturday) || null, [data, monday, saturday])
  const draftRun = weeklyRun?.status === 'draft' ? weeklyRun : null
  const payrollLineByWorkerId = useMemo(() => new Map((data?.payrollLines || []).filter((line) => line.payroll_run_id === weeklyRun?.id).map((line) => [String(line.worker_id), line])), [data, weeklyRun])
  const adjustmentsByLineId = useMemo(() => {
    const grouped = new Map()
    ;(data?.payrollAdjustments || []).forEach((adjustment) => {
      const items = grouped.get(String(adjustment.payroll_line_id)) || []
      items.push(adjustment)
      grouped.set(String(adjustment.payroll_line_id), items)
    })
    return grouped
  }, [data])
  const calculatedLines = useMemo(() => weeklyLinesFor(data, monday).map((line) => {
    const payrollLine = payrollLineByWorkerId.get(String(line.worker.id))
    return payrollLine && !line.monthlyOvertimeOnly ? applyPayrollAdjustments(line, (adjustmentsByLineId.get(String(payrollLine.id)) || []).filter((a) => a.adjustment_type !== 'overtime_correction')) : line
  }), [adjustmentsByLineId, data, monday, payrollLineByWorkerId])
  const storedLines = useMemo(() => (data?.payrollLines || []).filter((line) => line.payroll_run_id === weeklyRun?.id).map((stored) => {
    const worker = (data?.workers || []).find((item) => String(item.id) === String(stored.worker_id)) || { id: stored.worker_id, full_name: stored.worker_name_snapshot, employee_code: null, team_id: null, team_name: null }
    const summary = stored.attendance_summary_snapshot || {}
    const calculation = stored.calculation_snapshot || {}
    return {
      worker: { ...worker, ...summary.worker_identity_snapshot, full_name: stored.worker_name_snapshot, payment_type: stored.payment_type_snapshot },
      manualOvertimeOnly: summary.manual_overtime_only === true,
      weeklyManualOverrideMinutes: summary.weekly_manual_overtime_override_minutes ?? null,
      payableOvertimeSourceVersion: summary.payable_overtime_source_version || null,
      payableOvertimeDays: summary.payable_overtime_days || [],
      monthlyOvertimeOnly: summary.monthly_overtime_only === true,
      missingRateBlocker: Number(calculation.evening_overtime_minutes || 0) > 0 && stored.compensation_snapshot?.overtime_rate_per_hour == null,
      sundayCarryAmount: Number(calculation.sunday_carry_amount || 0), extraDayAmount: Number(calculation.extra_day_amount || 0), extraDays: Number(calculation.extra_days || 0), extraDayPremiums: summary.extra_day_premiums || [],
      lateDeduction: Number(calculation.late_deduction || 0), latenessDeductions: summary.lateness_deductions || [],
      weeklyNetCorrectionAmount: Number(calculation.weekly_net_correction_amount || 0), recoveryAmount: Number(calculation.recovery_amount || 0), recoveryAllocations: calculation.recovery_allocations || [],
      term: stored.compensation_snapshot || {},
      rules: stored.rule_snapshot || {},
      paymentType: stored.payment_type_snapshot,
      currency: stored.currency_code_snapshot,
      presentDays: Number(stored.present_days || 0), halfDays: Number(stored.half_days || 0), absentDays: Number(stored.absent_days || 0), unresolvedDays: Number(summary.unresolved_days || 0),
      attendanceWage: Number(calculation.attendance_wage ?? stored.base_amount ?? 0), baseAmount: Number(stored.base_amount || 0), transportAmount: Number(stored.transport_amount || 0), morningOvertimeMinutes: Number(calculation.morning_overtime_minutes || 0), eveningOvertimeMinutes: Number(calculation.evening_overtime_minutes || 0), overtimeHours: Number(stored.overtime_hours || 0), overtimeAmount: Number(stored.overtime_amount || 0), holidayAmount: Number(stored.holiday_amount || 0), sundayDate: sundayBefore(stored.attendance_period_start), sundayPayment: (data?.sundayPayments || []).find((payment) => String(payment.worker_id) === String(stored.worker_id) && payment.work_date === sundayBefore(stored.attendance_period_start)) || null, bonusAmount: Number(stored.bonus_amount || 0), deductionAmount: Number(stored.deduction_amount || 0), advanceAmount: Number(stored.advance_amount || 0), manualAdjustmentAmount: Number(stored.manual_adjustment_amount || 0), finalAmount: Number(stored.final_amount || 0),
      calculationSnapshotHasAdjustments: Object.prototype.hasOwnProperty.call(calculation, 'adjustment_summary'),
      details: (summary.days || []).map((detail) => ({
        ...detail,
        row: detail.check_in || detail.check_out ? {
          check_in: detail.check_in,
          check_out: detail.check_out,
          biometric_sync_metadata: detail.check_out_event_timestamp ? { check_out_event_timestamp: detail.check_out_event_timestamp } : null,
          review_approved_check_out_at: detail.review_approved_check_out_at || null,
        } : null,
      })),
    }
  }), [data, weeklyRun])
  // A finalized/reviewed run is an immutable historical snapshot.  The dated
  // operational roster applies when calculating or refreshing a draft, never
  // when merely displaying a saved historical payroll line.
  const lines = weeklyRun && weeklyRun.status !== 'draft' ? weeklyPayoutSnapshotLines(storedLines) : calculatedLines
  const totals = totalLines(lines)
  const biometricPending = data ? unresolvedBiometricOvertime(data, weeklyDates(monday)) : []
  const payrollWarnings = payrollConfigurationWarnings(lines, 'weekly')
  const runStatusLabel = !weeklyRun ? t('payroll.statusNotSaved') : weeklyRun.status === 'reviewed' ? t('payroll.statusReviewed') : weeklyRun.status === 'finalized' ? t('payroll.statusFinalized') : weeklyRun.status === 'paid' ? t('payroll.statusPaid') : t('payroll.statusDraft')
  const teamGroups = useMemo(() => {
    const groups = new Map()
    lines.forEach((line) => {
      const id = String(line.worker.team_id || 'unassigned')
      const group = groups.get(id) || { id, name: line.worker.team_name || t('common.unknown'), lines: [] }
      group.lines.push(line)
      groups.set(id, group)
    })
    return [...groups.values()].map((group) => ({ ...group, totals: totalLines(group.lines), amountDueByCurrency: weeklyPayrollTotalsByCurrency(group.lines) }))
  }, [lines, t])
  const selectedTeam = findPayrollTeam(teamGroups, selectedTeamId)
  const amountDue = (totalsByCurrency) => {
    const visibleTotals = positiveWeeklyPayrollCurrencyTotals(totalsByCurrency)
    return visibleTotals.length ? visibleTotals.map(([currency, amount]) => <span key={currency} className="block" dir="ltr">{money(amount, currency)}</span>) : '—'
  }
  const editingLine = selectedTeam?.lines.find((line) => String(line.worker.id) === String(editingWorkerId)) || null
  const teamExportHeaders = [t('payroll.worker'), t('workers.employeeCode'), t('payroll.presentDays'), t('payroll.halfDays'), t('payroll.absentDays'), t('payroll.dailyRate'), t('payroll.attendanceWage'), t('payroll.transport'), t('payroll.overtimeHours'), t('payroll.overtimeAmount'), t('payroll.holidaySunday'), t('payroll.bonuses'), t('payroll.deductions'), t('payroll.advances'), t('payroll.otherAdjustments'), t('payroll.finalPay')]
  const teamExportRows = selectedTeam?.lines.map((line) => { const missingDailyRate = line.term?.daily_rate == null; const missingOvertimeRate = line.eveningOvertimeMinutes > 0 && line.term?.overtime_rate_per_hour == null; return [line.worker.full_name, line.worker.employee_code || '—', line.presentDays, line.halfDays, line.absentDays, missingDailyRate ? '—' : numeric(line.term?.daily_rate), missingDailyRate ? '—' : numeric(line.attendanceWage), line.term?.daily_transport_allowance == null ? '—' : numeric(line.transportAmount), numeric(line.overtimeHours), missingOvertimeRate ? '—' : numeric(line.overtimeAmount), numeric(line.holidayAmount), numeric(line.bonusAmount), numeric(line.deductionAmount), numeric(line.advanceAmount), numeric(line.manualAdjustmentAmount), numeric(line.finalAmount)] }) || []
  const teamExportTotals = selectedTeam ? [[t('payroll.finalTeamPayrollTotal'), '', selectedTeam.totals.presentDays, selectedTeam.totals.halfDays, selectedTeam.totals.absentDays, '', numeric(selectedTeam.totals.baseAmount), numeric(selectedTeam.totals.transportAmount), numeric(selectedTeam.totals.overtimeHours), numeric(selectedTeam.totals.overtimeAmount), numeric(selectedTeam.totals.holidayAmount), numeric(selectedTeam.totals.bonusAmount), numeric(selectedTeam.totals.deductionAmount), numeric(selectedTeam.totals.advanceAmount), numeric(selectedTeam.totals.manualAdjustmentAmount), numeric(selectedTeam.totals.finalAmount)]] : []
  const allTeamsHeaders = [t('common.team'), t('payroll.workers'), t('payroll.presentDays'), t('payroll.halfDays'), t('payroll.absentDays'), t('payroll.attendanceWage'), t('payroll.overtime'), t('payroll.finalTeamPayrollTotal')]
  const allTeamsRows = teamGroups.map((group) => [group.name, group.totals.workers, group.totals.presentDays, group.totals.halfDays, group.totals.absentDays, numeric(group.totals.baseAmount), numeric(group.totals.overtimeAmount), numeric(group.totals.finalAmount)])
  const allTeamsTotals = [[t('payroll.allTeamsPayrollTotal'), totals.workers, totals.presentDays, totals.halfDays, totals.absentDays, numeric(totals.baseAmount), numeric(totals.overtimeAmount), numeric(totals.finalAmount)]]
  const exportMetadata = (teamName = null) => [
    `${t('common.status')}: ${weeklyRun ? runStatusLabel : t('payroll.preview')}`,
    teamName ? `${t('common.team')}: ${teamName}` : `${t('payroll.allTeamsSummary')}`,
    `${t('payroll.payrollPeriod')}: ${monday} → ${saturday}`,
    `${t('payroll.paymentDueDate')}: ${saturday}`,
    `${t('payroll.currency')}: CDF`,
  ]
  const exportTeam = (kind) => {
    if (!selectedTeam) return
    const config = { title: `${t('payroll.weeklyPayrollReport')} — ${selectedTeam.name}`, metadata: exportMetadata(selectedTeam.name), headers: teamExportHeaders, rows: teamExportRows, totals: teamExportTotals, direction, language, sheetName: t('payroll.weekly'), filename: `weekly-payroll-${monday}-${selectedTeam.name}` }
    if (kind === 'print' || kind === 'pdf') printRenderedPayrollTables([{ name: selectedTeam.name, element: selectedPrintRef.current }], { title: config.title, metadata: config.metadata, language, direction })
    if (kind === 'excel') exportPayrollExcel({ ...config, filename: `${config.filename}.xlsx` })
  }
  const exportAllTeams = (kind) => {
    const config = { title: t('payroll.allTeamsSummary'), metadata: exportMetadata(), headers: allTeamsHeaders, rows: allTeamsRows, totals: allTeamsTotals, direction, language, sheetName: t('payroll.allTeamsSummary'), filename: `weekly-payroll-all-teams-${monday}` }
    if (kind === 'print' || kind === 'pdf') printEveryTeam()
    if (kind === 'excel') exportPayrollExcel({ ...config, filename: `${config.filename}.xlsx` })
  }
  const saveDraft = async () => { if (!data?.rules || (weeklyRun && weeklyRun.status !== 'draft')) return; setSaving(true); setError(''); setMessage(''); try { const saturday = weeklyDates(monday).at(-1); await persistPayrollDraftRequest({ paymentType: 'weekly', periodStart: monday, periodEnd: saturday, dueDate: saturday, currency: 'CDF', ruleSetId: data.rules.id, lines: weeklyLinesFor(data, monday) }); await load(); setMessage(t('payroll.draftSaved')) } catch (e) { setError(getErrorMessage(e)) } finally { setSaving(false) } }
  const saveNetCorrection = async (amount,reason) => {
    const fresh=await load(monday)
    if(!fresh) throw new Error('Reload payroll first')
    const current=weeklyLinesFor(fresh,monday).find(l=>String(l.worker.id)===String(netEdit.worker.id))
    if(!current || current.finalAmount!==netEdit.finalAmount) throw new Error('Payroll changed; reopen correction')
    if(current.weeklyNetCorrectionBlocked && amount===0) {
      const existing=fresh.payrollLines.find(l=>String(l.worker_id)===String(current.worker.id)&&l.attendance_period_start===monday)
      if(!existing) throw new Error('Saved correction line missing')
      await saveWeeklyNetCorrection({lineId:existing.id,amount:0,reason,version:current.weeklyNetCorrectionVersion||0,expectedNet:Number(existing.final_amount)})
      await load(monday);return
    }
    const run=await persistPayrollDraftRequest({paymentType:'weekly',periodStart:monday,periodEnd:saturday,dueDate:saturday,currency:current.currency,ruleSetId:fresh.rules.id,lines:[current],preserveOtherLines:true})
    const saved=await getPayrollOperationsDataRequest({date_from:monday,date_to:saturday,paginate:true})
    const row=saved.payrollLines.find(l=>l.payroll_run_id===run.id&&String(l.worker_id)===String(current.worker.id))
    await saveWeeklyNetCorrection({lineId:row.id,amount,reason,version:current.weeklyNetCorrectionVersion||0,expectedNet:Number(row.final_amount)})
    await load(monday)
  }
  const saveInlineOvertime = async (line, minutes) => {
    if (weeklyRun && weeklyRun.status !== 'draft') throw new Error('Payroll is locked')
    await saveWeeklyOvertime({ week: monday, entries: [{ worker_id: line.worker.id, minutes, expected_version: line.weeklyManualOverrideVersion || 0 }] })
    // Refresh the canonical preview; the existing explicit Refresh Draft
    // workflow still protects persisted draft freshness before review.
    if (!await load(monday)) throw new Error('Weekly overtime saved; reload payroll before editing again.')
  }
  const validateDraftForReview = () => {
    const errors = []
    const currentWeeklyWorkerIds = new Set(calculatedLines.map((line) => String(line.worker.id)))
    const currentStoredLines = storedLines.filter((line) => currentWeeklyWorkerIds.has(String(line.worker.id)))
    if (!draftRun || draftRun.payment_type !== 'weekly') errors.push(t('payroll.reviewValidationRun'))
    if (draftRun?.weekly_period_start !== monday || draftRun?.weekly_period_end !== saturday || new Date(`${monday}T12:00:00`).getDay() !== 1 || draftRun?.scheduled_payment_date !== saturday) errors.push(t('payroll.reviewValidationPeriod'))
    if (!currentStoredLines.length || currentStoredLines.length !== calculatedLines.length) errors.push(t('payroll.reviewValidationLines'))
    if (staleWeeklyPayrollWorkerIds(currentStoredLines, calculatedLines).length) errors.push(t('payroll.refreshDraftRequired'))
    const invalidAmountLines = currentStoredLines.filter((line) => !Number.isFinite(line.finalAmount) || line.unresolvedDays > 0 || line.missingRateBlocker)
    if (invalidAmountLines.length) errors.push(`${t('payroll.reviewValidationAmounts')}: ${invalidAmountLines.map(payrollWorkerLabel).join(', ')}`)
    const activeAdjustmentLineIds = new Set((data?.payrollAdjustments || []).filter((adjustment) => !adjustment.voided_at).map((adjustment) => String(adjustment.payroll_line_id)))
    if (currentStoredLines.some((line) => activeAdjustmentLineIds.has(String(payrollLineByWorkerId.get(String(line.worker.id))?.id)) && !line.calculationSnapshotHasAdjustments)) errors.push(t('payroll.reviewValidationAdjustments'))
    if (!weeklyPayrollCurrencyTotalsMatch(currentStoredLines, calculatedLines)) errors.push(t('payroll.reviewValidationTotals'))
    return errors
  }
  const weekValidationErrors = draftRun ? validateDraftForReview() : []
  const changeRunStatus = async (nextStatus) => {
    if (!weeklyRun) return
    if (nextStatus === 'reviewed') {
      const errors = validateDraftForReview()
      setReviewErrors(errors)
      if (errors.length) return
    }
    if (nextStatus === 'finalized' && !window.confirm(t('payroll.finalizedConfirmation'))) return
    if (nextStatus === 'paid' && !window.confirm(t('payroll.paidConfirmation', { period: `${monday} → ${saturday}`, dueDate: saturday, total: money(totals.finalAmount, 'CDF') }))) return
    setRunActionSaving(true); setError(''); setMessage('')
    try {
      await setWeeklyPayrollRunStatusRequest({ runId: weeklyRun.id, nextStatus })
      await load()
      setReviewErrors([])
      setMessage(nextStatus === 'reviewed' ? t('payroll.statusReviewed') : nextStatus === 'finalized' ? t('payroll.statusFinalized') : t('payroll.statusDraft'))
    } catch (e) { setError(getErrorMessage(e)) } finally { setRunActionSaving(false) }
  }
  const refreshExistingDraft = async () => {
    const refreshed = await load()
    const refreshedSaturday = weeklyDates(monday).at(-1)
    const existingDraft = refreshed?.runs?.find((run) => run.payment_type === 'weekly'
      && run.status === 'draft'
      && run.weekly_period_start === monday
      && run.weekly_period_end === refreshedSaturday
      && run.scheduled_payment_date === refreshedSaturday)
    if (!existingDraft || !refreshed?.rules) return refreshed
    await persistPayrollDraftRequest({
      paymentType: 'weekly',
      periodStart: monday,
      periodEnd: refreshedSaturday,
      dueDate: refreshedSaturday,
      currency: 'CDF',
      ruleSetId: refreshed.rules.id,
      lines: weeklyLinesFor(refreshed, monday),
    })
    return load()
  }
  const printEveryTeam = () => printRenderedPayrollTables(teamGroups.map(group => ({
    name: group.name, element: [...(allTeamsPrintRef.current?.children || [])].find(node=>node.dataset.payrollPrintTeam === group.id),
  })), { title: t('payroll.weeklyPayrollReport'), metadata: exportMetadata(), language, direction })
  const refreshDraftFromAttendance = async () => {
    if (!draftRun || saving || runActionSaving) return
    setSaving(true); setError(''); setMessage('')
    try {
      const refreshed = await refreshExistingDraft()
      if (refreshed?.runs?.some(run => run.id === draftRun.id && run.status === 'draft')) {
        setReviewErrors([])
        setMessage(t('payroll.draftRefreshedFromAttendance'))
      }
    } catch (cause) { setError(getErrorMessage(cause)) }
    finally { setSaving(false) }
  }
  const saveAttendanceCorrection = async (values) => {
    if (!editingAttendance) return
    setSavingAttendance(true)
    setError('')
    try {
      await updateAttendanceManuallyRequest(editingAttendance, values)
      setEditingAttendance(null)
      const refreshed = await refreshExistingDraft()
      if (refreshed?.runs?.some((run) => run.id === draftRun?.id)) {
        setMessage(t('payroll.draftRefreshedAfterAttendance'))
      }
    } catch (e) { setError(getErrorMessage(e)) } finally { setSavingAttendance(false) }
  }
  const saveSheetEdit = async (line, values) => {
    const term = currentPayrollCompensation(line.worker, new Date().toLocaleDateString('en-CA', {timeZone:'Africa/Kinshasa'})) || {}
    const compensation = values.compensation || {}
    const selectedPaymentType = compensation.paymentType || line.worker.payment_type || 'weekly'
    const compensationChanged = selectedPaymentType !== line.worker.payment_type
      || String(compensation.currencyCode ?? '') !== String(term.currency_code ?? line.currency ?? '')
      || String(compensation.dailyRate ?? '') !== String(term.daily_rate ?? '')
      || String(compensation.monthlySalary ?? '') !== String(term.monthly_salary ?? line.worker.monthly_salary ?? '')
      || String(compensation.monthlyCycleStart ?? '') !== String(term.monthly_payroll_cycle_start_date ?? '')
      || String(compensation.dailyTransportAllowance ?? '') !== String(term.daily_transport_allowance ?? 0)
      || String(compensation.overtimeRate ?? '') !== String(term.overtime_rate_per_hour ?? '')
      || String(compensation.overtimeStartTime ?? '') !== String(term.overtime_start_time ?? '')
    const sundayWasWorked = Boolean(line.sundayPayment && line.sundayPayment.payment_status !== 'cancelled')
    const sundayChanged = Boolean(values.sundayWorked) !== sundayWasWorked
    const targetOvertimeHours = Number(values.overtimeHours)
    const targetTransportAmount = Number(values.transportAmount)
    const adjustmentAmount = Number(values.adjustmentAmount || 0)
    if (!Number.isFinite(targetOvertimeHours) || targetOvertimeHours < 0 || !Number.isFinite(targetTransportAmount) || !Number.isFinite(adjustmentAmount)) {
      setError(t('payroll.adjustmentRequired'))
      return
    }
    const changedDetails = line.details.filter((detail) => values.statuses[detail.date] !== detail.status)
    const overtimeChanged = targetOvertimeHours !== Number(line.overtimeHours || 0)
    if (overtimeChanged && (!Number.isInteger(targetOvertimeHours * 60) || targetOvertimeHours > 144)) { setError('Weekly overtime requires whole minutes, up to 144 hours'); return }
    const transportDifference = numeric(targetTransportAmount - Number(line.transportAmount || 0))
    const changes = [
      ['transport_correction', transportDifference],
      [values.adjustmentType, adjustmentAmount],
    ].filter(([, amount]) => amount !== 0)
    if (!changedDetails.length && !changes.length && !compensationChanged && !sundayChanged && !overtimeChanged) { setEditingWorkerId(''); return }
    if (changes.length && (!draftRun || !payrollLineByWorkerId.get(String(line.worker.id)))) { setError(t('payroll.adjustmentDraftRequired')); return }
    if (changes.length && !String(values.reason || '').trim()) { setError(t('payroll.adjustmentRequired')); return }
    setSavingSheetWorkerId(String(line.worker.id))
    setError('')
    try {
      if (overtimeChanged) await saveWeeklyOvertime({ week: monday, entries: [{ worker_id: line.worker.id, minutes: targetOvertimeHours * 60, expected_version: line.weeklyManualOverrideVersion || 0 }] })
      if (compensationChanged) {
        await saveWorkerPayrollSettingsRequest(line.worker, {
          payment_type: selectedPaymentType,
          currency_code: compensation.currencyCode,
          daily_rate: compensation.dailyRate,
          monthly_salary: compensation.monthlySalary,
          monthly_salary_edited: compensation.monthlySalaryEdited,
          monthly_cycle_edited: compensation.monthlyCycleEdited,
          monthly_payroll_cycle_start_date: compensation.monthlyCycleStart,
          daily_transport_allowance: compensation.dailyTransportAllowance,
          overtime_rate_per_hour: compensation.overtimeRate,
          overtime_start_time: compensation.overtimeStartTime,
          effective_from: compensation.effectiveFrom,
        })
      }
      if (sundayChanged) {
        if (values.sundayWorked) await confirmSundayWorkRequest({
          workerId: line.worker.id,
          workDate: line.sundayDate,
          compensationTermId: compensationChanged ? null : line.term?.id,
        })
        else await cancelSundayWorkRequest(line.sundayPayment.id)
      }
      await Promise.all(changedDetails.map((detail) => saveAttendanceManuallyRequest({
        row: detail.row || null,
        workerId: line.worker.id,
        attendanceDate: detail.date,
        values: { status: values.statuses[detail.date], check_in: values.checkIns?.[detail.date] || detail.row?.check_in || '', check_out: detail.row?.check_out || '' },
      })))
      if (changes.length) {
        const payrollLine = payrollLineByWorkerId.get(String(line.worker.id))
        await Promise.all(changes.map(([adjustmentType, amount]) => createPayrollAdjustmentRequest({ payrollLineId: payrollLine.id, adjustmentType, amount: ['bonus', 'deduction', 'advance'].includes(adjustmentType) ? Math.abs(amount) : amount, reason: String(values.reason).trim() })))
      }
      await refreshExistingDraft()
      setMessage(
        changes.length
          ? t('payroll.adjustmentSaved')
          : compensationChanged
            ? t('payroll.configured')
            : sundayChanged
              ? (values.sundayWorked ? t('payroll.sundayConfirmed') : t('payroll.sundayCancelled'))
              : t('attendance.correctionSaved'),
      )
      setEditingWorkerId('')
    } catch (e) {
      const message = String(e?.message || '')
      setError(/financially processed/i.test(message)
        ? t('payroll.sundayProcessedCannotReverse')
        : /weekly daily rate|Payroll compensation is not configured/i.test(message)
          ? t('payroll.sundayWeeklyRateRequired')
          : getErrorMessage(e))
    } finally { setSavingSheetWorkerId('') }
  }
  const markSundayPaid = async (payment) => {
    if (!payment?.id || payment.payment_status !== 'unpaid' || payment.settled_payroll_run_id) return
    if (!window.confirm(t('payroll.sundayPaidConfirmation'))) return
    setSavingSheetWorkerId(String(payment.worker_id))
    setError('')
    try {
      await markSundayPaymentPaidRequest(payment.id)
      await load()
      setMessage(t('payroll.sundayMarkedPaid'))
    } catch (e) { setError(getErrorMessage(e)) } finally { setSavingSheetWorkerId('') }
  }
  const correctPaidSunday = async (payment) => {
    if (!payment?.id || payment.payment_status !== 'paid') return
    if (!window.confirm(t('payroll.sundayCorrectionConfirmation'))) return
    const reason = window.prompt(t('payroll.sundayCorrectionReasonPrompt'), '')
    if (!String(reason || '').trim()) { setError(t('payroll.sundayCorrectionReasonRequired')); return }
    setSavingSheetWorkerId(String(payment.worker_id))
    setError('')
    try {
      await reversePaidSundayPaymentRequest({ sundayPaymentId: payment.id, reason })
      await load()
      setMessage(t('payroll.sundayCorrected'))
    } catch (e) { setError(getErrorMessage(e)) } finally { setSavingSheetWorkerId('') }
  }
  const exportButtons = (onExport) => <div className="flex flex-wrap gap-2"><button type="button" className="btn-secondary px-3 py-2" onClick={() => onExport('print')}>{t('reports.print')}</button><button type="button" className="btn-secondary px-3 py-2" onClick={() => onExport('pdf')}>{t('reports.pdf')}</button><button type="button" className="btn-secondary px-3 py-2" onClick={() => onExport('excel')}>{t('reports.excel')}</button></div>
  return <section>
    {biometricPending.length>0 && <p role="alert" className="mb-3 rounded bg-amber-50 p-3">توجد مراجعات إضافي بصمة غير محسومة: {biometricPending.length}. <a className="underline" href={`/attendance/overtime-review?date=${monday}`}>مراجعة الوقت الإضافي من البصمة</a></p>}
    {error ? <p className="mb-3 rounded bg-red-50 p-3 text-red-700">{error}</p> : null}
    {message ? <p className="mb-3 rounded bg-emerald-50 p-3 text-emerald-700">{message}</p> : null}
    <div data-weekly-payroll-workflow className="surface-card mb-3 space-y-4 p-4">
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-5">
        <div><p className="text-xs font-bold text-(--muted)">{t('payroll.payrollPeriod')}</p><p className="font-extrabold">{monday} → {saturday}</p></div>
        <div><p className="text-xs font-bold text-(--muted)">{t('common.status')}</p><p className="font-extrabold">{runStatusLabel}</p></div>
        <div><p className="text-xs font-bold text-(--muted)">{t('payroll.workerCount')}</p><p className="font-extrabold">{calculatedLines.length}</p></div>
        <div><p className="text-xs font-bold text-(--muted)">{t('payroll.teamCount')}</p><p className="font-extrabold">{teamGroups.length}</p></div>
        <div><p className="text-xs font-bold text-(--muted)">{t('payroll.remainingBlockers')}</p><p className="font-extrabold">{weekValidationErrors.length}</p></div>
      </div><div className="grid gap-3 md:grid-cols-2">
      <label>{t('payroll.monday')}<input type="date" className="input-base mt-1" value={monday} onChange={(event) => { setMonday(mondayFor(`${event.target.value}T12:00:00`)); setSelectedTeamId(''); setEditingWorkerId(''); setReviewErrors([]) }} /></label>
      <div className="flex flex-wrap items-end gap-2">
        <span className={`status-badge ${weeklyRun?.status === 'finalized' ? 'status-badge--success' : weeklyRun?.status === 'reviewed' ? 'status-badge--warning' : 'status-badge--neutral'}`}>{runStatusLabel}</span>
        {!weeklyRun ? <button className="btn-primary" disabled={saving || loading || runActionSaving} onClick={saveDraft}>{saving ? t('payroll.saving') : t('payroll.saveWeeklyDraft')}</button> : null}
        {draftRun ? <button className="btn-primary" disabled={saving || runActionSaving || weekValidationErrors.length > 0} onClick={() => changeRunStatus('reviewed')}>{t('payroll.submitForReview')}</button> : null}
        {weeklyRun?.status === 'reviewed' ? <><button className="btn-secondary" disabled={runActionSaving} onClick={() => changeRunStatus('draft')}>{t('payroll.returnToDraft')}</button><button className="btn-primary" disabled={runActionSaving} onClick={() => changeRunStatus('finalized')}>{t('payroll.finalize')}</button></> : null}
        {weeklyRun?.status === 'finalized' ? <button className="btn-primary" disabled={runActionSaving} onClick={() => changeRunStatus('paid')}>{t('payroll.markPaid')}</button> : null}
        <button className="btn-secondary" disabled={loading || saving || runActionSaving} onClick={draftRun ? refreshDraftFromAttendance : () => load()}>{t(draftRun ? 'payroll.refreshFromAttendance' : 'payroll.refresh')}</button>
      </div>
    </div></div>
    <PayrollRecoveryLedger entries={data?.payrollRecoveries || []} />
    <PayrollNotes warnings={payrollWarnings} t={t} />
    <PayrollWorkerSearch lines={lines} paymentType="weekly" value={workerSearch} onChange={setWorkerSearch} onSelect={(line) => { setSelectedTeamId(String(line.worker.team_id || 'unassigned')); setEditingWorkerId(String(line.worker.id)) }} t={t} />
    {!selectedTeam ? <div className="mb-3 flex flex-wrap justify-end gap-2"><button type="button" className="btn-primary px-3 py-2" disabled={loading || !teamGroups.length} onClick={printEveryTeam}>{t('payroll.printAllTeams')}</button>{exportButtons(exportAllTeams)}</div> : null}
    <div className="mb-4"><WeeklyPayrollTeamSummary groups={teamGroups} selectedTeamId={selectedTeamId} onSelectTeam={(id) => { setSelectedTeamId(id); setEditingWorkerId('') }} /></div>
    {(reviewErrors.length || weekValidationErrors.length) ? <div className="mb-3 rounded bg-amber-50 p-3 text-amber-900"><p className="font-bold">{t('payroll.reviewValidationFailed')}</p><ul className="mt-2 list-inside list-disc text-sm">{(reviewErrors.length ? reviewErrors : weekValidationErrors).map((item) => <li key={item}>{item}</li>)}</ul></div> : null}
    {selectedTeam ? <div data-weekly-team-review ref={selectedPrintRef}><div className="mb-3 flex flex-wrap items-center justify-between gap-2"><button className="btn-secondary" onClick={() => { setSelectedTeamId(''); setEditingWorkerId('') }}>{t('payroll.back')}</button>{exportButtons(exportTeam)}</div><div className="mb-3 grid gap-2 rounded-xl bg-slate-50 p-4 text-sm sm:grid-cols-3"><p><strong>{t('common.team')}:</strong> {selectedTeam.name}</p><p><strong>{t('payroll.workers')}:</strong> {selectedTeam.lines.length}</p><p className="font-extrabold"><strong>{t('payroll.teamTotal')}:</strong> {amountDue(selectedTeam.amountDueByCurrency)}</p></div><WeeklyPayrollSheet lines={selectedTeam.lines} dates={weeklyDates(monday)} onEdit={setEditingWorkerId} editable={!weeklyRun || weeklyRun.status === 'draft'} onSaveOvertime={saveInlineOvertime} onCorrectNet={setNetEdit} /></div> : <p className="py-3 text-center text-sm font-bold text-(--muted)">{loading ? t('common.loading') : t('payroll.choosePayrollTeam')}</p>}
    {!selectedTeam && <div hidden aria-hidden="true" ref={allTeamsPrintRef} data-payroll-all-teams-print-source>{teamGroups.map(group=><div key={group.id} data-payroll-print-team={group.id}><WeeklyPayrollSheet lines={group.lines} dates={weeklyDates(monday)} onEdit={()=>{}} editable={!weeklyRun || weeklyRun.status === 'draft'} /></div>)}</div>}
    {netEdit&&<WeeklyNetCorrectionEditor line={netEdit} week={monday} onSave={saveNetCorrection} onClose={()=>setNetEdit(null)}/> }
    <WeeklyPayrollWorkerEditPanel line={editingLine} dates={weeklyDates(monday)} hasDraft={Boolean(draftRun)} saving={Boolean(savingSheetWorkerId)} onClose={() => setEditingWorkerId('')} onSave={saveSheetEdit} onMarkSundayPaid={markSundayPaid} onCorrectPaidSunday={correctPaidSunday} />
    <AttendanceEditModal row={editingAttendance} isOpen={Boolean(editingAttendance)} isSaving={savingAttendance} onClose={() => setEditingAttendance(null)} onSave={saveAttendanceCorrection} />
  </section>
}
