"""Bounded calendar evidence coverage, independent of payroll workdays."""
import json
from datetime import timedelta, time
from pathlib import Path

def missing_calendar_dates(now, covered, limit=7, close_time=time(2)):
    limit = max(1, min(int(limit), 31))
    last = now.date() - timedelta(days=1)
    if now.time().replace(tzinfo=None) < close_time:
        last -= timedelta(days=1)  # The previous date's canonical tail is still open.
    first = now.date() - timedelta(days=limit)
    return [first + timedelta(days=i) for i in range(max(0, (last-first).days+1))
            if (first + timedelta(days=i)).isoformat() not in covered]

class CalendarCoverage:
    def __init__(self, path, devices):
        self.path = Path(path)
        self.devices = sorted(devices)
    def read(self):
        try:
            data = json.loads(self.path.read_text(encoding='utf-8'))
            return data.get('dates', {}) if isinstance(data, dict) and isinstance(data.get('dates'), dict) and data.get('devices') == self.devices else {}
        except (OSError, ValueError, TypeError):
            return {}
    def complete(self, day, now, count):
        dates = self.read()
        dates[day.isoformat()] = {'collected_at': now.isoformat(), 'events': count}
        cutoff = (now.date()-timedelta(days=31)).isoformat()
        dates = {d:v for d,v in dates.items() if d>=cutoff}
        self.path.parent.mkdir(parents=True, exist_ok=True)
        temp = self.path.with_suffix('.tmp')
        temp.write_text(json.dumps({'devices':self.devices,'dates':dates}), encoding='utf-8')
        temp.replace(self.path)
