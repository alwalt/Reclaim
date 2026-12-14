from pathlib import Path
from tempfile import TemporaryDirectory
from unittest.mock import patch
import json
import sqlite3
import time
import unittest

import integrations
import preferences
import system_status as monitor
import test_dashboard
import weather
from test_weather import fixture, NOW


class Health(unittest.TestCase):
    setUp = test_dashboard.Dashboard.setUp
    session = test_dashboard.Dashboard.session

    def test_session_and_privacy(self):
        self.assertEqual(self.client.get('/dashboard/system').status_code, 401)
        headers = self.session()
        with integrations.exclusive(self.path):
            integrations.save_key(self.path, 'private-token')
        with patch.object(monitor, 'urlopen') as fetch:
            response = self.client.get('/dashboard/system', headers=headers)
            fetch.assert_not_called()
        self.assertEqual(response.status_code, 200)
        self.assertNotIn('private-token', response.text)
        self.assertNotIn(str(self.path), response.text)
        self.assertTrue(response.json()['rows'])
        self.assertEqual(self.client.get('/dashboard/system', headers={**headers, 'Origin':'https://other.test'}).status_code, 403)

    def test_reports(self):
        state = self.client.get('/dashboard/settings', headers=self.session()).json()
        cfg = state['config']
        state['day'] = preferences.learning_day(cfg, NOW).isoformat()
        state['counts'].update(history=5, wikipedia=5, word=1)
        db = sqlite3.connect(self.path / monitor.runtime.DB.name)
        self.addCleanup(db.close)
        weather.refresh(db, fixture, NOW)

        def rows():
            data = monitor.report(db, self.path, state, NOW)
            return {row['name']: row['level'] for row in data['rows']}

        result = rows()
        self.assertEqual(result['Readwise'], 'off')
        for name in ['History', 'Wikipedia', 'Vocabulary', 'Weather', 'Air quality', 'Weekly outlook']:
            self.assertEqual(result[name], 'ok')
        state['counts'].update(history=0, wikipedia=0, word=0)
        cfg.update(show_history=False, word=0)
        integrations.write(db, 'daily_status', dict(day=state['day'], failed=['wikipedia']))
        integrations.write(db, 'weather_status', dict(identity=monitor.runtime.WEATHER_ID, failed=['forecast']))
        state['integrations'].update(connected=True, sync='failed')
        integrations.write(db, 'sync_auth_error', True)
        result = rows()
        self.assertEqual(result['Readwise'], 'error')
        self.assertEqual(result['History'], 'off')
        self.assertEqual(result['Vocabulary'], 'off')
        self.assertEqual(result['Wikipedia'], 'warning')
        self.assertEqual(result['Weather'], 'warning')
        cfg['show_weather'] = False
        self.assertEqual(rows()['Weather'], 'off')
        state['integrations'].update(sync='completed', result={'finished': NOW-100000})
        self.assertEqual(rows()['Readwise'], 'warning')

    def test_snapshot(self):
        with patch.object(monitor, 'SNAPSHOT', self.path/'cards.json'):
            self.assertEqual(monitor.feed(NOW, 10)[0], 'warning')
            for age, level in [(0,'ok'), (1300,'warning'), (90000,'error')]:
                monitor.SNAPSHOT.write_text(json.dumps(dict(generated=NOW-age, cards=[],
                                                            deployment=monitor.runtime.DISPLAY_ID)))
                self.assertEqual(monitor.feed(NOW, 10)[0], level)
            with patch.object(monitor.runtime, 'LIVE', True), patch.object(
                    monitor.socket, 'create_connection', side_effect=ConnectionRefusedError):
                self.assertIn('listener', monitor.feed(NOW, 10)[1])

    def test_resources(self):
        with patch.object(monitor.shutil, 'disk_usage') as disk:
            for mb, level in [(42, 'error'), (320, 'warning'), (800, 'ok')]:
                disk.return_value = (4096*1024**2, 0, mb*1024**2)
                self.assertEqual(monitor.storage(self.path)[0], level)
        with patch.object(monitor.subprocess, 'run') as run:
            for days, level in [(-1, 'error'), (28, 'warning'), (50, 'ok')]:
                run.return_value.stdout = time.strftime('notAfter=%b %d %H:%M:%S %Y GMT', time.gmtime(NOW+days*86400))
                self.assertEqual(monitor.certificate(NOW)[0], level)


class Updates(unittest.TestCase):
    def test_cache(self):
        with TemporaryDirectory() as tmp, patch.object(monitor, 'urlopen') as fetch, patch.object(
                monitor, 'RELEASE', 'v0.9.10'):
            folder = Path(tmp)
            fetch.return_value.__enter__.return_value.read.return_value = b'{"tag_name":"v0.10.0"}'
            monitor.check_release(folder, NOW)
            monitor.check_release(folder, NOW + 86399)
            self.assertEqual(fetch.call_count, 1)
            self.assertTrue(monitor.software(folder, NOW)['available'])
            with patch.object(monitor, 'RELEASE', 'v0.11.0'):
                self.assertTrue(monitor.software(folder, NOW)['ahead'])
                self.assertFalse(monitor.software(folder, NOW)['available'])
            fetch.side_effect = TimeoutError()
            monitor.check_release(folder, NOW + 86400)
            monitor.check_release(folder, NOW + 86401)
            self.assertEqual(fetch.call_count, 2)
            result = monitor.software(folder, NOW + 86401)
            self.assertTrue(result['failed'])
            self.assertEqual(result['latest'], 'v0.10.0')
            self.assertEqual(result['checked'], NOW)
            self.assertIsNone(monitor.version('v0.10.0-rc1'))
