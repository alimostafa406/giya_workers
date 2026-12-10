import {adjustmentColumns,weeklyVisibleAdjustments} from './WeeklyPayrollAdjustments'
import { displayLabels } from './PayrollTablePresentation'
import { useMemo } from 'react'
import { useTranslation } from '../../i18n/LanguageContext'
import { formatPayrollMoney } from '../../utils/payrollCurrency'
import { weeklyPayrollTeamSummary, weeklySummaryNet } from '../../utils/weeklyPayrollTeamSummary'
import PayrollTeamCards from './PayrollTeamCards'

export default function WeeklyPayrollTeamSummary({ groups, selectedTeamId = '', onSelectTeam }) {
  const { t, language } = useTranslation()
  const summaryGroups = useMemo(() => groups.map(group => ({ ...group, lines: group.lines.map(line => ({ ...line, finalAmount: weeklySummaryNet(line) })) })), [groups])
  const summary = useMemo(() => weeklyPayrollTeamSummary(groups), [groups])
  const values = (byCurrency, key, hideZero = false) => {
    const entries = summary.currencies.filter((currency) => !hideZero || Number(byCurrency[currency]?.[key] || 0) !== 0)
    return entries.length ? entries.map((currency) => <span className="block" dir="ltr" key={currency}>{formatPayrollMoney(byCurrency[currency]?.[key] || 0, { currency, paymentType: 'weekly' })}</span>) : '—'
  }

  const columns=adjustmentColumns(groups.flatMap(group=>group.lines))
  const adjustmentValues=(lines,column)=>summary.currencies.map(currency=><span className="block" dir="ltr" key={currency}>{formatPayrollMoney(lines.filter(line=>(line.currency||line.term?.currency_code||'CDF')===currency).reduce((sum,line)=>sum+weeklyVisibleAdjustments(line)[column.key]*(column.key==='deductions'?-1:1),0),{currency,paymentType:'weekly'})}</span>)
  if (selectedTeamId) return null

  return <>
    <div className="mb-4"><PayrollTeamCards groups={summaryGroups} onOpenTeam={onSelectTeam} /></div>
    <div className="weekly-team-summary-wrap"><table className="weekly-team-summary"><thead><tr><th>{t('payroll.summaryNumber')}</th><th className="summary-team">{t('payroll.summaryTeam')}</th><th>{t('payroll.summaryEffectif')}</th><th>{t('payroll.summaryWorkDayPay')}</th><th>{t('payroll.transport')}</th><th>{t('payroll.summaryOvertime')}</th><th>{(displayLabels[language] || displayLabels.en).doubleOvertime}</th>{columns.map(column=><th key={column.key}>{column.label}</th>)}<th>{t('payroll.total')}</th></tr></thead><tbody>{summary.rows.map((row) => <tr key={row.id}><td>{row.index}</td><td className="summary-team"><span className="font-extrabold">{row.name}</span></td><td>{row.workers}</td><td>{values(row.byCurrency, 'workDayPay')}</td><td>{values(row.byCurrency, 'transport', true)}</td><td>{values(row.byCurrency, 'overtime', true)}</td><td>{values(row.byCurrency, 'doubleOvertime', true)}</td>{columns.map(column=><td key={column.key}>{adjustmentValues(groups.find(group=>group.id===row.id)?.lines||[],column)}</td>)}<td className="summary-final">{values(row.byCurrency, 'total', true)}</td></tr>)}</tbody><tfoot><tr><th colSpan="2">{t('payroll.total')}</th><th>{summary.totals.workers}</th><th>{values(summary.totals.byCurrency, 'workDayPay')}</th><th>{values(summary.totals.byCurrency, 'transport', true)}</th><th>{values(summary.totals.byCurrency, 'overtime', true)}</th><th>{values(summary.totals.byCurrency, 'doubleOvertime')}</th>{columns.map(column=><th key={column.key}>{adjustmentValues(groups.flatMap(group=>group.lines),column)}</th>)}<th>{values(summary.totals.byCurrency, 'total')}</th></tr></tfoot></table></div>
  </>
}
