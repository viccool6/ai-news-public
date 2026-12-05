import copy,json,sys,unittest
from pathlib import Path
ROOT=Path(__file__).resolve().parents[1];sys.path.insert(0,str(ROOT/'collector'))
from src.taxonomy import classify,topic_groups,config

class TaxonomyTests(unittest.TestCase):
    def test_coding_product_growth_is_application_not_cloud_or_foundation_model(self):
        a={'title_cn':'AI编程平台Emergent与Replit接入广告以拓展增长','industry_tags':['大模型','云厂商'],'summary_cn':'产品依赖基础模型提供编码能力'}
        self.assertEqual(classify(a)['sectors'],['applications'])
    def test_model_release_does_not_become_cloud_news_from_company_tag(self):
        a={'title_cn':'某公司发布开源大模型','industry_tags':['大模型','云厂商'],'summary_cn':'使用云服务训练'}
        self.assertEqual(classify(a)['sectors'],['models'])
    def test_cloud_product_can_have_two_real_directions(self):
        a={'title_cn':'企业云服务引入AI编程功能','industry_tags':['云厂商','大模型']}
        self.assertEqual(set(classify(a)['sectors']),{'infrastructure','applications'})
    def test_model_and_application_cross_topic_is_allowed(self):
        a={'title_cn':'开源大模型提升AI编程能力','industry_tags':['大模型']}
        self.assertEqual(set(classify(a)['sectors']),{'models','applications'})
    def test_vague_company_story_is_reviewed_not_forced_into_a_model_sector(self):
        a={'title_cn':'科技公司高管谈未来','summary_cn':'未来方向尚不明确','industry_tags':['大模型']}
        result=classify(a);self.assertEqual(result['sectors'],[]);self.assertTrue(result['sector_review'])
    def test_event_does_not_come_from_incidental_summary_mentions(self):
        a={'title_cn':'某公司发布新语言模型','industry_tags':['大模型'],'summary_cn':'可能影响数据中心资本开支'}
        result=classify(a);self.assertIn('product',result['event_types']);self.assertNotIn('capex',result['event_types'])
    def test_financial_results_release_is_not_product_launch(self):
        a={'title_cn':'云平台公司发布季度财报','industry_tags':['云厂商']}
        result=classify(a);self.assertIn('earnings',result['event_types']);self.assertNotIn('product',result['event_types'])
    def test_original_tags_scores_and_text_are_untouched(self):
        a={'id':1,'score':3,'industry_tags':['大模型','云厂商'],'title_cn':'AI编程产品上线','summary_cn':'原始摘要','article_text':'Original source body'}
        before=copy.deepcopy(a);classify(a);self.assertEqual(a,before)
    def test_topic_facets_fit_existing_glass_capacity_and_preserve_monitor_words(self):
        keywords=json.loads((ROOT/'collector/config/watch_keywords.json').read_text())['keywords']
        a={'id':1,'title_cn':'GPU芯片发布','industry_tags':['芯片设计'],'matched_keywords':'|GPU|'};a.update(classify(a))
        groups=topic_groups([a],keywords)
        self.assertEqual([x['sector'] for x in groups[0]['items']],[s['id'] for s in config()['sectors']])
        self.assertTrue(all(len(g['items'])<=7 for g in groups))
        legacy={x['name'] for g in groups for x in g['items'] if 'sector' not in x and 'event' not in x and 'company' not in x}
        self.assertEqual(legacy,set(keywords)-{'资本开支','出口管制'}-set(config()['company_keywords']))
        self.assertEqual(next(x['count'] for g in groups for x in g['items'] if x.get('sector')=='chips'),1)

if __name__=='__main__':unittest.main()
