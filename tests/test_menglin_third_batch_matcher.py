"""Public synthetic matcher-only third-batch regression; no sealed source data."""
import unittest
from tianji_kb.operations.dream_knowledge import _scene_matches, _narrative_clauses
from test_menglin_first_batch_matcher import CASES as FIRST, PREFIX
from test_menglin_second_batch_matcher import CASES as SECOND

THIRD_CASES = {'cat_catches_mouse': (('梦见猫捉老鼠', '我梦见猫正在捕鼠'),
                       ('梦见猫睡觉', '梦见狗捉老鼠'),
                       ('我没梦见猫捉鼠', '朋友梦见猫捉鼠'),
                       ('梦见可能猫捉老鼠', '朋友梦见这件事，梦见猫捉老鼠', '梦见猫捉老鼠，其实没有发生', '现实中猫捉老鼠', '听说朋友梦见猫捉老鼠')),
 'cat_swallows_live_fish': (('梦见猫吞下一条活鱼', '我梦见猫吞食活鱼'),
                            ('梦见猫吃死鱼', '梦见猫盯着活鱼'),
                            ('没梦见猫吞活鱼', '朋友梦见猫吞活鱼'),
                            ('梦见可能猫吞下一条活鱼',
                             '朋友梦见这件事，梦见猫吞下一条活鱼',
                             '梦见猫吞下一条活鱼，其实没有发生',
                             '现实中猫吞下一条活鱼',
                             '听说朋友梦见猫吞下一条活鱼')),
 'dog_bites_person': (('梦见狗咬我', '梦见狗咬了梦里一个人'),
                      ('梦见狗叫', '梦见被猫咬'),
                      ('没有梦见狗咬人', '朋友梦见狗咬人'),
                      ('梦见可能狗咬我', '朋友梦见这件事，梦见狗咬我', '梦见狗咬我，其实没有发生', '现实中狗咬我', '听说朋友梦见狗咬我')),
 'dogs_bite_each_other': (('梦见两只狗互相咬', '我梦见两条狗彼此撕咬'),
                          ('梦见狗咬猫', '梦见两只狗玩耍'),
                          ('没梦见两狗互咬', '朋友梦见两狗互咬'),
                          ('梦见可能两只狗互相咬', '朋友梦见这件事，梦见两只狗互相咬', '梦见两只狗互相咬，其实没有发生', '现实中两只狗互相咬', '听说朋友梦见两只狗互相咬')),
 'dog_speaks': (('梦见狗竟然口吐人言', '我梦见狗说人话'),
                ('梦见狗叫', '梦见有人学狗叫'),
                ('我没梦见狗说人话', '朋友说他梦见狗说人话'),
                ('梦见可能狗竟然口吐人言', '朋友梦见这件事，梦见狗竟然口吐人言', '梦见狗竟然口吐人言，其实没有发生', '现实中狗竟然口吐人言', '听说朋友梦见狗竟然口吐人言')),
 'sow_gives_birth': (('梦见母猪生下小猪', '我梦见母猪正在产仔'),
                     ('梦见猪群', '梦见母猪给小猪喂奶'),
                     ('没有梦见母猪产仔', '朋友梦见母猪产仔'),
                     ('梦见可能母猪生下小猪', '朋友梦见这件事，梦见母猪生下小猪', '梦见母猪生下小猪，其实没有发生', '现实中母猪生下小猪', '听说朋友梦见母猪生下小猪')),
 'child_rides_horse': (('梦见一个小孩骑马', '我梦见小朋友坐在马背上骑马'),
                       ('梦见成人骑马', '梦见小孩喂马'),
                       ('我没梦见小孩骑马', '朋友梦见小孩骑马'),
                       ('梦见可能一个小孩骑马', '朋友梦见这件事，梦见一个小孩骑马', '梦见一个小孩骑马，其实没有发生', '现实中一个小孩骑马', '听说朋友梦见一个小孩骑马')),
 'swallow_dances_between_beams': (('梦见燕子在房梁间飞舞', '我梦见燕子在屋梁之间飞舞'),
                                  ('梦见燕子停在梁上', '梦见燕子在院子飞'),
                                  ('没有梦见燕子在屋梁间飞舞', '朋友梦见燕子在屋梁间飞舞'),
                                  ('梦见可能燕子在房梁间飞舞',
                                   '朋友梦见这件事，梦见燕子在房梁间飞舞',
                                   '梦见燕子在房梁间飞舞，其实没有发生',
                                   '现实中燕子在房梁间飞舞',
                                   '听说朋友梦见燕子在房梁间飞舞')),
 'swallow_nests_woods': (('梦见燕子在林间树上筑巢', '我梦见燕子在树林里搭窝'),
                         ('梦见燕子在屋檐筑巢', '梦见燕子停在林木上'),
                         ('没有梦见燕子在树上筑巢', '朋友梦见燕子在树上筑巢'),
                         ('梦见可能燕子在林间树上筑巢',
                          '朋友梦见这件事，梦见燕子在林间树上筑巢',
                          '梦见燕子在林间树上筑巢，其实没有发生',
                          '现实中燕子在林间树上筑巢',
                          '听说朋友梦见燕子在林间树上筑巢')),
 'caught_big_fish': (('梦见钓到一条大鱼', '我梦见钓鱼钓上来一条大鱼'),
                     ('梦见钓鱼没钓到', '梦见钓到小鱼'),
                     ('我没梦见钓到大鱼', '朋友梦见钓到大鱼'),
                     ('梦见可能钓到一条大鱼', '朋友梦见这件事，梦见钓到一条大鱼', '梦见钓到一条大鱼，其实没有发生', '现实中钓到一条大鱼', '听说朋友梦见钓到一条大鱼')),
 'fish_flying_sky': (('梦见鱼在天空飞', '我梦见一条鱼飞在天上'),
                     ('梦见鱼跳出水面', '梦见鸟飞上天'),
                     ('没梦见鱼在天上飞', '朋友梦见鱼在天上飞'),
                     ('梦见可能鱼在天空飞', '朋友梦见这件事，梦见鱼在天空飞', '梦见鱼在天空飞，其实没有发生', '现实中鱼在天空飞', '听说朋友梦见鱼在天空飞')),
 'fear_thunder_cover_ears': (('梦见怕雷声而捂住耳朵', '我梦见打雷很害怕就捂住耳朵'),
                             ('梦见打雷没捂耳', '梦见怕炮声捂住耳朵'),
                             ('没有梦见因雷害怕而捂耳', '朋友说梦见打雷害怕捂耳'),
                             ('梦见可能怕雷声而捂住耳朵',
                              '朋友梦见这件事，梦见怕雷声而捂住耳朵',
                              '梦见怕雷声而捂住耳朵，其实没有发生',
                              '现实中怕雷声而捂住耳朵',
                              '听说朋友梦见怕雷声而捂住耳朵')),
 'walking_dew_wets_clothes_shoes': (('梦见在露水中走路衣服和鞋都湿了', '我梦见走过露水衣履俱湿'),
                                    ('梦见穿过露水只有鞋湿', '梦见雨中行走衣鞋俱湿'),
                                    ('没梦见在露中走得衣鞋全湿', '朋友梦见在露中走得衣鞋全湿'),
                                    ('梦见可能在露水中走路衣服和鞋都湿了',
                                     '朋友梦见这件事，梦见在露水中走路衣服和鞋都湿了',
                                     '梦见在露水中走路衣服和鞋都湿了，其实没有发生',
                                     '现实中在露水中走路衣服和鞋都湿了',
                                     '听说朋友梦见在露水中走路衣服和鞋都湿了')),
 'snow_falls_on_body': (('梦见雪落在我身上', '我梦见雪花飘落到自己身上'),
                        ('梦见远处下雪', '梦见雪落在屋顶'),
                        ('没有梦见雪落在身上', '朋友梦见雪落在身上'),
                        ('梦见可能雪落在我身上', '朋友梦见这件事，梦见雪落在我身上', '梦见雪落在我身上，其实没有发生', '现实中雪落在我身上', '听说朋友梦见雪落在我身上')),
 'lie_in_snow': (('梦见自己躺在雪地上', '我梦见卧在雪地上'),
                 ('梦见走过雪地', '梦见躺在冰面'),
                 ('没有梦见自己躺在雪地', '朋友梦见躺在雪地'),
                 ('梦见可能自己躺在雪地上', '朋友梦见这件事，梦见自己躺在雪地上', '梦见自己躺在雪地上，其实没有发生', '现实中自己躺在雪地上', '听说朋友梦见自己躺在雪地上')),
 'lie_on_chair': (('梦见自己躺在椅子上', '我梦见卧在长椅上'),
                  ('梦见坐在椅子上', '梦见躺在床上'),
                  ('没梦见卧在椅上', '朋友梦见卧在椅上'),
                  ('梦见可能自己躺在椅子上', '朋友梦见这件事，梦见自己躺在椅子上', '梦见自己躺在椅子上，其实没有发生', '现实中自己躺在椅子上', '听说朋友梦见自己躺在椅子上')),
 'lay_bedding': (('梦见铺被褥', '我梦见自己在铺设被褥'),
                 ('梦见叠衣服', '梦见躺在已铺被褥上'),
                 ('没有梦见自己铺被褥', '朋友梦见铺被褥'),
                 ('梦见可能铺被褥', '朋友梦见这件事，梦见铺被褥', '梦见铺被褥，其实没有发生', '现实中铺被褥', '听说朋友梦见铺被褥')),
 'hall_collapses': (('梦见堂屋倾塌', '我梦见堂屋塌陷了'),
                    ('梦见堂屋漏雨', '梦见屋外栅栏塌了'),
                    ('没有梦见堂屋倾塌', '朋友梦见堂屋倾塌'),
                    ('梦见可能堂屋倾塌', '朋友梦见这件事，梦见堂屋倾塌', '梦见堂屋倾塌，其实没有发生', '现实中堂屋倾塌', '听说朋友梦见堂屋倾塌')),
 'outsider_sits_as_hall_host': (('梦见外人端坐在自家堂屋主位像主人一样', '我梦见陌生人坐在堂屋的主人位置'),
                                ('梦见客人坐在堂屋客位', '梦见家人坐在堂屋主位'),
                                ('没梦见外人占堂屋主位', '朋友梦见外人占堂屋主位'),
                                ('梦见可能外人端坐在自家堂屋主位像主人一样',
                                 '朋友梦见这件事，梦见外人端坐在自家堂屋主位像主人一样',
                                 '梦见外人端坐在自家堂屋主位像主人一样，其实没有发生',
                                 '现实中外人端坐在自家堂屋主位像主人一样',
                                 '听说朋友梦见外人端坐在自家堂屋主位像主人一样'))}

def new_matches(text):
    clauses = _narrative_clauses(text)
    attrs = {"scene": "梦境", "scene_aliases": ["梦见", "猫", "鱼", "雪", "狗"]}
    return {slug: hits for slug in THIRD_CASES
            if (hits := _scene_matches(PREFIX + slug, attrs, clauses))}

class MenglinThirdMatcherTests(unittest.TestCase):
    def test_all_38_unique_positive_spans(self):
        checked = 0
        for slug, (positive, _, _, _) in THIRD_CASES.items():
            for text in positive:
                with self.subTest(slug=slug, text=text):
                    hits = new_matches(text)
                    self.assertEqual(list(hits), [slug])
                    self.assertEqual(len(hits[slug]), 1)
                    spans = hits[slug][0]["input_spans"]
                    self.assertEqual(len(spans), 1)
                    self.assertTrue(all(text[s["start"]:s["end"]] == s["text"] for s in spans))
                    checked += 1
        self.assertEqual(checked, 38)

    def test_all_171_wrong_uncertain_reported_or_negated_rejected(self):
        checked = 0
        for slug, (_, wrong, negative, extra) in THIRD_CASES.items():
            for text in wrong + negative + extra:
                with self.subTest(slug=slug, text=text):
                    self.assertEqual(new_matches(text), {})
                    checked += 1
        self.assertEqual(checked, 171)

    def test_previous_two_reviewed_batches_never_gain_a_third_batch_hit(self):
        for fixtures in (FIRST, SECOND):
            for slug, groups in fixtures.items():
                for group in groups:
                    for text in group:
                        with self.subTest(old_slug=slug, text=text):
                            self.assertEqual(new_matches(text), {})
