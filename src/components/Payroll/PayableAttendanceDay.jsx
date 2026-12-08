import { useTranslation } from '../../i18n/LanguageContext'
import { fullExtraDayLabel, payrollDayPresentation } from '../../utils/teamWeeklyReportDayOvertime'

// Shared by the operational payroll table and canonical team report. Both
// screen and print clone this same content; no clocks or totals are recalculated.
export default function PayableAttendanceDay({ line, date, statusText }) {
  const {language}=useTranslation()
  const extraDay=fullExtraDayLabel(line,date,language)
  const { status, duration } = payrollDayPresentation(line, date, statusText)
  return <><span>{status}</span>{duration && <> <bdi dir="ltr" style={{ whiteSpace: 'nowrap' }}>{duration}</bdi></>}{extraDay&&<span> + {extraDay}</span>}</>
}
