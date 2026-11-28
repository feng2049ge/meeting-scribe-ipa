# 言简纪要 · 录音转正式文档（双形态交付）

一套面向 iOS 手机的录音整理应用，目标：会议录音 → 转文字 → 去口语冗余与识别错误 → 按正式模板生成会议纪要／调研报告／课程笔记。

> **要在 iPhone 真机安装**：请先看 `ALTSTORE_安装手册.md`——用免费 Apple ID 侧载，无需花 $99，工程已内置 GitHub Actions 云端编译脚本（`.github/workflows/build-ipa.yml`），无需 Mac 即可产出 `.ipa`。

交付两种形态：

| 形态 | 目录 | 状态 | 适用场景 |
|---|---|---|---|
| PWA 手机应用 | `pwa/` | 可直接部署，浏览器打开即用 / 添加到主屏幕 | 立即在 iPhone 上跑通全流程，无需编译 |
| iOS 原生工程 | `ios/MeetingScribe/` | 完整 Xcode 工程源码 | 有 Mac 时编译、TestFlight 内测或上架 |

## 一、核心功能（两形态一致）

1. **权限引导**：麦克风、本地存储、智能体连通三项授权说明；iOS 麦克风权限在首次录音时由系统弹窗。
2. **用途选择**：会议纪要 / 调研记录（报告）/ 课程学习，各自调用不同正文模板与处理指令。
3. **录音**：录音、计时、暂停/停止、本地播放、重录；音频仅存本机（PWA=IndexedDB，原生=App 文档目录）。
4. **智能体处理**：点击提交后，音频上传至 WorkBuddy 官方 Open API，创建云端任务，经 ACP 通道下发音频与整理指令，拉取正式文档。
5. **去冗余与纠错**：由处理指令要求智能体删除“嗯、啊、这个、就是、然后”等口语词与重复语句，纠正同音错字；不确定的人名、数字、职务标注 `[待核实]`，严禁编造。
6. **模板系统**：内置三套正式模板（来源见下），支持用户上传/新建模板，可在设置中把自定义模板设为该用途的**优先模板**；内置模板支持在线 URL 更新且不覆盖用户模板。
7. **结果编辑与导出**：正式文档可编辑，支持复制全文、导出 Markdown/TXT；可选保留转写原文供核查。

## 二、WorkBuddy 官方接口直连说明

依据官方文档 `https://open.workbuddy.cn/docs/openapi`，链路为：

```
OAuth 2.1 授权 → access_token → POST /openapi/v2/tasks 创建云端任务
→ ACP 通道（SSE + JSON-RPC：initialize → session/load → session/prompt[audio+text]）
→ GET /api/session/artifacts 拉取产物
```

- **个人调试**：在 App 设置中选择“access_token”模式，填入自己的 token（24 小时有效），即可直连。
- **正式发布**：选择“OAuth + 服务端换 token”，填写 `client_id` 与您的 token 交换服务地址。
  **client_secret 严禁写入手机端**——必须由您的服务端调用 `POST /openapi/v2/token` 换取 token 后回填。
- Scope 需申请：`user.task.invokable`（创建任务）、`user.task.readable`（查询任务/产物）。

音频格式：原生端录 m4a（AAC），PWA 端按浏览器支持选 m4a/mp3/webm opus，均在 WorkBuddy 支持列表内（单文件 ≤1GB、时长 ≤5 小时）。

## 三、内置模板来源（研究归纳）

- 会议纪要：党政机关《党政机关公文处理工作条例》纪要文种规范 + 国企通用模板要素（会议信息/议题/议定事项含责任人与时限/风险控制/签发存档）。
- 调研报告：共产党员网《如何写好调研文章》、临猗县政府《调研报告的常见写法》归纳的“标题/导语/正文（情况—做法—问题—建议）/结尾/落款”结构。
- 课程笔记：康奈尔笔记法（记录区/线索区/总结区）+ 5R 步骤（Record/Reduce/Recite/Reflect/Review）。

模板以数据形式内置于 `pwa/app.js`（`BUILTIN_TEMPLATES`）、`ios/.../Models.swift`（`DocTemplate.builtins`），并提供 `pwa/templates.json` 作为在线更新清单，可随时增补，无需改代码。

## 四、PWA 使用与部署

1. 将 `pwa/` 目录部署到任意静态站点（需 HTTPS，麦克风权限要求安全上下文；localhost 亦可调试）。
2. iPhone Safari 打开链接 → 分享 → “添加到主屏幕”，即可像 App 一样全屏使用。
3. 首次使用：设置中填入 access_token → 权限引导页允许麦克风 → 选用途和模板 → 录音 → 提交。
4. 模板在线更新：把 `templates.json` 放到可访问 URL，填入设置中的“模板清单 URL”，点“检查模板更新”。

## 五、iOS 原生工程编译

1. 在 Mac 上用 Xcode 15+ 打开 `ios/MeetingScribe/MeetingScribe.xcodeproj`。
2. 选择目标设备或模拟器，Team 设为您的 Apple ID（个人免费开发者账号即可真机调试）。
3. 签名：`Signing & Capabilities` 中选择 Team；Bundle ID 默认 `com.yanjian.meetingscribe`，如冲突请改唯一值。
4. 真机运行：首次录音时系统弹出麦克风权限，请允许。
5. 设置中填入 access_token 或配置 OAuth 服务端后即可提交处理。
6. TestFlight / 上架：需 Apple Developer Program 账号。

主要源码：

- `MeetingScribeApp.swift`：入口
- `Models.swift`：用途、模板、设置、记录数据模型
- `AudioRecorder.swift`：AVAudioRecorder 录音与麦克风权限
- `WorkBuddyAPI.swift`：Open API 认证、任务创建、ACP 通道
- `Views.swift`：录音/记录/模板/设置四个 Tab 界面

## 六、已知限制

- Windows 环境无法编译 .ipa；原生形态以源码交付，需 Mac+Xcode 编译。
- PWA 在 iOS Safari 的录音为 WebM/M4A 取决于系统版本；后台录音、锁屏录音受 iOS 限制，请保持 App 在前台。
- WorkBuddy Open API 的部分能力（ACP 流式字段、产物结构）随版本演进，代码已做兼容解析；如官方接口变更，按官方文档调整 `WorkBuddyAPI.swift` / `app.js` 中的解析部分。
- 音频上传按 WorkBuddy 计费规则消耗积分（约 0.6 积分/分钟，以官方公告为准）。
- 个人调试 token 24 小时有效，过期需重新获取；正式发布请接入 OAuth 服务端换取与刷新。
