import { useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { getErrorMessage } from '../api/axios'
import { getPayrollSettingsWorkersRequest, localIsoDate, saveWorkerPayrollSettingsRequest } from '../api/payrollSettingsApi'
import Modal from '../components/Modal/Modal'
import Table from '../components/Table/Table'
import { useTranslation } from '../i18n/LanguageContext'
import { formatPayrollMoney } from '../utils/payrollCurrency'
import { monthlyDailyValue } from '../utils/payrollCalculations'
import PayrollOperations from '../components/Payroll/PayrollOperations'
import PayrollHistory from '../components/Payroll/PayrollHistory'
import MonthlySalary from './MonthlySalary'

const lastDayOfMonth = (year, monthIndex) => new Date(year, monthIndex + 1, 0).getDate()

const anniversary = (year, monthIndex, anchorDay) => new Date(year, monthIndex, Math.min(anchorDay, lastDayOfMonth(year, monthIndex)))
const formatDate = (date) => date.toLocaleDateString()

const monthlyCycleSummary = (anchorValue) => {
  if (!anchorValue) return null
  const [year, month, day] = anchorValue.split('-').map(Number)
  if (!year || !month || !day) return null
  const today = new Date()
  today.setHours(0, 0, 0, 0)
  let start = anniversary(today.getFullYear(), today.getMonth(), day)
  if (today < start) start = anniversary(today.getFullYear(), today.getMonth() - 1, day)
  const due = anniversary(start.getFullYear(), start.getMonth() + 1, day)
  const end = new Date(due)
  end.setDate(end.getDate() - 1)
  return { day, start, end, due }
}

const latestTermForType = (worker, paymentType) => (worker.payroll_compensation_terms || [])
  .filter((term) => term.payment_type === paymentType)
  .sort((left, right) => String(right.effective_from).localeCompare(String(left.effective_from)))[0] || null

function PayrollSettingsForm({ worker, rules, onSave, saving }) {
  const { t } = useTranslation()
  const term = worker.payroll_compensation || {}
  const [values, setValues] = useState({
    payment_type: worker.payment_type || '',
    currency_code: term.currency_code || '',
    daily_rate: term.daily_rate ?? '',
    monthly_salary: worker.monthly_salary ?? term.monthly_salary ?? '',
    daily_transport_allowance: term.daily_transport_allowance ?? '',
    overtime_rate_per_hour: term.overtime_rate_per_hour ?? '',
    overtime_start_time: term.overtime_start_time || '',
    monthly_payroll_cycle_start_date: term.monthly_payroll_cycle_start_date || '',
    effective_from: localIsoDate(),
  })
  const [compensationDirty, setCompensationDirty] = useState(false)

  const isMonthly = values.payment_type === 'monthly'
  const cycle = monthlyCycleSummary(values.monthly_payroll_cycle_start_date)
  const divisor = Number(rules?.monthly_working_day_divisor || 26)
  const derivedDailyValue = isMonthly ? monthlyDailyValue(values.monthly_salary, divisor) : null
  const paymentTypeChanged = Boolean(worker.payment_type && values.payment_type && worker.payment_type !== values.payment_type)
  const update = (name) => (event) => {
    setCompensationDirty(true)
    setValues((current) => ({ ...current, [name]: event.target.value }))
  }
  const selectPaymentType = (paymentType) => {
    const savedTerm = latestTermForType(worker, paymentType)
    setCompensationDirty(false)
    setValues((current) => ({
      ...current,
      payment_type: paymentType,
      currency_code: savedTerm?.currency_code || '',
      daily_rate: paymentType === 'weekly' ? savedTerm?.daily_rate ?? '' : '',
      monthly_salary: paymentType === 'monthly' ? savedTerm?.monthly_salary ?? worker.monthly_salary ?? '' : '',
      monthly_payroll_cycle_start_date: paymentType === 'monthly' ? savedTerm?.monthly_payroll_cycle_start_date || '' : '',
      daily_transport_allowance: savedTerm?.daily_transport_allowance ?? '',
      overtime_rate_per_hour: savedTerm?.overtime_rate_per_hour ?? '',
      overtime_start_time: savedTerm?.overtime_start_time || '',
    }))
  }

  const baseAmount = isMonthly ? values.monthly_salary : values.daily_rate
  const compensationIncomplete = !values.currency_code
    || !Number.isFinite(Number(baseAmount))
    || Number(baseAmount) <= 0
    || values.daily_transport_allowance === ''
    || (isMonthly && !values.monthly_payroll_cycle_start_date)

  return <form className="space-y-4" onSubmit={(event) => { event.preventDefault(); onSave({ ...values, save_compensation: !paymentTypeChanged || compensationDirty }) }}>
    <p className="rounded-xl bg-slate-50 px-3 py-2 text-sm text-(--muted)">{worker.full_name} · {worker.team_name || '-'}</p>
    <fieldset className="rounded-xl border-2 border-(--primary) bg-blue-50/40 p-4">
      <legend className="px-2 text-base font-extrabold">{t('payroll.paymentType')}</legend>
      <div className="grid grid-cols-2 gap-3">
        {['weekly', 'monthly'].map((paymentType) => <button key={paymentType} type="button" className={values.payment_type === paymentType ? 'btn-primary' : 'btn-secondary'} onClick={() => selectPaymentType(paymentType)}>{t(`payroll.${paymentType}`)}</button>)}
      </div>
      {!values.payment_type ? <p className="mt-2 text-sm font-bold text-amber-700">{t('payroll.paymentTypeRequired')}</p> : null}
    </fieldset>
    {values.payment_type ? <div className="grid gap-4 sm:grid-cols-2">
      <label className="text-sm font-semibold">{t('payroll.currency')}<select className="input-base mt-1" value={values.currency_code} onChange={update('currency_code')}><option value="">—</option><option value="CDF">CDF</option><option value="USD">USD</option></select></label>
      <label className="text-sm font-semibold">{t('payroll.effectiveFrom')}<input type="date" min={localIsoDate()} max={paymentTypeChanged ? localIsoDate() : undefined} className="input-base mt-1" value={values.effective_from} onChange={update('effective_from')} required />{paymentTypeChanged ? <span className="mt-1 block text-xs text-amber-700">{t('payroll.paymentTypeChangeToday')}</span> : null}</label>
      <label className="text-sm font-semibold">{t(isMonthly ? 'payroll.monthlyTransport' : 'payroll.transport')}<input type="number" min="0" step="0.01" className="input-base mt-1" value={values.daily_transport_allowance} onChange={update('daily_transport_allowance')} /></label>
      {isMonthly ? <label className="text-sm font-semibold">{t('payroll.monthlySalary')}<input type="number" min="0" step="0.01" className="input-base mt-1" value={values.monthly_salary} onChange={update('monthly_salary')} /></label> : <label className="text-sm font-semibold">{t('payroll.dailyRate')}<input type="number" min="0" step="0.01" className="input-base mt-1" value={values.daily_rate} onChange={update('daily_rate')} /></label>}
      <label className="text-sm font-semibold">{t('payroll.overtimeRate')}<input type="number" min="0" step="0.01" className="input-base mt-1" value={values.overtime_rate_per_hour} onChange={update('overtime_rate_per_hour')} /></label>
      <label className="text-sm font-semibold">{t('payroll.overtimeStart')}<input type="time" className="input-base mt-1" value={values.overtime_start_time} onChange={update('overtime_start_time')} /></label>
      {isMonthly ? <label className="text-sm font-semibold">{t('payroll.cycleStart')}<input type="date" className="input-base mt-1" value={values.monthly_payroll_cycle_start_date} onChange={update('monthly_payroll_cycle_start_date')} /></label> : null}
    </div> : null}
    {values.payment_type && compensationIncomplete ? <p className="rounded-lg bg-amber-50 px-3 py-2 text-sm font-semibold text-amber-800">{t('payroll.missingConfiguration')}</p> : null}
    {isMonthly && derivedDailyValue != null ? <div className="rounded-xl border border-blue-200 bg-blue-50 p-3 text-sm"><p className="font-bold">{t('payroll.derivedDailyValue')}: {formatPayrollMoney(derivedDailyValue, { currency: values.currency_code, paymentType: 'monthly' })}</p><p className="mt-1 text-xs text-(--muted)">{t('payroll.derivedDailyValueHelp', { divisor })}</p></div> : null}
    {isMonthly && cycle ? <div className="rounded-xl border border-(--border) bg-slate-50 p-3 text-sm"><p>{t('payroll.cycleDay')}: {cycle.day}</p><p>{t('payroll.currentPeriod')}: {formatDate(cycle.start)} — {formatDate(cycle.end)}</p><p>{t('payroll.nextDueDate')}: {formatDate(cycle.due)}</p></div> : null}
    <p className="text-xs text-(--muted)">{t('payroll.effectiveHelp')}</p>
    <button className="btn-primary" disabled={saving || !values.payment_type}>{saving ? t('common.saving') : t('common.save')}</button>
  </form>
}

function PayrollSettings() {
  const { t } = useTranslation()
  const [workers, setWorkers] = useState([])
  const [rules, setRules] = useState(null)
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  const [search, setSearch] = useState('')
  const [paymentFilter, setPaymentFilter] = useState('all')
  const [teamFilter, setTeamFilter] = useState('all')
  const [missingOnly, setMissingOnly] = useState(false)
  const [selectedWorker, setSelectedWorker] = useState(null)

  const load = async () => { setLoading(true); setError(''); try { const result = await getPayrollSettingsWorkersRequest(); setWorkers(result.data); setRules(result.rules) } catch (err) { setError(getErrorMessage(err)) } finally { setLoading(false) } }
  useEffect(() => { load() }, [])

  const teams = useMemo(() => [...new Map(workers.filter((worker) => worker.team?.id).map((worker) => [worker.team.id, worker.team])).values()], [workers])
  const needsConfiguration = (worker) => {
    const term = worker.payroll_compensation
    if (!worker.payment_type || !term || !term.currency_code) return true
    if (worker.payment_type === 'weekly') return term.daily_rate == null
    return worker.monthly_salary == null || !term.monthly_payroll_cycle_start_date
  }
  const filtered = useMemo(() => workers.filter((worker) => {
    const haystack = `${worker.full_name || ''} ${worker.employee_code || ''} ${worker.team_name || ''}`.toLowerCase()
    return (!search || haystack.includes(search.toLowerCase()))
      && (paymentFilter === 'all' || worker.payment_type === paymentFilter)
      && (teamFilter === 'all' || worker.team_id === teamFilter)
      && (!missingOnly || needsConfiguration(worker))
  }), [workers, search, paymentFilter, teamFilter, missingOnly])

  const columns = [
    { key: 'name', header: t('common.worker'), render: (row) => <div><p className="font-bold">{row.full_name}</p><p className="text-xs text-(--muted)">{row.employee_code || '-'}</p></div> },
    { key: 'team', header: t('common.team'), render: (row) => row.team_name || '-' },
    { key: 'type', header: t('payroll.paymentType'), render: (row) => row.payment_type ? t(`payroll.${row.payment_type}`) : <span className="status-badge status-badge--warning">{t('payroll.unspecified')}</span> },
    { key: 'currency', header: t('payroll.currency'), render: (row) => row.payroll_compensation?.currency_code || '-' },
    { key: 'configuration', header: t('payroll.configuration'), render: (row) => needsConfiguration(row) ? <span className="status-badge status-badge--warning">{t('payroll.needsConfiguration')}</span> : <span className="status-badge status-badge--success">{t('payroll.configured')}</span> },
    { key: 'action', header: t('common.actions'), render: (row) => <button className="btn-secondary px-3 py-1" onClick={() => setSelectedWorker(row)}>{t('common.edit')}</button> },
  ]

  const save = async (values) => { if (!selectedWorker) return; setSaving(true); setError(''); try { await saveWorkerPayrollSettingsRequest(selectedWorker, values); setSelectedWorker(null); await load() } catch (err) { setError(getErrorMessage(err)) } finally { setSaving(false) } }

  return <section>
    <div className="mb-5"><h2 className="text-xl font-extrabold">{t('payroll.settingsTitle')}</h2><p className="mt-1 text-sm text-(--muted)">{t('payroll.settingsDescription')}</p></div>
    {error ? <p className="mb-4 rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">{error}</p> : null}
    <div className="surface-card mb-4 grid gap-3 p-4 md:grid-cols-4"><input type="search" className="input-base" value={search} onChange={(event) => setSearch(event.target.value)} placeholder={t('payroll.searchPlaceholder')} /><select className="input-base" value={paymentFilter} onChange={(event) => setPaymentFilter(event.target.value)}><option value="all">{t('payroll.allPaymentTypes')}</option><option value="weekly">{t('payroll.weekly')}</option><option value="monthly">{t('payroll.monthly')}</option></select><select className="input-base" value={teamFilter} onChange={(event) => setTeamFilter(event.target.value)}><option value="all">{t('common.allTeams')}</option>{teams.map((team) => <option key={team.id} value={team.id}>{team.name}</option>)}</select><label className="flex items-center gap-2 text-sm font-semibold"><input type="checkbox" checked={missingOnly} onChange={(event) => setMissingOnly(event.target.checked)} />{t('payroll.showMissing')}</label></div>
    <Table columns={columns} data={filtered} loading={loading} emptyMessage={t('common.noResults')} />
    <Modal isOpen={Boolean(selectedWorker)} title={t('payroll.editSettings')} onClose={() => !saving && setSelectedWorker(null)}>{selectedWorker ? <PayrollSettingsForm worker={selectedWorker} rules={rules} onSave={save} saving={saving} /> : null}</Modal>
  </section>
}

export default function Payroll() {
  const { t } = useTranslation()
  const [section, setSection] = useState('weekly')
  const [historyOpen, setHistoryOpen] = useState(false)
  return <section>
    <header className="surface-card mb-4 flex flex-wrap items-center justify-between gap-4 border border-(--border) p-4">
      <h1 className="text-xl font-extrabold">{t('payroll.operations')}</h1>
      <Link className="btn-primary inline-flex w-full items-center justify-center px-6 py-3 text-base font-bold sm:w-auto" to="/payroll/team-weekly-report">تقرير قبض الفرق</Link>
    </header>
    <div className="mb-4 flex flex-wrap gap-2">
      <button className="btn-secondary" type="button" onClick={() => setHistoryOpen((open) => !open)}>{t('payroll.payrollHistory')}</button>
      <Link className="btn-secondary" to="/payroll/monthly-salary">المعاش الشهري</Link>
      <Link className="btn-secondary" to="/payroll/publication">{t('payroll.manageViewerPublication')}</Link>
      <Link className="btn-secondary" to="/payroll/compensation-review">{t('payroll.printCompensationReview')}</Link>
      <Link className="btn-primary" to="/payroll/sunday">عمل يوم الأحد</Link>
    </div>
    <div className="mb-4 flex flex-wrap gap-2">
      <button type="button" className={section === 'weekly' ? 'btn-primary' : 'btn-secondary'} onClick={() => setSection('weekly')}>{t('payroll.weeklyOperations')}</button>
      <button type="button" className={section === 'monthly' ? 'btn-primary' : 'btn-secondary'} onClick={() => setSection('monthly')}>{t('payroll.monthlyOperations')}</button>
    </div>
    {section === 'weekly' ? <PayrollOperations /> : <MonthlySalary />}
    {historyOpen ? <div className="mt-4"><PayrollHistory /></div> : null}
  </section>
}
