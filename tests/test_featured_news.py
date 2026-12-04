import sys
import unittest
from pathlib import Path
ROOT=Path(__file__).resolve().parents[1]
sys.path.insert(0,str(ROOT/'tools'))
from build_site import select_featured

class FeaturedSelectionTests(unittest.TestCase):
    def record(self,aid,score=4):
        return {'id':aid,'score':score,'ai_status':'success','title_cn':'新闻'+str(aid),'title_original':'Original '+str(aid)}
    def test_selects_five_distinct_high_priority_stories_in_newest_order(self):
        rows=[self.record(i) for i in range(9,0,-1)]
        self.assertEqual([a['id'] for a in select_featured(rows)],[9,8,7,6,5])
    def test_fills_remaining_slots_without_duplicate_or_invented_stories(self):
        rows=[self.record(8,2),self.record(7,4),self.record(6,3),self.record(5,5),self.record(4,1),self.record(3,2)]
        picked=select_featured(rows)
        self.assertEqual([a['id'] for a in picked],[7,5,8,6,4])
        self.assertEqual(len({a['id'] for a in picked}),5)
    def test_small_archive_uses_only_available_news(self):
        self.assertEqual(len(select_featured([self.record(1)])),1)
        self.assertEqual(select_featured([]),[])

if __name__=='__main__':unittest.main()
