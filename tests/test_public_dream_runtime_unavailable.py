"""Dream lookup must preserve the existing runtime-unavailable HTTP contract."""
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

from fastapi.testclient import TestClient

from tianji_kb.api import create_app
from tianji_kb.rag_context import RetrievalUnavailable
from tianji_kb.runtime_catalog import RuntimeUnavailable


class PublicDreamRuntimeUnavailableTests(unittest.TestCase):
    def setUp(self):
        self.directory = tempfile.TemporaryDirectory()
        self.addCleanup(self.directory.cleanup)
        self.client = TestClient(create_app(
            admin_read_token='isolated-test',
            admin_db_path=Path(self.directory.name) / 'admin.db',
        ), raise_server_exceptions=False)
        self.client.__enter__()
        self.addCleanup(self.client.__exit__, None, None, None)

    def test_runtime_unavailable_preserves_global_503_contract(self):
        for endpoint in ('culture', 'interpret'):
            with self.subTest(endpoint=endpoint), patch(
                'tianji_kb.api.retrieve_dream_culture',
                side_effect=RuntimeUnavailable('Production runtime is stale; rebuild required'),
            ) as retrieve:
                response = self.client.post('/api/v1/dream/' + endpoint, json={
                    'dream_text': '我梦见一座桥横跨大河',
                })
                self.assertEqual(response.status_code, 503)
                self.assertEqual(response.json()['detail']['code'], 'runtime_unavailable')
                retrieve.assert_called_once_with('我梦见一座桥横跨大河')

    def test_existing_error_semantics_not_broadened(self):
        faults = [
            (RetrievalUnavailable('unavailable'), 503, 'reviewed_retrieval_unavailable'),
            (ValueError('invalid'), 422, 'invalid_dream_input'),
            (TypeError('invalid'), 422, 'invalid_dream_input'),
            (RuntimeError('unexpected'), 500, None),
        ]
        for endpoint in ('culture', 'interpret'):
            for failure, expected_status, expected_code in faults:
                with self.subTest(endpoint=endpoint, failure=type(failure).__name__), patch(
                    'tianji_kb.api.retrieve_dream_culture', side_effect=failure,
                ):
                    response = self.client.post('/api/v1/dream/' + endpoint, json={
                        'dream_text': '我梦见一座桥横跨大河',
                    })
                    self.assertEqual(response.status_code, expected_status)
                    if expected_code:
                        self.assertEqual(response.json()['detail']['code'], expected_code)

    def test_invalid_input_stays_422_without_retrieval(self):
        for endpoint in ('culture', 'interpret'):
            for invalid in ('', 'a', '  ', '字' * 501, 23, None):
                with self.subTest(endpoint=endpoint, input_type=type(invalid).__name__), patch(
                    'tianji_kb.api.retrieve_dream_culture',
                ) as retrieve:
                    response = self.client.post('/api/v1/dream/' + endpoint, json={
                        'dream_text': invalid,
                    })
                    self.assertEqual(response.status_code, 422)
                    retrieve.assert_not_called()


if __name__ == '__main__':
    unittest.main()
