# 英语试卷与答案校对

## 原卷

试题来自 [Fantasia1999/kaoyanzhenti](https://github.com/Fantasia1999/kaoyanzhenti/tree/6da0983f832dcf32bba90a4472b11f0891f9c2fc)。按其说明，2023–2026 年的试卷取自 [zhenti.burningvocabulary.com](https://zhenti.burningvocabulary.com/)。本站只采用分年度文件，去除合订本的重复内容。原始路径及版本见 [原卷索引](../public/english/index.json)。

| 卷种 | 年份 | 每套题数 | 每套分值 |
| --- | --- | ---: | ---: |
| 统考英语（归在英语一） | 1998–2000 | 36 | 80 |
| 统考英语（归在英语一） | 2001–2004 | 46 | 80 |
| 统考英语（归在英语一） | 2005–2009 | 52 | 100 |
| 英语一 | 2010–2026 | 52 | 100 |
| 英语二 | 2010–2026 | 48 | 100 |

题号按所选文件印刷顺序，2005 年以前的分数只统计这些文件中实际收录的部分。每套的练习、考试和自评独立记录。翻译与写作共 247 题，未内置标准译文、范文或官方评分细则。个人 AI 讲解需使用支持识图的模型，会向所选服务商发送当前题组涉及的原卷页。

## 分屏文字版

46 套卷都可分屏阅读。1998–2025 年的文字版以 [LIziak112/structured-kaoyan-english](https://github.com/LIziak112/structured-kaoyan-english/tree/ce0e9ac7c48e74738ffaeb04ff7033e69ea314c9) 的试题内容为基础，按本站原卷补充漏文、调整选项顺序。使用范围见[该项目的分层授权说明](https://github.com/LIziak112/structured-kaoyan-english/blob/ce0e9ac7c48e74738ffaeb04ff7033e69ea314c9/LICENSE.md)。2026 年两套直接从考场卷提取。文字版仅包含试题、选项及排版定位信息。写作配图取自本站原卷页，可点击看大图。分段、标点或文字如有出入，请在原文栏点击「原卷」核对。

拖动分隔条调整两侧比例，双击或聚焦后按 Home 还原。用键盘可在分隔条上按方向键微调，单独展开后按 Esc 回到分屏。练习中的翻译和作文草稿随题号保存在本机，修改自评分数会保留原文。字数按中文非空白字符或英文单词估算，作文目标以原卷要求为准。

## 参考答案

原卷仓库未随卷附上可直接读取的答案。本站依据公开资料整理了 [2,005 道客观题的参考答案](../src/englishKeys.json)，仅用于练习核对。数字键由卷种和年份组成，字母串第一个字符对应第 1 题。未引入网盘资料或第三方教辅解析。

- 1998–2025 年参考 [LIziak112/structured-kaoyan-english](https://github.com/LIziak112/structured-kaoyan-english/tree/ce0e9ac7c48e74738ffaeb04ff7033e69ea314c9) 公开的题号、选项和答案字段。
- 2000–2026 年另参考 [CHNragdoll 历年英语试卷及答案速查](https://chnragdoll.github.io/anki-pipeline/english/)。2026 年两套试卷以该版参考答案为基础，英语二第 41–45 题另核对了[新题型逐题解析](https://www.yingyuzhenti.com/papers/2026-english-two/new-type)。
- 同一年不同排版有时会交换选项。核对以本站展示的原卷内容为准。例如 2020 年英语一第 20 题的 end up 是 D，2021 年英语一第 21 题对应 C，2022 年英语二第 25 题的 market prospects 是 A。2010 年英语二第 41–45 题使用 T/F。若发现差异，请提供卷种、年份、题号和对应选项文字以便复核。

## 重建原卷页和文字版

在项目根目录执行以下命令，需要 Git 和 uv。

```sh
git clone https://github.com/Fantasia1999/kaoyanzhenti.git .source/kaoyanzhenti
git -C .source/kaoyanzhenti checkout 6da0983f832dcf32bba90a4472b11f0891f9c2fc
uv run scripts/english.py
git clone https://github.com/LIziak112/structured-kaoyan-english.git .source/english-reference
git -C .source/english-reference checkout ce0e9ac7c48e74738ffaeb04ff7033e69ea314c9
uv run scripts/english_reader.py
npm test
npm run build:pages
```

渲染脚本生成 635 张 WebP 和来源索引。文字版脚本从两份来源生成 [reader.json](../public/english/reader.json)，检查按本站卷面顺序重排后的客观题与答案表是否对应。答案表独立维护，重建图片不会修改参考答案。测试校验卷种、页码、选项范围、分值、各年份的特殊题型、离线缓存和学习记录。发布包不包含原始 PDF。
