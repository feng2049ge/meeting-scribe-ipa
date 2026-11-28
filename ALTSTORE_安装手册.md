# 言简纪要 · iOS 真机安装手册（AltStore 个人侧载）

> 目标：把「言简纪要」装到您的 iPhone 上，用**免费 Apple ID** 签名，**不花 99 美元**、**不越狱**、**不上 App Store**。
> 证书 7 天到期，AltServer 会在电脑常开时自动续签；也可手动每周刷新一次。

---

## 一、先理解原理（30 秒）

1. iPhone 只装 Apple 签名的 App。个人免费 Apple ID 可以生成**开发证书**（7 天有效）。
2. **AltStore** 是一个装在手机上的"替代应用商店"，用你的免费 Apple ID 给 App 签名并安装。
3. 电脑上的 **AltServer** 负责签名和 7 天自动续签，需与手机同 WiFi 或 USB 连接。
4. App 本身（`.ipa`）由 **GitHub 免费云主机**编译——您不需要 Mac。

**您需要的**：一台 Windows 或 Mac 电脑、一部 iPhone（iOS 12.2+）、数据线、一个 Apple ID（免费即可）、GitHub 账号（免费）。

---

## 二、第一步：云端编译出 .ipa（约 5 分钟，无需 Mac）

已在工程里配好 GitHub Actions 自动编译脚本（`.github/workflows/build-ipa.yml`）。

1. 在 GitHub 新建一个**公开**仓库（Public，私有仓库 macOS 云主机按分钟计费）。
2. 把 `meeting-scribe` 整个目录（含 `.github` 隐藏目录）上传/推送到该仓库。
   - 网页上传注意：`.github` 文件夹要单独确认被包含进去。
3. 进入仓库 → **Actions** 标签 → 左侧选「编译言简纪要 IPA」→ **Run workflow** → 再点一次绿色按钮确认。
4. 等待约 3–8 分钟，运行完成后点进这次运行，页面底部 **Artifacts** 里有 `MeetingScribe-unsigned-ipa`，点击下载得到 `MeetingScribe.ipa`。
5. 把下载的 `.ipa` 传到手机（微信/QQ/邮件/AirDrop 均可）或留在电脑上（后面用电脑签名更方便）。

> 若 Actions 报错：点进失败步骤看日志。常见原因是 scheme 丢失或 bundle id 冲突——本工程已内置共享 scheme，一般可直接通过。

---

## 三、第二步：电脑安装签名环境

### Windows 电脑
1. 从 Apple 官网下载安装 **iTunes**（**不要**装 Microsoft Store 版）：
   `https://www.apple.com/cn/itunes/download/`
   （同时会带 iCloud 组件，AltServer 需要它。）
2. 从 AltStore 官网下载 **AltServer for Windows**：
   `https://altstore.net/` → 下载 → 安装。
3. 安装后右下角托盘出现 AltServer 图标。

### Mac 电脑
1. 从 `https://altstore.net/` 下载 `.dmg` 安装 AltServer。
2. 顶部菜单栏出现 AltServer 图标。

---

## 四、第三步：把 AltStore 装到 iPhone

1. **USB 数据线连接 iPhone 到电脑**，手机弹出提示时点「信任此电脑」，并解锁手机。
2. 点击电脑上的 **AltServer 图标** → **Install AltStore** → 选择你的 iPhone。
3. 输入你的 **Apple ID 和密码**。
   - 建议用**专门的小号 Apple ID**，不要用主账号（签名会向 Apple 服务器验证账号）。
   - 若开了两步验证，密码处填「应用专用密码」：在 `appleid.apple.com` 生成。
4. 等待安装完成，手机主屏幕出现 **AltStore** 图标。
5. 首次打开 AltStore 若提示"不受信任的企业开发者"：
   **设置 → 通用 → VPN 与设备管理 → 点你的 Apple ID → 信任**。
   - iOS 16+ 还需：**设置 → 隐私与安全性 → 开发者模式 → 开启**（会要求重启）。

---

## 五、第四步：用 AltStore 安装言简纪要

### 方式 A：在手机上直接装（推荐）
1. 把第 2 步得到的 `MeetingScribe.ipa` 发到手机（如微信文件）。
2. 在手机上点这个 `.ipa` → 分享 → 用 **AltStore** 打开。
   - 若分享菜单没有 AltStore：打开 AltStore → 底部「My Apps」→ 左上角「+」→ 选择该 `.ipa`。

### 方式 B：电脑签名推送
1. 确保 AltServer 在电脑运行、手机 USB 连接。
2. 把 `.ipa` 放到电脑任意位置，**右键 → 打开方式 → AltServer**（或在 AltStore 里选文件）。
3. 手机 AltStore 中会出现「言简纪要」，点击安装。

安装完，主屏幕出现「言简纪要」图标，即可打开使用。

---

## 六、第五步：7 天续签（关键）

免费证书 **7 天到期**，到期后 App 会闪退打不开。两种续签方式：

- **自动续签**：保持电脑开机、AltServer 运行、手机与电脑在**同一 WiFi**（建议同时开 USB 连接），AltStore 会在后台自动刷新。
- **手动刷新**：打开手机 AltStore → **My Apps** → 点「言简纪要」→ **Refresh**。每周点一次即可。

> 只要能连上 AltServer，续签不会丢数据（录音和文档都保存在 App 内部）。

---

## 七、首次使用 App（必做）

1. 打开 App → **设置** → 智能体连接：
   - 选「个人调试：access_token」，填入你的 WorkBuddy access_token。
   - token 获取：登录 `https://www.workbuddy.cn` → 账户/开放平台处生成（24 小时有效，过期重取）。
   - API 域名保持默认 `https://www.workbuddy.cn`。
   - 点「测试连接」，显示 ✓ 即成功。
2. 回到「录音」页 → 选用途（会议纪要/调研报告/课程笔记）→ 首次录音点允许麦克风。
3. 录完 → 点「提交智能体整理」→ 等待处理 → 查看/复制/导出正式文档。

> 注意：token 过期需重新到 WorkBuddy 取一个填进去。正式长期使用应改为服务端 OAuth 换取（见 README.md）。

---

## 八、常见问题

| 现象 | 原因 | 解决 |
|---|---|---|
| AltServer 连不上手机 | iTunes/驱动问题或没信任电脑 | 重装官网版 iTunes；重新插拔数据线并点"信任" |
| 安装提示"无法验证 App" | 没信任证书 / 没开开发者模式 | 设置→通用→设备管理→信任；隐私→开发者模式开启 |
| 签名报"应用专用密码"错误 | 两步验证账号 | 到 appleid.apple.com 生成应用专用密码填进去 |
| 一周后 App 闪退 | 证书到期 | 打开 AltStore → My Apps → Refresh |
| 云端编译失败 | Actions 配置或 bundle id 问题 | 看 Actions 日志；确认 scheme 与 Info.plist 完整 |
| 提交整理报连接失败 | token 过期或域名错误 | 重新获取 token 填入；确认域名为 workbuddy.cn |

---

## 九、合规与安全提示

- AltStore 侧载使用 Apple 官方**免费开发者签名**机制，属个人开发测试用途；请勿对外分发牟利。
- 强烈建议用**专用 Apple ID 小号**签名，避免主账号风险。
- 音频仅在您主动点"提交"后上传，其余时间只存本机。
- WorkBuddy 音频处理按官方规则消耗积分（约 0.6 积分/分钟，以公告为准）。

---

## 十、如果您有 Mac（更快）

可跳过云端编译：用 Xcode 15+ 直接打开 `ios/MeetingScribe/MeetingScribe.xcodeproj`，选 Team（免费 Apple ID 即可）→ 真机运行；或用 AltServer for Mac 走上面同样的侧载流程。
