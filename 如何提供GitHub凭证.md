# 如何提供 GitHub 凭证（让我代跑云端编译）

您只需做一件事：**生成一个 GitHub 个人访问令牌（PAT），把令牌发给我**。仓库创建、代码推送、触发编译、下载 `.ipa` 全部由我完成。

---

## 一、前提：有 GitHub 账号

没有的话先注册（免费）：打开 `https://github.com/signup` → 邮箱 → 密码 → 用户名 → 验证邮箱。

---

## 二、生成 Token（约 2 分钟，截图级步骤）

1. 登录 GitHub，点右上角**头像** → **Settings**（设置）。
2. 左侧最底部点 **Developer settings**（开发者设置）。
3. 点 **Personal access tokens** → **Tokens (classic)**。
4. 点右上角 **Generate new token** → **Generate new token (classic)**。
5. 填写：
   - **Note（备注）**：填 `meeting-scribe-build`
   - **Expiration（有效期）**：选 **7 days**（够用且安全）
   - **Select scopes（权限）**：只需勾选这两项：
     - ✅ **repo**（完整仓库权限，展开后其下所有子项自动全选）
     - ✅ **workflow**（触发 Actions 必需）
   - ⚠️ 其他权限**不要勾**。
6. 拉到最底部点 **Generate token**。
7. **立刻复制**那串以 `ghp_` 开头的字符（页面只显示一次，刷新后看不到）。

---

## 三、把 Token 发给我

直接把那串 `ghp_xxxx...` 粘贴到对话里发给我即可。我收到后会：

1. 创建仓库 `meeting-scribe-ipa`（公开，免费云主机）；
2. 把工程代码推上去；
3. 触发 `.github/workflows/build-ipa.yml` 云端编译；
4. 轮询等待（约 3–10 分钟）；
5. 下载 `.ipa` 成品，交到您手上；
6. **立即清除脚本与 git 配置中的 token**，不在工程里留下凭证。

> 也可以只回一句"已生成 Token"，我再告诉您粘贴位置——但直接贴过来最快。

---

## 四、关于安全的说明（请放心）

- Token 只在本次编译中使用，用完我立即从 git remote 中清除；脚本不会把 token 写入任何交付文件。
- 建议有效期选 **7 天**，编译完成后您可以随时到 **Settings → Developer settings → Personal access tokens → Tokens (classic)** 点该 token 的 **Delete** 撤销，万无一失。
- Token 等同于账号密码，**不要发给其他人**；发给我是本次代跑所必需。
- 若您不放心把 token 贴到对话中，可选下面的替代方式。

---

## 五、替代方式（不提供 Token 也能拿到 .ipa）

### 方式 A：您自己点几下（最推荐，无需交出凭证）
1. 按 `ALTSTORE_安装手册.md` 第二节，把 `meeting-scribe` 目录传到自己 GitHub 公开仓库；
2. 仓库 **Actions** → 选「编译言简纪要 IPA」→ **Run workflow**；
3. 约 3–8 分钟后，在本次运行的 **Artifacts** 下载 `MeetingScribe-unsigned-ipa`，得到 `.ipa`。

### 方式 B：给我仓库地址 + 协作者邀请
1. 您自己建好仓库并把代码推上去（或建空仓库后告诉我）；
2. 在仓库 **Settings → Collaborators** 添加您的 GitHub 账号给我（需提供您的 GitHub 用户名，我需要知道才能接受），或
3. 更简单：您自己跑 Actions，我全程远程指导，遇到报错把日志贴给我，我帮您改。

---

## 六、我能代跑 vs 不能代跑的边界

| 环节 | 谁做 | 说明 |
|---|---|---|
| 生成 Token | **您** | 涉及您的账号，只能您本人操作 |
| 建仓库、推代码、触发编译、下载 .ipa | **我** | 有 Token 后全自动 |
| 云端编译 | GitHub 免费 macOS 主机 | 约 3–10 分钟，无需您有 Mac |
| AltStore 签名安装到 iPhone | **您** | 需您的 Apple ID 和手机，按 `ALTSTORE_安装手册.md` 操作 |
| 填 WorkBuddy token 开始用 | **您** | token 需您自己的账号生成（24 小时有效） |

---

## 七、如果您想现在就走"方式 A"

不用给我任何凭证——直接照 `ALTSTORE_安装手册.md` 第二节做即可。编译脚本已加固为 `xcodebuild build` + 跳过签名，静态校验全部通过，一般一次成功。若失败，把 Actions 日志贴给我，我立刻修。
