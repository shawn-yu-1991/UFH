# 个人周报技能

版本：1.0.0

按织信生产环境中的开发工作量生成个人周报，并用飞书 Ecodeify 应用写入临时云文档。查询规则在 `SKILL.md`。本文只说明安装、每人要填的变量，以及两份凭据文件。

本技能**强依赖** informat 与 lark，两套都必须先安装，否则不能使用。

## 安装

1. 安装 informat 技能（织信）。仓库：[informat-skills](https://github.com/informat365/informat-skills)。技能本体在该仓库的 `informat/` 目录。本技能只通过它的 `scripts/call_informat.js` 读取生产数据。
2. 安装 lark 技能（飞书官方 CLI，内含 Agent Skills）。仓库：[larksuite/cli](https://github.com/larksuite/cli)。推荐安装：

```bash
npx @larksuite/cli@latest install
```

确认本机可以运行 `lark-cli`。文档读写使用其中的 `lark-doc` 与 `lark-shared`。

3. 将本目录复制到 Cursor 个人技能目录，目录名建议 `ufh-week-report`。复制后的目录里必须有 `SKILL.md`。不要把某一位同事电脑上的绝对路径写进技能或配置。

## 变量设置

在本技能目录（与 `SKILL.md` 同级）新建 `week-report.local.env`。此文件已被 `.gitignore` 忽略，不要提交，也不要写入任何 token。

```env
WEEK_REPORT_DOC_URL=
WEEK_REPORT_DOC_TITLE=EBI团队-个人周报-<姓名>
WEEK_REPORT_FORMAT_DOC_URL=
WEEK_REPORT_USER_ID=
```

| 变量 | 含义 |
| --- | --- |
| `WEEK_REPORT_DOC_URL` | 临时周报的飞书云文档链接。周报只写入这一份，每次生成都会清空后重写当周内容。 |
| `WEEK_REPORT_DOC_TITLE` | 文档标题。清空后按这个标题写回。将 `<姓名>` 换成自己的姓名。 |
| `WEEK_REPORT_FORMAT_DOC_URL` | 正式周报的飞书云文档链接。只用来对照当周块的版式，不在这份文档里写入。 |
| `WEEK_REPORT_USER_ID` | 本人在织信生产环境中的用户 ID。工作量按 `Developer`、排期按 `PIC` 过滤，只查这个 ID。 |

四个变量缺任何一个，生成会停止，不会猜文档或用户。

## 两个 .env 文件的结构

两份文件都是 `KEY=VALUE`，一行一个键。`#` 开头的行是注释。不要把 token 发到聊天、日志或仓库。

### informat 技能自带的 `scripts/.env`（开发环境）

路径在已安装的 informat 技能里：`scripts/.env`。供本地 Cursor 开发使用，**本技能禁止修改，也禁止拿它查询生产。**

```env
INFORMAT_HOST=<开发环境地址，以 / 结尾>
INFORMAT_AGENT_TOKEN=<开发环境 Agent Token>
```

- `INFORMAT_HOST`：织信开发环境地址。
- `INFORMAT_AGENT_TOKEN`：该开发环境的 Agent Token。

### 本技能目录下的 `ufh-week-report.env`（生产只读）

与 `SKILL.md` 同级，文件名固定为 `ufh-week-report.env`。已被 `.gitignore` 忽略。只读包装脚本会在子进程里临时注入这两个变量，不会改当前终端，也不会改上面的开发 `.env`。

```env
INFORMAT_HOST=https://next.ufh.com.cn/
INFORMAT_AGENT_TOKEN=<生产环境 Agent Token>
```

- `INFORMAT_HOST`：必须是 `https://next.ufh.com.cn/`。写错会停止，不会改查其他环境。
- `INFORMAT_AGENT_TOKEN`：生产环境 Agent Token。在 [https://next.ufh.com.cn/workbench/account/aiAgentApiKey](https://next.ufh.com.cn/workbench/account/aiAgentApiKey) 获取。

`week-report.local.env` 不是这两份凭据文件，不要把 token 写进去。

## 云文档授权

**临时周报和正式周报两份云文档，都必须让 Ecodeify 应用担任管理员。** 对应的就是上面的 `WEEK_REPORT_DOC_URL` 和 `WEEK_REPORT_FORMAT_DOC_URL`。

两份都要单独授权，缺一不可：

- 临时文档没有管理员权限时，应用无法清空或写入周报。
- 正式文档没有管理员权限时，应用无法读取版式。

授权方式：打开该云文档，进入分享或权限设置，把名为 **Ecodeify** 的应用加为协作者，角色选 **管理员**。对临时文档和正式文档各做一次。

生成周报时只用这个应用身份（`lark-cli --as bot`）。不要改用个人身份绕过未授权的文档。任一份文档还不是 Ecodeify 的管理员时，不要生成。

## 使用

在 Cursor 中说明要生成本周个人周报。代理会按 `SKILL.md` 查询生产工作量，并写入临时文档。遇到法定节假日时，在对话里指定日期范围。

生产查询只走 `scripts/call-informat-prod-readonly.js`。它只允许只读方法，并且只从 `ufh-week-report.env` 读取生产凭据。
