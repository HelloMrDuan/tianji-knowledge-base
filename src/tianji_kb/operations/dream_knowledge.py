"""Research-only cultural scene retrieval, using the existing reviewed model/RAG."""
import hashlib
import json
import re

from ..knowledge_index import iter_phase1_chunks
from ..rag_context import verified_reviewed_index, ref_key, RetrievalUnavailable
from ..resolver import EvidenceResolver, ROOT

VARIANT = 'traditional_chinese_dream'
_UNRESOLVED_NARRATION = re.compile(
    r'没有|没|不曾|未曾|并未|不是|未发生|差点|险些|好像|似乎|可能|如果|假如|害怕|担心|会被|只是想象|只是幻想|其实是假的|听说|讲述|说|电影|小说')
_REPORTED_CONTEXT = re.compile(r'听说|讲述|说|电影|小说|故事|视频')
_OTHER_SUBJECT = re.compile(r'别人|他人|有人|人家|他|她|朋友|哥哥|弟弟|姐姐|妹妹|爸爸|妈妈|父亲|母亲')
_OTHER_ANIMAL = re.compile(r'狗|犬|猫|虎|狼|龙|鱼|鸟|熊|狮|狐狸|兔|马|牛|羊|猪')
_CHASE = re.compile(r'蛇[^，,。.!！？?；;\n]{0,12}(?:追我|追着我)')
_LATER_BITE = re.compile(r'(?:后来|然后|接着)(?:它)?咬了我(?:的(?:手|脚))?(?:了)?$')

# A separate, explicitly first-person dream after a temporal connector is a
# fresh scene, even when its neighbor is negated. Contrast connectors only split
# after unresolved/reported clauses: ordinary later corrections stay attached.
_NEW_SELF_DREAM = re.compile(
    r'(?:但是|可是|不过|然而|但|却|然后|随后|接着|后来)'
    r'(?=(?:我|自己)(?:又|也)?梦(?:见|到)|梦(?:见|到)(?:我|自己))')
_TEMPORAL_NEW_DREAM = frozenset(('然后', '随后', '接着', '后来'))

# Conservative first-person phrasing for the ten already-reviewed scenes.
# TJ-031.55 (dream coverage batch 1, matching only): natural paraphrase
# variants of the SAME narrow reviewed scenes; no new scenes or content.
_SCENE_PARAPHRASES = {
 'dream.term.snake': (r'(?:一条|那条)?蛇(?:突然)?咬(?:了)?(?:我|我的(?:手|脚|腿|胳膊))',
                      r'(?:一条|那条)?蛇咬住(?:我|我的(?:手|脚|腿|胳膊))',
                      r'(?:一条|那条)?蛇咬伤(?:了)?(?:我|我的(?:手|脚|腿|胳膊))',),
 'dream.term.water': (r'(?:我|自己)(?:在|身处)水(?:里|中)(?:游泳|游水)?(?:感到)?(?:很)?自在',
                      r'(?:我|自己)(?:在|身处)水(?:里|中)自在地游',),
 'dream.term.fire': (r'(?:我|自己)(?:站在|坐在|身处|待在|身在|置身)火(?:里|中)',),
 'dream.term.flying': (r'(?:我|自己)飞(?:到|上)(?:了)?天(?:上)?',
                       r'(?:我|自己)飞向天空',
                       r'(?:我|自己)(?:在天上|在空中|在天空中)飞(?:翔)?',
                       r'(?:我|自己)飞在(?:天上|空中)',),
 'dream.term.falling': (r'(?:我|自己)(?:掉|跌|坠)(?:进|入|到)(?:了)?井(?:里|中)?',
                        r'(?:我|自己)(?:跌落|坠落)井(?:里|中)',),
 'dream.term.dragon': (r'(?:我|自己)(?:骑|乘)(?:着|上)?(?:一条)?龙(?:潜入|进入|钻进|飞入|入|下)(?:了)?(?:水里|水中|河里|湖里|水)',),
 'dream.term.fish': (r'(?:一群|很多|许多|成群的)鱼儿?(?:在|于)(?:水里|水中|池塘里|河里|湖里)(?:游来游去|游动|游)',
                     r'(?:群鱼|鱼群)(?:在|于)?(?:水里|水中|池塘里|河里|湖里)?(?:游来游去|游动|游水|游)',),
 'dream.term.house': (r'(?:我的|我家的|我家)(?:房子|房屋|住宅)(?:正在|在)?(?:翻新|翻修|重新装修|重新翻修)',
                      r'(?:家里|家中|我家|我的)?(?:屋宅|房屋|房子)(?:正在|在)?(?:更新|翻新|翻修)(?:了)?',),
 'dream.term.family': (r'(?:我的兄弟|我兄弟|我的两个兄弟)(?:在)?(?:互相)?(?:打架|打斗)',
                       r'(?:我的)?兄弟(?:之间)?(?:相打|打架|打斗)',),
 'dream.term.money': (r'(?:我|自己)(?:捡到|拾到|捡起|拾起)(?:了)?(?:一张|一叠|一枚|一些)?(?:纸币|钞票|钱物|钱|硬币)',
                      r'(?:我|自己)拾得(?:了)?(?:一张|一叠|一枚|一些)?(?:铜钱|纸币|钞票|钱物|钱|硬币)',),
 # TJ-019.2 batch 03: the classical entry covers two narrow sub-scenes only —
 # the dreamer dying (自死) and the dreamer seeing an unnamed person die
 # (见人死). Kinship-marked or otherwise other-subject-marked clauses stay
 # unaffirmed under the existing subject guard and never reach these patterns.
 'dream.term.death': (r'(?:我|自己)(?:死了|死去|死亡|去世)(?:了)?',
                      r'(?:看见|看到|见到)(?:一个|有个)?(?:人|路人|陌生人)(?:死了|死去|死亡|去世)',
                      r'(?:一个|有个)(?:人|路人|陌生人)(?:死了|死去|死亡)(?:了)?',),
 'dream.term.revival': (r'(?:死人|死者|死去的人|去世的人)(?:复活|活了过来|活过来)(?:了)?',
                        r'(?:去世|过世|已故)(?:的)?(?:爷爷|奶奶|外公|外婆|亲人|老人)(?:复活|活了过来|活过来)(?:了)?',
                        r'(?:死人|死者|我|自己)死而复生',),
 # TJ-031.57 (dream coverage batch 2a): six narrow scenes admitted verbatim
 # after RAW exhaustive audit (DREAM_KNOWLEDGE_BATCH_05); paraphrases stay
 # bounded to each admitted scene, bare entities never match.
 'dream.term.tooth_fall': (r'(?:我|自己)(?:的)?(?:牙齿|牙)(?:自己)?(?:掉|脱落)(?:了)?',
                           r'(?:我|自己)(?:掉|脱落)(?:了)?(?:一颗|几颗|一排)?(?:牙齿|牙)',
                           r'(?:牙齿|牙)(?:自己)?(?:掉|脱落)(?:了)?',),
 'dream.term.tiger_house': (r'(?:一只|一头)?(?:老虎|虎)(?:跑|走|闯)?(?:进|入)(?:了)?(?:我家|家中|宅中|屋里|房子里|家里)',),
 'dream.term.coffin_house': (r'(?:一口|一具)?棺材(?:被)?(?:抬|搬|送)(?:进|入)(?:了)?(?:我家|家中|宅中|家里|屋里)',),
 'dream.term.rain_road': (r'(?:我|自己)?(?:在)?(?:路上|路途中|行路时|赶路时)(?:遇到|碰上|逢)(?:了)?(?:一场)?雨',),
 'dream.term.fire_door': (r'天火烧(?:了)?(?:我家|家中|家里)?(?:的)?门',
                          r'(?:我家|家中|家里)?(?:的)?门被天火烧(?:了)?',),
 'dream.term.snake_water': (r'(?:一条|那条)?蛇(?:在|于)(?:水里|水中|河里|湖里|池塘里)(?:游来游去|游泳|游动|游)',
                            r'(?:一条|那条)?蛇(?:游|行)(?:在|于)?(?:水里|水中|水内)',),
}
_SCENE_PARAPHRASES = {key: tuple(re.compile(p) for p in patterns)
                      for key, patterns in _SCENE_PARAPHRASES.items()}

# Launch fix D3: the dream-frame prefix for conventional
# "梦见 + reviewed scene name" input ("梦见蛇咬人"). The literal
# aliases ("蛇咬我", "被蛇咬") and the bounded paraphrases do not cover
# a clause that names the reviewed scene itself after the frame.
_DREAM_FRAME_PREFIX = re.compile(r'^(?:我|自己)?梦(?:见|到)')


def _dream_frame_scene_name(clause_text, scene_name):
    """Return the reviewed scene name when it directly follows a dream frame.

    "梦见蛇咬人" / "我梦见蛇咬人" name the reviewed scene itself after
    the frame. Only a scene name at the start of the frame-stripped
    remainder counts, so a bare mention elsewhere in the clause, or a
    classifier-interposed form ("梦见一条蛇咬人"), does not match. The
    caller keeps the existing affirmation guards (negation, reported
    context, other subjects), so this adds one bounded literal form and
    no general paraphrase inference.
    """
    if not isinstance(scene_name, str) or not scene_name:
        return None
    prefix = _DREAM_FRAME_PREFIX.match(clause_text)
    if prefix is None:
        return None
    if clause_text[prefix.end():].startswith(scene_name):
        return scene_name
    return None

# Input-only modern subjects are NOT classical interpretations, sourced facts,
# or citations. This public-safe whitelist contains everyday language labels;
# it is intentionally unrelated to pending private research candidate records.
_UNREVIEWED_INPUT_PATTERNS = {
    '考试': re.compile(r'(?:梦见|梦到)(?:我|自己)?(?:在|去|参加|去参加)?(?:一场)?考试'),
    '怀孕': re.compile(r'(?:梦见|梦到)(?:我|自己)?(?:怀孕|有了身孕)'),
    '结婚': re.compile(r'(?:梦见|梦到)(?:我|自己)?(?:结婚|举行婚礼|办婚礼)'),
    '工作': re.compile(r'(?:梦见|梦到)(?:我|自己)?(?:在|去|参加|去参加)?(?:工作|上班|面试|失业)'),
    # Remaining D-grade gaps are named here as input-only observations.
    # No original-source text, grade promotion, omen, or medical claim.
    '被追': re.compile(r'(?:梦见|梦到)(?:(?:我|自己)?被(?:陌生人|人|坏人|怪物)?追(?:赶|逐)?|(?:有人|陌生人|坏人|怪物)追(?:着)?我)'),
    '故人': re.compile(r'(?:梦见|梦到)(?:(?:我|自己)?(?:已故|过世|去世|逝去)(?:的)?(?:亲人|故人)|(?:我|自己)?故人)'),
    # 死亡 left this input-only map in TJ-019.2 batch 03: the narrow classical
    # scenes 见人死/自死 are reviewed (dream.term.death), so the theme is no
    # longer an unreviewed input observation.
}


def _unreviewed_input_topics(clauses, reviewed_candidates=()):
    """Label explicit dream words only; never supply unreviewed evidence."""
    topics = []
    for label, pattern in _UNREVIEWED_INPUT_PATTERNS.items():
        spans = []
        for i, clause in enumerate(clauses):
            if not _affirmed(clauses, i):
                continue
            found = pattern.search(clause['text'])
            if found:
                span = _span(clause, found.group())
                reviewed_topic_terms = {
                    '结婚': 'dream.term.menglin_wedding_congratulations',
                    '故人': 'dream.term.menglin_deceased_thought',
                }
                covered = label in reviewed_topic_terms and any(
                    candidate.get('term_id') == reviewed_topic_terms[label]
                    and any(s['start'] <= span['start'] and span['end'] <= s['end']
                            for hit in candidate['input_matches'] for s in hit['input_spans'])
                    for candidate in reviewed_candidates)
                if not covered:
                    spans.append(span)
        if spans:
            topics.append({'label': label, 'input_spans': spans,
                           'status': 'input_observation_only',
                           'reviewed_interpretation_available': False,
                           'evidence_ids': []})
    return topics


def _narrative_clauses(text):
    clauses = []
    reported = False
    for match in re.finditer(r'[^，,。.!！？?；;\n]+', text):
        fragment = match.group()
        pieces = []
        cursor = 0
        for contrast in _NEW_SELF_DREAM.finditer(fragment):
            before = fragment[cursor:contrast.start()]
            # A temporal transition to another explicitly described dream is
            # independent. A plain contrast after an affirmed scene might be
            # its retraction, so do not split it without stronger evidence.
            # The explicit "again / also dreamed" construction marks another
            # first-person scene even after an affirmed scene; unlike a plain
            # "but I dreamed" it does not merely retract the preceding event.
            follow = fragment[contrast.end():]
            independent = (contrast.group() in _TEMPORAL_NEW_DREAM
                           or re.match(r'(?:我|自己)(?:又|也)梦(?:见|到)', follow) is not None)
            if before and (independent
                           or _UNRESOLVED_NARRATION.search(before)
                           or _OTHER_SUBJECT.search(before)
                           or _REPORTED_CONTEXT.search(before)):
                pieces.append((before, match.start() + cursor))
                cursor = contrast.end()
        pieces.append((fragment[cursor:], match.start() + cursor))
        for clause, offset in pieces:
            if _REPORTED_CONTEXT.search(clause):
                reported = True
            elif re.search(r'(?:我|自己)(?:又|也)?梦(?:见|到)|梦(?:见|到)(?:我|自己)', clause):
                reported = False
            clauses.append({'text':clause, 'start':offset, 'end':offset+len(clause),
                            'reported_context':reported})
    return clauses


def _affirmed(clauses, index):
    clause = clauses[index]
    if clause['reported_context'] or _UNRESOLVED_NARRATION.search(clause['text']):
        return False
    if _OTHER_SUBJECT.search(clause['text']):
        return False
    if index + 1 < len(clauses) and re.match(
            r'\s*(?:但|但是|可是|其实|不过|后来|结果|醒来才发现)?(?:并)?'
            r'(?:没发生|没有发生|未发生|并未发生|只是想象|只是幻想|并不是真的)',
            clauses[index+1]['text']):
        return False
    return True


def _span(clause, quote=None):
    if quote is None:
        return {key:clause[key] for key in ('start','end','text')}
    start = clause['start'] + clause['text'].index(quote)
    return {'start':start, 'end':start+len(quote), 'text':quote}


# The approved narrow source admission is a separate literal scene path,
# never a new inference model. These three terms are still inaccessible
# unless present in the verified Canonical policy and reviewed RAG.
_MENGLIN_NEW_SCENES = {
    'dream.term.menglin_bridge_big_river': re.compile(
        r'(?:一座|一条)?(?:大)?桥(?:梁)?(?:横跨|跨越|跨)(?:一条)?大河'),
    'dream.term.menglin_huishi': re.compile(
        r'(?:我|自己)?(?:在古代)?(?:参加|应)(?:古代)?(?:科举)?会试'),
    'dream.term.menglin_wedding_congratulations': re.compile(
        r'(?:(?:我|自己)?(?:正在)?(?:办|举办|举行)(?:自己的)?婚礼|我的婚礼'
        r'(?:上)?)'),
}
_MENGLIN_CONGRATULATIONS = re.compile(
    r'(?:有人|宾客|亲友|众人)?(?:向我|为我|给我)?'
    r'(?:祝贺成婚|祝贺我成婚|庆贺成婚|道贺|祝贺|庆贺)')
_MENGLIN_CONGRATULATIONS_JOIN = re.compile(r'(?:并(?:且)?|且|时|上)?(?:受到|得到)(?:宾客|亲友|众人)?(?:庆贺|祝贺|道贺)(?:了)?')


def _menglin_affirmed(clauses, i):
    if not _affirmed(clauses, i):
        return False
    # Conservative additional correction guard for the new exact scenes.
    # It does not change the affirmation behavior of any previous term.
    if i+1 < len(clauses) and re.match(
            r'\s*(?:但|但是|可是|其实|不过|原来|实际是|实际上|醒来才发现|后来|结果)?'
            r'(?:并)?(?:不是|并非|没有|没|未发生|未曾|只是想象|只是幻想|不是真的)',
            clauses[i+1]['text']):
        return False
    return True


def _menglin_scene_matches(term_id, clauses):
    """Anchor each phrase to an affirmative dream frame.

    Existing loose aliases are deliberately not used for new sources.
    Wedding is an explicit two-condition scene: the dreamer's own
    ceremony plus express congratulations. The bounded adjacent phrase
    allows '有人向我祝贺成婚' ONLY as an action addressed to the dreamer,
    not as another person's reported dream. It never changes the
    existing global subject guard or any older term.
    """
    pattern = _MENGLIN_NEW_SCENES[term_id]
    wedding = term_id == 'dream.term.menglin_wedding_congratulations'
    matches = []
    for i, clause in enumerate(clauses):
        if not _menglin_affirmed(clauses, i):
            continue
        frame = _DREAM_FRAME_PREFIX.match(clause['text'])
        if frame is None:
            continue
        remainder = clause['text'][frame.end():]
        if not wedding:
            if pattern.fullmatch(remainder):
                matches.append({'method': 'bounded_menglin_scene_after_dream_frame',
                                'alias': None, 'input_spans': [_span(clause)]})
            continue
        ceremony = pattern.match(remainder)
        if ceremony is None:
            continue
        tail = remainder[ceremony.end():]
        # A joined same-clause phrase explicitly indicates reception by the
        # dreamer. Bare ceremony never matches.
        if _MENGLIN_CONGRATULATIONS_JOIN.fullmatch(tail):
            matches.append({'method': 'bounded_menglin_scene_after_dream_frame',
                            'alias': None, 'input_spans': [_span(clause)]})
            continue
        if tail or i+1 >= len(clauses):
            continue
        next_clause = clauses[i+1]
        next_text = next_clause['text']
        if not _MENGLIN_CONGRATULATIONS.fullmatch(next_text):
            continue
        # The recipient must be explicitly the dreamer, so "宾客道贺" in
        # isolation or congratulations concerning someone else are refused.
        if not re.search(r'向我|为我|给我|祝贺我成婚', next_text):
            continue
        # A tightly delimited '有人' is the giver of congratulations.
        # Remove only that already-validated prefix for the old guard;
        # original caller spans are taken from the unchanged clauses.
        local = list(clauses)
        local[i+1] = {**next_clause, 'text': next_text.removeprefix('有人')}
        if not _menglin_affirmed(local, i+1):
            continue
        matches.append({'method': 'bounded_menglin_wedding_then_congratulations',
                        'alias': None, 'input_spans': [_span(clause), _span(next_clause)]})
    return matches


# Second Menglin batch: these exact three scenes only. The old 21-term
# matching paths and global affirmation/reporting guards stay unchanged.
_MENGLIN2_FRAME = re.compile(r'^(?:我|自己)?梦(?:见|到|里|中)')
_MENGLIN2_SCENES = {
    'dream.term.menglin_sudden_strong_wind': re.compile(
        r'(?:突然|忽然|忽)(?:刮起|刮|起)(?:了)?大风'),
    'dream.term.menglin_eaves_water_freezes': re.compile(
        r'(?:屋)?檐(?:水滴(?:结|变)?成冰|滴下的水(?:结|凝)成冰|滴水(?:结|凝)成冰)'),
}
_MENGLIN2_DECEASED = 'dream.term.menglin_deceased_thought'
_MENGLIN2_KIN = r'母亲|妈妈|父亲|爸爸|爷爷|奶奶|外公|外婆|祖父|祖母|亲人|亲友|家人|亲属|哥哥|弟弟|姐姐|妹妹|丈夫|妻子|朋友'
_MENGLIN2_LOST_PERSON = re.compile(
    r'(?:我|自己)?(?:的)?(?:已故|亡故|故去|去世|离世|过世|逝去)(?:的)?(?P<kin>'+_MENGLIN2_KIN+r')')
_MENGLIN2_THOUGHT = re.compile(
    r'(?:醒后|醒来后)?(?:我|自己)?(?:仍然|依然|仍|还)?(?:非常|十分|很|特别|深深)?'
    r'(?:思念|想念|怀念)(?P<object>她|他|他们|这个亲人|这位亲人|这位朋友|这位亲友)?')
# Never use the classical observation for causality, diagnosis, a prediction
# or communication with the deceased. Guard is local, including a later
# question next to an otherwise valid scene.
_MENGLIN2_UNSAFE_CONTEXT = re.compile(
    r'托梦|显灵|灵魂|亡灵|鬼魂|魂魄|来世|转世|通灵|招魂|附身|'
    r'传话|传讯|传达|讯息|联系|沟通|跟我说|对我说|要告诉我|对话|聊天|交谈|交流|讲话|说话|求助|'
    r'复活|活过来了|活了过来|死而复生|'
    r'诊断|心理疾病|精神病|抑郁|焦虑症|疾病|生病|病了|'
    r'原因|为什么|意味着|说明什么|寓意|预示|预兆|征兆|吉凶|是不是|(?:会|能)不会')


def _menglin2_matches(term_id, clauses):
    """Fullmatch one positive dream scene, or two explicitly bound clauses.

    For deceased/thought, mask only the already-proven kinship object and
    thought pronoun AFTER both fullmatches. Never mask raw reporting or
    uncertainty. A dream of a deceased person in isolation cannot support
    this item. Span offsets always refer to the original text.
    """
    matches = []
    if term_id == _MENGLIN2_DECEASED and any(
            _MENGLIN2_UNSAFE_CONTEXT.search(c['text']) for c in clauses):
        return matches
    for i, clause in enumerate(clauses):
        frame = _MENGLIN2_FRAME.match(clause['text'])
        if frame is None:
            continue
        # A bare frame after another person's preceding dream is not a
        # new first-person assertion. Explicit "我梦..." resolves the role.
        if (i > 0 and not re.match(r'^(?:我|自己)梦', clause['text'])
                and (_OTHER_SUBJECT.search(clauses[i-1]['text'])
                     or clauses[i-1]['reported_context'])):
            continue
        remainder = clause['text'][frame.end():]
        if term_id in _MENGLIN2_SCENES:
            if _menglin_affirmed(clauses, i) and _MENGLIN2_SCENES[term_id].fullmatch(remainder):
                matches.append({'method': 'bounded_menglin2_scene_after_dream_frame',
                                'alias': None, 'input_spans': [_span(clause)]})
            continue
        # Explicit dreamer frame, one bounded deceased relative/friend
        # followed by an immediate self-described thought. No omitted
        # death marker, bare old friend, inferred mourning, or loose join.
        person = _MENGLIN2_LOST_PERSON.fullmatch(remainder)
        if person is None or i+1 >= len(clauses):
            continue
        thought = clauses[i+1]
        feeling = _MENGLIN2_THOUGHT.fullmatch(thought['text'])
        if feeling is None:
            continue
        kin, obj = person.group('kin'), feeling.group('object')
        if (kin in ('母亲','妈妈','奶奶','外婆','祖母','姐姐','妹妹','妻子') and obj == '他'
                or kin in ('父亲','爸爸','爷爷','外公','祖父','哥哥','弟弟','丈夫') and obj == '她'
                or obj == '他们'
                or (kin == '朋友' and obj in ('这个亲人','这位亲人'))
                or (kin not in ('朋友','亲友') and obj == '这位朋友')):
            continue
        # Both fullmatches prove their grammatical role. Preserve raw
        # negation/reporting, masking only these captured object tokens.
        if any(c['reported_context'] or _UNRESOLVED_NARRATION.search(c['text'])
               for c in (clause, thought)):
            continue
        local = list(clauses)
        a, b = person.span('kin')
        a, b = frame.end()+a, frame.end()+b
        local[i] = {**clause, 'text': clause['text'][:a]+'亲属'+clause['text'][b:]}
        if obj is not None:
            a,b = feeling.span('object')
            local[i+1] = {**thought, 'text': thought['text'][:a]+'亲属'+thought['text'][b:]}
        if not _menglin_affirmed(local, i) or not _menglin_affirmed(local, i+1):
            continue
        matches.append({'method': 'bounded_menglin2_deceased_then_explicit_thought',
                        'alias': None, 'input_spans': [_span(clause),_span(thought)]})
    return matches


# Narrow third-wave candidate scene predicates. No standalone alias admits
# a scene, and execution still requires a corresponding verified private term.
_MENGLIN3_SCENES = {('dream.term.menglin_'+key): re.compile(value)
                    for key,value in {'cat_catches_mouse': '(?:一只)?猫(?:正在|正|在)?(?:捕捉|捕|捉)(?:住|到|了)?(?:一只)?(?:老)?鼠',
 'cat_swallows_live_fish': '(?:一只)?猫(?:正在|正|在)?(?:吞下|吞食|吞)(?:了)?(?:一条)?活鱼',
 'dog_bites_person': '(?:一只|一条)?(?:狗|犬)(?:正在|正|在)?(?:咬住|咬)(?:了)?(?:我|自己|(?:梦里)?(?:一|某)个人|人)',
 'dogs_bite_each_other': '(?:两只|两条|两|两头)(?:狗|犬)(?:正在|正|在)?(?:互相|彼此|相互|互)(?:撕咬|咬)',
 'dog_speaks': '(?:一只|一条)?(?:狗|犬)(?:竟然|居然)?(?:口吐人言|说人话|作人言)',
 'sow_gives_birth': '(?:一头)?母猪(?:正在|正|在)?(?:生下(?:了)?(?:一窝|几只)?小猪|生小猪|产仔)',
 'child_rides_horse': '(?:一个)?(?:小孩|小朋友|孩子)(?:坐在马背上)?(?:正在|正|在)?(?:骑马|乘马)',
 'swallow_dances_between_beams': '(?:一只|几只)?燕子在(?:房|屋)梁(?:间|之间)飞舞',
 'swallow_nests_woods': '(?:一只|几只)?燕子在(?:林间树上|树林里|林木间)(?:筑巢|搭窝)',
 'caught_big_fish': '(?:我|自己)?(?:钓鱼)?(?:钓到|钓上来|钓得)(?:了)?(?:一条)?大鱼',
 'fish_flying_sky': '(?:一条)?鱼(?:在天空飞|在天上飞|飞在天上)',
 'fear_thunder_cover_ears': '(?:我|自己)?(?:怕雷声而|打雷(?:很)?害怕就|因雷声害怕而)(?:捂住|掩住|捂|掩)耳朵',
 'walking_dew_wets_clothes_shoes': '(?:我|自己)?(?:在露水中走路|走过露水)(?:衣服和鞋都湿了|衣履俱湿|衣鞋全湿)',
 'snow_falls_on_body': '(?:雪|雪花)(?:飘)?落(?:在|到)(?:我|自己)身上',
 'lie_in_snow': '(?:我|自己)?(?:躺|卧)在雪地上',
 'lie_on_chair': '(?:我|自己)?(?:躺|卧)在(?:椅子|长椅|椅)上',
 'lay_bedding': '(?:我|自己)?(?:正在|正|在)?(?:铺设|铺)被褥',
 'hall_collapses': '堂屋(?:倾塌|塌陷)(?:了)?',
 'outsider_sits_as_hall_host': '(?:外人端坐在自家堂屋主位像主人一样|陌生人坐在堂屋的主人位置)'}.items()}

# Candidate fourth batch: same conservative affirmed full-scene gate.
_MENGLIN4_SCENES = {
    'dream.term.menglin_imperial_exam_list': re.compile('(?:我|自己)?(?:在古代)?(?:查看|看)(?:古代)?科举(?:放榜|榜单|榜)'),
    'dream.term.menglin_house_interior_fire': re.compile('(?:我家|自家|自己的家)(?:屋内|宅中|房屋内部|家中|里面)(?:突然)?(?:起火|着火|失火)(?:了)?'),
    'dream.term.menglin_neighbor_fire_spreads_to_own_room': re.compile('(?:邻居家|邻家)(?:突然)?(?:起火|着火|失火)(?:后)?(?:并|又|随后)?(?:蔓延|烧)(?:到|至|及)(?:我家|自家)(?:房屋|房子|房间)(?:了)?'),
    'dream.term.menglin_carry_torch_while_walking': re.compile('(?:我|自己)?(?:举着|拿着|手持|执着)(?:一支|一柄|一把)?火把(?:在|沿着)?(?:路上行走|赶路|走路|行路)'),
    'dream.term.menglin_thief_enters_room_and_leaves': re.compile('(?:小偷|盗贼|贼)(?:进了|进入|进到|走进)(?:我家)?(?:房间|屋内|室内)(?:后)?(?:又|随后|然后)(?:离开|走了|出去了|离去)'),
}


# Fifth-batch candidates: exact affirmative dream scene, not a general
# interpretation of crying. Canonical and reviewed provenance must separately
# authorize both terms before the retrieval layer can expose either.
# A temporal connector may precede an explicitly first-person dream.
# Never use a bare "then dreamed" to resolve another person's account.
_MENGLIN5_FRAME = re.compile(
    r'^(?:(?:然后|随后|接着|后来)?(?:我|自己)(?:又|也)?梦|梦)(?:见|到|里|中)')
_MENGLIN5_EXPLICIT_SELF = re.compile(r'^(?:然后|随后|接着|后来)?(?:我|自己)(?:又|也)?梦')
_MENGLIN5_SCENES = {
    'dream.term.menglin_face_to_face_weeping': re.compile(
        r'(?:我|自己)?(?:与|和|跟)(?:一个|一位)?人(?:面对面坐着|面对面坐下|相对而坐|对坐)'
        r'(?:流泪|落泪|哭泣流泪|哭着流泪)'),
    'dream.term.menglin_cry_aloud_tears_flowing': re.compile(
        r'(?:我|自己)?(?:放声大哭|放声哭泣|大声哭泣|大声哭)'
        r'(?:且|并且|并|而且)?(?:泪流满面|眼泪直流|泪水直流|涕泪交垂|流着眼泪|流泪)'),
}


# Sixth-batch prospective exact boat scenes. This local candidate is not
# admitted unless the verified private term and reviewed index authorize it.
_MENGLIN6_SCENES = {
    'dream.term.menglin_boat_inside_room': re.compile('(?:我|自己)?(?:在|于)?(?:房间|屋内|房内|室内)(?:里|中)?(?:乘船|坐船|乘舟)'),
    'dream.term.menglin_boat_watch_sun_moon': re.compile('(?:我|自己)?(?:乘船|坐船|乘舟)(?:时|途中)?(?:看|观看)(?:见|到|着)?(?:太阳和月亮|日月|太阳与月亮)'),
    'dream.term.menglin_board_boat_cross_ferry': re.compile('(?:我|自己)?(?:登舟|登船|上船)(?:后)?(?:渡过|渡|通过)(?:古代)?关津'),
    'dream.term.menglin_drink_on_boat': re.compile('(?:我|自己)?(?:在|于)?(?:船上|船中|舟中)(?:喝酒|饮酒)'),
    'dream.term.menglin_lie_in_small_boat': re.compile('(?:我|自己)?(?:躺|卧)(?:在|于)(?:一艘|一叶|一条)?(?:小舟|小船)(?:里|中|上)'),
    'dream.term.menglin_cabin_leak_wets_clothes': re.compile('(?:我|自己)?(?:在)?船舱(?:里|中)?(?:漏水|水漏)(?:并且|并|且|后|而)?(?:弄湿|打湿|沾湿)(?:了)?(?:我|自己)?(?:的)?衣服'),
    'dream.term.menglin_capsized_river_rescued_ashore': re.compile('(?:我|自己)?(?:在)?(?:江中|江里)(?:船翻了|翻船|覆舟)(?:后|随后|然后)?(?:被|由)(?:另一艘船|另一条船|别的船)(?:救上岸|救扶登岸|救到岸上)'),
    'dream.term.menglin_favorable_sail_reaches_shore': re.compile('(?:我|自己)?(?:顺帆达岸|乘帆船顺风到岸|坐帆船顺风抵达岸边|乘帆船顺风靠岸)'),
}


# Seventh-batch prospective exact household scenes. Existing scene and
# global affirmation guards are unchanged; canonical review still gates retrieval.
_MENGLIN7_SCENES = {
    'dream.term.menglin_big_fish_leaps_in_basin': re.compile('(?:我|自己)?(?:看见|看到)?(?:一条)?大鱼(?:在|于)(?:水盆|盆(?:里|中|内)的水)(?:里|中|内)?(?:跳跃|跃动|跳动)|(?:我|自己)?大鱼跃盆水中'),
    'dream.term.menglin_bath_towel_on_door': re.compile('(?:我|自己)?(?:洗澡|沐浴)(?:完|后|之后|完后)?(?:又|并且|并|且|随后|然后)?(?:(?:把|将)(?:浴巾|帨巾|毛巾)(?:挂|掛)(?:在|到|于|於)门上|(?:挂|掛)(?:帨巾|浴巾|毛巾)(?:在|于|於)门上)'),
    'dream.term.menglin_blanket_worn_as_clothing': re.compile('(?:我|自己)?(?:(?:披着|披上|披)(?:被子|被褥|被)(?:当作|当|作|作为)(?:衣服|衣裳)(?:穿)?|(?:把|将)(?:被子|被褥|被)(?:披在身上|披着)(?:当作|当|作|作为)(?:衣服|衣裳)(?:穿)?)'),
    'dream.term.menglin_mattress_used_as_quilt': re.compile('(?:我|自己)?(?:把|将)(?:床褥|褥子|褥)(?:当作|当|作|作为)(?:被子|被)(?:盖)?'),
    'dream.term.menglin_raise_cups_facing_each_other': re.compile('(?:举杯相向|(?:我|自己)?(?:与|和|跟)(?:一个|一位)?人(?:(?:面对面|相对)(?:一起|同时)?(?:举杯|举起杯子)|举杯相向))'),
}


def _menglin3_matches(term_id, clauses, *, patterns=_MENGLIN3_SCENES,
                      method="bounded_menglin3_scene_after_dream_frame",
                      frame_pattern=_MENGLIN2_FRAME,
                      explicit_self_pattern=re.compile(r'^(?:我|自己)梦')):
    hits = []
    pattern = patterns[term_id]
    for i, clause in enumerate(clauses):
        frame = frame_pattern.match(clause['text'])
        if frame is None:
            continue
        remainder = clause['text'][frame.end():]
        if not pattern.fullmatch(remainder):
            continue
        explicit_self = bool(explicit_self_pattern.match(clause['text']))
        if i > 0 and not explicit_self and (
                clauses[i-1]['reported_context'] or _OTHER_SUBJECT.search(clauses[i-1]['text'])):
            continue
        # Only validated fullmatch roles may be masked in the local clauses.
        # Unlike broad exemption, this cannot admit an arbitrary reported
        # dream or uncertainty. Preserve original spans, global old guards.
        local = list(clauses)
        local_text = clause['text']
        if term_id.endswith('dog_speaks') and '说人话' in remainder:
            local_text = local_text.replace('说人话','口吐人言')
            # "说" in the fully matched dog action caused the report flag.
            # An existing report from a preceding clause still blocks.
            if i > 0 and clauses[i-1]['reported_context']:
                continue
            local[i] = {**clause, 'text':local_text, 'reported_context':False}
        elif term_id.endswith('child_rides_horse'):
            local[i] = {**clause, 'text':local_text.replace('小朋友','小孩')}
        elif term_id.endswith('fear_thunder_cover_ears'):
            local[i] = {**clause, 'text':local_text.replace('害怕','畏惧')}
        if not _menglin_affirmed(local, i):
            continue
        hits.append({'method':method,
                     'alias':None, 'input_spans':[_span(clause)]})
    return hits


def _scene_matches(term_id, attrs, clauses):
    if term_id in _MENGLIN7_SCENES:
        return _menglin3_matches(term_id, clauses, patterns=_MENGLIN7_SCENES,
                                 method="bounded_menglin7_scene_after_dream_frame",
                                 frame_pattern=_MENGLIN5_FRAME,
                                 explicit_self_pattern=_MENGLIN5_EXPLICIT_SELF)
    if term_id in _MENGLIN6_SCENES:
        return _menglin3_matches(term_id, clauses, patterns=_MENGLIN6_SCENES,
                                 method="bounded_menglin6_scene_after_dream_frame",
                                 frame_pattern=_MENGLIN5_FRAME,
                                 explicit_self_pattern=_MENGLIN5_EXPLICIT_SELF)
    if term_id in _MENGLIN5_SCENES:
        return _menglin3_matches(term_id, clauses, patterns=_MENGLIN5_SCENES,
                                 method="bounded_menglin5_scene_after_dream_frame",
                                 frame_pattern=_MENGLIN5_FRAME,
                                 explicit_self_pattern=_MENGLIN5_EXPLICIT_SELF)
    if term_id in _MENGLIN4_SCENES:
        return _menglin3_matches(term_id, clauses, patterns=_MENGLIN4_SCENES,
                                 method="bounded_menglin4_scene_after_dream_frame")
    if term_id in _MENGLIN3_SCENES:
        return _menglin3_matches(term_id, clauses)
    if term_id in _MENGLIN2_SCENES or term_id == _MENGLIN2_DECEASED:
        return _menglin2_matches(term_id, clauses)
    if term_id in _MENGLIN_NEW_SCENES:
        return _menglin_scene_matches(term_id, clauses)
    matches = []
    for index, clause in enumerate(clauses):
        if not _affirmed(clauses, index):
            continue
        for alias in attrs['scene_aliases']:
            if alias in clause['text']:
                if term_id == 'dream.term.snake' and alias.startswith('被'):
                    prefix = clause['text'].split(alias,1)[0].strip()
                    if not re.fullmatch(r'(?:然后|随后|接着|后来)?(?:(?:(?:我)?(?:昨天晚上|昨天|昨晚|前晚|夜里)(?:我)?|我)?梦(?:见|到))?(?:我|自己)?',prefix):
                        continue
                matches.append({'method':'literal_reviewed_scene_alias', 'alias':alias,
                                'input_spans':[_span(clause,alias)]})
        scene_name_hit = None
        if not any(alias in clause['text'] for alias in attrs['scene_aliases']):
            scene_name_hit = _dream_frame_scene_name(clause['text'], attrs.get('scene'))
            if scene_name_hit is not None:
                matches.append({'method': 'literal_reviewed_scene_name_after_dream_frame',
                                'alias': None, 'input_spans': [_span(clause, scene_name_hit)]})
        if (not any(alias in clause['text'] for alias in attrs['scene_aliases'])
                and scene_name_hit is None):
            for pattern in _SCENE_PARAPHRASES.get(term_id, ()):
                match = pattern.search(clause['text'])
                if match:
                    matches.append({'method':'bounded_reviewed_scene_paraphrase',
                                    'alias':None, 'input_spans':[_span(clause,match.group())]})
                    break
        # Only this reviewed snake-bite scene has a bounded two-clause pattern.
        # It never supplies a separate meaning for water or being chased.
        if (term_id == 'dream.term.snake' and index > 0
                and _LATER_BITE.fullmatch(clause['text'].strip())
                and _affirmed(clauses, index-1)):
            previous = clauses[index-1]
            if (previous['text'].count('蛇') == 1 and _CHASE.search(previous['text'])
                    and not _OTHER_ANIMAL.search(previous['text'])
                    and not re.search(r'群蛇|几条蛇|多条蛇|两条蛇|还有|另外|和|与',previous['text'])):
                matches.append({'method':'bounded_adjacent_snake_chase_then_self_bite',
                                'alias':None, 'input_spans':[_span(previous),_span(clause)]})
    return matches


def _narrative_observations(clauses):
    observations = []
    for index, clause in enumerate(clauses):
        if _affirmed(clauses,index) and _CHASE.search(clause['text']):
            observations.append({'action':'being_chased', 'subject':'dreamer',
                'input_spans':[_span(clause)], 'status':'input_observation_only',
                'reviewed_interpretation_available':False, 'evidence_ids':[]})
    return observations

def retrieve(dream_text, *, variant=VARIANT, root=ROOT):
    if variant != VARIANT:
        raise ValueError('Modern psychology and other dream variants are not reviewed')
    if not isinstance(dream_text, str) or not dream_text.strip():
        raise ValueError('Expected a nonempty dream narrative')
    resolver = EvidenceResolver(root)
    policy = resolver.entities['dream.concept.traditional_variant_v1'][1]['attributes']
    index = verified_reviewed_index(resolver)
    trusted = {row['id']: row for row in iter_phase1_chunks(resolver.root, resolver.model)
               if row['metadata']['domain'] == 'dream'}
    clauses = _narrative_clauses(dream_text)
    entities, candidates, evidence, retrieved = [], [], {}, []
    for term_id in policy['reviewed_term_ids']:
        collection, term = resolver.entities[term_id]
        attrs = term['attributes']
        if collection != 'terms' or term['domain'] != 'dream' or term['variant'] != variant:
            raise RetrievalUnavailable('Unreviewed dream term variant')
        aliases = list(dict.fromkeys(attrs['entity_aliases'] + attrs['scene_aliases']))
        mentions = [alias for alias in aliases if alias in dream_text]
        if mentions:
            entities.append({'term_id': term_id, 'symbol': attrs['symbol'],
                             'entity': attrs['entity'], 'mentions': mentions,
                             'status': 'literal_mentions_only'})
        input_matches = _scene_matches(term_id, attrs, clauses)
        scene_hits = list(dict.fromkeys(hit['alias'] for hit in input_matches if hit['alias']))
        if not input_matches:
            continue
        rule = resolver.rule(attrs['rule_id'])
        if rule['domain'] != 'dream' or rule['variant'] != variant or term_id not in rule['term_refs']:
            raise RetrievalUnavailable('Unreviewed scene-to-rule relationship')
        if (rule['result']['interpretation_candidate'] != attrs['interpretation']
                or rule['result']['interpretation_type'] != variant
                or rule['result']['personal_prediction'] is not False):
            raise RetrievalUnavailable('Dream candidate differs from reviewed cultural rule')
        rows = index.search(term['name'], domain='dream', topic='knowledge_term', limit=40)
        row = next((r for r in rows if r['metadata'].get('entity_id') == term_id), None)
        if row is None:
            continue
        if {key: row[key] for key in ('id', 'text', 'metadata')} != trusted.get(row['id']):
            raise RetrievalUnavailable('Dream retrieval differs from reviewed Canonical term')
        refs = resolver.resolve(rule['id'], variant)
        if {ref_key(r) for r in refs} != {ref_key(r) for r in row['metadata']['source_refs']}:
            raise RetrievalUnavailable('Dream scene evidence does not match reviewed retrieval')
        ids = []
        for ref in refs:
            eid = hashlib.sha256(json.dumps(ref, ensure_ascii=False, sort_keys=True).encode()).hexdigest()[:24]
            evidence[eid] = ref
            ids.append(eid)
        candidates.append({'term_id': term_id, 'symbol': attrs['symbol'], 'scene': attrs['scene'],
                           'scene_alias_hits': scene_hits, 'input_matches': input_matches, 'rule_id': rule['id'],
                           'match_kind': 'reviewed_cultural_scene_retrieval',
                           **{key: attrs[key] for key in ('source', 'locator', 'original_text_short_quote',
                               'interpretation', 'interpretation_type', 'limitations', 'confidence', 'cultural_context')},
                           'evidence_level': row['metadata']['evidence_level'], 'evidence_ids': ids,
                           'personal_prediction': False})
        retrieved.append({'id': row['id'], 'entity_id': term_id,
                          'canonical_path': row['metadata']['canonical_path'], 'evidence_ids': ids})
    return {'domain': 'dream', 'variant': variant, 'mode': 'research',
            'status': 'reviewed_interpretation_candidates' if candidates else 'no_reviewed_interpretation',
            'entities': entities, 'matched_interpretations': candidates,
            'interpretation_candidates': candidates, 'narrative_observations': _narrative_observations(clauses),
            'unreviewed_input_topics': _unreviewed_input_topics(clauses, candidates),
            'evidence': evidence, 'retrieval': retrieved,
            'retrieval_method': 'bounded_scene_match_and_reviewed_rag',
            'chart_generated': False, 'public_enabled': False, 'ai_enabled': False,
            'limitations': [f"仅审核 {len(policy['reviewed_term_ids'])} 个具体传统梦场景；有限句式识别不是完整自然语言理解。",
                            '否定、假设、间接叙述或语义不清时保守不采纳；同一实体不等于同一梦义。',
                            '仅支持固定审核场景的第一人称有限同义句、梦框后直接点名已审核场景名（如“梦见蛇咬人”）及单蛇追我后紧邻咬我；不作一般指代推理或组合释义。',
                            '被追只是输入动作观察，不生成文化解释；未命中不调用 LLM。']}


def public_source_title(evidence, candidate):
    """Resolve the public source title for a matched candidate from its
    own reviewed evidence records (TJ-031.5, Track C LOW-2).

    The title is whatever the referenced evidence record itself carries
    ('classic_title', then 'source_title', then 'title'). When no
    referenced record carries a title, return '' so the caller presents
    the source as unlabelled instead of inventing one. This replaces a
    formerly hardcoded source label that did not follow the records.
    """
    if not isinstance(evidence, dict) or not isinstance(candidate, dict):
        return ''
    for eid in candidate.get('evidence_ids') or []:
        record = evidence.get(eid)
        if not isinstance(record, dict):
            continue
        for field in ('classic_title', 'source_title', 'title'):
            title = record.get(field)
            if isinstance(title, str) and title.strip():
                return title
    return ''
