# 红鸾／天喜术语位置双文本校勘候选（未准入）

**状态：研究候选，不是产品能力，不是命理裁定，不允许公开呈现为新八字规则或用于 AI 命断。** 2026-12-26 实际下载并人工查看 7 面原书影像，其中正文 6 面、卷头 1 面；没有访问密封库或任何用户命盘。上游 P1 gap 候选记录当前 romance 仅 `xianchi_structure_only`，红鸾／天喜在 `romance_presentation.py._BANNED_SUBSTRINGS` 仍限制；`config/product_requirements.json` 标该扩展缺口。此文档不更改任何配置、台账、接口、算法或测试。

## 1. 实际底本与复现

| 证据 | 版次／文字系统 | 公共图像来源 | 整文件 SHA-256 |
|---|---|---|---|
| A | （明）万民英《星学大成》卷一、二；《钦定四库全书》子部术数类影印，浙江大学 CADAL 06066022，具体阁本及原书刊抄藏品号需馆方进一步确认，不冒称明刻本 | [公版目录](https://commons.wikimedia.org/wiki/File:CADAL06066022_星學大成·卷一~卷二.djvu) · [原文件](https://upload.wikimedia.org/wikipedia/commons/2/2e/CADAL06066022_%E6%98%9F%E5%AD%B8%E5%A4%A7%E6%88%90%C2%B7%E5%8D%B7%E4%B8%80~%E5%8D%B7%E4%BA%8C.djvu) | `68f0c307d22b4096fc3a797ddd0d2774cb024fbd5d0c584eecedaaa2b1d9e1df` |
| B | 同书同四库体系 CADAL 06054192，独立数字文件但同字形、栏线、版框与对应缺损，属于同底本复制/裁边，不算第二版 | [公版目录](https://commons.wikimedia.org/wiki/File:CADAL06054192_星學大成·卷一~卷二.djvu) · [原文件](https://upload.wikimedia.org/wikipedia/commons/a/ac/CADAL06054192_%E6%98%9F%E5%AD%B8%E5%A4%A7%E6%88%90%C2%B7%E5%8D%B7%E4%B8%80~%E5%8D%B7%E4%BA%8C.djvu) | `0b20360e8e60e6d38de8d1417ec032724958c0054e2ccac8e4af4ccb976f31c4` |
| C | 清《欽定古今圖書集成》博物彙編藝術典第568卷星命部彙考四《張果星宗二》，数字册468；原图边题“中華書局影印”，影印年及收藏机构尚不明；不是1594《张果星宗》原刻，确属另一部同星学体系历史文献的影印 | [公版目录](https://commons.wikimedia.org/wiki/File:Gujin_Tushu_Jicheng,_Volume_468_(1700-1725).djvu) · [原文件](https://upload.wikimedia.org/wikipedia/commons/9/97/Gujin_Tushu_Jicheng%2C_Volume_468_%281700-1725%29.djvu) | `33c94263a4b23ccec39e4b8c36d50809b00511d1df4fa69cb09f9320d38ae670` |

A、B 文件 SHA-1 分别 `916fd56b11f6591801f8c6b63111f05288728d0c` / `8875161400c8621348aa80e1891825701c272dd7`，实际与 Commons 文件目录公开校验完全一致；165面、4,448,978 / 5,277,654 字节。C SHA1 `a4a77cc4d7dd4e49812c7290ac1bea396051e146`、123面。A/B 来源标 PD-old/PDM，C 来源标机械影印 PD / PDM（清代编纂年代1700–1725，并非扫描纸本刊年）；只摘录底层古书原文，不复制现代校注，不把未经厘清的整个影印文件纳入公开仓库。C 目录注明扫描转自公开上传，馆藏链未确认，其同体系明载位置表是实证旁核，但严格的独立原刻与馆藏来源门槛仍未满足。台北故宫馆藏清乾隆文渊阁写本[联合目录](https://rbook.ncl.edu.tw/NCLSearch/Search/SearchDetail?HasImage=&SourceID=1&item=7f3b6435e5c34370a40ca6d1269bc335fDE0MDAyNA2.EYY4WuXIh75_NJnvoH0reBsFIc6mVeUE_Njh42jAxsE_&page=&sourceWhereString=&whereString=IChDcmVhdGVyX05hbWUgbGlrZSAnJeiQrOawkeiLsSUnIG9yIERvY3VtZW50X1dyaXRlciBsaWtlICcl6JCs5rCR6IuxJScgb3IgSm91cm5hbF9Xcml0ZXIgbGlrZSAnJeiQrOawkeiLsSUnICkg0.kCozK1ger_VDKjWLmYeI3_nb0xMenmNBgvJUAAV7WaE_)只是目录独立证据，未读取馆藏原图且未认定等于 A。

图像 native SHA256 采用 Debian DjVuLibre 3.5.28 `ddjvu -page=N -format=ppm source.djvu page.ppm`，不加缩放、不裁切、不 OCR；SHA 是全幅解码 PPM（含头），而非页面预览缩略图：

| 数字面（1起） | 原图定位 | 原生尺寸 | PPM SHA-256 |
|---|---|---|---|
| A87 | 卷一，前篇论地爵五言后；末二栏题名与开端（边码似三十六、切边，不把不完整叶号当确证） | 2337×3089 | `e7b4630d139371a194471c97a94cae271375faf98be092c2cf33ea6c1e63682c` |
| A88 | 卷一，最右二栏为接续，到论天德月德前；叶码裁缺 | 2329×3096 | `688feb9c274919677a4c722c7a450bd356e232003c6c348a4aebb8d8b7e0dbf2` |
| B87 | 同断面、同字形 | 2310×3153 | `5c8437b6476a2367e97e529cb1ff4f192995c17de8a5af1504e12d541853c2c5` |
| B88 | 同断面；右边栏“卷一”及残字 | 2343×3158 | `6c323f1cf52f09abe26c0c970059ef9d3bb61618224c1f00b4f925ee2e57b509` |
| C35 | 第468册之17叶后面（C34边题17叶），艺术典568卷；上档“駕後神煞歌” | 3584×6193 | `2800076f444fa96592d425f1b2f9c88784fdd566cca7c5570c3e695cb05abcca` |
| C36 | 第468册之18叶，艺术典568卷星命部；下档最左“地支吉凶星例四”年支及红鸾、天喜两个竖排数据列 | 3600×6193 | `f39f8c945b6e9f88227401bbe8612495e67883a65f8c20dfcd7311b4a1df2f96` |

C30 已实际读卷头：最上档目录及正文题“藝術典第五百六十八卷”“星命部彙考四”“張果星宗二”，用于确认 C35、C36 的章节继承，不依赖网络电子版标目。原典页索引 [C35](https://zh.wikisource.org/wiki/Page:Gujin_Tushu_Jicheng,_Volume_468_(1700-1725).djvu/35) / [C36](https://zh.wikisource.org/wiki/Page:Gujin_Tushu_Jicheng,_Volume_468_(1700-1725).djvu/36) 标未校对，仅快速定位；下面是直接图读的文字和对照。

## 2. 逐字抄录与歧义

A87/B87 末两栏：
> 論紅鸞天喜
> 紅鸞子年加卯逆數天喜子年加酉逆數此星主夫妻

A88/B88 最右二栏（逗号、句号均未添加）：
> 喜事若限坐其上主有喜事動二者每每相對子紅鸞則午是天喜卯紅鸞則酉是天喜也

图中“每每”两字清楚；不作 OCR/现代转录校正。原文后半是历史说法而非实证预测，不准将“主夫妻喜事”“若限坐其上”等作为用户结论。仅以下可确定结构：子年起卯/酉；两者逆数；相对；末句“子紅鸞”按前句相对，描述**红鸾落子宫**时天喜在午，非“子年红鸾在子”；“卯紅鸞”同理。原书该短节未指定现代历法年界（春节或立春）、出生年／目标年切换、八字四柱匹配、紫微安星、婚姻事件或概率。不要跨系统偷换。

C35 同体系另一文献的标题/小注及相关原图两行：
> 駕後神煞歌　以年逆數
> 子年紅鸞卯為首　天喜對宮在於酉

C36 其后明确按年支的表（原图竖排长列，整理为横排阅读，字不改）：
> 地支吉凶星例四　以年支橫取
> 年支 子丑寅卯辰巳午未申酉戌亥
> 紅鸞 主喜事 卯寅丑子亥戌酉申未午巳辰
> 天喜 同前 酉申未午巳辰卯寅丑子亥戌

“同前”只是古表注语，不等于经验事实。C 网上未校对转录的年支第六字写“己”，原图为“巳”，以原图识读为准；下表使用巳。原图的“酉”不能简写“西”。C 与 A 的宫位事实相合，但其归属《張果星宗》历史流传与具体传统并未授权移植到八字。两同体系文本载体已实核，不宣称二位审稿人认证、不宣称两版原刻独立鉴定。

## 3. 客观位置对照（不接线、不从用户出生信息计算）

| 原表年支 | 原表红鸾宫位 | 原表天喜宫位 |
|---|---|---|
| 子 | 卯 | 酉 |
| 丑 | 寅 | 申 |
| 寅 | 丑 | 未 |
| 卯 | 子 | 午 |
| 辰 | 亥 | 巳 |
| 巳 | 戌 | 辰 |
| 午 | 酉 | 卯 |
| 未 | 申 | 寅 |
| 申 | 未 | 丑 |
| 酉 | 午 | 子 |
| 戌 | 巳 | 亥 |
| 亥 | 辰 | 戌 |

离线核对：以 C 原图人工独立抄录两列，与 A 的起点和逆向十二序位置关系逐项等值 24/24；两列各十二唯一；每行严格相对（12/12）。这只验证文献内部排列一致性，不是占算准确率或婚姻概率。负例：子年不是“红鸾落子”；若年支为己（天干）或缺失不得猜位置；两个位置不是相同宫；以日支代年支不符合这两处条文；以不同历法年界或目标年直接默认本命越界。后续可经准入另做年支枚举的 12×2 对照及非法值拒绝，历史原典不外推到未来事件。此处没有用户输入、API、线上实现与真实业务命断。

## 4. 第二馆藏原刻与准入缺口

韩国学中央研究院藏书阁[馆藏目录](https://jsg.aks.ac.kr/dir/view?dataId=LIB_169178)确有《新編評註通玄先生張果星宗大全》万历22（1594）中国木板本，索书号 C9A-20，MF16/1453–1454，10卷10册。台湾联合目录另有伦敦大学 SOAS 藏[明万历癸巳（1593）陆位辑校、唐谦刊本](https://rbook.ncl.edu.tw/NCLSearch/Search/SearchDetail?HasImage=&SourceID=0&item=4d49327ec5a14df4b31deae023849cfafDk3MTI30.WuivSY2RngP1AoCQSj60_woTSo6UZDy90JPEkgtURzU_&page=81174&sourceWhereString=&whereString=IChOVUxMSUYoRGF0ZV9DcmVhdGVkLCAnICcpIGlzIE5VTEwgYW5kIE5VTExJRihEb2N1bWVudF9ZZWFyLCAnICcpIGlzIE5VTEwgKSA1.uQrV5XxqrHh4fOCXMwOuuzssvPVRwJbumFyT4mFEUCA_)。本次仅确认目录，未获得可依许可复核的原刻目标页与校验，绝非阅读证据；版本/刻印年另待确认。C 清代汇编同体系的独立文字证据已经实核，但如果正式准入要求原始馆藏谱系与第二原刻，应继续从对应《诸星起例》“駕後神煞歌/地支吉凶星例四”的实际原图补齐，不可用聚合网站或现代影印文字替代。A/B 的同底本关系也不能计作两个独立版本。

《造命宗镜集》明崇祯三年（1630）吴氏刻本、上海图书馆 GJ2300963 [馆藏公开图像入口](https://commons.wikimedia.org/wiki/File:Shanghai_造命宗鏡集十二卷.pdf)属于择日；本轮未核卷十二具体红鸾天喜原图，不赋予第三份实证，**不得将择日规则作为星命或子平八字第二同体系证据**。

下轮需用户/治理负责人明确是否只准入历史星命文化位置表、是否接受清代汇编的可核对机械影印为第二文字依据，并补齐馆藏原刻来源及独立复核、适用域与年界裁定。当前不新增红鸾天喜正式注册、生产页面／标签、推断、概率、吉凶、婚期；不绕过现有 xianchi-only 门禁。