---
name: ufh-week-report
version: 1.0.0
description: >-
  按织信生产环境开发工作量生成个人周报，并用 lark-cli 以 Ecodeify 应用身份写入本人的飞书临时周报文档。
  当用户要求生成、更新或重写个人周报、按工作量写周报时使用。依赖已安装的 informat 与 lark 技能。生产环境只读。
---

按开发工作量记录生成个人周报，用 `lark-cli` 写入已配置的飞书临时云文档。不要写入本地附件代替。

## 执行前配置

读取与本文件同目录的 `week-report.local.env`。必填项缺一、文件不存在、或下面任一依赖定位不到时，停止并说明原因。不要猜测，不要改任何 `.env`。

- `WEEK_REPORT_DOC_URL`：唯一写入目标（临时周报）
- `WEEK_REPORT_DOC_TITLE`：清空后写回的文档标题
- `WEEK_REPORT_FORMAT_DOC_URL`：正式周报，只读，对照其中任一完整一周的当周结构
- `WEEK_REPORT_USER_ID`：本人织信用户 ID。工作量过滤 `Developer`，排期过滤 `PIC`，都只用这个值

必须已安装。调用时使用当场定位到的路径，不要把某一台电脑上的绝对路径写进本技能：

- informat 技能，仓库 [informat-skills](https://github.com/informat365/informat-skills)，技能本体在该仓库的 `informat/` 目录。定位其 `scripts/call_informat.js`（常见相对位置是 `informat/scripts/call_informat.js` 或 `informat-skills/informat/scripts/call_informat.js`）
- lark 技能，仓库 [larksuite/cli](https://github.com/larksuite/cli)。`lark-cli` 可用，文档操作遵循 `lark-doc` 与 `lark-shared`

两份云文档都必须已把 Ecodeify 应用授为管理员。缺任一文档的管理员授权就停止，不要生成。

## 数据源（生产环境只读）

周报基础数据直接读取生产环境织信应用 `qyghtk9klj448`（https://next.ufh.com.cn/）。不要把测试环境导出或聊天里粘贴的工作量文本当作正式数据源。不编造工时、进展或结论。关键字段为空的条目不输出、不占位。查询失败时停止并说明原因，不要回退到猜测或旧文本。

### 硬约束

- 有且只允许读取。禁止用 informat 技能与生产 token 对生产做任何写入、修改、删除。调用前必须核对方法名：只允许明确的 query / get / read / list / define / 查看结构类方法。方法名或文档带有 create / save / edit / update / delete / add / remove / set / move / sort / publish 等写操作含义的，一律不调。
- 只通过本技能的只读包装脚本调用。生产 token 只在该脚本的子进程里注入，不要写进当前 Shell、Windows 用户或系统环境变量。
- 绝对不要修改 informat 技能自带的 `scripts/.env`。那是开发环境配置。
- 生产配置只从本技能目录的 `ufh-week-report.env` 读取。调用前校验：规范化后的 `INFORMAT_HOST` 必须是 `https://next.ufh.com.cn/`，且 token 非空。只可记录 token 是否已设置及其长度。禁止在聊天、日志、命令行回显、查找结果或批次文件中打印 token 正文。校验失败或接口报错时停止并报告，不要猜测，也不要改 `.env`。
- 只查询 `WEEK_REPORT_USER_ID` 对应的本人数据，不要拉取其他人的工作量或排期。

### 调用方式

```bash
node "<本技能目录>/scripts/call-informat-prod-readonly.js" <method> --caller "<call_informat.js 的路径>" --file params.json
```

- `--env` 可省略，默认就是本技能目录下的 `ufh-week-report.env`。
- 应用：`--appId qyghtk9klj448`（包装脚本在需要时会补上）。
- 业务参数写入临时 JSON，用 `--file` 传入（避免 PowerShell 破坏引号）。
- 已允许的只读方法：`_query_all_table_list`、`_query_table_define`、`_query_table_record_list`、`_query_table_record_list_count`、`_wb_get_login_info`、`_get_current_time`。Designer 方法会因缺少许可失败，不要调用。
- 过滤条件的 `fieldId` 用业务字段名（如 `Developer`、`DevelopDate`），不要用内部 ID。
- `_query_table_record_list_count` 只取 `count`，不要使用它返回的 `list`。

### 五张表与录入关系

任务（`DevelopJobs`）下面有排期（`TaskSchedule`，开发任务排期），工作量录入在排期上。

- 开发工作量：`DevelopWorkload`（本周进展的主查询）
- 开发任务排期：`TaskSchedule`（工作量所挂的排期；下周计划的排期来源）
- 研发任务：`DevelopJobs`
- 需求：`Require`
- 项目：`Project`

关联：

- 现行：`DevelopWorkload.TaskScheduleLink` → `TaskSchedule`；`TaskSchedule.DevelopJobsLink` → `DevelopJobs`。排期上还有 `TaskSchedule.RequireLink` → `Require`。
- 旧数据：工作量上仍可能直接有 `DevelopWorkload.DevelopJobsLink` → `DevelopJobs`。新录入的工作量两边往往都有，且指向同一个任务；以排期这条链路为准，任务直连只作缺排期时的回退。
- `DevelopJobs.RequireLink` → `Require`；`Require.ProjectLink` → `Project`。

找项目、需求、任务时按这个顺序：

1. 用工作量的 `TaskScheduleLink` 找到排期。
2. 用排期的 `DevelopJobsLink` 找到任务；排期若直接有 `RequireLink`，也可用来找需求。
3. 排期关联缺失时，才回退工作量自己的 `DevelopJobsLink`。
4. 再由任务或需求找到 `Project`。

工作量表上的 `ProjectName`、`RequireName` 是录入时反写的文本。改挂排期之后，新工作量上这两项经常为空，不能当作项目或需求的主来源，也不能因为它们为空就当成「无需求」。只有排期和任务都关联不到时，才回退这两项反写文本。比较「EBI项目管理应用」时忽略空格。生产中有一个项目就叫「日常需求」，那是项目名，不是周报栏目名。

排期状态 `TaskSchedule.Status`：`pending` 待确认，`approved` 已确认，`cancelled` 已取消，`admincancelled` 已删除，`schedulechanged` 改期。用作下周计划时，排除已取消和已删除；改期记录若其 `ScheduleDate` 落在下周，保留，并与同一事项的其他排期合并，不要重复。

### 按周查询步骤

先按下一节确定本周区间、下周区间和日期主键，再查询。日期比较与展示一律按 Asia/Shanghai。`DevelopDate` 存的是中国时区当天 00:00。日期过滤必须带 `func=fmtday`，不要用 `opt=between`（Agent API 上结果可能少计）。超过一页则翻页直到取完。

1. 调用 `_query_table_record_list` 查 `DevelopWorkload`：`Developer eq WEEK_REPORT_USER_ID`，且 `DevelopDate ge 本周起始`、`DevelopDate le 本周结束`。
2. `includeFields` 至少包含：`id, seq, Developer, DevelopDate, DevelopHours, Content, ProjectName, RequireName, TaskScheduleLink, ScheduleDate, DevelopJobsLink, DevelopJobsTitle, JobProgress, StageStatus, CreateTime, UpdateTime`。一般不必拉 `DevelopJobsContent`。`orderByList`：`DevelopDate asc`。
3. 用返回的 `TaskScheduleLink` 去重后查 `TaskSchedule`（`id in ...`），至少取 `Title`、`Description`、`ScheduleDate`、`Status`、`DevelopJobsLink`、`RequireLink`、`JobTitle`。没有 `TaskScheduleLink` 的旧工作量，改用其 `DevelopJobsLink`。
4. 用排期上的 `DevelopJobsLink`（缺排期时用工作量上的 `DevelopJobsLink`）去重后查 `DevelopJobs`（`id in ...`），至少取 `Title`、`Content`、`Category`、`Progress`、`RequireLink`。任务描述用于从本周任务文字里提炼下周计划，不要整段搬进周报。
5. 用任务的 `RequireLink`，以及排期上的 `RequireLink`，去重后查 `Require`（`Name`、`SerialNumber`、`RequireStatus`、`ProjectLink`、`Priority`、`IsOKR`），最后查 `Project`（`Name`、`ProjectNumber`、`ProjectStatus`）。
6. 另查下周排期，供「下周计划」使用：查 `TaskSchedule`，`PIC eq WEEK_REPORT_USER_ID`，且 `ScheduleDate` 落在下周区间。排除 `Status` 为 `cancelled`、`admincancelled` 的排期。至少取 `Title`、`Description`、`ScheduleDate`、`Status`、`DevelopJobsLink`、`RequireLink`、`JobTitle`，并同样沿任务、需求找到项目。日期过滤规则与本周工作量相同。

工时用 `DevelopHours`，周成果用工作量 `Content` 按周聚合；排期标题 `TaskSchedule.Title` 说明这一天排的是哪件事，可用来归并，不要按排期逐日罗列。进度用 `JobProgress` / 任务 `Progress`；任务类型看 `Category`（`operation` 为运维，`bug` 为 BUG，`online` 为上线，彼此不同）。

## 日期主键与写入范围

- 每周块的主键是日期行，格式 `yyyyMMdd`，必须是 `<h1>`。
- 默认工作量日期区间为当周周一至周日（Asia/Shanghai，闭区间，`yyyy-MM-dd`），主键为当周周五。
- 遇到法定节假日时，用户会指定日期范围。查询区间用该指定范围，主键取该范围的最后一个工作日。
- 下周区间是本周查询区间结束日的次日起连续 7 天（默认即下周一至下周日，Asia/Shanghai，闭区间）。
- 每次生成周报（包括同一周再次生成），都要先清空目标飞书云文档的全部内容，再只写入当周周报。清空时连历史周、旧的当周块、无关图片等一并删除。清空后立刻写回 `WEEK_REPORT_DOC_TITLE`，再只写入一个当周日期块及五节。文档里不得留下第二个日期主键或任何旧周残留。

## 整合为周成果

- 先按项目/任务合并一周内的多日记录，再按周成果输出，不按日记流水账。
- 同一项工作若从不同角度被表述多次，应合并为一条，不要并列成多条。合并时要保留各角度的关键信息，不要只留其中一角。不要把某次周报里的具体句子写进规则。
- 一周内状态从进行中变为完成（例如前一天 80%、后一天 100%，或变为开发完成、测试完成、调研完成），周报只写最终结果，不写中间过程。
- 仍未完成的任务，写本周末的结果和明确阻塞，不逐日罗列跟进。
- 正文不写单条耗时。
- 「本周进展」和「下周计划」都要归纳汇总。同一项目下，多日工作量、多条排期若是同一件事，合成一条周成果。不要按天罗列，不要把排期标题和工作量描述里的同一件事并列成两条，也不要把已经写进「本周进展」的完成结果再抄进「下周计划」。本周进展写本周做到的结果；下周计划只写下周要做、且与本周结果不是同一句重复的事项。
- 每个列出的项目都必须有「下周计划」，不得省略该标题。来源有两个，合并成一份，同一事项只保留一条：
  1. 从本周任务相关文字里提炼：本周工作量的 `Content`、本周排期的标题或描述、任务描述里已经写明的下一步或明确阻塞。
  2. 从下周排期里获取：下周 `TaskSchedule` 中属于该项目、且未取消未删除的排期标题；排期描述若补充了具体下一步，并入同一条，不要另起一条重复标题。
- 两个来源都没有可用的计划内容时，下周计划写「暂无」。不把「仍为开发中」当成空泛计划，也不要编造下周安排。
- 若某项目本周没有工作量，但下周有本人排期，仍要列出该项目：本周进展写「暂无」，下周计划写归纳后的下周排期。
- 某一整节下面没有项目时，该节只写「暂无」，不必再套「本周进展」和「下周计划」。只要列出了项目，该项目就必须有「下周计划」标题。

## 归类

五节标题逐字保留，括号用全角。项目名按「五张表与录入关系」里的关联顺序取值。

1. 负责项目/系统（按项目优先级排序）
2. 参与的项目
3. AI实践进展
4. 日常需求（按需求优先级排序）
5. 日常运维

先按项目名与工作实质分流（匹配项目名时忽略空格，如「EBI 项目管理应用」视为「EBI项目管理应用」）：

- **日常运维**：任务 `Category` 为 `operation`，或关联后仍无需求名称，或工作实质确属运维（上线、发版、数据运维、运维、技术支持、环境发版等），或名称或内容明显是缺陷/BUG/故障处理。例如「CRM 收款功能 BUG（RabbitMQ）」应归第 5 节，不要放在「参与的项目」或其他开发类章节，即使它挂在「日常需求」等项目下也一样。这条与需求/项目重叠时运维优先，不得把运维事实写进其他节。不要仅因开发任务说明里出现「上线」等词，就把开发工作改归运维。`Category=online` 表示任务类型「上线」，与「运维」是不同选项，仍须按实质判断；若名称或内容明显是缺陷/BUG/故障处理，仍归日常运维。
- **日常需求**：项目名为「EBI项目管理应用」，且不是运维（不含缺陷/BUG/故障处理）。只写入第 4 节。多条可合并叙述。这一节里的条目按关联需求的 `Priority` 从高到低排列，空优先级放最后。`Priority` 的取值以 `_query_table_define` 的字段定义为准，不要猜测枚举方向。
- **参与的项目**：项目名不是「EBI项目管理应用」，且不是运维（不含缺陷/BUG/故障处理）。开发类工作写入第 2 节。生产中有一个真实项目就叫「日常需求」，挂在该项目下且不属运维的工作按本规则进「参与的项目」，不要因项目名与栏目相同而放错栏。
- **负责项目/系统**：第 1 节固定写「暂无」。不要把任何工作归入此节。
- 空节写「暂无」。

## 参与的项目与 AI实践进展

只有一种情况允许同一项目同时出现在「参与的项目」和「AI实践进展」：该项目中确实有 AI 实践相关内容。

若两侧都写，内容不允许相同：

- 「参与的项目」只写业务角度的功能与产出。
- 「AI实践进展」以技术视角写调研、方案和工程实践；仅输出的成果可以用业务角度描述。

没有 AI 实践内容的项目，不要写进 AI 节。EBI「日常需求」中的 AI 实践若存在，同样按本条拆开写，不要两侧重复。

## 格式与写入

在用户电脑上用 `lark-cli`。读取格式示例文档和写入临时文档都显式使用 `--as bot`，不要改用 `--as user`，也不要省略身份。读写都用 `--doc-format xml`；需要样式时加 `--detail full`。按「日期主键与写入范围」先清空再写入，标题使用 `WEEK_REPORT_DOC_TITLE`。

禁止只用 Markdown 整篇写入。`## 日期` 会被解析成 `h2`，与五节同级；相邻以 `1.` 起头的列表也会被合并。块级结构以格式示例文档中任一完整一周为准。视觉大小由飞书块类型决定（`title` / `h1` / `h2`）。

- 主标题：`<title>…</title>`，全文只一次。
- 日期行：`<h1>yyyyMMdd</h1>`。必须是 h1，仅 8 位数字；禁止写成 h2 或 Markdown `##`。全文只能有这一个日期主键。
- 五个一级章节：`<h2 seq="auto" seq-level="auto" seq-marker="N.">…</h2>`，文案见「归类」。
- 空节：`<p>暂无</p>`。
- 项目标题：每个项目仍为独立一个 `<ol><li seq="N" seq-marker="N. "><b>标题</b></li></ol>`，以避免与「本周进展」「下周计划」列表合并。同一节内的项目标题必须连续编号 1、2、3…，不要跳号。不要把所有项目标题都写成 `seq="1"`，也不要让飞书接着上一个「本周进展」或「下周计划」列表继续编号。第一个项目用 `seq="1" seq-marker="1. "`，第二个用 `seq="2" seq-marker="2. "`，依次类推。「参与的项目」「AI实践进展」「日常需求」「日常运维」各节都按此规则独自从 1 起编。
- 进展与计划放在 `<p text-indent="1">` 内。
- 本周进展：`<b>本周进展：</b>` 加独立 `<ol>`；加粗、全角冒号；条目 `1. 2. 3.`，每个项目的进展列表都从 1. 重新起编。
- 下周计划：`<p><b>   下周计划</b></p>`；加粗、无冒号、加粗内 3 个空格。每个列出的项目都必须写出该标题。有计划条目时加独立 `<ol>`，计划列表从 1. 起编；没有计划条目时在其下写 `<p>暂无</p>`，不要编造列表项。内容按「整合为周成果」。

示例中个别节后的空段落不是硬性规则，不要刻意补齐。

## 写后核验

写后读回目标文档，逐项确认：

- 标题为 `WEEK_REPORT_DOC_TITLE`；全文只有一个 `<h1>` 日期主键，且是当周；没有历史周或旧块残留。
- 五节是 `h2`，文案与全角括号正确；第 1 节为「暂无」，且没有任何工作被写入该节。
- 各节内项目标题为独立有序列表，编号连续为 1、2、3…，无跳号。
- 「本周进展」与「下周计划」未被并入上一列表；每个列出的项目都有「下周计划」标题；有计划条目时列表从 1. 起编。
- 本周进展与下周计划已归纳：没有按日罗列，没有把同一件事在进展和计划里重复写，同一项工作的不同角度已合并为一条。
- 项目已沿排期找到任务、需求和项目，没有因为工作量上的 `ProjectName` 为空而漏归类。
- 缺陷/BUG/故障处理在第 5 节；「日常需求」一节按 `Priority` 从高到低。同一项目若同时出现在参与节与 AI 节，两侧文案不相同。事实内容未丢。
