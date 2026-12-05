import copy
import sys
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / 'collector'))
from src.companies import normalize, catalog, topic_groups, config


class CompanyTests(unittest.TestCase):
    def test_aliases_are_deduplicated_without_changing_original_records(self):
        a = {'id': 1, 'companies': ['NVIDIA', '英伟达', 'Nvidia', '未收录公司'],
             'title_cn': 'NVIDIA发布芯片', 'score': 4, 'article_text': 'Original body'}
        before = copy.deepcopy(a)
        result = normalize(a)
        self.assertEqual(a, before)
        self.assertEqual(result['company_ids'], ['nvidia'])
        self.assertEqual(result['companies_normalized'], ['英伟达', '未收录公司'])
        companies, _ = catalog([dict(a, **result)])
        nvidia = next(x for x in companies if x['id'] == 'nvidia')
        self.assertEqual((nvidia['count'], nvidia['direct_count']), (1, 1))

    def test_longer_names_and_parents_are_separate(self):
        result = normalize({'title_original': 'Google DeepMind announces research'})
        self.assertEqual(result['company_ids'], ['deepmind'])
        self.assertEqual(set(result['related_company_ids']), {'alphabet', 'google', 'deepmind'})
        result = normalize({'companies': ['Google Cloud', 'Google']})
        self.assertEqual(set(result['company_ids']), {'google', 'google_cloud'})
        self.assertEqual(len(result['related_company_ids']), 3)

    def test_cloud_platforms_remain_distinct_from_parent_names(self):
        result = normalize({'title_cn': 'Azure与AWS拓展服务'})
        self.assertEqual(set(result['company_ids']), {'azure', 'aws'})
        self.assertEqual(set(result['related_company_ids']), {'azure', 'aws', 'microsoft', 'amazon'})

    def test_products_are_related_to_owners_but_are_not_company_aliases(self):
        result = normalize({'companies': ['ChatGPT', 'Qwen2.5'], 'title_original': 'Claude and Gemini gain new tools'})
        self.assertEqual(result['company_ids'], [])
        self.assertEqual(result['companies_normalized'], [])
        self.assertEqual(set(result['product_ids']), {'chatgpt', 'qwen', 'claude', 'gemini'})
        self.assertTrue({'openai', 'anthropic', 'deepmind', 'google', 'alphabet', 'alibaba', 'alibaba_cloud'} <= set(result['related_company_ids']))

    def test_generic_words_and_other_gpt_models_do_not_create_companies(self):
        result = normalize({'title_original': 'A meta-analysis uses market intel and 10 micron particles; GPT-Neo, Claude Shannon, metaverse'})
        self.assertEqual(result['company_ids'], [])
        self.assertEqual(result['product_ids'], [])
        result = normalize({'title_original': 'Intel and Micron partner with Meta; GPT-4o, GPT-6.2 and Llama 3'})
        self.assertEqual(set(result['company_ids']), {'intel', 'micron', 'meta'})
        self.assertEqual(set(result['product_ids']), {'gpt', 'llama'})

    def test_incidental_full_body_mentions_do_not_change_company_counts(self):
        self.assertEqual(normalize({'article_text': 'OpenAI NVIDIA', 'title_cn': '产业观察'})['related_company_ids'], [])

    def test_registry_references_and_unique_company_entries(self):
        cfg = config()
        ids = {e['id'] for e in cfg['companies']}
        self.assertEqual(len(ids), len(cfg['companies']))
        self.assertTrue(all(p['owner'] in ids for p in cfg['products']))
        self.assertTrue(all(not e.get('parent') or e['parent'] in ids for e in cfg['companies']))
        highlighted = [eid for g in cfg['groups'] for eid in g['ids']]
        self.assertEqual(len(highlighted), len(set(highlighted)))
        self.assertEqual({x['company'] for g in topic_groups([]) for x in g['items']}, set(highlighted))


if __name__ == '__main__':
    unittest.main()
