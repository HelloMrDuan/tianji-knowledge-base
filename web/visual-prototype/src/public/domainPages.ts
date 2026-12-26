import { MOUNTAINS } from "./fengshuiPublic";
export type DomainId =
  | "bazi"
  | "liuyao"
  | "qimen"
  | "ziwei"
  | "liuren"
  | "yijing"
  | "fengshui";
export type FieldSpec = {
  id: string;
  label: string;
  kind?: "text" | "date" | "time" | "select" | "number" | "textarea";
  placeholder?: string;
  hint?: string;
  required?: boolean;
  options?: string[];
  min?: number;
  max?: number;
  step?: string;
  fixedValue?: string;
  /** TJ-031.8：后端无承接参数的选项必须禁用并在 hint 里如实注记，
   * 不得保留看似可选、实则从未进入请求的控件。 */
  disabled?: boolean;
};
export type DomainPage = {
  id: DomainId;
  name: string;
  glyph: string;
  en: string;
  title: string;
  introduction: string;
  formTitle: string;
  formNote: string;
  fields: FieldSpec[];
  sample: Record<string, string>;
  diagram: string;
  steps: [string, string][];
  questions: [string, string][];
  tags: string[];
};
const date: FieldSpec = {
  id: "date",
  label: "日期",
  kind: "date",
  required: true,
};
const time: FieldSpec = {
  id: "time",
  label: "时间",
  kind: "time",
  required: true,
};
const zone: FieldSpec = {
  id: "timezone",
  label: "时区",
  kind: "text",
  fixedValue: "北京时间（UTC+8）",
};
const subject: FieldSpec = {
  id: "subject",
  label: "想了解的事情",
  kind: "textarea",
  placeholder: "用一句话写下这次想研究的问题",
  hint: "可留空。资料只留在当前页面，刷新后清除。",
};
const birthFields: FieldSpec[] = [
  {
    id: "calendar",
    label: "历法",
    kind: "select",
    options: ["公历", "农历"],
    hint: "农历另选是否闰月；此页面不做历法换算。",
  },
  { ...date, label: "出生日期" },
  { ...time, label: "出生时间" },
  {
    id: "leapMonth",
    label: "农历月份",
    kind: "select",
    options: ["非闰月", "闰月"],
    hint: "仅在选择农历时显示。",
  },
  {
    id: "gender",
    label: "传统排盘性别口径",
    kind: "select",
    options: ["女", "男"],
    hint: "用于传统算法选项，不代表性格结论。",
  },
  zone,
];
export const domainPages: DomainPage[] = [
  {
    id: "bazi",
    name: "八字",
    glyph: "八",
    en: "FOUR PILLARS",
    title: "四时有序，观其相生。",
    introduction: "从出生资料出发，按年月日时读懂四柱之间的关系。",
    formTitle: "录入出生资料",
    formNote: "采用北京时间，先确认历法，再核对出生时刻。",
    fields: [
      ...birthFields,
      {
        id: "place",
        label: "出生地点（选填）",
        placeholder: "例如：江苏南京",
        hint: "本轮不计算真太阳时。",
      },
    ],
    sample: {
      calendar: "公历",
      date: "1996-05-18",
      time: "09:30",
      gender: "女",
      timezone: "北京时间（UTC+8）",
      place: "江苏南京",
      leapMonth: "非闰月",
    },
    diagram: "四柱结构示意",
    tags: ["出生资料", "四柱关系", "五行结构"],
    steps: [
      ["核对四柱", "先看年、月、日、时的资料是否准确。"],
      ["理解关系", "区分干支、五行与十神的表达。"],
      ["回到依据", "结论应能追溯到采用的规则与版本。"],
    ],
    questions: [
      [
        "不知道出生时间怎么办？",
        "先核对出生记录。不能用随意填入的时刻替代；本页不会据此猜时辰。",
      ],
      [
        "这里会生成命盘吗？",
        "专业八字与八字基础档案共用已经接入的真实排盘。在本页点击“进入真实八字排盘”后填写资料，主动生成结果；这里保留专业说明与结构示意。",
      ],
    ],
  },
  {
    id: "liuyao",
    name: "六爻",
    glyph: "爻",
    en: "SIX LINES",
    title: "一问一卦，循象明理。",
    introduction: "记录一次起卦的六个爻值，把动变、世应与依据放回同一张盘面。",
    formTitle: "记录这一次起卦",
    formNote: "从初爻到上爻，自下而上录入。",
    fields: [date, time, zone, subject],
    sample: {
      date: "2026-10-03",
      time: "09:30",
      timezone: "北京时间（UTC+8）",
      subject: "学习本卦与变卦的结构关系",
    },
    diagram: "六爻录入示意",
    tags: ["手动录爻", "本卦与变卦", "世应位置"],
    steps: [
      ["记下六爻", "保留原始爻值与起卦时间。"],
      ["核对装卦", "把纳甲、六亲、六神和世应分别看清。"],
      ["理解动变", "查看命中规则和本次相关的典籍片段。"],
    ],
    questions: [
      [
        "六个爻值怎么填写？",
        "6 为老阴、7 为少阳、8 为少阴、9 为老阳。第一次所得为初爻，最后一次为上爻。",
      ],
      [
        "可以先看一个结果吗？",
        "可打开已有六爻视觉示例。它是独立固定样例，不是根据当前输入计算的结果。",
      ],
    ],
  },
  {
    id: "qimen",
    name: "奇门遁甲",
    glyph: "门",
    en: "NINE PALACES",
    title: "时落九宫，门星相映。",
    introduction:
      "先选定排盘口径，再记录时刻；九宫、星门与神盘各有自己的层次。",
    formTitle: "设定起局资料",
    formNote: "当前展示口径为茅山派转盘，不混合其他起局法。",
    fields: [
      date,
      time,
      zone,
      {
        id: "school",
        label: "排盘口径",
        kind: "select",
        options: ["茅山派 · 转盘"],
      },
      subject,
    ],
    sample: {
      date: "2026-10-03",
      time: "09:30",
      timezone: "北京时间（UTC+8）",
      school: "茅山派 · 转盘",
      subject: "学习九宫与星门的对应结构",
    },
    diagram: "九宫空间示意",
    tags: ["茅山转盘", "九宫结构", "星门分层"],
    steps: [
      ["确认时刻", "节气与三元取决于采用的时间规则。"],
      ["读懂盘层", "地盘、天盘、门盘与神盘分层查看。"],
      ["保留口径", "比较结果时，先核对是否为同一派别。"],
    ],
    questions: [
      [
        "能切换拆补或置闰法吗？",
        "本首页只展示茅山转盘口径，不把其他门派算法当作已支持功能。",
      ],
      [
        "九宫图会随时间变化吗？",
        "右侧是固定结构示意，不随输入变化；提交资料后，结果区呈现本次真实计算的星门落宫。",
      ],
    ],
  },
  {
    id: "ziwei",
    name: "紫微斗数",
    glyph: "星",
    en: "TWELVE PALACES",
    title: "星曜入宫，各有其序。",
    introduction: "核对出生资料与安星版本，再理解宫位、星曜和四化的关系。",
    formTitle: "设定安星资料",
    formNote: "历法、闰月与子时边界需要明确。",
    fields: [
      // TJ-031.4：紫微页提交前会把农历换算为公历（见 DomainHomePage
      // resolveZiweiSolarDate），共享 birthFields 的“不做历法换算”
      // 提示对本页不实，仅本页覆盖历法字段提示。
      // TJ-031.8：gender / school / ratHour 三项经审计确认后端无承接
      // 参数（引擎只接受 value + year_boundary，variant 唯一固定，
      // 性别不参与安星计算，换日恒为午夜口径），一律禁用并注记，
      // 不再保留看似可选实则静默不生效的控件。
      ...birthFields.map((field) => {
        if (field.id === "calendar")
          return { ...field, hint: "农历会先换算为公历再排盘；闰月出生暂不支持。" };
        if (field.id === "gender")
          return {
            ...field,
            disabled: true,
            hint: "当前安星计算不使用性别口径，此项不参与计算。",
          };
        return field;
      }),
      {
        id: "school",
        label: "安星口径",
        kind: "select",
        options: ["默认全书系", "中州派"],
        disabled: true,
        hint: "暂不支持中州派：当前仅按默认全书系口径安星。",
      },
      {
        id: "ratHour",
        label: "晚子时口径",
        kind: "select",
        options: ["按当日", "顺延次日"],
        disabled: true,
        hint: "暂不支持顺延次日：晚子时当前按当日口径（午夜 0 点换日）。",
      },
    ],
    sample: {
      calendar: "公历",
      date: "1996-05-18",
      time: "09:30",
      gender: "女",
      timezone: "北京时间（UTC+8）",
      leapMonth: "非闰月",
      school: "默认全书系",
      ratHour: "按当日",
    },
    diagram: "十二宫结构示意",
    tags: ["十二宫位", "主星与辅星", "四化版本"],
    steps: [
      ["核对身命", "从明确的出生资料和边界口径开始。"],
      ["逐宫阅读", "宫位结构先于星曜解释。"],
      ["区分版本", "四化与安星差异保留各自的流派标记。"],
    ],
    questions: [
      [
        "为什么需要安星口径？",
        "不同版本可能采用不同的安星和四化表，不能合成一个默认唯一答案。",
      ],
      [
        "图中宫位是我的命盘吗？",
        "右侧是十二宫的阅读布局示意，不随输入变化；提交资料后，结果区呈现本次真实计算的命宫、星曜与四化。",
      ],
    ],
  },
  {
    id: "liuren",
    name: "大六壬",
    glyph: "壬",
    en: "FOUR LESSONS",
    title: "四课三传，层层有据。",
    introduction: "从占时资料走向天地盘、四课与三传，每一步保留采用的起法。",
    formTitle: "记录占时资料",
    formNote: "月将、日干支与贵人起法须在排盘时核对。",
    fields: [
      date,
      time,
      zone,
      {
        id: "noble",
        label: "贵人起法",
        kind: "select",
        options: ["引擎默认口径", "异本对照（仅资料选项）"],
      },
      subject,
    ],
    sample: {
      date: "2026-10-03",
      time: "09:30",
      timezone: "北京时间（UTC+8）",
      noble: "引擎默认口径",
      subject: "理解四课与三传的形成顺序",
    },
    diagram: "四课三传流程示意",
    tags: ["天地盘", "四课三传", "贵人口径"],
    steps: [
      ["确认天地盘", "先核对占时、月将和干支。"],
      ["审视四课", "逐课区分上下关系和生克。"],
      ["循序取传", "记录所用宗门与特殊条件，不跳过推演过程。"],
    ],
    questions: [
      [
        "贵人起法可以混用吗？",
        "不能。不同版本应分别记录，右侧示意不代表任何起法已执行。",
      ],
      [
        "会自动选择九宗门吗？",
        "提交后由真实后端计算三传；浏览器不猜初传、不生成替代结论。",
      ],
    ],
  },
  {
    id: "yijing",
    name: "周易",
    glyph: "易",
    en: "BOOK OF CHANGES",
    title: "观卦知变，回到本义。",
    introduction:
      "选择一卦，从卦名、上下卦与爻位认识结构；原典阅读与占断保持区分。",
    formTitle: "选择要研究的卦",
    formNote: "先选卦，再记录需要对照的爻位。",
    fields: [
      {
        id: "hexagram",
        label: "六十四卦",
        kind: "select",
        options: [
          "乾",
          "坤",
          "屯",
          "蒙",
          "需",
          "讼",
          "师",
          "比",
          "小畜",
          "履",
          "泰",
          "否",
          "同人",
          "大有",
          "谦",
          "豫",
          "随",
          "蛊",
          "临",
          "观",
          "噬嗑",
          "贲",
          "剥",
          "复",
          "无妄",
          "大畜",
          "颐",
          "大过",
          "坎",
          "离",
          "咸",
          "恒",
          "遁",
          "大壮",
          "晋",
          "明夷",
          "家人",
          "睽",
          "蹇",
          "解",
          "损",
          "益",
          "夬",
          "姤",
          "萃",
          "升",
          "困",
          "井",
          "革",
          "鼎",
          "震",
          "艮",
          "渐",
          "归妹",
          "丰",
          "旅",
          "巽",
          "兑",
          "涣",
          "节",
          "中孚",
          "小过",
          "既济",
          "未济",
        ],
      },
      {
        id: "line",
        label: "爻位",
        kind: "select",
        options: ["全卦", "初爻", "二爻", "三爻", "四爻", "五爻", "上爻", "多动爻（自选）"],
        hint: "全卦无动爻；可选单个爻位，也可自选两个至六个动爻。",
      },
      {
        id: "focus",
        label: "研究方向",
        kind: "select",
        options: ["卦象结构", "动爻关系", "错综互卦"],
      },
      {
        ...subject,
        label: "阅读笔记（选填）",
        placeholder: "记下想对照的问题或爻位",
      },
    ],
    sample: {
      hexagram: "乾",
      line: "初爻",
      focus: "卦象结构",
      subject: "认识初爻与卦象的阅读顺序",
    },
    diagram: "八卦组合示意",
    tags: ["六十四卦", "卦爻结构", "错综互变"],
    steps: [
      ["辨上下卦", "六爻由上下两个三爻卦组合。"],
      ["定位爻位", "从初爻到上爻，对照所选位置。"],
      ["认识关系", "区分变卦、错卦、综卦与互卦，不混淆名称。"],
    ],
    questions: [
      [
        "这里提供完整古籍浏览吗？",
        "不提供内部知识库或整部古籍下载。可按卦名逐卦查阅已允许公开的卦辞、象辞与六条爻辞；卦象计算结果仍只显示本次相关摘录。",
      ],
      [
        "选卦后会自动占断吗？",
        "不会。此页面完成选卦与资料确认，不生成现实吉凶结论。",
      ],
    ],
  },
  {
    id: "fengshui",
    name: "风水",
    glyph: "山",
    en: "DIRECTION & SPACE",
    title: "辨山识向，理解方位。",
    introduction:
      "从一项可靠的方位测量开始，把坐向、角度与所采用的体系分开记录。",
    formTitle: "记录方位资料",
    // TJ-031.8：原「测量对象（朝向/坐向）」select 从未进入请求、对
    // 结果零影响，已移除；改为在此如实说明结果同时给出两向。
    formNote:
      "北为 0°，顺时针增加。可按实测角度定位，或按山名查阅中心角与角界。结果同时给出本向山与对向；不作吉凶推断。",
    fields: [
      {
        id: "compassMode",
        label: "查阅方式",
        kind: "select",
        options: ["按角度测量", "按山名查阅"],
      },
      {
        id: "mountain",
        label: "山名",
        kind: "select",
        options: MOUNTAINS,
      },
      {
        id: "bearing",
        label: "测量角度（°）",
        kind: "number",
        required: true,
        min: 0,
        max: 359.99,
        step: "0.01",
        placeholder: "0 至 359.99",
      },
      {
        id: "school",
        label: "研究体系",
        kind: "select",
        options: ["二十四山 · 方位定位"],
      },
      {
        id: "location",
        label: "测量位置（选填）",
        placeholder: "例如：客厅中心，朝门外测量",
      },
      {
        id: "note",
        label: "现场笔记（选填）",
        kind: "textarea",
        placeholder: "记录测量方式与环境，便于复核",
      },
    ],
    sample: {
      compassMode: "按角度测量",
      mountain: "子",
      bearing: "180",
      school: "二十四山 · 方位定位",
      location: "客厅中心，朝门外",
      note: "演示资料，不代表实测。",
    },
    diagram: "方位罗盘示意",
    tags: ["二十四山", "测量角度", "坐向区分"],
    steps: [
      ["明确测量", "记录角度、测量位置和所指方向。"],
      ["定位扇区", "查看二十四山及扇区边界口径。"],
      ["区分体系", "三合、玄空、八宅等规则不得静默混用。"],
    ],
    questions: [
      [
        "可以生成完整玄空宅盘吗？",
        "本首页仅设计二十四山方位输入，不承诺山星、向星或完整宅盘。",
      ],
      [
        "0°和360°怎样填写？",
        "本表单采用 [0, 360) 范围，正北填 0°。提交后，结果区呈现本次真实计算的二十四山与坐向。",
      ],
    ],
  },
];
export function getDomainPage(path: string) {
  return domainPages.find((page) => path === "/" + page.id);
}

/**
 * B012 / TJ-030.1: 64 卦名到六爻二进制（自下而上）的映射。
 * 与后端 seed.json 的上下卦组合逐一核对一致；前端据此把所选卦名
 * 转为后端 yijing 执行所需的 bits，不在浏览器中另行起卦。
 */
export const YIJING_HEXAGRAM_BITS: Record<string, string> = {
  "乾": "111111",
  "坤": "000000",
  "屯": "100010",
  "蒙": "010001",
  "需": "111010",
  "讼": "010111",
  "师": "010000",
  "比": "000010",
  "小畜": "111011",
  "履": "110111",
  "泰": "111000",
  "否": "000111",
  "同人": "101111",
  "大有": "111101",
  "谦": "001000",
  "豫": "000100",
  "随": "100110",
  "蛊": "011001",
  "临": "110000",
  "观": "000011",
  "噬嗑": "100101",
  "贲": "101001",
  "剥": "000001",
  "复": "100000",
  "无妄": "100111",
  "大畜": "111001",
  "颐": "100001",
  "大过": "011110",
  "坎": "010010",
  "离": "101101",
  "咸": "001110",
  "恒": "011100",
  "遁": "001111",
  "大壮": "111100",
  "晋": "000101",
  "明夷": "101000",
  "家人": "101011",
  "睽": "110101",
  "蹇": "001010",
  "解": "010100",
  "损": "110001",
  "益": "100011",
  "夬": "111110",
  "姤": "011111",
  "萃": "000110",
  "升": "011000",
  "困": "010110",
  "井": "011010",
  "革": "101110",
  "鼎": "011101",
  "震": "100100",
  "艮": "001001",
  "渐": "001011",
  "归妹": "110100",
  "丰": "101100",
  "旅": "001101",
  "巽": "011011",
  "兑": "110110",
  "涣": "010011",
  "节": "110010",
  "中孚": "110011",
  "小过": "001100",
  "既济": "101010",
  "未济": "010101",
};

/** B012: 爻位选项到变爻序号的映射；“全卦”表示无变爻。 */
export const YIJING_LINE_TO_CHANGING: Record<string, number[]> = {
  "全卦": [],
  "初爻": [1],
  "二爻": [2],
  "三爻": [3],
  "四爻": [4],
  "五爻": [5],
  "上爻": [6],
};