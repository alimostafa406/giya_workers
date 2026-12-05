export function applyWeeklyNetCorrection(line, entries = [], week = '') {
 const entry = entries.find(e => String(e.worker_id) === String(line.worker.id) && e.week_start === week)
 const amount = entry && entry.currency_code === line.currency ? Number(entry.amount) : 0
 const canonical = Math.round((line.canonicalWeeklyNet ?? (Number(line.finalAmount) - Number(line.weeklyNetCorrectionAmount || 0))) * 100) / 100
 const final = Math.round((canonical + amount) * 100) / 100
 if (!Number.isFinite(final)) throw new Error('Invalid weekly correction')
 return {...line, canonicalWeeklyNet:canonical, weeklyNetCorrectionAmount:amount, weeklyNetCorrectionVersion:entry?.version || 0, weeklyNetCorrectionBlocked:final<0, finalAmount:Math.max(0,final)}
}
