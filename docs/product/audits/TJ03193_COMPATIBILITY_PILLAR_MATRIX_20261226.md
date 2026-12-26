# TJ-031.93 合盘四柱逐柱对照（2026-12-26）

独立基线 b7f900d3958317b1ac8a9c7de8acc8aaa2c5f19a / tree 1651135488e8ed4d59533afc8ffc96b1f1eb5f34。无合并或部署。

## 缺口与整改

对标成熟产品 [The Pattern](https://www.thepattern.com/) 的双人信息定位、[问真八字](https://www.iwzbz.com/phone-index.html) 原局柱位的直观排列，仅参考产品的事实查阅层级，不采用对方算法、不复制预测。

后端 `_cross_relation_matrix` 已实际遍历 4×4 年月日时柱，返回已审五合、六合、六害、六冲命中及其柱位、关系类别、传统配属和分层。旧页面名为矩阵，实际只有三个层级静态列表；受控 Chromium 旧反例显示四条已有命中和三个组，没有表格、交互按钮或逐柱详情。旧图含灰背景，夜色标题对比不足。

新页 16 格横 B、纵 A，带真实返回干支；每格显示已返回命中，默认双方日柱核心，选任一格展示该柱位对应原事实，不做缘分分数或婚姻预测。保持原分类列表；传统配属仅为字段，绝不裁定合化。完整契约校验要求双方完整四柱、显式 interpretation_allowed=false、合法命中字段和分层并与后端汇总一致；不完整时不显示16格假空、不在旧核心或分层列表补零。完整空矩阵仍明确标本次已审四类未命中，不意味着其他关系不存在。整张矩阵的古籍依据只在服务端返回绑定时可直接打开，引用为聚合证据，绝不冒称每个格子的独立解释。无新存储、无规则或源模型更改。

## 实测

- 旧基线真实受控 Chromium 1/1，复现问题并保存 390、1280 图。
- 第一轮完整测试 9/10：角色选择器因真实 label 附加小字无法 exact 匹配，测试等待超时，不是产品布局失败。修正定位并使专用公开 fixture 的轴值与命中行一致后 10/10，19.7s。
- 最终进一步收紧不完整数据摘要和旧分层列表，TypeScript/Vite 136 modules 构建成功（仅既有 bundle 大小警告），完整合盘、人生总览 Chromium 10/10，20.9s，单 worker、零重试。两次独立输入提交，A/B日期和传统口径互换、全部32格逐项对照受控后端回复；无点击引发额外请求，公开模式证据如实打开、无技术字段泄漏。360/390/1280 几何严格无横向溢出，标题/说明对比度至少4.5。
- 受控契约 fixture 是经过明确标注的虚构数据，不是密封算法计算；前后图均来自实际 UI，见 `tj03193/compatibility-{390,1280}-compare.jpg`。旧 fixture 仅有展示形状，新专项使干支轴与所选命中值一致，不用它当命理计算 oracle。

```bash
cd web/visual-prototype
npm run build
CI=true npm test -- tests/dual-layer-compat-life.spec.ts --workers=1 --retries=0
```

## 原可信机独立真机验收（待执行）

```bash
AUDIT_BASE_URL=http://127.0.0.1:<approved-port> \
AUDIT_SOURCE_DIR=<exact-source> AUDIT_EXPECTED_SHA=<final-exact-sha> \
AUDIT_OUTPUT_DIR=<fresh-private-output> PLAYWRIGHT_MODULE_DIR=<built-frontend> \
PROTOTYPE_CHROMIUM=<trusted-browser> node scripts/trusted_daily/compatibility_pillar_matrix_real.mjs
```

限定两个固定合成生辰，分别在独立浏览器上下文进行 A/B 和 B/A 两次真实调用，与返回四柱、逐格32项命中/未命中、配属和聚合证据精确核验；镜像对照比较交换柱位后的关系类别、分层及无序干支对，不作关系推断。核验两个来源请求的真实HTTP200、AI前后 false、准确源码与静态字节、360/390/1280宽严格无溢出、外联/额外POST/WS/重定向全部阻断。只输出固定计数与状态和本机截图，不输出私人知识/接口正文。语法和非loopback拒绝已实测，尚未运行密封服务。

## 独立复审加固（同任务，2026-12-26）

复查 `bazi_core.stem_five_combination` 和 `reviewed_branch_pair_relations`：生产源码每格五合最多一次，六合/六害/六冲各最多一次；配对值来自原轴天干或地支。新增纯响应一致性检查：轴须为合法干支组合，已返回的显式干、支字段与轴一致；每条命中与该格两个轴值按无序二元多集完全相同，拒绝同格同类重复行。没有重新判断该关系是否成立，也没有增加预测规则。失配数组不再用于旧核心计数/三层列表，不能将剩余格子认作未命中。

旧公开显示 fixture 的 B 方三个轴与命中值确有不一致；修正合成 fixture 的相应干支、日主、两个互看十神标签及断言，不触及生产算法。新增汇总数保持一致的错天干、错地支、重复值、重复同类、非法字符、非法干支组合、显式轴冲突七种拒绝反例，及逆序但多集相同的合法正例，保留原双向32格和合法空矩阵测试。可信机守卫也独立核对实际轴的干/支和返回配对二元多集及唯一性。

加固后的受控 Chromium 组合 45/45（1.3min，单 worker、零重试，已有质量 fixture 有 React 缺 key 警告）；最后区分“未提供”与“响应柱位无法核对”提示后，最终精确产品 TS/Vite 136 modules 构建通过、合盘/人生专项 11/11（26.6s，零重试）。真机守卫语法/非loopback拒绝已实测，真实密封仍待根线程组合验收。
