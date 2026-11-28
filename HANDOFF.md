# 交接说明：言简纪要 · 录音转正式文档 App（独立新任务）

> 本文件用于把"会议录音→转文字→去口语冗余→生成正式文档"的手机软件开发任务，从紫金矿业报告会话中剥离出来，作为**独立新任务**继续推进。
> 新会话不会继承当前聊天记录，请以本文件为唯一上下文基线；如与新会话中的指令冲突，以新指令为准。

---

## 一、原始需求（用户原话要点）

编写一款 iOS 版本手机软件，用于：会议录音 → 整理成文字 → 去除口语冗余词语和错误 → 最终形成符合正式版本的会议纪要或调研报告等形式。

具体要求：
1. **交互式软件界面**。
2. **授权引导**：允许给予手机麦克风、存储、以及与 WorkBuddy 等智能体连通等适当权限。
3. **用途选择**：让用户选择使用目的，如会议纪要、调研记录、课程学习。
4. **录音后自动传给智能体**：音频文件自动传给 WorkBuddy 等智能体，依靠智能体进行文字处理，包括去除口语冗余词汇和错误识别等。
5. **模板系统**：搜集研究会议纪要、调研报告、课程学习笔记等模板，形成软件内部可动态学习更新的模板；接受用户上传相关模板；在设置中允许把用户自己上传的模板设为优先模板。

## 二、已选定的实现路径（用户拍板）

- **交付形态**：双形态 = PWA 手机应用（立即可用）+ iOS 原生 SwiftUI 工程源码（需 Mac 编译）。
- **智能体连通**：**直连 WorkBuddy 官方接口**（不是设置页自定义 API，也不是本地转写、Webhook 中转）。

## 三、前置调研结论（已完成，不要重复检索）

### 1. WorkBuddy 官方接口链路（依据 https://open.workbuddy.cn/docs/openapi）
```
OAuth 2.1 授权 → access_token → POST /openapi/v2/tasks 创建云端任务
→ ACP 通道（SSE + JSON-RPC：initialize → session/load → session/prompt[audio+text 内容块]）
→ GET /api/session/artifacts 拉取产物
```
- 个人调试：设置中选 `access_token` 模式，用户手填自己的 token（24 小时有效）。
- 正式发布：选 `OAuth + 服务端换 token`，填 `client_id` 与 token 交换服务地址；**`client_secret` 严禁写入手机端**，必须由服务端调用 `POST /openapi/v2/token` 换取 token 后回填。
- 需申请 scope：`user.task.invokable`（创建任务）、`user.task.readable`（查任务/产物）。
- 音频：原生端 m4a（AAC）；PWA 端按浏览器支持 m4a/mp3/webm opus；单文件 ≤1GB、时长 ≤5 小时。
- 计费：音频上传按官方规则消耗积分（约 0.6 积分/分钟，以官方公告为准）。

### 2. 三类模板要素（已研究归纳，内置于代码）
- **会议纪要**：党政机关纪要文种规范 + 国企通用要素（会议信息/议题/议定事项含责任人与时限/风险控制/签发存档）。
- **调研报告**：共产党员网《如何写好调研文章》等归纳的"标题/导语/正文（情况—做法—问题—建议）/结尾/落款"。
- **课程笔记**：康奈尔笔记法（记录区/线索区/总结区）+ 5R 步骤（Record/Reduce/Recite/Reflect/Review）。
- 内置模板数据位于 `pwa/app.js` 的 `BUILTIN_TEMPLATES`、`ios/.../Models.swift` 的 `DocTemplate.builtins`；`pwa/templates.json` 为在线更新清单，可增补而无需改代码。

## 四、已交付文件清单（绝对路径）

根目录：`F:\Program Files (x86)\Tencent\WorkBuddy\2026-11-23-14-25-33\output\meeting-scribe\`

| 文件 | 说明 |
|---|---|
| `pwa/index.html` | PWA 主界面，单页移动优先 |
| `pwa/app.js` | 内置模板、MediaRecorder 录音、IndexedDB、WorkBuddy Open API/ACP 直连、模板管理 |
| `pwa/manifest.webmanifest`、`pwa/sw.js` | PWA 清单与离线缓存 |
| `pwa/templates.json` | 内置模板在线更新清单 |
| `ios/MeetingScribe/MeetingScribe.xcodeproj/project.pbxproj` | Xcode 工程配置 |
| `ios/MeetingScribe/MeetingScribe/{MeetingScribeApp,Models,AudioRecorder,WorkBuddyAPI,Views}.swift` | 原生工程源码 |
| `ios/MeetingScribe/MeetingScribe/Info.plist` | 麦克风/存储权限声明 |
| `MeetingScribe_iOS_工程源码.zip` | 原生工程源码打包（含 workflow 与三份说明），供下载 |
| `.github/workflows/build-ipa.yml` | GitHub Actions 云端编译 .ipa 脚本（macos-14，跳过签名） |
| `ios/.../Assets.xcassets/AppIcon.appiconset/` | 应用图标（已补，编译必需） |
| `ios/.../xcshareddata/xcschemes/MeetingScribe.xcscheme` | 共享 scheme（云端编译必需） |
| `ALTSTORE_安装手册.md` | **iOS 真机安装手册**：免费 Apple ID + AltStore 侧载全流程 |
| `README.md` | 使用/编译/部署/接口配置说明 |
| **本文件 `HANDOFF.md`** | 本交接说明 |

### 工程修复记录（2026-11-28）
- 修复 `project.pbxproj`：移除 Info.plist 重复打包、`GENERATE_INFOPLIST_FILE=NO`、补 Assets.xcassets 资源引用。
- 修复 `Views.swift`：补 `import UIKit`（否则 UIApplication/UIActivityViewController/UIPasteboard 编译报错）。
- 新增 AppIcon 资源、共享 scheme、GitHub Actions 编译脚本。
- 静态校验全部通过（pbxproj 括号平衡、关键对象齐备、图标存在、workflow 步骤完整）。

### 代跑准备（2026-11-28，用户要求我代跑云端编译）
- workflow 加固：`xcodebuild archive` 改为 `xcodebuild build`（跳过签名时更可靠），产物从 DerivedData 取 .app 打包。
- 新增 `github_build.py`：给 GitHub PAT 后一键完成 校验token→建/复用仓库→推代码→触发 workflow_dispatch→轮询→下载 artifact→解压出 .ipa；推送后自动清除 remote 中的 token；`py_compile` 通过。
- 新增 `如何提供GitHub凭证.md`：classic PAT 生成步骤（Note/7天/勾选 repo+workflow）、发我方式、安全说明、替代路径（用户自建仓库自跑 Actions）。
- 本机环境：git 2.55 / curl 8.22 / Python 3.13 均可用，无 gh CLI（用 REST API 即可）。
- **约束复述**：本机 Windows 无法编译 .ipa；用户选 AltStore 侧载路径，需 GitHub Actions 云端编译出未签名 .ipa，再由 AltStore 用免费 Apple ID 签名安装，7 天续签。待用户给 PAT 后执行 `python github_build.py --token <PAT> --repo-name meeting-scribe-ipa`。

## 五、已验证 / 未验证

- ✅ 已验证：`templates.json` 与 `manifest.webmanifest` JSON 解析通过；`app.js` 通过 `node --check`；HTML id 与 JS 引用一致；本地静态服务 `http://localhost:8765` 下 index.html/app.js/templates.json 均 HTTP 200。
- ⚠️ 未验证：浏览器端实际交互实测（本机 agent-browser 工具未安装，未能跑 UI 自动化）；iOS 真机编译与录音（Windows 环境无 Xcode，无法编译 .ipa）。

## 六、下一步待办（按优先级）

1. **PWA 发布为可访问链接**：需用户明确授权（属对外发布）。发布后用 iPhone Safari 打开并"添加到主屏幕"跑通全流程。
2. **浏览器实测**：在可用 Playwright/浏览器自动化 或真机 Safari 上验证：麦克风授权 → 录音 → 播放 → 提交 → 产物拉取 → 模板编辑导出。
3. **接口联调**：用用户自己的 access_token 实测 ACP 通道 audio 内容块与产物解析；若官方字段变更，调整 `WorkBuddyAPI.swift` / `app.js` 的解析部分。
4. **iOS 编译**：在 Mac + Xcode 15+ 上打开工程，设置 Team 签名，Bundle ID 默认 `com.yanjian.meetingscribe`（冲突则改唯一值），真机调试；TestFlight/上架需 Apple Developer Program 账号。
5. **正式发布改造**：实现服务端 OAuth 换 token 与刷新，确保 `client_secret` 不落客户端。

## 七、已知限制与坑

- Windows 无法编译 .ipa；原生形态只能交付源码。
- iOS Safari 录音格式依系统版本为 WebM/M4A；后台与锁屏录音受 iOS 限制，须保持前台。
- PWA 录音需 HTTPS 或 localhost 安全上下文。
- 个人 token 24 小时有效，过期需重取。
- WorkBuddy Open API 的 ACP 流式字段与产物结构随版本演进，代码已做兼容解析，但需以官方文档为准。

## 八、新会话启动提示词（可直接复制）

```
请接手一个独立新任务：一款 iOS 手机应用"言简纪要"，实现会议录音→转文字→去口语冗余与识别错误→按正式模板生成会议纪要/调研报告/课程笔记。
完整上下文、已定路径（PWA+iOS原生双形态、直连 WorkBuddy 官方接口）、已交付文件清单、调研结论与待办，均在：
F:\Program Files (x86)\Tencent\WorkBuddy\2026-11-23-14-25-33\output\meeting-scribe\HANDOFF.md
请先读取该文件，然后按"下一步待办"的第 1 项继续。不要重复做已完成的前置调研。
```
