import { useTranslation } from '../../i18n/LanguageContext'
import { fullExtraDayLabel, payrollDayPresentation } from '../../utils/teamWeeklyReportDayOvertime'
import './PayableAttendanceDay.css'

// Shared screen/print presentation only; the canonical attendance and pay ledger is unchanged.
export default function PayableAttendanceDay({ line, date, statusText }) {
  const {language}=useTranslation()
  const extraDay=fullExtraDayLabel(line,date,language)
  const reviewText=language==='ar' ? extraDay.replace(/^\u064a\u0648\u0645 \u0625\u0636\u0627\u0641\u064a (\u0645\u062d\u0648\u0644)/,'$1') : extraDay
  const { status, duration } = payrollDayPresentation(line, date, statusText)
  return <span data-payroll-day>
    <span data-payroll-day-status>{status}{duration && <> <bdi dir="ltr">{duration}</bdi></>}</span>
    {extraDay&&<small data-payroll-day-review>{reviewText}</small>}
  </span>
}
