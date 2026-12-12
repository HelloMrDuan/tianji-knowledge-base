"""十二长生全表：纯冲突登记（TJ-0426 Lane 1，S-03；B6 取证接入
TJ-031.32 / E0442）。

研究级登记草稿（research_only / public_enabled=False /
ai_enabled=False）。本文件**只登记**：它不提供任何长生位查询
函数，强度引擎（``bazi_strength_engine``）不得导入本模块。
计算入口另立（``bazi_changsheng_compute``，
``bazi-changsheng-per-chart-v1``），只消费已登记格（settled 四
格：甲/丙/庚/壬）；conflict 格一律显式缺位，不得取任一分支
单独建模；unregistered 格（本批后为空集）同样缺位。不得据
通说补位，不得进公开投影。

登记口径（审计 §6-C 建议 A：纯冲突登记，仿司令矩阵形制）：
各流派长生表并列登记，不取平均、不拼接、不自动择优、不产生旺
衰结论。每一格的状态只有三种：

* ``settled``——该干长生位有逐干明句且无冲突（甲/丙/庚/壬）；
* ``conflict``——阴阳分判与五行统摄两体例并列未裁定（乙/丁/
  戊/己/辛/癸），两分支必须指名引用，不得取任一分支单独建模；
* ``unregistered``——本仓库已登记材料中无该干长生位逐干明句或
  冲突登记（本批后为空集），不得据通说补位。

来源：全部引文与冲突登记均复述本仓库已有登记模块，不新立来源。
``settled`` 格的锚点引自火/金水根表登记与三命卷二逐干铺陈核对
表（``bazi_sanming_juan2_collation.STEM_COVERAGE``）；``conflict``
格的分支与冲突 id 引自各干冲突登记（丁 DING_BLOCK、土
TU_CHANGSHENG_CONFLICT、辛 XIN_CHANGSHENG_CONFLICT、癸
GUI_CHANGSHENG_CONFLICT、乙 YI_CHANGSHENG_CONFLICT）。

B6 取证结论（E0442）：甲/乙两格在 TJ-018-A 已登记的
STEM_COVERAGE 中确有逐干明句，此前“无甲/乙明句”的缺口陈述
是检索不全（当时只查了火/金水/土根表与司令矩阵，未查核对表），
现予纠正——甲：逐干明句「长生于亥」＋死句「故甲木死于午」＋
禄寅（临官自洽）＋神峰五行级「木生在亥」一致，定为 settled；
乙：逐干明句「乙木生于午地」＋死句「故乙木死于亥」＋禄卯（临
官自洽），但神峰五行级「木生在亥」对峙，与丁/辛/癸同型（阴干
分歧），定为 conflict，分支午（阴阳分判）对亥（五行统摄），
分支乙与逐干死句/禄位有内部张力（见 YI_CHANGSHENG_CONFLICT），
如实登记、不裁定。

快照版本（引文定位所用）：《三命通会》快照
``sanming_tonghui.txt`` sha256
``00e2a7db8bb59b259b99938033bb1bb77947e04a15dafc111e62b59378010c86``；
《神峰通考》快照 ``shenfeng_tongkao.txt`` sha256
``121a571b7fa63e073f067d5532a42e2feb7d4d5fdd7874de2ca48036a615e200``。
逐干锚点 ``stem-coverage.<stem>.<lu|sheng|si>`` 指
``bazi_sanming_juan2_collation.STEM_COVERAGE`` 对应行的原文锚点
与字符定位（《论天干阴阳生死》节内计数 ==1）。
"""

CHANGSHENG_TABLE_ID = 'bazi-changsheng-conflict-table-v1'
CHANGSHENG_TABLE_RESEARCH_ONLY = True
CHANGSHENG_TABLE_PUBLIC_ENABLED = False
CHANGSHENG_TABLE_AI_ENABLED = False
# 计算接入：B6 逐盘计算入口 bazi-changsheng-per-chart-v1（研究级，
# 仅 settled 格；见 bazi_changsheng_compute.py）。本表自身仍不提供
# 查询函数，引擎不得直接消费本表。
CHANGSHENG_TABLE_COMPUTATION = 'bazi-changsheng-per-chart-v1'
CHANGSHENG_TABLE_ENGINE_CONSUMPTION = 'research_only_settled_cells_only'

CHANGSHENG_TABLE = {
    '甲': {
        'stem': '甲', 'element': '木', 'status': 'settled',
        'changsheng_branch': '亥', 'branches': None,
        'anchors': ['stem-coverage.jia.sheng', 'stem-coverage.jia.si',
                    'stem-coverage.jia.lu', 'sf.sisheng'],
        'register_ref': 'bazi_sanming_juan2_collation.STEM_COVERAGE',
        'conflict_id': None,
        'gap': None,
        'evidence': [
            {'quote_ref': 'stem-coverage.jia.sheng',
             'register': 'bazi_sanming_juan2_collation.STEM_COVERAGE',
             'source_id': 'bazi.source.sanmingtonghui',
             'section_id': 'sanming.juan2.tiangan_yinyang_shengsi',
             'quote': '长生于亥',
             'locator': {'char_start': 39053, 'char_end': 39057},
             'note': '三命卷二《论天干阴阳生死》甲段逐干明句：甲长生于亥'},
            {'quote_ref': 'stem-coverage.jia.si',
             'register': 'bazi_sanming_juan2_collation.STEM_COVERAGE',
             'source_id': 'bazi.source.sanmingtonghui',
             'section_id': 'sanming.juan2.tiangan_yinyang_shengsi',
             'quote': '故甲木死于午',
             'locator': {'char_start': 39177, 'char_end': 39183},
             'note': '甲段生死合句：死午；与亥起阳干顺行宫序的死位自洽'},
            {'quote_ref': 'stem-coverage.jia.lu',
             'register': 'bazi_sanming_juan2_collation.STEM_COVERAGE',
             'source_id': 'bazi.source.sanmingtonghui',
             'section_id': 'sanming.juan2.tiangan_yinyang_shengsi',
             'quote': '其禄到寅',
             'locator': {'char_start': 39015, 'char_end': 39019},
             'note': '甲段禄句：禄寅；与亥起阳干顺行宫序的临官位自洽'},
            {'quote_ref': 'sf.sisheng',
             'register': 'bazi_sanming_juan2_collation',
             'source_id': 'bazi.source.shenfeng',
             'quote': '四生 火生在寅,金生在巳,水土长生居申,木生在亥。',
             'locator': {'char_start': 79744, 'char_end': 79769},
             'note': '神峰五行级四生「木生在亥」：五行级与干级于阳干甲一致，'
                     '无冲突'}],
        'note': 'B6 取证接入（E0442）：甲由 unregistered 改 settled；'
                '逐盘计算入口按亥起阳干顺行给宫位。',
    },
    '乙': {
        'stem': '乙', 'element': '木', 'status': 'conflict',
        'changsheng_branch': None,
        'branches': [
            {'branch': '午', 'system': '阴阳分判',
             'evidence': '逐干明句「乙木生于午地」（39414–39426）＋生死'
                         '合句「故乙木死于亥」＋禄卯（阴干逆行宫序：'
                         '午长生→卯临官→亥死，三句自洽）'},
            {'branch': '亥', 'system': '五行统摄',
             'evidence': '神峰五行级四生「木生在亥」，甲乙共用'},
        ],
        'anchors': ['stem-coverage.yi.sheng', 'stem-coverage.yi.si'],
        'register_ref': 'bazi_changsheng_table.YI_CHANGSHENG_CONFLICT',
        'conflict_id': 'sanming-juan2.yi-changsheng',
        'gap': None,
        'evidence': [
            {'quote_ref': 'stem-coverage.yi.sheng',
             'register': 'bazi_sanming_juan2_collation.STEM_COVERAGE',
             'source_id': 'bazi.source.sanmingtonghui',
             'section_id': 'sanming.juan2.tiangan_yinyang_shengsi',
             'quote': '稻花开于午时乙木生于午地',
             'locator': {'char_start': 39414, 'char_end': 39426},
             'note': '三命卷二《论天干阴阳生死》乙段逐干明句：乙木生于午；'
                     '分支甲（阴阳分判）的逐干明句'},
            {'quote_ref': 'stem-coverage.yi.si',
             'register': 'bazi_sanming_juan2_collation.STEM_COVERAGE',
             'source_id': 'bazi.source.sanmingtonghui',
             'section_id': 'sanming.juan2.tiangan_yinyang_shengsi',
             'quote': '故乙木死于亥',
             'locator': {'char_start': 39454, 'char_end': 39460},
             'note': '乙段生死合句：死亥；与午起阴干逆行宫序的死位自洽，'
                     '与分支乙（亥起顺行，死午）直接冲突'},
            {'quote_ref': 'sf.sisheng',
             'register': 'bazi_sanming_juan2_collation',
             'source_id': 'bazi.source.shenfeng',
             'quote': '四生 火生在寅,金生在巳,水土长生居申,木生在亥。',
             'locator': {'char_start': 79744, 'char_end': 79769},
             'note': '神峰五行级四生「木生在亥」：五行级陈述，甲乙共用；'
                     '分支乙（五行统摄）的依据'}],
        'note': 'B6 取证接入（E0442）：乙由 unregistered 改 conflict；'
                '与丁/辛/癸同型阴干分歧。本 conflict 处置（用户裁定级'
                '流派取舍或长期并列分支登记）之前，不得以任一分支单'
                '独建模；逐盘计算入口对乙一律显式缺位。',
    },
    '丙': {
        'stem': '丙', 'element': '火', 'status': 'settled',
        'changsheng_branch': '寅', 'branches': None,
        'anchors': ['sm2.bing_sheng', 'sm2.bing_shengsi',
                    'sm2.summary_bracket', 'sf.sisheng',
                    'sm2.renyuan_bing'],
        'register_ref': 'bazi_fire_si_yin_morphology.FORM_BING_YIN',
        'conflict_id': None,
        'gap': None,
        'evidence': [
            {'quote_ref': 'sm2.bing_sheng',
             'register': 'bazi_sanming_juan2_collation',
             'source_id': 'bazi.source.sanmingtonghui',
             'section_id': 'sanming.juan2.tiangan_yinyang_shengsi',
             'quote': '丙火生于寅其理甚明',
             'locator': {'char_start': 39659, 'char_end': 39668},
             'note': '三命卷二《论天干阴阳生死》丙段逐干明句：丙长生于寅'},
            {'quote_ref': 'sm2.bing_shengsi',
             'register': 'bazi_sanming_juan2_collation',
             'source_id': 'bazi.source.sanmingtonghui',
             'section_id': 'sanming.juan2.tiangan_yinyang_shengsi',
             'quote': '故丙火生于寅而死于酉',
             'locator': {'char_start': 39709, 'char_end': 39719},
             'note': '丙段生死合句：死酉；与寅起阳干顺行宫序的死位自洽'},
            {'quote_ref': 'sf.sisheng',
             'register': 'bazi_sanming_juan2_collation',
             'source_id': 'bazi.source.shenfeng',
             'quote': '四生 火生在寅,金生在巳,水土长生居申,木生在亥。',
             'locator': {'char_start': 79744, 'char_end': 79769},
             'note': '神峰五行级四生「火生在寅」：五行级与干级于阳干丙一致'}],
        'note': '已接入计算的单格（F4 丙×寅，走 FORM_BING_YIN）与逐盘'
                '计算入口（走 bazi-changsheng-per-chart-v1）共用同一'
                '长生位登记；两入口结论一致（寅），不重复登记。',
    },
    '丁': {
        'stem': '丁', 'element': '火', 'status': 'conflict',
        'changsheng_branch': None,
        'branches': [
            {'branch': '酉', 'system': '阴阳分判',
             'evidence': '三命逐干铺陈两见＋神峰楠曰个例'},
            {'branch': '寅', 'system': '五行统摄',
             'evidence': '神峰五行级四生，丙丁共用'},
        ],
        'anchors': [],
        'register_ref': 'bazi_fire_morphology.DING_BLOCK',
        'conflict_id': 'sanming-juan2.ding-changsheng',
        'gap': None,
        'note': '丁形态一律 blocked_by_conflict；本 conflict 处置'
                '（用户裁定级流派取舍或长期并列分支登记）之前，'
                '不得以任一分支单独建模。',
    },
    '戊': {
        'stem': '戊', 'element': '土', 'status': 'conflict',
        'changsheng_branch': None,
        'branches': [
            {'branch': '寅', 'system': '阴阳分判',
             'evidence': '逐干明句 sm.wu_shengsi；理据句「丙生于寅'
                         '寅属艮艮爲山山爲刚土卽戊土也頼丙火而生焉」'},
            {'branch': '申', 'system': '五行统摄',
             'evidence': '神峰五行级四生「水土长生居申」'},
        ],
        'anchors': ['sm.wu_shengsi'],
        'register_ref': 'bazi_earth_roots.TU_CHANGSHENG_CONFLICT',
        'conflict_id': 'sanming-juan2.tu-changsheng',
        'gap': None,
    },
    '己': {
        'stem': '己', 'element': '土', 'status': 'conflict',
        'changsheng_branch': None,
        'branches': [
            {'branch': '酉', 'system': '阴阳分判',
             'evidence': '逐干明句 sm.ji_shengsi「故己土生于酉而'
                         '死于寅」；理据句「至于酉地丁火而生丁火既'
                         '生己土亦能生也」'},
            {'branch': '申', 'system': '五行统摄',
             'evidence': '神峰五行级四生「水土长生居申」，与戊共用宫序'},
        ],
        'anchors': ['sm.ji_shengsi'],
        'register_ref': 'bazi_earth_roots.TU_CHANGSHENG_CONFLICT',
        'conflict_id': 'sanming-juan2.tu-changsheng',
        'gap': None,
    },
    '庚': {
        'stem': '庚', 'element': '金', 'status': 'settled',
        'changsheng_branch': '巳', 'branches': None,
        'anchors': ['sm.geng_shengsi'],
        'register_ref': 'bazi_metal_water_roots（庚根位登记）',
        'conflict_id': None,
        'gap': None,
        'evidence': [
            {'quote_ref': 'sm.geng_shengsi',
             'register': 'bazi_metal_water_roots',
             'source_id': 'bazi.source.sanmingtonghui',
             'section_id': 'sanming.juan2.tiangan_yinyang_shengsi',
             'quote': '故庚金生于已而死于子',
             'locator': {'char_start': 40750, 'char_end': 40760},
             'note': '三命卷二《论天干阴阳生死》庚段生死合句：生巳、死子'
                     '（「已」经校勘记 sm2-yi-40755 读巳）'},
            {'quote_ref': 'sm.geng_sheng_frag',
             'register': 'bazi_metal_water_roots',
             'source_id': 'bazi.source.sanmingtonghui',
             'section_id': 'sanming.juan2.tiangan_yinyang_shengsi',
             'quote': '长生于己巳中戊土',
             'locator': {'char_start': 40671, 'char_end': 40679},
             'note': '庚段长生残句：庚长生于巳、托于巳中戊土（「己」经校勘'
                     '记 sm2-ji-40674 读巳）'},
            {'quote_ref': 'sf.sisheng',
             'register': 'bazi_sanming_juan2_collation',
             'source_id': 'bazi.source.shenfeng',
             'quote': '四生 火生在寅,金生在巳,水土长生居申,木生在亥。',
             'locator': {'char_start': 79744, 'char_end': 79769},
             'note': '神峰五行级四生「金生在巳」：五行级与干级于阳干庚一致'}],
        'note': '庚无长生冲突；帝旺酉为推步级（framework_derived），'
                '与长生明句级永不混同。',
    },
    '辛': {
        'stem': '辛', 'element': '金', 'status': 'conflict',
        'changsheng_branch': None,
        'branches': [
            {'branch': '子', 'system': '阴阳分判',
             'evidence': '逐干明句 sm.xin_sheng「长生于子子乃坎水」；'
                         '生死合句 sm.xin_shengsi「故辛金生于子而死于巳」'},
            {'branch': '巳', 'system': '五行统摄',
             'evidence': '神峰五行级四生「金生在巳」，庚辛共用'},
        ],
        'anchors': ['sm.xin_sheng', 'sm.xin_shengsi'],
        'register_ref': 'bazi_metal_water_roots.XIN_CHANGSHENG_CONFLICT',
        'conflict_id': 'sanming-juan2.xin-changsheng',
        'gap': None,
    },
    '壬': {
        'stem': '壬', 'element': '水', 'status': 'settled',
        'changsheng_branch': '申', 'branches': None,
        'anchors': ['sm.ren_shengsi'],
        'register_ref': 'bazi_metal_water_roots（壬根位登记）',
        'conflict_id': None,
        'gap': None,
        'evidence': [
            {'quote_ref': 'sm.ren_shengsi',
             'register': 'bazi_metal_water_roots',
             'source_id': 'bazi.source.sanmingtonghui',
             'section_id': 'sanming.juan2.tiangan_yinyang_shengsi',
             'quote': '故壬水生于申而死于卯',
             'locator': {'char_start': 41327, 'char_end': 41337},
             'note': '三命卷二《论天干阴阳生死》壬段生死合句：生申、死卯'},
            {'quote_ref': 'sf.sisheng',
             'register': 'bazi_sanming_juan2_collation',
             'source_id': 'bazi.source.shenfeng',
             'quote': '四生 火生在寅,金生在巳,水土长生居申,木生在亥。',
             'locator': {'char_start': 79744, 'char_end': 79769},
             'note': '神峰五行级四生「水土长生居申」：五行级与干级于阳干'
                     '壬一致'}],
        'note': '壬无长生冲突；神峰四生「水土长生居申」五行级与干级'
                '于阳干壬一致。',
    },
    '癸': {
        'stem': '癸', 'element': '水', 'status': 'conflict',
        'changsheng_branch': None,
        'branches': [
            {'branch': '卯', 'system': '阴阳分判',
             'evidence': '逐干明句 sm.gui_shengsi「故癸水生于邜而'
                         '死于申」（邜为快照异体，即卯）'},
            {'branch': '申', 'system': '五行统摄',
             'evidence': '神峰五行级四生「水土长生居申」，壬癸共用'},
        ],
        'anchors': ['sm.gui_shengsi'],
        'register_ref': 'bazi_metal_water_roots.GUI_CHANGSHENG_CONFLICT',
        'conflict_id': 'sanming-juan2.gui-changsheng',
        'gap': None,
    },
}

# 乙长生 conflict 登记（B6，E0442；与 018-A DING_CHANGSHENG_CONFLICT
# 及 S1 辛/癸 conflict 同形制：两说并列、各自来源定位、不裁定）。
# 分支甲（阴阳分判）：三命卷二乙段逐干铺陈自述——生午句、死亥句、
# 禄卯句三句同属阴干逆行宫序（午长生→巳沐浴→辰冠带→卯临官→寅
# 帝旺→丑衰→子病→亥死），三句自洽。分支乙（五行统摄）：神峰五
# 行级四生「木生在亥」，甲乙共用（与甲的干级一致，于乙则对峙）。
# 内部张力（影响面，非裁定）：分支乙宫序下乙死午，与逐干死句
# 「故乙木死于亥」直接冲突；分支乙宫序临官在寅，与双证禄位卯
# （三命乙段禄句＋神峰干级禄表「乙禄到卯」）不一致。裁定前乙根
# 表不得视为齐备，任何引用必须指名分支。
YI_CHANGSHENG_CONFLICT = {
    'conflict_id': 'sanming-juan2.yi-changsheng',
    'subject': '乙木长生位',
    'status': 'conflict',
    'adjudication': None,
    'research_only': True,
    'branches': [
        {'branch_id': 'yi-sheng-wu',
         'reading': '午',
         'system': '阴阳分判（阴干自有长生位）',
         'evidence': [
             {'quote_ref': 'stem-coverage.yi.sheng',
              'register': 'bazi_sanming_juan2_collation.STEM_COVERAGE',
              'source_id': 'bazi.source.sanmingtonghui',
              'note': '三命卷二乙段「稻花开于午时乙木生于午地」'
                      '（char 39414–39426）'},
             {'quote_ref': 'stem-coverage.yi.si',
              'register': 'bazi_sanming_juan2_collation.STEM_COVERAGE',
              'source_id': 'bazi.source.sanmingtonghui',
              'note': '三命卷二乙段「故乙木死于亥」（char 39454–39460）：'
                      '死亥与午起阴干逆行宫序自洽'},
             {'quote_ref': 'stem-coverage.yi.lu',
              'register': 'bazi_sanming_juan2_collation.STEM_COVERAGE',
              'source_id': 'bazi.source.sanmingtonghui',
              'note': '三命卷二乙段「其禄到邜」（char 39316–39320）：'
                      '禄卯与午起阴干逆行宫序的临官位自洽'}]},
        {'branch_id': 'yi-sheng-hai',
         'reading': '亥',
         'system': '五行统摄（甲乙共用木之长生，四大长生体例）',
         'evidence': [
             {'quote_ref': 'sf.sisheng',
              'register': 'bazi_sanming_juan2_collation',
              'source_id': 'bazi.source.shenfeng',
              'note': '神峰五行级四生「木生在亥」——五行级陈述，'
                      '甲乙共用，非干级'}]}],
    'internal_tensions': [
        '分支乙宫序下乙死午，与逐干死句「故乙木死于亥」直接冲突',
        '分支乙宫序临官在寅，与双证禄位卯（三命乙段禄句＋神峰干级'
        '禄表「乙禄到卯」）不一致'],
    'statement': '两说并列登记、不裁定；任何后续引用必须指名分支。乙的'
                 '形态在本 conflict 处置前不得据乙长生位建立。'}


# 缺口汇总：settled 4 格（甲/丙/庚/壬）、conflict 6 格（乙/丁/戊/己/
# 辛/癸）、unregistered 0 格。逐盘计算入口已立（研究级，仅 settled
# 格）；conflict 六格的处置（用户裁定级流派取舍或长期并列分支登
# 记）仍待用户裁定；本表不产生任何旺衰结论、不被任何引擎消费、
# 不进公开投影。
CHANGSHENG_TABLE_GAPS = {
    'settled': ['甲', '丙', '庚', '壬'],
    'conflict': ['乙', '丁', '戊', '己', '辛', '癸'],
    'unregistered': [],
    'pending_user_decision': 'bazi-changsheng-conflict-adjudication '
                             '(six conflict cells: yi/ding/wu/ji/xin/gui)',
}


def validate_changsheng_table():
    """Validate the registration draft's own invariants.

    Every stem is present; settled cells carry a branch plus anchors;
    conflict cells carry exactly two branches plus a conflict id;
    unregistered cells carry a gap note and no branch; the computation
    entry is declared research-only and settled-cells-only. Returns
    {'valid': bool, 'checks': {...}}.
    """
    from .foundations import STEMS

    checks = {}
    table = CHANGSHENG_TABLE
    checks['stems_covered'] = len(table)
    checks['all_ten_stems_present'] = set(table) == set(STEMS)
    checks['settled_have_branch_and_anchors'] = all(
        cell['changsheng_branch'] is not None
        and cell['anchors'] and cell['register_ref']
        for cell in table.values() if cell['status'] == 'settled')
    checks['settled_have_evidence'] = all(
        cell.get('evidence') and all(
            ev.get('quote') and ev.get('locator')
            and ev.get('source_id')
            for ev in cell['evidence'])
        for cell in table.values() if cell['status'] == 'settled')
    checks['conflicts_have_two_branches_and_id'] = all(
        cell['branches'] is not None and len(cell['branches']) == 2
        and cell['conflict_id'] and cell['register_ref']
        for cell in table.values() if cell['status'] == 'conflict')
    checks['unregistered_have_gap_and_no_branch'] = all(
        cell['gap'] and cell['changsheng_branch'] is None
        and cell['branches'] is None
        for cell in table.values() if cell['status'] == 'unregistered')
    checks['gaps_match_table'] = (
        sorted(CHANGSHENG_TABLE_GAPS['settled']) == sorted(
            s for s, c in table.items() if c['status'] == 'settled')
        and sorted(CHANGSHENG_TABLE_GAPS['conflict']) == sorted(
            s for s, c in table.items() if c['status'] == 'conflict')
        and sorted(CHANGSHENG_TABLE_GAPS['unregistered']) == sorted(
            s for s, c in table.items()
            if c['status'] == 'unregistered'))
    checks['computation_declared_research_only'] = \
        CHANGSHENG_TABLE_COMPUTATION == 'bazi-changsheng-per-chart-v1' \
        and CHANGSHENG_TABLE_ENGINE_CONSUMPTION == \
        'research_only_settled_cells_only'
    checks['research_only'] = CHANGSHENG_TABLE_RESEARCH_ONLY is True \
        and CHANGSHENG_TABLE_PUBLIC_ENABLED is False \
        and CHANGSHENG_TABLE_AI_ENABLED is False
    return {'valid': all(checks.values()), 'checks': checks}
