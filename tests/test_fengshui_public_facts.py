"""Public shape tests with synthetic records, no sealed knowledge needed."""
import unittest
from unittest.mock import patch
from tianji_kb.fengshui_public import compass_inputs, compass_facts
from tianji_kb.runtime_catalog import RuntimeUnavailable

NAMES = '子癸丑艮寅甲卯乙辰巽巳丙午丁未坤申庚酉辛戌乾亥壬'


def record(degrees):
    i = int(((degrees + 7.5) % 360) // 15)
    center = i * 15
    return dict(mountain=NAMES[i], element='test', direction='test',
                center_degrees=center, start_degrees=(center-7.5)%360,
                end_degrees=(center+7.5)%360, wraps_zero=i==0,
                opposite={'mountain': NAMES[(i+12)%24]}, private='never-release')


class CompassPublicTest(unittest.TestCase):
    @patch('tianji_kb.fengshui_public.mountain_at', side_effect=record)
    def test_lookup_and_allowlist(self, _):
        for i, name in enumerate(NAMES):
            self.assertEqual(compass_inputs({'mountain': name}), {'degrees': i*15})
            degree = i*15
            row = record(degree)
            facts = compass_facts(dict(degrees=degree, mountain=name, mountain_element='test',
                                      opposite=row['opposite']['mountain'], period=None))
            self.assertEqual(facts['sector'], {k:v for k,v in row.items() if k not in ('private','opposite')})
            self.assertEqual(facts['opposite_sector']['mountain'], row['opposite']['mountain'])
            self.assertIsNone(facts['period'])

    @patch('tianji_kb.fengshui_public.mountain_at', side_effect=record)
    def test_reject_input_and_source_mismatch(self, _):
        for inputs in [{'mountain':'不明'}, {'mountain':1}, {'mountain':'子','degrees':0},
                       {'mountain':'子','year':2024}, {'mountain':None}]:
            with self.assertRaises(ValueError):
                compass_inputs(inputs)
        self.assertEqual(compass_inputs({'degrees':-0.1}), {'degrees':-0.1})
        with self.assertRaises(RuntimeUnavailable):
            compass_facts(dict(degrees=0, mountain='午', mountain_element='test', opposite='午'))

    @patch('tianji_kb.fengshui_public.mountain_at', side_effect=OSError)
    def test_missing_source_fails_closed(self, _):
        with self.assertRaises(RuntimeUnavailable):
            compass_inputs({'mountain':'子'})
