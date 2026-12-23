# Stack408 前端架构

React 和 TypeScript 负责界面与答题状态，Vite 生成相对路径的静态站点。运行时读取题库、图片、字体和应用文件。只有用户主动测试或请求讲解才会向个人模型接口发起请求。

| 模块 | 职责 |
| --- | --- |
| `src/main.tsx`、`src/bank.ts` | 并行加载真题和非真题索引，生成原卷题号、来源、分值与关联材料 |
| `src/Courses.tsx`、`src/EnglishLibrary.tsx` | 分区学科选择、英语选卷、错题、收藏和练习记录 |
| `src/english.ts`、`src/englishKeys.json`、`src/EnglishStudy.tsx` | 英语题型、原卷页码、参考答案、练习和考试 |
| `src/EnglishDesk.tsx`、`src/EnglishPassage.tsx`、`src/englishReader.ts` | 英语分屏、原文定位、题型交互、草稿和字数统计 |
| `src/math.ts`、`src/mathIndex.json`、`public/math/` | 数学卷种、卷别、原题号、答案及独立题图与详解 |
| `src/MathStudy.tsx`、`src/MathLibrary.tsx`、`src/mathLayout.json` | 数学选卷、题型连刷、考试、自评、公式和选项布局 |
| `src/usePaperClock.ts` | 英语、政治和数学共用的前台练习计时与考试截止时间检查 |
| `src/politics.ts`、`src/politicsIndex.json`、`public/politics/` | 政治专题、分值和判分索引，按需读取题干、参考要点和逐题出处 |
| `src/PoliticsLibrary.tsx`、`src/PoliticsStudy.tsx`、`src/PoliticsMaterial.tsx` | 政治选卷与检索、跨年练习、整卷考试、材料与设问定位 |
| `src/practice.ts`、`src/App.tsx` | 练习与考试状态、筛选、计时、交卷、批阅、自评、错题与归档 |
| `src/useStudy.ts`、`src/local.ts`、`src/Backup.tsx` | 校验旧记录、持久化、统计、导出与确认恢复 |
| `public/wangdao/index.json`、`public/mock/index.json`、`src/catalog.ts`、`src/BookCatalog.tsx` | 按书名生成目录，从讲义小节或模拟卷套号直接进入练习 |
| `src/legacyBooks.ts`、`src/RemoveLegacyBooks.tsx` | 兼容旧版已保存在浏览器中的离线图片，可单独清理旧文件 |
| `src/providers.ts`、`src/ai.ts`、`src/modelApi.ts`、`src/Tutor.tsx` | 配置与密钥管理、思考强度、题目与对话、三种 API 的图文请求与回复解析 |
| `src/offline.ts`、`scripts/worker.js` | 本站静态资源缓存和按试卷或章节离线保存 |

## 浏览器存储

- `localStorage` 沿用 `study408.v1`，保存当前试卷、各年份练习和考试、章节进度、草稿、错题、收藏、归档及阅读设置。另存非密钥的个人服务商资料及模型选择。
- 密钥默认在页面内存中，显式选择后可保存在当前标签页会话。密钥匹配配置版本和接口地址。浏览器每次调用前重新核对。
- IndexedDB 使用 `Stack408` 保存每题讲解，`Stack408-Books` 仅用于读取或清理旧版离线讲义文件，学习记录独立保存。
- Cache Storage 保存构建时登记的站点资源和所访问的题图。英语文字版 `english/reader.json`、政治正文 `politics/questions.json` 与三张政治配图随站点资源缓存。英语原卷图片可按套离线保存。Service Worker 只处理本站作用域下的 GET 请求。站点资源、英语原卷、数学题图与解析、408 真题图片、讲义图片和模拟卷图片分别使用独立缓存键，模型请求不参与缓存。

## 练习和考试

每个分区先选择学科。英语用卷种、年份和模式定位，例如 `en-1-2026-practice`。作答记录保存在 `english`，原卷题号与 `en-1-2026-21` 等题目标识对应。切换分区保留答题记录并重新选择学科，刷新当前试卷则继续作答。旧版备份缺少英语记录时按空记录处理。

数学按卷种、年份、早期卷别与卷内顺序定位。举例来说，`math-1-1987-II-11` 对应数学一 1987 年 II 卷第五(2)题。练习与考试分别以 `math-1-1987-II-practice` 和 `math-1-1987-II-exam` 保存到 `math`，旧备份中缺少这个字段时自动补为空记录。详见[数学题库说明](math.md)。

政治使用 `pol-2026-17` 标识题目，使用 `pol-2026-practice` 等键在 `politics` 中区分年度和模式。旧版进度缺少政治记录时初始化为空。专项练习与整卷练习共用当年原题号，跨年时切换到对应试卷。多选练习先存入 `picks`，确认后将排序后的选项字母写入 `answers`。考试直接保存每次勾选，交卷后按整组答案计分。各学科共享考试互斥和超时结算规则。详见[政治题库说明](politics.md)。

408 练习和模拟考试分别用年份与模式定位。单科练习在题目序列上筛选，保留原题号。综合题在练习时可写草稿，模拟考试中仅显示原题，交卷后开放答案与自评。一个浏览器窗口在考试期间固定当前试卷。离开页面时截止时间不变，重新打开和切回前台时检查到期。显示与计分按本机时钟执行。完整答案在静态资源中，适用于个人模拟练习。

王道模拟卷按版次、套号和题号定位，例如 `mock-2027-4-8`。各套进度与讲义章节一同保存在 `units` 中，使用独立编号。模拟卷的科目与连刷设置由 `mockSubject` 和 `mockAcross` 保存，与真题筛选独立。连刷范围限定在选中的书内，切科目时按原题号访问作答、标记和自评。试题和解析图片按需加载，整套离线保存会缓存 94 张图。

打开进度备份时校验数据结构、题号、作答和得分范围。记录被另一个标签页修改时，旧页面暂停写入并提示。建议仅在一个标签页同时作答。
