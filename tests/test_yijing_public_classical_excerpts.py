"""Public-only synthetic corpus contract: no sealed text read or rule promotion."""
import copy
import unittest
from unittest.mock import patch
from fastapi.testclient import TestClient
from tianji_kb.api import create_app
from tianji_kb.operations.liuyao_chart import _classical_reading

SCOPE = 'verbatim_classical_hexagram_text_not_a_verdict'


def corpus():
    return {i: {'number': i, 'full_name': f'合成卦{i}', 'judgment': f'合成卦辞{i}',
                'image': f'合成象辞{i}', 'lines': [dict(position=f'位{j}',text=f'合成爻辞{i}-{j}') for j in range(1,7)],
                **({'special_use': {'position':'合成用','text':'未准入用文'}} if i in (1,2) else {})}
            for i in range(1,65)}


def raw(domain, result):
    return dict(domain=domain, variant='bottom-up-six-lines-v1' if domain=='yijing' else 'jingfang-eight-palaces-v1',
                mode='production', result=result, rule_matches=[], trace=[], evidence={}, scope='合成结构', unresolved=[])


class PublicYijingExcerptTests(unittest.TestCase):
    def test_existing_public_liuyao_excerpt_exactly_reused_for_all_mask_lengths(self):
        original={'number':1,'binary':'111111'}
        with patch('tianji_kb.operations.liuyao_chart._reviewed_zhouyi_core',return_value=corpus()):
            with TestClient(create_app()) as client:
                for mask in [[],[3],[6,1,3],list(range(1,7))]:
                    changed={'number':2 if mask else 1,'binary':'000000' if len(mask)==6 else '111111'}
                    with patch('tianji_kb.api.execute',return_value=raw('yijing',{'original':original,'change':changed})):
                        reply=client.post('/api/v1/public/execute',json={'domain':'yijing','mode':'production','input':{'bits':'111111','changing_lines':mask},'explain':False})
                    self.assertEqual(reply.status_code,200)
                    public=reply.json()['chart']['zhouyi_classic']
                    liu=_classical_reading(original,changed,sorted(mask))
                    with patch('tianji_kb.api.execute',return_value=raw('liuyao',{'original':original,'changed':changed,'zhouyi_classic':liu})):
                        other=client.post('/api/v1/public/execute',json={'domain':'liuyao','mode':'production','input':{},'explain':False})
                    self.assertEqual(other.status_code,200)
                    expected=copy.deepcopy(other.json()['chart']['zhouyi_classic'])
                    if len(mask)==6:self.assertIn('special_use',expected['original'])
                    expected['original'].pop('special_use',None);expected['original'].pop('special_use_scope',None)
                    self.assertEqual(public,expected)
                    self.assertEqual(public['original']['judgment_scope'],SCOPE)
                    self.assertEqual([row['line'] for row in public['original']['moving_line_texts']],sorted(mask))
                    self.assertFalse(public['personal_prediction']);self.assertEqual(reply.json()['explanation_status'],'disabled')

    def test_optional_source_failure_withholds_all_excerpts_but_keeps_valid_structure(self):
        from tianji_kb.api import response_for
        from tianji_kb.public_projection import project_execution
        payload={'domain':'yijing','mode':'production','input':{'bits':'111111','changing_lines':[1]},'explain':False}
        chart={'original':{'number':1,'binary':'111111'},'change':{'number':44,'binary':'011111'},
               'opposite':{'number':2},'inverse':{'number':1},'nuclear':{'number':1},'nuclear_scope':'合成结构'}
        source=raw('yijing',chart)
        baseline=project_execution(response_for(source).model_dump())
        with TestClient(create_app()) as client:
            with patch('tianji_kb.api.execute',return_value=source):
                for error in [FileNotFoundError, ValueError, KeyError, AttributeError, PermissionError, TypeError]:
                    with self.subTest(error=error.__name__),patch('tianji_kb.operations.liuyao_chart._reviewed_zhouyi_core',side_effect=error('do not reveal source')):
                        reply=client.post('/api/v1/public/execute',json=payload)
                    self.assertEqual(reply.status_code,200)
                    data=reply.json();self.assertNotIn('zhouyi_classic',data['chart'])
                    self.assertIn('本次未返回可核验原典',data['limitations'][-1]);self.assertNotIn('do not reveal source',reply.text)
                    self.assertEqual(data['limitations'][:-1],baseline['limitations'])
                    self.assertEqual({k:v for k,v in data.items() if k!='limitations'},
                                     {k:v for k,v in baseline.items() if k!='limitations'})

    def test_actual_execution_integrity_refusal_does_not_degrade_to_success(self):
        from tianji_kb.runtime_catalog import RuntimeUnavailable
        payload={'domain':'yijing','mode':'production','input':{'bits':'111111','changing_lines':[1]},'explain':False}
        with TestClient(create_app()) as client,patch('tianji_kb.api.execute',side_effect=RuntimeUnavailable('runtime refused')),patch('tianji_kb.operations.liuyao_chart._reviewed_zhouyi_core') as load:
            response=client.post('/api/v1/public/execute',json=payload)
            self.assertEqual(response.status_code,503);self.assertEqual(response.json()['detail']['code'],'runtime_unavailable');load.assert_not_called()
        # Exercise the real execute -> EvidenceResolver -> load_catalog chain
        # with an explicit integrity denial, without constructing a sealed runtime.
        with TestClient(create_app()) as client,patch('tianji_kb.runtime_catalog.load_catalog',side_effect=RuntimeUnavailable('catalog integrity refused')),patch('tianji_kb.operations.liuyao_chart._reviewed_zhouyi_core') as load:
            rejected=client.post('/api/v1/public/execute',json=payload)
            self.assertEqual(rejected.status_code,503);self.assertEqual(rejected.json()['detail']['message'],'catalog integrity refused');load.assert_not_called()
        # Even if an explicit integrity refusal is raised by the optional
        # source selection itself, it must not be swallowed as ValueError.
        with TestClient(create_app()) as client,patch('tianji_kb.api.execute',return_value=raw('yijing',{'original':{'number':1},'change':{'number':44}})),patch('tianji_kb.operations.liuyao_chart._reviewed_zhouyi_core',side_effect=RuntimeUnavailable('runtime refused')):
            self.assertEqual(client.post('/api/v1/public/execute',json=payload).status_code,503)

    def test_research_explain_and_invalid_structure_refuse_before_selector(self):
        with TestClient(create_app()) as client,patch('tianji_kb.operations.liuyao_chart._reviewed_zhouyi_core') as load,patch('tianji_kb.api.execute',side_effect=ValueError('invalid')):
            for opts in [{'mode':'research'},{'explain':True},{'input':{'bits':'111111','changing_lines':[1,1]}}]:
                payload={'domain':'yijing','mode':'production','input':{'bits':'111111','changing_lines':[]},'explain':False,**opts}
                self.assertEqual(client.post('/api/v1/public/execute',json=payload).status_code,422)
            load.assert_not_called()
