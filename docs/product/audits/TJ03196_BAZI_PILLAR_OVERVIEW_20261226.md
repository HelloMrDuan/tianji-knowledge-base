# TJ-031.96 八字四柱首屏速览（2026-12-26）

独立基线第四批纯代码候选 3fa775a515107ba8c3b26af5b2e88f9695f338e8 / tree 25a8135c87a3ccda91c4367d9978d5bd80a71afb。未合并未部署。

## 对标、实际缺口及整改

参考 [问真八字](https://www.iwzbz.com/phone-index.html) 的直观柱位对照，以及此前研究的成熟专业排盘视觉层级，不复制算法、判断或未审字段。旧天机核心区仅文字列四柱、日主、五行与十神定义；详细盘是 TJ-031.22 已明确保留的后置分类块。受控 Chromium 旧结果室实际测量（核心对齐到 y84，屏高844）：

| 宽度 | 大众：详细盘距核心顶 | 专业：详细盘距核心顶 | 详细盘高 |
|---|---:|---:|---:|
| 360 | 1911px | 4484px | 1217px |
| 390 | 1764px | 4333px | 1217px |
| 1280 | 1292px | 3028px | 305px |

三个宽度原详细卡真实渲染，但首屏无可横向对照的基础图。新增一张实体语义表，仅在核心的原“四柱为、日主”之后、原统计和释义之前，列后端同一标准排盘响应的年/月/日/时、干支、天干十神、藏干和其已返回十神。日柱高亮只标定位。保留原后置完整四柱卡、分类、证据、研究及读法模式，表不再发请求；缺失值显示—，明确没有返回的字段不推导；不增加纳音、神煞、空亡、评分或新规则。

## 公开测试实测结果

- 基线受控 Chromium 3/3，六布局测得上表位置与高度，无横滚。原内容完整，未主张密封计算。
- 最终 TypeScript/Vite 构建 PASS（147 modules，仅既有体积警告）。继承八字、事业、桃花18项及事业新专项2项，再加三宽度双模式速览及缺字段反例4项，真实 Chromium 共24/24 PASS（43.5s、单worker、零重试）。实际点击填入示例并提交，保持原两个POST；六布局首份表严格整表在核心结果首屏视口内，无横向溢出，逐一比对来源四柱、藏干及十神和后置盘；缺失反例不造值，未增加任何未审项目。
- 前后对照图 `tj03196/bazi-{public-390,pro-1280}-compare.jpg`，同一公开合成强形态 fixture、实际浏览器渲染，不代表真实密封算法出盘。

```bash
cd web/visual-prototype
npm run build
CI=true npm test -- tests/dual-layer-bazi-career-romance.spec.ts --workers=1 --retries=0
```

## 原可信机专项（待真实密封验收）

```bash
AUDIT_BASE_URL=http://127.0.0.1:<approved-port> \
AUDIT_SOURCE_DIR=<exact-source> AUDIT_EXPECTED_SHA=<final-exact-sha> \
AUDIT_OUTPUT_DIR=<fresh-private-output> PLAYWRIGHT_MODULE_DIR=<built-frontend> \
PROTOTYPE_CHROMIUM=<trusted-browser> node scripts/trusted_daily/bazi_pillar_overview_real.mjs
```

严格只允许既有域/场景两个固定合成POST，与真实域返回的四柱、各天干十神、藏干和后置盘逐一全等；六布局整表首屏、无横滚、两模式和原分类保留，无额外请求。精确源码/静态字节、AI前后false、外联/WS/意外接口/重定向拒绝。输出固定计数、阶段与本机两张截图，不输出密封响应。语法、非loopback拒绝已实测。

独立公开合成 HTTP + 真 Chromium 静态dist完整守卫预检 PASS：253检查、域/场景两次实际 HTTP200、24柱与54藏干位置逐一核对、6布局/6模式、2图；源码与静态字节校验true、AI前后false、全部守卫0，独立合成服务器收到固定domain/scenario两笔且其他拒绝0。此预检使用上述公开 fixture，绝不是密封真实推演。
