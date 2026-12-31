"""TJ-018.1 source base/version/legal-citation registration: blob_sha coverage.

Every classical (kind=classical) source in config/knowledge_sources.json
must carry the fixed git blob SHA of its upstream file at the pinned
commit (the "fixed byte hash" of the TJ-018.1 WBS requirement:
version, license, fixed commit/byte hash, page/line/char position).

The 74 values in EXPECTED_BLOB_SHA were resolved firsthand from the
upstream repositories' git trees at the pinned commits (GitHub API,
recursive tree, not truncated):
  - garychowcmu/daizhigev20 @ 4a6d6f2088825f132521d848c2ea86cf9c9a7620
    (xieji-relations, 6 ten-wings, zhaifa-phase2)
  - sunls2/zhouyi @ 695013f277dc0548eadf608a6cbabadfbb420312
    (zhouyi01-64, one file per hexagram)
  - yaomancy/liuyao-engine @ 53291663a4c733c4cbdfa174a8d3075475c07fd3
    (bushi, zengshan)

Method validation (the blob_sha convention): blob_sha is the git blob
hash of the UPSTREAM file, not of the local snapshot/extract. Proof:
the dream source's registered blob_sha 0c7b0823... equals the upstream
周公解梦.txt blob at the same commit (verified via the contents API),
while the local excerpts file (649 bytes) hashes to a different blob;
and the already-registered meihua/benyi blob_sha values match the
daizhigev20 tree exactly. So a local extract being smaller than the
upstream file (e.g. xieji 762673 vs 834869 bytes) does not invalidate
the blob_sha.

Excluded, with reason (not a gap in this batch):
  - bazi.source.zipingzhenquan: provenance_kind=library_scan (NLC
    library scan, not a git repo); commit/blob_sha are correctly null,
    and catalog_id + pdf_sha256 identify it instead (schema E0381).
  - 6 implementation sources (kind=implementation: najia, qfdk,
    lunar-python, iztro, fengshui-master, kinliuren): code
    implementations, not classical entries; their blob_sha is a
    separate concern and is not filled in here.
"""

import copy
import re
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]

HEX40 = re.compile(r"^[0-9a-f]{40}$")
HEX64 = re.compile(r"^[0-9a-f]{64}$")

# Pinned expected blob_sha values, resolved firsthand from the upstream
# git trees at the pinned commits (see module docstring). Sorted by id.
EXPECTED_BLOB_SHA = {
    "bazi.source.xieji-relations": "687e83a615c64a545591bf72aafcd022f66ec678",
    "fengshui.source.zhaifa-phase2": "568cdea4e8ef9d143286deeecd5e4967f34d0166",
    "liuyao.source.bushi": "30a681259c56e3fd9c4937bf4a90b8ef5f0a1c78",
    "liuyao.source.zengshan": "5ff9b5aadb325162a62f728dd082e937b916891c",
    "yijing.source.shuogua": "ebbe4a4dee79b344fd0c9b97bb90b621bb91ced5",
    "yijing.source.tuan_xiang_wenyan": "ebbe4a4dee79b344fd0c9b97bb90b621bb91ced5",
    "yijing.source.xici": "ebbe4a4dee79b344fd0c9b97bb90b621bb91ced5",
    "yijing.source.xici_xia": "ebbe4a4dee79b344fd0c9b97bb90b621bb91ced5",
    "yijing.source.xugua": "ebbe4a4dee79b344fd0c9b97bb90b621bb91ced5",
    "yijing.source.zagua": "ebbe4a4dee79b344fd0c9b97bb90b621bb91ced5",
    "yijing.source.zhouyi01": "22db8b078c2f650453333dbf51116d5875f79e00",
    "yijing.source.zhouyi02": "56df66017c6364862fc2d7b37263552e78efd9b3",
    "yijing.source.zhouyi03": "d5b5159b9667c255831aab63dcb19a7370442416",
    "yijing.source.zhouyi04": "5cfe1fe579d28d8cac712ed849aab7f9116316c4",
    "yijing.source.zhouyi05": "587c333454eb2e8584eb6cc404ad29dea8a5c6fd",
    "yijing.source.zhouyi06": "8682adf7b2d8c25deb9370e9d2c84ece0a5b1a91",
    "yijing.source.zhouyi07": "61fe227c48f352014c64c6a78773258eb6031dd2",
    "yijing.source.zhouyi08": "188f915792b8c88bd5276a4b2579751bc826b9a9",
    "yijing.source.zhouyi09": "6f518abc2bb2d2dbe744697c7d881a56c517225d",
    "yijing.source.zhouyi10": "8f6ec2848311f4231c1ff2657636bdd799c6291c",
    "yijing.source.zhouyi11": "f3724b32b9f689c2f26c627371ae639ff43059a1",
    "yijing.source.zhouyi12": "8d0dfb3daf26ccb43d2ef3c0f3424243887e29f5",
    "yijing.source.zhouyi13": "2c18c9c4ad7667d96877fc17564a8438b2aa4a00",
    "yijing.source.zhouyi14": "5d097e89b98c29b40bd7884718ce166df689bac1",
    "yijing.source.zhouyi15": "6c4697e05ce1dc07e36aa4c242c94e0387429024",
    "yijing.source.zhouyi16": "76134724fa465854ae5e36ee5a2133f614251785",
    "yijing.source.zhouyi17": "51eaeb3dcde353b19a312978dde6acfe3a8adcef",
    "yijing.source.zhouyi18": "6c0e347a0c7667c97b4ad425c22374b6ed27e6d2",
    "yijing.source.zhouyi19": "c658f98a89019c7880e645579667de729c073bf7",
    "yijing.source.zhouyi20": "ea6c14bcb6ed286d7e510e3da99afa5578d7c35c",
    "yijing.source.zhouyi21": "596172d281dcab2b1411c7bf83f562ce5c6cb6bd",
    "yijing.source.zhouyi22": "ea61ef76bcd05b8a18e909f609200a7e7dd828bd",
    "yijing.source.zhouyi23": "defc6dcc6b00d6e5ffbf1a49fbcbb6ca0c76d089",
    "yijing.source.zhouyi24": "30babb3121e666886393c4c9acb96d28fc1dac33",
    "yijing.source.zhouyi25": "24c252288891f66c1d18853ca86b4d528feefad2",
    "yijing.source.zhouyi26": "c768bbc0e9cbd5afcd134e74e4aa7da4e7dfbc1a",
    "yijing.source.zhouyi27": "10c8ef1e01bc3b6ada875b22508bce5a6d4ddd06",
    "yijing.source.zhouyi28": "9659595e5a5acd5081f0fe41f26d57856f46ebf0",
    "yijing.source.zhouyi29": "027ab1b62d8575b918e0627ac828ec6ff92d35e9",
    "yijing.source.zhouyi30": "65ecef47091a2a5c2eff755b86ff985114be0ffa",
    "yijing.source.zhouyi31": "0eccd602e470c86a08be701bc4f47fff24a32486",
    "yijing.source.zhouyi32": "0f27c5faa092f7fea564f49dc4c58a115de46545",
    "yijing.source.zhouyi33": "54920ddd01afc57b4fe5557e08294b6735a6f978",
    "yijing.source.zhouyi34": "63ace57b8a19a8d7d9cfb5c14f8515614b5400d8",
    "yijing.source.zhouyi35": "dbd6f467fa4bddb950d05373412070e377622e15",
    "yijing.source.zhouyi36": "8df5012a709aa9493eb7c514a81b22188ddac8c3",
    "yijing.source.zhouyi37": "ca9a087a2257116740d45bb6527ffc91649385ed",
    "yijing.source.zhouyi38": "72e1c3ddfa31d4b3bcc2379f8b8140a384a7f278",
    "yijing.source.zhouyi39": "a93b5f13fa84a0e5a659fe22df18b6d16fdef380",
    "yijing.source.zhouyi40": "73ca8704569f9333f0830e29ed7f483a7f43256f",
    "yijing.source.zhouyi41": "d5d3d575b1e521e288d4b25716cf2a47112822b1",
    "yijing.source.zhouyi42": "b7add14c4ccf4146f5e28fc81537d7e2a5b86edd",
    "yijing.source.zhouyi43": "716e0ecee31ecbf1f7dabe2d96062ef515d68aa0",
    "yijing.source.zhouyi44": "c893fe28846aebd64d132133d053d9bb007a2fd2",
    "yijing.source.zhouyi45": "f84854da6ca4f63b541a7695f2864b38453b5a5e",
    "yijing.source.zhouyi46": "406380fb7b6b29cc703a88dd48f7fff92ea8c4d4",
    "yijing.source.zhouyi47": "d96e03affac05aa51d6efacead4084514b34c208",
    "yijing.source.zhouyi48": "bb9f3e02fda5a25f096c924ec2a123003d5751d1",
    "yijing.source.zhouyi49": "07affbcda38bca37081b0eed75d0492dc66b5071",
    "yijing.source.zhouyi50": "cc01e2a11e29cbcfa1fbef3ba9cb92d78eb3d187",
    "yijing.source.zhouyi51": "01552d62e8c3eb9b51159457b904f67ff55ae0fd",
    "yijing.source.zhouyi52": "6729cab25bddcee8ebfda54c2633ee8ffcc58233",
    "yijing.source.zhouyi53": "9044ea2229490e985b452c4e3e2116088fe013bb",
    "yijing.source.zhouyi54": "16dd75cc89818efcb47cebad1b1a4711a6c4f68f",
    "yijing.source.zhouyi55": "acd67dc902c28ac753f88ce253bd3fc20f4d1899",
    "yijing.source.zhouyi56": "9b6d503e4442d5827ee72b6785f1a2bfb8cd947e",
    "yijing.source.zhouyi57": "0e8900fa894eaaf7066beda4e0c40f1112d1d40f",
    "yijing.source.zhouyi58": "e743284b8eb7716fa58d21eb20df1861881f86a9",
    "yijing.source.zhouyi59": "31f67e9ce44c81435bdc4886ad12eb39f8396192",
    "yijing.source.zhouyi60": "ac06b80ff81e27581970c5ce2a8b142e156c31b6",
    "yijing.source.zhouyi61": "b9d10f787a716eba6ab123c4519cea33b4ee6ac5",
    "yijing.source.zhouyi62": "4edd4cd53ff64f07c4bbc6e56856bcd2907655e0",
    "yijing.source.zhouyi63": "c4cce8d6e609d3cd25c8d0472740ea12e9c2218c",
    "yijing.source.zhouyi64": "25f30d2e65fc0465ac9246af6fa4d4e326bb432b",
}

# Static pinned metadata, independent of the registry under test.
# source_id -> (repository, commit, path, blob_sha), resolved firsthand
# from the upstream git trees at the pinned commits (see module
# docstring) and independently re-verified by the reviewer against the
# three upstream recursive trees (74/74). If any field in
# config/knowledge_sources.json is re-pointed, the pinned-metadata
# test fails. This fixture must NOT be derived from the config at test
# time; it is the fixed expectation the config is checked against.
EXPECTED_PINNED = {
    'bazi.source.xieji-relations': ('garychowcmu/daizhigev20', '4a6d6f2088825f132521d848c2ea86cf9c9a7620', '易藏/术数/钦定协纪辨方书.txt', '687e83a615c64a545591bf72aafcd022f66ec678'),
    'fengshui.source.zhaifa-phase2': ('garychowcmu/daizhigev20', '4a6d6f2088825f132521d848c2ea86cf9c9a7620', '易藏/术数/宅法举隅.txt', '568cdea4e8ef9d143286deeecd5e4967f34d0166'),
    'liuyao.source.bushi': ('yaomancy/liuyao-engine', '53291663a4c733c4cbdfa174a8d3075475c07fd3', 'data/卜筮正宗_ctext公有领域全文.txt', '30a681259c56e3fd9c4937bf4a90b8ef5f0a1c78'),
    'liuyao.source.zengshan': ('yaomancy/liuyao-engine', '53291663a4c733c4cbdfa174a8d3075475c07fd3', 'data/增删卜易_ctext公有领域全文.txt', '5ff9b5aadb325162a62f728dd082e937b916891c'),
    'yijing.source.shuogua': ('garychowcmu/daizhigev20', '4a6d6f2088825f132521d848c2ea86cf9c9a7620', '易藏/易经/周易.txt', 'ebbe4a4dee79b344fd0c9b97bb90b621bb91ced5'),
    'yijing.source.tuan_xiang_wenyan': ('garychowcmu/daizhigev20', '4a6d6f2088825f132521d848c2ea86cf9c9a7620', '易藏/易经/周易.txt', 'ebbe4a4dee79b344fd0c9b97bb90b621bb91ced5'),
    'yijing.source.xici': ('garychowcmu/daizhigev20', '4a6d6f2088825f132521d848c2ea86cf9c9a7620', '易藏/易经/周易.txt', 'ebbe4a4dee79b344fd0c9b97bb90b621bb91ced5'),
    'yijing.source.xici_xia': ('garychowcmu/daizhigev20', '4a6d6f2088825f132521d848c2ea86cf9c9a7620', '易藏/易经/周易.txt', 'ebbe4a4dee79b344fd0c9b97bb90b621bb91ced5'),
    'yijing.source.xugua': ('garychowcmu/daizhigev20', '4a6d6f2088825f132521d848c2ea86cf9c9a7620', '易藏/易经/周易.txt', 'ebbe4a4dee79b344fd0c9b97bb90b621bb91ced5'),
    'yijing.source.zagua': ('garychowcmu/daizhigev20', '4a6d6f2088825f132521d848c2ea86cf9c9a7620', '易藏/易经/周易.txt', 'ebbe4a4dee79b344fd0c9b97bb90b621bb91ced5'),
    'yijing.source.zhouyi01': ('sunls2/zhouyi', '695013f277dc0548eadf608a6cbabadfbb420312', 'docs/01.乾为天/index.md', '22db8b078c2f650453333dbf51116d5875f79e00'),
    'yijing.source.zhouyi02': ('sunls2/zhouyi', '695013f277dc0548eadf608a6cbabadfbb420312', 'docs/02.坤为地/index.md', '56df66017c6364862fc2d7b37263552e78efd9b3'),
    'yijing.source.zhouyi03': ('sunls2/zhouyi', '695013f277dc0548eadf608a6cbabadfbb420312', 'docs/03.水雷屯/index.md', 'd5b5159b9667c255831aab63dcb19a7370442416'),
    'yijing.source.zhouyi04': ('sunls2/zhouyi', '695013f277dc0548eadf608a6cbabadfbb420312', 'docs/04.山水蒙/index.md', '5cfe1fe579d28d8cac712ed849aab7f9116316c4'),
    'yijing.source.zhouyi05': ('sunls2/zhouyi', '695013f277dc0548eadf608a6cbabadfbb420312', 'docs/05.水天需/index.md', '587c333454eb2e8584eb6cc404ad29dea8a5c6fd'),
    'yijing.source.zhouyi06': ('sunls2/zhouyi', '695013f277dc0548eadf608a6cbabadfbb420312', 'docs/06.天水讼/index.md', '8682adf7b2d8c25deb9370e9d2c84ece0a5b1a91'),
    'yijing.source.zhouyi07': ('sunls2/zhouyi', '695013f277dc0548eadf608a6cbabadfbb420312', 'docs/07.地水师/index.md', '61fe227c48f352014c64c6a78773258eb6031dd2'),
    'yijing.source.zhouyi08': ('sunls2/zhouyi', '695013f277dc0548eadf608a6cbabadfbb420312', 'docs/08.水地比/index.md', '188f915792b8c88bd5276a4b2579751bc826b9a9'),
    'yijing.source.zhouyi09': ('sunls2/zhouyi', '695013f277dc0548eadf608a6cbabadfbb420312', 'docs/09.风天小畜/index.md', '6f518abc2bb2d2dbe744697c7d881a56c517225d'),
    'yijing.source.zhouyi10': ('sunls2/zhouyi', '695013f277dc0548eadf608a6cbabadfbb420312', 'docs/10.天泽履/index.md', '8f6ec2848311f4231c1ff2657636bdd799c6291c'),
    'yijing.source.zhouyi11': ('sunls2/zhouyi', '695013f277dc0548eadf608a6cbabadfbb420312', 'docs/11.地天泰/index.md', 'f3724b32b9f689c2f26c627371ae639ff43059a1'),
    'yijing.source.zhouyi12': ('sunls2/zhouyi', '695013f277dc0548eadf608a6cbabadfbb420312', 'docs/12.天地否/index.md', '8d0dfb3daf26ccb43d2ef3c0f3424243887e29f5'),
    'yijing.source.zhouyi13': ('sunls2/zhouyi', '695013f277dc0548eadf608a6cbabadfbb420312', 'docs/13.天火同人/index.md', '2c18c9c4ad7667d96877fc17564a8438b2aa4a00'),
    'yijing.source.zhouyi14': ('sunls2/zhouyi', '695013f277dc0548eadf608a6cbabadfbb420312', 'docs/14.火天大有/index.md', '5d097e89b98c29b40bd7884718ce166df689bac1'),
    'yijing.source.zhouyi15': ('sunls2/zhouyi', '695013f277dc0548eadf608a6cbabadfbb420312', 'docs/15.地山谦/index.md', '6c4697e05ce1dc07e36aa4c242c94e0387429024'),
    'yijing.source.zhouyi16': ('sunls2/zhouyi', '695013f277dc0548eadf608a6cbabadfbb420312', 'docs/16.雷地豫/index.md', '76134724fa465854ae5e36ee5a2133f614251785'),
    'yijing.source.zhouyi17': ('sunls2/zhouyi', '695013f277dc0548eadf608a6cbabadfbb420312', 'docs/17.泽雷随/index.md', '51eaeb3dcde353b19a312978dde6acfe3a8adcef'),
    'yijing.source.zhouyi18': ('sunls2/zhouyi', '695013f277dc0548eadf608a6cbabadfbb420312', 'docs/18.山风蛊/index.md', '6c0e347a0c7667c97b4ad425c22374b6ed27e6d2'),
    'yijing.source.zhouyi19': ('sunls2/zhouyi', '695013f277dc0548eadf608a6cbabadfbb420312', 'docs/19.地泽临/index.md', 'c658f98a89019c7880e645579667de729c073bf7'),
    'yijing.source.zhouyi20': ('sunls2/zhouyi', '695013f277dc0548eadf608a6cbabadfbb420312', 'docs/20.风地观/index.md', 'ea6c14bcb6ed286d7e510e3da99afa5578d7c35c'),
    'yijing.source.zhouyi21': ('sunls2/zhouyi', '695013f277dc0548eadf608a6cbabadfbb420312', 'docs/21.火雷噬嗑/index.md', '596172d281dcab2b1411c7bf83f562ce5c6cb6bd'),
    'yijing.source.zhouyi22': ('sunls2/zhouyi', '695013f277dc0548eadf608a6cbabadfbb420312', 'docs/22.山火贲/index.md', 'ea61ef76bcd05b8a18e909f609200a7e7dd828bd'),
    'yijing.source.zhouyi23': ('sunls2/zhouyi', '695013f277dc0548eadf608a6cbabadfbb420312', 'docs/23.山地剥/index.md', 'defc6dcc6b00d6e5ffbf1a49fbcbb6ca0c76d089'),
    'yijing.source.zhouyi24': ('sunls2/zhouyi', '695013f277dc0548eadf608a6cbabadfbb420312', 'docs/24.地雷复/index.md', '30babb3121e666886393c4c9acb96d28fc1dac33'),
    'yijing.source.zhouyi25': ('sunls2/zhouyi', '695013f277dc0548eadf608a6cbabadfbb420312', 'docs/25.天雷无妄/index.md', '24c252288891f66c1d18853ca86b4d528feefad2'),
    'yijing.source.zhouyi26': ('sunls2/zhouyi', '695013f277dc0548eadf608a6cbabadfbb420312', 'docs/26.山天大畜/index.md', 'c768bbc0e9cbd5afcd134e74e4aa7da4e7dfbc1a'),
    'yijing.source.zhouyi27': ('sunls2/zhouyi', '695013f277dc0548eadf608a6cbabadfbb420312', 'docs/27.山雷颐/index.md', '10c8ef1e01bc3b6ada875b22508bce5a6d4ddd06'),
    'yijing.source.zhouyi28': ('sunls2/zhouyi', '695013f277dc0548eadf608a6cbabadfbb420312', 'docs/28.泽风大过/index.md', '9659595e5a5acd5081f0fe41f26d57856f46ebf0'),
    'yijing.source.zhouyi29': ('sunls2/zhouyi', '695013f277dc0548eadf608a6cbabadfbb420312', 'docs/29.坎为水/index.md', '027ab1b62d8575b918e0627ac828ec6ff92d35e9'),
    'yijing.source.zhouyi30': ('sunls2/zhouyi', '695013f277dc0548eadf608a6cbabadfbb420312', 'docs/30.离为火/index.md', '65ecef47091a2a5c2eff755b86ff985114be0ffa'),
    'yijing.source.zhouyi31': ('sunls2/zhouyi', '695013f277dc0548eadf608a6cbabadfbb420312', 'docs/31.泽山咸/index.md', '0eccd602e470c86a08be701bc4f47fff24a32486'),
    'yijing.source.zhouyi32': ('sunls2/zhouyi', '695013f277dc0548eadf608a6cbabadfbb420312', 'docs/32.雷风恒/index.md', '0f27c5faa092f7fea564f49dc4c58a115de46545'),
    'yijing.source.zhouyi33': ('sunls2/zhouyi', '695013f277dc0548eadf608a6cbabadfbb420312', 'docs/33.天山遁/index.md', '54920ddd01afc57b4fe5557e08294b6735a6f978'),
    'yijing.source.zhouyi34': ('sunls2/zhouyi', '695013f277dc0548eadf608a6cbabadfbb420312', 'docs/34.雷天大壮/index.md', '63ace57b8a19a8d7d9cfb5c14f8515614b5400d8'),
    'yijing.source.zhouyi35': ('sunls2/zhouyi', '695013f277dc0548eadf608a6cbabadfbb420312', 'docs/35.火地晋/index.md', 'dbd6f467fa4bddb950d05373412070e377622e15'),
    'yijing.source.zhouyi36': ('sunls2/zhouyi', '695013f277dc0548eadf608a6cbabadfbb420312', 'docs/36.地火明夷/index.md', '8df5012a709aa9493eb7c514a81b22188ddac8c3'),
    'yijing.source.zhouyi37': ('sunls2/zhouyi', '695013f277dc0548eadf608a6cbabadfbb420312', 'docs/37.风火家人/index.md', 'ca9a087a2257116740d45bb6527ffc91649385ed'),
    'yijing.source.zhouyi38': ('sunls2/zhouyi', '695013f277dc0548eadf608a6cbabadfbb420312', 'docs/38.火泽睽/index.md', '72e1c3ddfa31d4b3bcc2379f8b8140a384a7f278'),
    'yijing.source.zhouyi39': ('sunls2/zhouyi', '695013f277dc0548eadf608a6cbabadfbb420312', 'docs/39.水山蹇/index.md', 'a93b5f13fa84a0e5a659fe22df18b6d16fdef380'),
    'yijing.source.zhouyi40': ('sunls2/zhouyi', '695013f277dc0548eadf608a6cbabadfbb420312', 'docs/40.雷水解/index.md', '73ca8704569f9333f0830e29ed7f483a7f43256f'),
    'yijing.source.zhouyi41': ('sunls2/zhouyi', '695013f277dc0548eadf608a6cbabadfbb420312', 'docs/41.山泽损/index.md', 'd5d3d575b1e521e288d4b25716cf2a47112822b1'),
    'yijing.source.zhouyi42': ('sunls2/zhouyi', '695013f277dc0548eadf608a6cbabadfbb420312', 'docs/42.风雷益/index.md', 'b7add14c4ccf4146f5e28fc81537d7e2a5b86edd'),
    'yijing.source.zhouyi43': ('sunls2/zhouyi', '695013f277dc0548eadf608a6cbabadfbb420312', 'docs/43.泽天夬/index.md', '716e0ecee31ecbf1f7dabe2d96062ef515d68aa0'),
    'yijing.source.zhouyi44': ('sunls2/zhouyi', '695013f277dc0548eadf608a6cbabadfbb420312', 'docs/44.天风姤/index.md', 'c893fe28846aebd64d132133d053d9bb007a2fd2'),
    'yijing.source.zhouyi45': ('sunls2/zhouyi', '695013f277dc0548eadf608a6cbabadfbb420312', 'docs/45.泽地萃/index.md', 'f84854da6ca4f63b541a7695f2864b38453b5a5e'),
    'yijing.source.zhouyi46': ('sunls2/zhouyi', '695013f277dc0548eadf608a6cbabadfbb420312', 'docs/46.地风升/index.md', '406380fb7b6b29cc703a88dd48f7fff92ea8c4d4'),
    'yijing.source.zhouyi47': ('sunls2/zhouyi', '695013f277dc0548eadf608a6cbabadfbb420312', 'docs/47.泽水困/index.md', 'd96e03affac05aa51d6efacead4084514b34c208'),
    'yijing.source.zhouyi48': ('sunls2/zhouyi', '695013f277dc0548eadf608a6cbabadfbb420312', 'docs/48.水风井/index.md', 'bb9f3e02fda5a25f096c924ec2a123003d5751d1'),
    'yijing.source.zhouyi49': ('sunls2/zhouyi', '695013f277dc0548eadf608a6cbabadfbb420312', 'docs/49.泽火革/index.md', '07affbcda38bca37081b0eed75d0492dc66b5071'),
    'yijing.source.zhouyi50': ('sunls2/zhouyi', '695013f277dc0548eadf608a6cbabadfbb420312', 'docs/50.火风鼎/index.md', 'cc01e2a11e29cbcfa1fbef3ba9cb92d78eb3d187'),
    'yijing.source.zhouyi51': ('sunls2/zhouyi', '695013f277dc0548eadf608a6cbabadfbb420312', 'docs/51.震为雷/index.md', '01552d62e8c3eb9b51159457b904f67ff55ae0fd'),
    'yijing.source.zhouyi52': ('sunls2/zhouyi', '695013f277dc0548eadf608a6cbabadfbb420312', 'docs/52.艮为山/index.md', '6729cab25bddcee8ebfda54c2633ee8ffcc58233'),
    'yijing.source.zhouyi53': ('sunls2/zhouyi', '695013f277dc0548eadf608a6cbabadfbb420312', 'docs/53.风山渐/index.md', '9044ea2229490e985b452c4e3e2116088fe013bb'),
    'yijing.source.zhouyi54': ('sunls2/zhouyi', '695013f277dc0548eadf608a6cbabadfbb420312', 'docs/54.雷泽归妹/index.md', '16dd75cc89818efcb47cebad1b1a4711a6c4f68f'),
    'yijing.source.zhouyi55': ('sunls2/zhouyi', '695013f277dc0548eadf608a6cbabadfbb420312', 'docs/55.雷火丰/index.md', 'acd67dc902c28ac753f88ce253bd3fc20f4d1899'),
    'yijing.source.zhouyi56': ('sunls2/zhouyi', '695013f277dc0548eadf608a6cbabadfbb420312', 'docs/56.火山旅/index.md', '9b6d503e4442d5827ee72b6785f1a2bfb8cd947e'),
    'yijing.source.zhouyi57': ('sunls2/zhouyi', '695013f277dc0548eadf608a6cbabadfbb420312', 'docs/57.巽为风/index.md', '0e8900fa894eaaf7066beda4e0c40f1112d1d40f'),
    'yijing.source.zhouyi58': ('sunls2/zhouyi', '695013f277dc0548eadf608a6cbabadfbb420312', 'docs/58.兑为泽/index.md', 'e743284b8eb7716fa58d21eb20df1861881f86a9'),
    'yijing.source.zhouyi59': ('sunls2/zhouyi', '695013f277dc0548eadf608a6cbabadfbb420312', 'docs/59.风水涣/index.md', '31f67e9ce44c81435bdc4886ad12eb39f8396192'),
    'yijing.source.zhouyi60': ('sunls2/zhouyi', '695013f277dc0548eadf608a6cbabadfbb420312', 'docs/60.水泽节/index.md', 'ac06b80ff81e27581970c5ce2a8b142e156c31b6'),
    'yijing.source.zhouyi61': ('sunls2/zhouyi', '695013f277dc0548eadf608a6cbabadfbb420312', 'docs/61.风泽中孚/index.md', 'b9d10f787a716eba6ab123c4519cea33b4ee6ac5'),
    'yijing.source.zhouyi62': ('sunls2/zhouyi', '695013f277dc0548eadf608a6cbabadfbb420312', 'docs/62.雷山小过/index.md', '4edd4cd53ff64f07c4bbc6e56856bcd2907655e0'),
    'yijing.source.zhouyi63': ('sunls2/zhouyi', '695013f277dc0548eadf608a6cbabadfbb420312', 'docs/63.水火既济/index.md', 'c4cce8d6e609d3cd25c8d0472740ea12e9c2218c'),
    'yijing.source.zhouyi64': ('sunls2/zhouyi', '695013f277dc0548eadf608a6cbabadfbb420312', 'docs/64.火水未济/index.md', '25f30d2e65fc0465ac9246af6fa4d4e326bb432b'),
}

# Exact independent pins for eight non-Git classical sources (seven + Menglin v4). The three
# Menglin volumes are separately pinned PDF files but the same edition /
# lineage; no independent source votes are implied. The existing 74
# Git blobs and commit/path fixtures are unmodified.
EXPECTED_LIBRARY_SCANS = {
    "bazi.source.zipingzhenquan": (
        "National Library of China",
        "NLC416-11jh010455-35296_子平真詮.pdf",
        "NLC416-11jh010455-35296",
        "71402a780b0351b54edf121a51bc4a4a4ce5896496c35b954563ee06f1a6f620",
        "data/quarantine/public_domain_snapshots/nlc416/zipingzhenquan_1925_ch16.txt",
        "98576342cd8c4fb092a7bec5c1e86b7b02c051cb14a9c6a7f632f5a42b647966"),
    "dream.source.menglin-harvard-v2": (
        "Harvard-Yenching Library via Wikimedia Commons",
        "Harvard_drs_53265400_夢林玄解_v.2卷之二~卷之三.pdf",
        "Harvard 990077598470203941; DRS 53265400; v2",
        "d95b8f662ab364e70903be46f842c03565d950e050a1bb6532a115ce4db3e5c3",
        "data/quarantine/public_domain_snapshots/harvard/menglin_chongzhen_v2_reviewed_excerpts.txt",
        "119deba755d92f33b7b23c098b93dd5af75107bf4b6b59a99b3f50d511ca4203"),
    "dream.source.menglin-harvard-v6": (
        "Harvard-Yenching Library via Wikimedia Commons",
        "Harvard_drs_53265400_夢林玄解_v.6卷之十~卷之十二.pdf",
        "Harvard 990077598470203941; DRS 53265400; v6",
        "cf5a6179f32c75a24ac07fa31969c66451fdd173e0189c7665d7434a606d86a4",
        "data/quarantine/public_domain_snapshots/harvard/menglin_chongzhen_v6_reviewed_excerpts.txt",
        "882d06169fb7db6e6ba9584c6810d79cfae9e84883cb53973d863ae16498668d"),
    'bazi.source.sanming-harvard-yongzheng-v1': ('Harvard-Yenching Library', 'Harvard_drs_53262215_三命通會_v.1序、卷之一、總目.pdf', 'DRS 53262215 v.1', 'af48a02807222915574a7b03f2bcda1dea2810f69fe7112ee8c40967bc8de2d5', 'data/quarantine/public_domain_snapshots/sanming_culture/harvard-v1.json', '346f1b3bc1f81e392f29c97198abc0108240392fb4a2ecbe1bbb87afb9534043'),
    'bazi.source.sanming-harvard-yongzheng-v3': ('Harvard-Yenching Library', 'Harvard_drs_53262215_三命通會_v.3卷之三.pdf', 'DRS 53262215 v.3', 'aa05b09b345ce6c5a821a87346d0e97a3198082554d26aa527183687b4c8cbf9', 'data/quarantine/public_domain_snapshots/sanming_culture/harvard-v3.json', '328adefc22cd7a7b337857f4ff5305d304a62df323c0c6d91efa0e47727e5930'),
    'bazi.source.sanming-nlc-wanli-v1': ('National Library of China', 'NLC892-411999029701-67139_三命通會_第1冊.pdf', 'NLC892-411999029701-67139', 'c86de59f4225cba980d2b28b401b93ab7082195e7a56487ae32b6ea2a25ef6ae', 'data/quarantine/public_domain_snapshots/sanming_culture/nlc-v1.json', '2f85ae87aaf72114d4e08581fc15f2d7be7e2abb208089b44b1d4a6ba67cf458'),
    'bazi.source.sanming-nlc-wanli-v3': ('National Library of China', 'NLC892-411999029701-67184_三命通會_第6冊.pdf', 'NLC892-411999029701-67184', '603200e676eb05e29872696888a5c17a23e1bd600729cb7378db5b6f0afc3e1a', 'data/quarantine/public_domain_snapshots/sanming_culture/nlc-v3.json', '76afcd1684d377cf39acdca3bd849432d88ee91c58bd56d8d158d199b8f67fed'),
    "dream.source.menglin-harvard-v4": (
        "Harvard-Yenching Library via Wikimedia Commons",
        "Harvard_drs_53265400_夢林玄解_v.4卷之六~卷之七.pdf",
        "Harvard 990077598470203941; DRS 53265400; v4",
        "7555f61792b02dbe1537e63e7d8bf8c72f8eca38274b8bcf48c8bf04bfd67689",
        "data/quarantine/public_domain_snapshots/harvard/menglin_chongzhen_v4_reviewed_excerpts.txt",
        "9679fa932d22248191c9b80b45f88bbb228cdc5d45a1d351ff2eb48a99cdfdf0"),
    'liuren.source.mengxi-nlc-ming-heavenly-generals-v1': ('National Library of China', 'NLC892-411999012226-120371_夢溪筆談_第2冊.pdf', 'NLC892-411999012226-120371', '90fd7af8e4520da78000c8d4794d3e6f3e484017bbea15145f96cacdc35a8930', 'data/quarantine/public_domain_snapshots/liuren_culture/mengxi-heavenly-generals-v1.json', '2fe2aaa78a5f988c1330d7b4f91925f8e52253b3e664a9cabdefaf8b2308f206'),
    'liuren.source.zhinan-nlc-1925-heavenly-generals-v1': ('National Library of China', 'NLC416-12jh005348-45347_六壬指南.pdf', 'NLC416-12jh005348-45347', 'b2c24631dcc855bd0e2b1578b1050b26c792bc8e52b7bab6dbeae6ed2bc3db5d', 'data/quarantine/public_domain_snapshots/liuren_culture/zhinan-heavenly-generals-v1.json', 'd7aa70e80ef9babd80766d62c8e38a676fc26f3d565e5827f3894667dd8184f2'),
    'fengshui.source.bazhai-saoye-v1': ('Tianjin Library / National Library of China catalogue', 'NLC892-GBZX0301012368-287543_乾隆法竅_三卷_第7冊.pdf', 'NLC892-GBZX0301012368-287543', '347281dba5998391b59138cbf45224e0df30f41d9eda2767f9d54f5ccb3f8315', 'data/quarantine/public_domain_snapshots/bazhai_culture/saoye-v1.json', 'ba2375c69932a0e61eeb84381cf8fa4827e3410568a98f19171555df55bd978c'),
    'fengshui.source.yangzhai-tianyige-wanli-v1': ('Tianyige Library', 'Tianyige-330000-1705-0007405_新刻東海王先生纂輯陽宅十書四卷_明王君榮纂輯_明萬曆刻本.pdf', 'Tianyige-330000-1705-0007405', 'b6394102a995bb66df173452b37614b29d58e34ff85e08c43077006572ac48a5', 'data/quarantine/public_domain_snapshots/bazhai_culture/yangzhai-tianyige-wanli-v1.json', '936addac25d3fea4af5c3b6070431d7192ab5897edac98d7f0a66e61b5ca9a17'),
    # B081: independently reviewed Harvard scan PDF and exact excerpt SHA256 pins.
    "dream.source.menglin-harvard-v7": (
        "Harvard-Yenching Library via Wikimedia Commons",
        "Harvard_drs_53265400_夢林玄解_v.7卷之十三~卷之十四.pdf",
        "Harvard 990077598470203941; DRS 53265400; v7",
        "1894b6747f7018112454d14515d5e81e42be6d43a41a0176bb99acbb8eaf55fe",
        "data/quarantine/public_domain_snapshots/harvard/menglin_chongzhen_v7_reviewed_excerpts.txt",
        "b851915c35ac3897b612f03bf55fedaec885c6b7895a948336c2ee46164c2add"),
    "dream.source.menglin-harvard-v8": (
        "Harvard-Yenching Library via Wikimedia Commons",
        "Harvard_drs_53265400_夢林玄解_v.8卷之十五~卷之十七.pdf",
        "Harvard 990077598470203941; DRS 53265400; v8",
        "33fee01d20bcc34ac2036e9c3306e33e440d433ead09018621689b929570ecc3",
        "data/quarantine/public_domain_snapshots/harvard/menglin_chongzhen_v8_reviewed_excerpts.txt",
        "043d2300020ee54491bb7f3ddcdcdb8a840ecb874d837f4385ecfb8f9269cb93"),
    "dream.source.menglin-harvard-v9": (
        "Harvard-Yenching Library via Wikimedia Commons",
        "Harvard_drs_53265400_夢林玄解_v.9卷之十八~卷之十九.pdf",
        "Harvard 990077598470203941; DRS 53265400; v9",
        "b382996c3a70b97f5bc6b8461f0ff6cf36ba1a17a725e3757eca50056b4cc912",
        "data/quarantine/public_domain_snapshots/harvard/menglin_chongzhen_v9_reviewed_excerpts.txt",
        "b44c2d0ba8894d2731bbe7d1bb24bb2bc3902dc52af7e3525ed183826c452d95"),
    "dream.source.menglin-harvard-v10": (
        "Harvard-Yenching Library via Wikimedia Commons",
        "Harvard_drs_53265400_夢林玄解_v.10卷之二十~卷之二十一.pdf",
        "Harvard 990077598470203941; DRS 53265400; v10",
        "dbe6a8ef328e5a910da8e1b5fd1cd878910e35b64d8c351e40c70e4c949b748c",
        "data/quarantine/public_domain_snapshots/harvard/menglin_chongzhen_v10_reviewed_excerpts.txt",
        "52c4d72dd55414ffba8ae1ce7a2405c5285cc7390e601c80327dfb692a1ce752"),
    # Next approved Sanming gloss excerpts, independent exact excerpt SHA with the same two edition PDF pins.
    'bazi.source.sanming-ganzhi-gloss-nlc-v1': (
        'National Library of China',
        'NLC892-411999029701-67139_三命通會_第1冊.pdf',
        'NLC892-411999029701-67139',
        'c86de59f4225cba980d2b28b401b93ab7082195e7a56487ae32b6ea2a25ef6ae',
        'data/quarantine/public_domain_snapshots/sanming_ganzhi_gloss/nlc-v1.json',
        '2c40ceb3ca503492f40bcff3dc21aa5163365d02c4ca63da16283d88a2e7cd34'),
    'bazi.source.sanming-ganzhi-gloss-harvard-v1': (
        'Harvard-Yenching Library',
        'Harvard_drs_53262215_三命通會_v.1序、卷之一、總目.pdf',
        'DRS 53262215 v.1',
        'af48a02807222915574a7b03f2bcda1dea2810f69fe7112ee8c40967bc8de2d5',
        'data/quarantine/public_domain_snapshots/sanming_ganzhi_gloss/harvard-v1.json',
        'cc8412f0a9c1d0bdd3fe25fcc8622440cfba2c2bb0e02b2e13d79f9c26123fb6'),
    'bazi.source.sanming-four-name-nlc-v1': ('National Library of China', 'NLC892-411999029701-67240_三命通會_第9冊.pdf', 'NLC892-411999029701-67240', '0e67d177f4fe346988f67df33fe82df9df1bdecbd21d359f07716b6b95eda5d1', 'data/quarantine/public_domain_snapshots/sanming_four_name/nlc-v1.json', '67a7325a1860a71c015869f7be416e040e8c6adff7a3c821f5c5e2efde001310'),
    'bazi.source.sanming-four-name-harvard-v1': ('Harvard-Yenching Library', 'Harvard_drs_53262215_三命通會_v.5卷之五.pdf', 'DRS 53262215 v.5', 'ecf33909cf47822f144f315935e377fd1bc8475533db7497230a2a819b191831', 'data/quarantine/public_domain_snapshots/sanming_four_name/harvard-v1.json', 'd46b099349a2eca345e8357e45e1dc94e6047cd64cf0d78e2d51162321e095ea'),
    "bazi.source.sanming-officer-wealth-nlc-v1": ("National Library of China", "NLC892-411999029701-67240_三命通會_第9冊.pdf", "NLC892-411999029701-67240", "0e67d177f4fe346988f67df33fe82df9df1bdecbd21d359f07716b6b95eda5d1", "data/quarantine/public_domain_snapshots/sanming_officer_wealth/nlc-v1.json", "303f332f7dcd5ca5385df00855724f43e3042f652d9222f3558b6f697e8d5e39"),
    "bazi.source.sanming-officer-wealth-harvard-v1": ("Harvard-Yenching Library", "Harvard_drs_53262215_三命通會_v.5卷之五.pdf", "DRS 53262215 v.5", "ecf33909cf47822f144f315935e377fd1bc8475533db7497230a2a819b191831", "data/quarantine/public_domain_snapshots/sanming_officer_wealth/harvard-v1.json", "cf98c0baa75227ff4adc173e02a48c9788d34ab04b3a4f655e5cdc0d1353b452"),
    'bazi.source.sanming-shishang-nlc-v1': ('National Library of China', 'NLC892-411999029701-67241_三命通會_第10冊.pdf', 'NLC892-411999029701-67241', 'dd89e728b1bd0e5e84e7696c1fefd199fb923c402a6b65c046003e688866b5b0', 'data/quarantine/public_domain_snapshots/sanming_shishang/nlc-v1.json', '9ee7bb571dfbd146b2b9eed7c409ebdecb5f690be536302e3ecd61b02dc3e8fe'),
    'bazi.source.sanming-shishang-harvard-v1': ('Harvard-Yenching Library', 'Harvard_drs_53262215_三命通會_v.5卷之五.pdf', 'DRS 53262215 v.5', 'ecf33909cf47822f144f315935e377fd1bc8475533db7497230a2a819b191831', 'data/quarantine/public_domain_snapshots/sanming_shishang/harvard-v1.json', '55f3cfd81915e19a1bdf103674a331585299b760934e0a6b190be7a97c51b18d'),
    'bazi.source.sanming-yin-daoshi-nlc-v1': ('National Library of China', 'NLC892-411999029701-67241_三命通會_第10冊.pdf', 'NLC892-411999029701-67241', 'dd89e728b1bd0e5e84e7696c1fefd199fb923c402a6b65c046003e688866b5b0', 'data/quarantine/public_domain_snapshots/sanming_yin_daoshi/nlc-v1.json', 'eea03c2ba82dfe1c034265d41efcde5d00d2bf718742ab87f0f4c5e119f9dbd4'),
    'bazi.source.sanming-yin-daoshi-harvard-v1': ('Harvard-Yenching Library', 'Harvard_drs_53262215_三命通會_v.5卷之五.pdf', 'DRS 53262215 v.5', 'ecf33909cf47822f144f315935e377fd1bc8475533db7497230a2a819b191831', 'data/quarantine/public_domain_snapshots/sanming_yin_daoshi/harvard-v1.json', '03e069bd4a05ddad7568b71ce8c06017159e326477c03c1e57c1240239a4478b'),
    # Dec 29: reviewed twelve historical month-general names, same NLC edition but distinct scope.
    'liuren.source.zhinan-nlc-1925-month-general-culture-v1': (
        'National Library of China',
        'NLC416-12jh005348-45347_六壬指南.pdf',
        'NLC416-12jh005348-45347',
        'b2c24631dcc855bd0e2b1578b1050b26c792bc8e52b7bab6dbeae6ed2bc3db5d',
        'data/quarantine/public_domain_snapshots/liuren_culture/zhinan-month-general-culture-v1.json',
        '0bcf5560ed83bd7421b7b4f539fdab4fc7cf0ba04be9cef1113c95032c8e51b1'),
}
LIBRARY_SCAN_NO_BLOB = set(EXPECTED_LIBRARY_SCANS)
SCAN_PIN_FIELDS = ("repository", "path", "catalog_id", "pdf_sha256", "content_path", "sha256")


def library_scan_matches_pin(source):
    expected = EXPECTED_LIBRARY_SCANS.get(source.get("source_id"))
    return (expected is not None and
            tuple(source.get(k) for k in SCAN_PIN_FIELDS) == expected and
            HEX64.fullmatch(source.get("pdf_sha256") or "") is not None and
            HEX64.fullmatch(source.get("sha256") or "") is not None and
            source.get("provenance_kind") == "library_scan" and
            source.get("kind") == "classical" and
            source.get("public_domain") is True and
            source.get("evidence_level") == "C" and
            source.get("commit") is None and source.get("blob_sha") is None)



def load_sources():
    import json

    with open(ROOT / "config/knowledge_sources.json", encoding="utf-8") as f:
        return json.load(f)["sources"]


def classical_blob_sha_gaps(sources):
    """Return classical source_ids whose blob_sha is missing/invalid.

    library_scan sources are exempt (their commit/blob_sha are null
    by design; catalog_id + pdf_sha256 identify them instead).
    """
    gaps = []
    for s in sources:
        sid = s.get("source_id")
        if sid in LIBRARY_SCAN_NO_BLOB:
            if not library_scan_matches_pin(s):
                gaps.append(sid)
            continue
        if s.get("kind") != "classical":
            continue
        blob = s.get("blob_sha")
        if s.get("provenance_kind") == "library_scan" or not isinstance(blob, str) or not HEX40.match(blob):
            gaps.append(sid)
    return gaps


def pinned_metadata_mismatches(sources):
    """Compare each registered source's pinned metadata against the
    independent static EXPECTED_PINNED fixture.

    Returns a list of (source_id, field, expected, actual) for every
    field that does not match. An empty list means every pinned
    (repository, commit, path, blob_sha) is exactly as verified.
    """
    by_id = {s["source_id"]: s for s in sources}
    mismatches = []
    for sid, (exp_repo, exp_commit, exp_path, exp_blob) in sorted(
        EXPECTED_PINNED.items()
    ):
        s = by_id.get(sid)
        if s is None:
            mismatches.append((sid, "source_id", "present", "missing"))
            continue
        for field, expected in (
            ("repository", exp_repo),
            ("commit", exp_commit),
            ("path", exp_path),
            ("blob_sha", exp_blob),
        ):
            actual = s.get(field)
            if actual != expected:
                mismatches.append((sid, field, expected, actual))
    return mismatches


class Tj0181SourceBlobShaTests(unittest.TestCase):
    def test_classical_sources_all_have_blob_sha(self):
        sources = load_sources()
        gaps = classical_blob_sha_gaps(sources)
        self.assertEqual(gaps, [], f"classical sources missing valid blob_sha: {gaps}")

    def test_registered_blob_sha_values_match_upstream(self):
        sources = load_sources()
        by_id = {s["source_id"]: s for s in sources}
        self.assertEqual(len(EXPECTED_PINNED), 74)
        self.assertEqual(len(EXPECTED_BLOB_SHA), 74)
        # The two fixtures must agree on blob_sha (no drift between them).
        self.assertEqual(
            {sid: pin[3] for sid, pin in EXPECTED_PINNED.items()},
            EXPECTED_BLOB_SHA,
        )
        for sid, (exp_repo, exp_commit, exp_path, exp_blob) in sorted(
            EXPECTED_PINNED.items()
        ):
            with self.subTest(source_id=sid):
                self.assertIn(sid, by_id, f"{sid} not in registry")
                actual = by_id[sid]
                # Every field is compared against the independent static
                # fixture above, never against a value read from the
                # source itself. The previous
                # assertEqual(commit, commit) was a tautology: it passed
                # even when commit was wrong, deleted, or None, and
                # assertTrue(path)/assertTrue(repository) only proved
                # non-emptiness, so a silently re-pointed commit/path
                # went undetected.
                self.assertEqual(actual.get("repository"), exp_repo)
                self.assertEqual(actual.get("commit"), exp_commit)
                self.assertEqual(actual.get("path"), exp_path)
                self.assertEqual(actual.get("blob_sha"), exp_blob)

    def test_library_scan_source_has_no_blob_sha_by_design(self):
        sources = load_sources()
        by_id = {s["source_id"]: s for s in sources}
        self.assertEqual({s["source_id"] for s in sources
                          if s.get("provenance_kind") == "library_scan"}, LIBRARY_SCAN_NO_BLOB)
        self.assertEqual(len(LIBRARY_SCAN_NO_BLOB), 27)
        for sid in sorted(LIBRARY_SCAN_NO_BLOB):
            with self.subTest(source_id=sid):
                self.assertTrue(library_scan_matches_pin(by_id[sid]))

    def test_library_scan_pdf_metadata_tampering_or_unregistered_exemption_is_rejected(self):
        sources = load_sources()
        for sid in sorted(LIBRARY_SCAN_NO_BLOB):
            for field,value in (("pdf_sha256","0"*64),("sha256","0"*64),
                                ("catalog_id","unverified"),("path","repointer.pdf"),
                                ("repository","unverified"),("content_path","repointer.txt"),
                                ("kind","implementation"),("evidence_level","B"),
                                ("commit","0"*40),("blob_sha","0"*40),
                                ("provenance_kind","github"),("public_domain",False)):
                with self.subTest(sid=sid,field=field):
                    mutated=copy.deepcopy(sources)
                    target=next(s for s in mutated if s["source_id"]==sid)
                    target[field]=value
                    self.assertEqual(classical_blob_sha_gaps(mutated),[sid])
        fake=copy.deepcopy(next(s for s in sources if s["source_id"]=="dream.source.menglin-harvard-v2"))
        fake["source_id"]="dream.source.unregistered-fake-library-scan"
        self.assertEqual(classical_blob_sha_gaps(sources+[fake]),[fake["source_id"]])
        fake["blob_sha"]="0"*40
        self.assertEqual(classical_blob_sha_gaps(sources+[fake]),[fake["source_id"]])

    def test_menglin_two_holding_pdf_and_page_pins_are_distinct_same_edition(self):
        # Audit-only NLC witnesses do not become separately admitted sources
        # or independent edition votes. The exact public source audit pins
        # for both holdings are independently fixed here.
        doc=(ROOT / 'docs/product/MENGLIN_SECOND_BATCH_CANDIDATE_20261227.md').read_text(encoding='utf-8')
        for digest in (
            'd95b8f662ab364e70903be46f842c03565d950e050a1bb6532a115ce4db3e5c3',
            '247f4d9e55ba335b84564816df1363964816e1890fe1675f462a3bf60b632910',
            'bd76cb41b82aa395713a1e798b50cbd27d673f22e0f879ab724a9b140068d4a3',
            'ee02a315c669c4cb5702f93f8230360df0c7f9d9cf2cb272405b8c8e555f5c4b',
            '1f77120385fe2ebda7b3e0ab69908cb2093e54375312821cc5f8e0978fc64fc0',
            'a3f66b2385fd2a88fb9b7267bf414dd7df6533dd8d841be8ed44e0db5ca912b4',
            '7555f61792b02dbe1537e63e7d8bf8c72f8eca38274b8bcf48c8bf04bfd67689',
            '2e78e7e9cc79ae092d0d26846b49c0c6f8c1bd1a7f0f83c8517e5b0665df84ee',
            'b340d1407868e8ac71099bbf293303abc9a6874c8bc386b6d65c3d7bd065d92a',
            '0a817a6dd66303d76cad13d05d6bdecba28b2bdbe572f339924a517a9fa691fe'):
            self.assertIn(digest,doc)
        self.assertIn('同刻异藏零独立刊刻票',doc)
        import json
        with open(ROOT/'config/phase2_source_audit.json',encoding='utf-8') as f:
            lineages=json.load(f)['lineages']
        menglin=[r for r in lineages if r['source_id'].startswith('dream.source.menglin-')]
        self.assertEqual(len(menglin),7)
        self.assertEqual({r['source_id'] for r in menglin},
                         {f'dream.source.menglin-harvard-v{v}' for v in (2,4,6,7,8,9,10)})
        self.assertEqual({r['lineage_group'] for r in menglin},{'harvard-yenching-990077598470203941-chongzhen'})
        self.assertTrue(all(r['grade_ceiling']=='C' and r['edition_status']=='unverified'
                            and r['authority_status']=='unverified' for r in menglin))

    def test_missing_blob_sha_is_detected_not_silently_filled(self):
        # Non-vacuity: removing one blob_sha must fail the completeness
        # check (an unregistered entry is reported, never silently filled).
        sources = load_sources()
        mutated = copy.deepcopy(sources)
        target = next(s for s in mutated if s["source_id"] == "bazi.source.xieji-relations")
        target["blob_sha"] = None
        gaps = classical_blob_sha_gaps(mutated)
        self.assertEqual(gaps, ["bazi.source.xieji-relations"])

    def test_pinned_commit_tamper_is_detected(self):
        # Non-vacuity: re-pointing one source's pinned commit must fail
        # the pinned-metadata gate (the old tautology could not see it).
        sources = load_sources()
        mutated = copy.deepcopy(sources)
        target = next(
            s for s in mutated if s["source_id"] == "bazi.source.xieji-relations"
        )
        target["commit"] = "0" * 40
        mismatches = pinned_metadata_mismatches(mutated)
        self.assertIn(
            ("bazi.source.xieji-relations", "commit"),
            [(sid, field) for sid, field, _, _ in mismatches],
        )

    def test_pinned_path_tamper_is_detected(self):
        # Non-vacuity: re-pointing one source's pinned path must fail.
        sources = load_sources()
        mutated = copy.deepcopy(sources)
        target = next(
            s for s in mutated if s["source_id"] == "bazi.source.xieji-relations"
        )
        target["path"] = "docs/99.wrong/index.md"
        mismatches = pinned_metadata_mismatches(mutated)
        self.assertIn(
            ("bazi.source.xieji-relations", "path"),
            [(sid, field) for sid, field, _, _ in mismatches],
        )

    def test_pinned_repository_tamper_is_detected(self):
        # Non-vacuity: re-pointing one source's pinned repository must fail.
        sources = load_sources()
        mutated = copy.deepcopy(sources)
        target = next(
            s for s in mutated if s["source_id"] == "bazi.source.xieji-relations"
        )
        target["repository"] = "someone-else/wrong-repo"
        mismatches = pinned_metadata_mismatches(mutated)
        self.assertIn(
            ("bazi.source.xieji-relations", "repository"),
            [(sid, field) for sid, field, _, _ in mismatches],
        )

    def test_implementation_sources_excluded_from_classical_check(self):
        # Implementation sources are a separate kind; they are not
        # counted as classical gaps in this batch.
        sources = load_sources()
        impl = [s for s in sources if s.get("kind") == "implementation"]
        self.assertTrue(len(impl) >= 6)
        for s in impl:
            self.assertNotIn(s["source_id"], EXPECTED_BLOB_SHA)


if __name__ == "__main__":
    unittest.main()
