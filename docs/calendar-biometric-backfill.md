# Calendar biometric observation backfill

Calendar evidence coverage is separate from scheduled payroll workdays. Startup
schedules one background calendar backfill job alongside the existing previous-workday gate, and
normal attendance cycles retry it every 30 minutes after completion. Device operation locks remain in force; current-day polling and heartbeats are not paused for a multi-date scan. Sunday is never skipped.

Coverage is recorded per completed calendar date and configured device set in
`logs/calendar-coverage-<agent-id>.json`. The successful collection timestamps
are retained in each coverage entry; a current-day heartbeat cannot erase an
older missing date. Missing/invalid state safely triggers a bounded rescan.
`HIKVISION_AGENT_CALENDAR_BACKFILL_DAYS` defaults to 7 and is capped at 31.
The last date is not closed before the overnight attendance tail has finished.
Changing the configured devices invalidates old coverage.

Only complete reads from every device and successfully persisted observations
advance coverage. Partial reads, network errors and failed writes remain
retryable. Canonical `resolved_biometric_event_rows` retains exact device/string
identity, real timestamps and event identities. Inserts use the existing
`device_id,event_identity` conflict key with ignore-duplicates. Restart/replay
is therefore idempotent, including a crash before the checkpoint is written.

Backfill persists observations only. It never invents attendance, absences,
manual decisions or payroll approvals. Existing weekday processing remains
unchanged. Sunday attendance and OT are derived by existing Sunday SQL helpers
from persisted observations; ordinary `attendance` rows are not required.
The Sunday report's existing GET RPC accrues automatic base entitlements, so
recovery verification uses the private read-only evidence helpers instead of
invoking that side-effecting GET or approving anything.

December 6 recovery: both devices completed their reads; 196 observations for
60 exact-mapped workers were inserted. A second canonical insert left all 196
IDs unchanged. SQL derives 35 eligible workers and 59 visible evidence rows;
khonde nzita's four punches precede the canonical 06:30 lower bound. Five
eligible monthly workers still need Sunday fixed-pay configuration. juresse's
274-minute Sunday OT candidate remains unapproved. No ordinary attendance row,
Sunday payment or approval was created by the recovery.
