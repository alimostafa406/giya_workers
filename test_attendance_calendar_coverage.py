import logging
import tempfile
import unittest
from datetime import date, datetime, timezone
from pathlib import Path
from types import SimpleNamespace
from unittest.mock import patch, Mock
from attendance_calendar_coverage import CalendarCoverage, missing_calendar_dates
from hikvision_attendance_agent import AttendanceAgent

class CalendarBackfillTests(unittest.TestCase):
 def test_saturday_stop_monday_restart_includes_sunday(self):
  now=datetime(2026,12,7,8,tzinfo=timezone.utc)
  self.assertEqual(missing_calendar_dates(now,{'2026-12-05':{}},2),[date(2026,12,6)])
 def test_weekdays_and_bounds(self):
  self.assertEqual(missing_calendar_dates(datetime(2026,12,9,8),{},2),[date(2026,12,7),date(2026,12,8)])
  self.assertEqual(len(missing_calendar_dates(datetime(2026,12,9,8),{},500)),31)
 def test_open_tail_is_not_marked_complete(self):
  self.assertNotIn(date(2026,12,6),missing_calendar_dates(datetime(2026,12,7,1),{},2))
 def test_complete_replay_is_not_repeated_and_no_attendance_applied(self):
  with tempfile.TemporaryDirectory() as folder:
   coverage=CalendarCoverage(Path(folder)/'coverage.json',['main','secondary'])
   now=datetime(2026,12,7,8)
   coverage.complete(date(2026,12,5),now,4)
   agent=AttendanceAgent.__new__(AttendanceAgent)
   agent.dry_run=False;agent.agent_id='test';agent.client=object();agent.logger=logging.getLogger('backfill-test')
   rows=[{'event_identity':'exact-original'}]
   agent.persist_observed_biometric_events=Mock(return_value=rows)
   with patch('hikvision_attendance_agent.CalendarCoverage',return_value=coverage),patch('hikvision_attendance_agent.configured_devices',return_value=[SimpleNamespace(device_id='main'),SimpleNamespace(device_id='secondary')]),patch('hikvision_attendance_agent.positive_int_env',return_value=2),patch('hikvision_attendance_agent.local_now',return_value=now),patch('hikvision_attendance_agent.hikvision_events_with_devices',return_value=([{'raw':'unchanged'}],{'main':{'state':'complete'},'secondary':{'state':'complete'}})) as read,patch('hikvision_attendance_agent.load_resolution_data',return_value={}),patch('hikvision_attendance_agent.resolved_biometric_event_rows',return_value=rows),patch('hikvision_attendance_agent.apply_biometric_attendance') as apply:
    self.assertTrue(agent.recover_calendar_observations())
    self.assertTrue(agent.recover_calendar_observations())
    read.assert_called_once();self.assertEqual(read.call_args.args[0],date(2026,12,6))
    agent.persist_observed_biometric_events.assert_called_once();apply.assert_not_called()
 def test_changed_device_inventory_invalidates_coverage(self):
  with tempfile.TemporaryDirectory() as folder:
   c=CalendarCoverage(Path(folder)/'coverage.json',['main'])
   self.assertEqual(c.read(),{})
   c.complete(date(2026,12,6),datetime(2026,12,7,8),196)
   self.assertEqual(CalendarCoverage(c.path,['different-device']).read(),{})

 def test_incomplete_device_and_failed_persistence_are_not_coverage(self):
  for state,persisted in [('partial',[]),('complete',[])]:
   with tempfile.TemporaryDirectory() as folder:
    c=CalendarCoverage(Path(folder)/'coverage.json',['main'])
    now=datetime(2026,12,7,8)
    agent=AttendanceAgent.__new__(AttendanceAgent)
    agent.dry_run=False;agent.agent_id='test';agent.client=object();agent.logger=logging.getLogger('backfill-test')
    agent.persist_observed_biometric_events=Mock(return_value=persisted)
    with patch('hikvision_attendance_agent.CalendarCoverage',return_value=c),patch('hikvision_attendance_agent.configured_devices',return_value=[SimpleNamespace(device_id='main')]),patch('hikvision_attendance_agent.positive_int_env',return_value=1),patch('hikvision_attendance_agent.local_now',return_value=now),patch('hikvision_attendance_agent.hikvision_events_with_devices',return_value=([{}],{'main':{'state':state}})),patch('hikvision_attendance_agent.load_resolution_data',return_value={}),patch('hikvision_attendance_agent.resolved_biometric_event_rows',return_value=[{'identity':'exact'}]):
     self.assertFalse(agent.recover_calendar_observations())
     self.assertEqual(c.read(),{})

 def test_one_background_job_and_no_repeat_after_completion(self):
  agent=AttendanceAgent.__new__(AttendanceAgent)
  agent.dry_run=False;agent.logger=logging.getLogger('backfill-test')
  agent.recover_calendar_observations=Mock(return_value=True)
  agent.schedule_calendar_backfill()
  agent._calendar_backfill_thread.join(timeout=1)
  agent.schedule_calendar_backfill()
  agent.recover_calendar_observations.assert_called_once()

if __name__=='__main__':unittest.main()
