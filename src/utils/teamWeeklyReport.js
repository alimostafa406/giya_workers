import { applyPayrollAdjustments, weeklyDates } from './payrollCalculations.js'
import { manualExceptionDays } from './manualOvertimeException.js'
import { isNormalPayrollWorkerOnDate, isWeeklyPayrollEligibleWorker, weeklyPayrollPeriodWorkers } from './weeklyPayrollEligibility.js'
import { calculateWeeklyOvertimePay } from './weeklyPayrollOvertime.js'
import { manualReportMinutes } from './weeklyManualOvertime.js'
import { calculateWeeklyPayoutLine } from './weeklyPayoutLines.js'
import { finishPayrollPrint, payrollLandscapePrintCss } from './teamReportPrintLayout.js'
import { outsideWorkTeamMarkers } from './outsideWorkTeamMarkers.js'
export { manualReportMinutes } from './weeklyManualOvertime.js'

const round = (n) => Math.round(n * 100) / 100

export const reportTotals = (lines) => lines.reduce((total, line) => {
  total.workers += 1; total.workDays += line.workDays; total.absentDays += line.absentDays; total.minutes += line.minutes
  const key = line.currency || 'UNCONFIGURED'
  const amounts = total.currencies[key] ||= { basePay: 0, overtimeAmount: 0, transportAmount: 0, lateDeduction: 0, finalAmount: 0 }
  for (const field of Object.keys(amounts).filter(key=>key!=='extraDayAmount'&&key!=='recoveryAmount'&&key!=='weeklyNetCorrectionAmount')) amounts[field] = amounts[field] == null || line[field] == null ? null : round(amounts[field] + line[field])
  if(line.weeklyNetCorrectionAmount || amounts.weeklyNetCorrectionAmount!=null) amounts.weeklyNetCorrectionAmount=round((amounts.weeklyNetCorrectionAmount||0)+Number(line.weeklyNetCorrectionAmount||0))
  if(line.recoveryAmount || amounts.recoveryAmount!=null) amounts.recoveryAmount=round((amounts.recoveryAmount||0)+Number(line.recoveryAmount||0))
  if(line.extraDays) total.extraDays=(total.extraDays||0)+line.extraDays
  if(line.extraDayAmount || amounts.extraDayAmount != null) amounts.extraDayAmount=round((amounts.extraDayAmount||0)+Number(line.extraDayAmount||0))
  return total
}, { workers: 0, workDays: 0, absentDays: 0, minutes: 0, currencies: {} })

// Read-only projection. Attendance/wage classification remains in the existing
// payroll engine. This report excludes Sunday carry from every Net projection;
// canonical payouts, Sunday ledgers and saved snapshots are never changed.
export function teamWeeklyReport(data, monday) {
  const dates = weeklyDates(monday), end = dates.at(-1)
  const periodWorkers = weeklyPayrollPeriodWorkers(data, monday, end)
  const run = data.runs?.find((r) => r.payment_type === 'weekly' && r.weekly_period_start === monday && r.weekly_period_end === end)
  const stored = (data.payrollLines || []).filter((line) => line.payroll_run_id === run?.id)
  const locked = run && run.status !== 'draft'
  const frozenPopulation = stored.some((line) => line.attendance_summary_snapshot?.weekly_payout_source_version === 3)
  // Old snapshots do not retain manual-entry provenance. Never silently
  // substitute today's attendance or call biometric overtime "manual".
  if (locked && stored.some((s) => s.attendance_summary_snapshot?.manual_overtime_source_version !== 1
    && (Number(s.overtime_hours) !== 0 || Number(s.overtime_amount) !== 0))) {
    return { unavailable: 'هذا الأسبوع محفوظ وغير قابل للتغيير؛ اللقطة القديمة لا تتضمن تفصيل مصدر الإضافي اليدوي. لا يمكن إعادة احتسابها من البيانات الحالية.', groups: [], lines: [], run }
  }
  const lines = locked ? stored.map((s) => {
    const minutes = s.attendance_summary_snapshot?.payable_overtime_source_version === 2
      ? Number(s.calculation_snapshot?.evening_overtime_minutes ?? Number(s.overtime_hours) * 60)
      : s.attendance_summary_snapshot?.weekly_manual_overtime_override_minutes ?? (s.attendance_summary_snapshot?.days || []).filter((d) => dates.includes(d.date)).reduce((sum, day) => sum + manualReportMinutes(day), 0)
    const overtime = calculateWeeklyOvertimePay({ eveningOvertimeMinutes: minutes, overtimeHourlyRate: s.compensation_snapshot?.overtime_rate_per_hour,manualExceptionDays:manualExceptionDays(s.attendance_summary_snapshot?.payable_overtime_days) })
    const monthlyOvertimeOnly = s.payment_type_snapshot === 'monthly'
    const extraDayAmount=Number(s.calculation_snapshot?.extra_day_amount || 0), extraDays=Number(s.calculation_snapshot?.extra_days || 0)
    const weeklyNetCorrectionAmount=Number(s.calculation_snapshot?.weekly_net_correction_amount || 0)
    const recoveryAmount = Number(s.calculation_snapshot?.recovery_amount || 0)
    const lateDeduction = Number(s.calculation_snapshot?.late_deduction || 0)
    const transportAmount = Number(s.transport_amount || 0)
    const sundayCarryAmount=Number(s.calculation_snapshot?.sunday_carry_amount || 0)
    const basePay = monthlyOvertimeOnly ? 0 : round(Number(s.final_amount) - Number(s.overtime_amount || 0) - transportAmount + lateDeduction + recoveryAmount - extraDayAmount - sundayCarryAmount - weeklyNetCorrectionAmount)
    const overtimeAmount = overtime.missingRateBlocker ? null : s.attendance_summary_snapshot?.payable_overtime_source_version === 2 ? Number(s.overtime_amount || 0) : overtime.overtimePay ?? 0
    return {
      worker: { ...(data.workers || []).find((w) => String(w.id) === String(s.worker_id)), ...s.attendance_summary_snapshot?.worker_identity_snapshot, id: s.worker_id, full_name: s.worker_name_snapshot, payment_type: s.payment_type_snapshot },
      currency: s.currency_code_snapshot, workDays: Number(s.present_days) + Number(s.half_days) * Number(s.rule_snapshot?.half_day_multiplier ?? .5),
      absentDays: Number(s.absent_days), minutes, overtimeAmount, transportAmount, lateDeduction, recoveryAmount, weeklyNetCorrectionAmount, extraDayAmount, extraDays, basePay, monthlyOvertimeOnly,
      extraDayPremiums: s.attendance_summary_snapshot?.extra_day_premiums || [],
      details: s.attendance_summary_snapshot?.days || [],
      weeklyManualOverrideMinutes: s.attendance_summary_snapshot?.weekly_manual_overtime_override_minutes ?? null,
      payableOvertimeDays: s.attendance_summary_snapshot?.payable_overtime_days
        || (s.attendance_summary_snapshot?.manual_overtime_source_version === 1
          ? (s.attendance_summary_snapshot.days || []).map(day => ({ date: day.date, source: 'daily_manual', minutes: manualReportMinutes(day) })) : []),
      finalAmount: overtimeAmount == null ? null : round(basePay + transportAmount + overtimeAmount + extraDayAmount - lateDeduction - recoveryAmount + weeklyNetCorrectionAmount), unresolved: overtime.missingRateBlocker,
    }
  }) : periodWorkers.filter((worker) => isWeeklyPayrollEligibleWorker(worker, end)).map((worker) => {
    const line = calculateWeeklyPayoutLine(data, monday, worker)
    const saved = stored.find((s) => String(s.worker_id) === String(worker.id))
    // Non-OT canonical adjustments still form part of base payable. OT
    // corrections outside the manual-entry path are not payable in this report.
    const adjusted = applyPayrollAdjustments(line, (data.payrollAdjustments || []).filter((a) => a.payroll_line_id === saved?.id && a.adjustment_type !== 'overtime_correction'))
    const minutes = line.eveningOvertimeMinutes
    const overtime = calculateWeeklyOvertimePay({ eveningOvertimeMinutes: minutes, overtimeHourlyRate: line.term?.overtime_rate_per_hour,manualExceptionDays:manualExceptionDays(line.payableOvertimeDays) })
    const configured = line.term?.daily_rate != null && line.term.daily_rate !== '' && line.term?.daily_transport_allowance != null && line.currency
    const extraDayAmount=line.extraDayAmount||0, extraDays=line.extraDays||0, sundayCarryAmount=line.sundayCarryAmount||0
    const lateDeduction = line.lateDeduction || 0
    const weeklyNetCorrectionAmount=Number(adjusted.weeklyNetCorrectionAmount || 0)
    const recoveryAmount = adjusted.recoveryAmount || 0
    const transportAmount = adjusted.transportAmount
    const basePay = configured ? round(adjusted.finalAmount - adjusted.overtimeAmount - transportAmount + lateDeduction + recoveryAmount - extraDayAmount - sundayCarryAmount - weeklyNetCorrectionAmount) : null
    const overtimeAmount = overtime.missingRateBlocker ? null : overtime.overtimePay ?? 0
    return { worker, currency: line.currency, workDays: line.presentDays + line.halfDays * Number(data.rules?.half_day_multiplier ?? .5),
      absentDays: line.absentDays, minutes, basePay, overtimeAmount, transportAmount, lateDeduction, recoveryAmount, weeklyNetCorrectionAmount, extraDayAmount, extraDays, details: line.details,
      weeklyManualOverrideMinutes: line.weeklyManualOverrideMinutes, payableOvertimeDays: line.payableOvertimeDays,
      finalAmount: basePay == null || overtimeAmount == null ? null : round(basePay + transportAmount + overtimeAmount + extraDayAmount - lateDeduction - recoveryAmount + weeklyNetCorrectionAmount),
      unresolved: line.extraDayConflict || !configured || overtime.missingRateBlocker || line.unresolvedDays > 0 }
  })
  // Monthly salary/cycle/deductions are deliberately never evaluated here.
  // Reuse canonical attendance/transport rules, with zero monthly base wage.
  const included = new Set(lines.map((line) => String(line.worker.id)))
  const monthlyLines = (locked && frozenPopulation ? [] : periodWorkers).filter((worker) => worker.payment_type === 'monthly'
    && isNormalPayrollWorkerOnDate(worker, end) && !included.has(String(worker.id))).map((worker) => {
    const effective = calculateWeeklyPayoutLine({ ...data, outsideWorkMovements: locked ? [] : data.outsideWorkMovements }, monday, worker)
    const term = effective.term, attendanceLine = effective
    // Legacy locked weeks retain their old OT-only supplement behavior. New
    // transport is never added retrospectively to a frozen payroll population.
    const extraDayAmount=locked?0:effective.extraDayAmount||0, extraDays=locked?0:effective.extraDays||0
    const weeklyNetCorrectionAmount=locked?0:Number(effective.weeklyNetCorrectionAmount || 0)
    const recoveryAmount = locked ? 0 : effective.recoveryAmount || 0
    const lateDeduction = locked ? 0 : effective.lateDeduction || 0
    const transportAmount = locked ? 0 : effective.transportAmount
    const overtimeAmount = effective.eveningOvertimeMinutes === 0 ? 0
      : effective.missingRateBlocker || !term.currency_code ? null : effective.overtimeAmount
    return { worker, currency: term.currency_code, monthlyOvertimeOnly: true,
      workDays: attendanceLine.presentDays + attendanceLine.halfDays * Number(data.rules?.half_day_multiplier ?? .5),
      absentDays: attendanceLine.absentDays, minutes: effective.eveningOvertimeMinutes, details: attendanceLine.details,
      weeklyManualOverrideMinutes: effective.weeklyManualOverrideMinutes, payableOvertimeDays: effective.payableOvertimeDays,
      basePay: 0, overtimeAmount, transportAmount, lateDeduction, recoveryAmount, weeklyNetCorrectionAmount, extraDayAmount, extraDays,
      finalAmount: overtimeAmount == null || (transportAmount > 0 && !term.currency_code) ? null : round(transportAmount + overtimeAmount + extraDayAmount - lateDeduction - recoveryAmount + weeklyNetCorrectionAmount),
      unresolved: effective.extraDayConflict || effective.missingRateBlocker || (!term.currency_code && (transportAmount > 0 || effective.eveningOvertimeMinutes > 0)) }
  // Do not add new zero-value population to old locked payroll snapshots.
  }).filter((line) => !locked || line.minutes > 0 || line.transportAmount > 0)
  lines.push(...monthlyLines)
  const groups = [...new Set(lines.map((l) => String(l.worker.team_id || 'unassigned')))].map((id) => {
    const teamLines = lines.filter((l) => String(l.worker.team_id || 'unassigned') === id)
    return { id, name: teamLines[0].worker.team_name || teamLines[0].worker.team?.name || 'بدون فريق', lines: teamLines, totals: reportTotals(teamLines) }
  })
  // Separate informational visitors from payable lines, counts and totals.
  // Saved payroll rows and their financial team identity are never regrouped.
  for (const markerGroup of outsideWorkTeamMarkers(data.workers, data.outsideWorkMovements, dates, data.teams)) {
    let group = groups.find((item) => item.id === markerGroup.id)
    if (!group) {
      group = { id: markerGroup.id, name: markerGroup.name, lines: [], totals: reportTotals([]) }
      groups.push(group)
    }
    group.outsideWorkMarkers = markerGroup.workers
  }
  groups.sort((a, b) => a.name.localeCompare(b.name))
  return { lines, groups, totals: reportTotals(lines), run, locked, hasLiveMonthlyOvertime: locked && monthlyLines.length > 0 }
}

export const teamReportPrintCss = `@page{size:A4 landscape;margin:7mm}
*{box-sizing:border-box}html,body{width:100%;max-width:none;min-width:0;height:auto;min-height:0;margin:0;padding:0}
body{font:10pt/1.2 Arial,Tahoma,sans-serif;color:#172033}
.team-report-all,.team-report-content,.team-report-content .overflow-x-auto{display:block;width:100%;max-width:none;min-width:0;height:auto;min-height:0;margin:0;padding:0;overflow:visible}
h1{font-size:14pt;margin:0 0 1mm}h2{font-size:12pt;margin:1mm 0}p{margin:0 0 1mm}
table{width:100%;max-width:none;min-width:0;table-layout:fixed;border-collapse:collapse;margin:2mm 0 0}
th,td{border:1px solid #64748b;padding:1mm .7mm;font-size:10pt;line-height:1.2;text-align:start;vertical-align:middle;white-space:normal;overflow-wrap:anywhere}
td:not(:first-child),thead th:not(:first-child){text-align:center}thead th{font-size:9.5pt;background:#f1f5f9}
.team-report-team th:nth-child(1){width:14%}
.team-report-team th:nth-child(n+2):nth-child(-n+7){width:5%}
.team-report-team th:nth-child(8){width:10%}.team-report-team th:nth-child(9){width:5%}
.team-report-team th:nth-child(10){width:10%}.team-report-team th:nth-child(11){width:13%}
.team-report-team th:nth-child(12){width:8%}.team-report-team th:nth-child(13){width:10%}
.team-report-summary th:first-child{width:20%}
.team-report-double,.team-report-double-total{display:inline-flex;flex-wrap:wrap;justify-content:center;gap:.3mm}.team-report-double span,.team-report-double bdi,.team-report-double-total span,.team-report-double-total bdi{white-space:nowrap}
thead{display:table-header-group}tfoot{display:table-row-group;break-inside:avoid;page-break-inside:avoid}
tfoot th,tfoot td{font-weight:800;background:#e2e8f0;border-top:2px solid #64748b}tfoot bdi{display:block}
tr{break-inside:avoid;page-break-inside:avoid}bdi{white-space:normal;unicode-bidi:isolate}small{display:block;font-size:9.5pt}
h1,h2{break-after:avoid}.team-report-header{break-inside:avoid;page-break-inside:avoid;break-after:avoid;page-break-after:avoid}
.team-report-team+.team-report-team,.team-report-summary{break-before:page;page-break-before:always}
tbody tr:last-child{break-after:avoid;page-break-after:avoid}
${payrollLandscapePrintCss}
@media print{html,body,.team-report-all,.team-report-content,table{width:100%;max-width:none;min-width:0;height:auto;min-height:0;margin:0;padding:0}.team-report-controls,button,input,select,[hidden]{display:none!important}}`
export function printTeamReport(element, { language = document.documentElement.lang || 'ar', title = element?.querySelector?.('h1')?.textContent || '' } = {}) {
  if (!element) return false
  const popup = window.open('', '_blank')
  if (!popup) return false
  const locale = ['ar', 'fr', 'en'].includes(language) ? language : 'en'
  const escapedTitle = String(title).replace(/[&<>"']/g, (character) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[character]))
  popup.document.open?.()
  popup.document.write(`<!doctype html><html lang="${locale}" dir="${locale === 'ar' ? 'rtl' : 'ltr'}"><head><meta charset="utf-8"><title>${escapedTitle}</title><style>${teamReportPrintCss}</style></head><body>${element.innerHTML}</body></html>`)
  popup.document.close()
  finishPayrollPrint(popup)
  return true
}
