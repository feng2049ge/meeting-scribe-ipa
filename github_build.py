#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
GitHub 云端编译 .ipa 一键代跑脚本（配合 .github/workflows/build-ipa.yml）

用法：
  python github_build.py --token <GitHub_PAT> --repo-name meeting-scribe-ipa
  （token 也可通过环境变量 GITHUB_TOKEN 提供，避免出现在命令行）

流程：
  1) 校验 token、获取用户名
  2) 创建（或复用）公开仓库
  3) 把 meeting-scribe 目录作为 git 仓库推送到 main
  4) 触发 workflow_dispatch
  5) 轮询构建状态直到结束
  6) 下载 artifact 并解压出 MeetingScribe.ipa 到 out/ 目录
  7) 清除 git remote 中的 token（凭证不落盘）

所需 PAT 权限（classic token）：勾选 repo（含 workflow）——即 repo + workflow 两类。
"""
import argparse, json, os, shutil, subprocess, sys, time, urllib.request, urllib.error, zipfile

API = "https://api.github.com"
HERE = os.path.dirname(os.path.abspath(__file__))
MASK_TOKEN = ""  # 运行时填入，用于日志脱敏


def log(msg):
    print(f"[{time.strftime('%H:%M:%S')}] {msg}", flush=True)


def api(method, path, token, body=None, expect=(200, 201, 204)):
    url = API + path
    data = json.dumps(body).encode("utf-8") if body is not None else None
    req = urllib.request.Request(url, data=data, method=method)
    req.add_header("Accept", "application/vnd.github+json")
    req.add_header("Authorization", "Bearer " + token)
    req.add_header("X-GitHub-Api-Version", "2022-11-28")
    req.add_header("User-Agent", "meetingscribe-build")
    if data is not None:
        req.add_header("Content-Type", "application/json")
    try:
        with urllib.request.urlopen(req, timeout=60) as r:
            raw = r.read()
            return json.loads(raw) if raw else {}
    except urllib.error.HTTPError as e:
        detail = e.read().decode("utf-8", "replace")[:600]
        raise RuntimeError(f"GitHub API {method} {path} -> HTTP {e.code}: {detail}") from e


def run_cmd(cmd, cwd=None, check=True, quiet=False):
    if not quiet:
        log("$ " + " ".join(cmd[:4]) + (" ..." if len(cmd) > 4 else ""))
    r = subprocess.run(cmd, cwd=cwd, capture_output=True, text=True, encoding="utf-8", errors="replace")
    if check and r.returncode != 0:
        out = r.stdout[-1500:].replace(MASK_TOKEN, "***TOKEN***") if MASK_TOKEN else r.stdout[-1500:]
        err = r.stderr[-1500:].replace(MASK_TOKEN, "***TOKEN***") if MASK_TOKEN else r.stderr[-1500:]
        raise RuntimeError(f"命令失败: {cmd[0]}\nstdout: {out}\nstderr: {err}")
    return r


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--token", default=os.environ.get("GITHUB_TOKEN", ""), help="GitHub PAT（或环境变量 GITHUB_TOKEN）")
    ap.add_argument("--repo-name", default="meeting-scribe-ipa", help="仓库名，默认 meeting-scribe-ipa")
    ap.add_argument("--private", action="store_true", help="仓库设为私有（macOS 云主机按量计费，建议默认公开）")
    ap.add_argument("--skip-push", action="store_true", help="跳过推送（代码已在仓库中）")
    ap.add_argument("--out", default=os.path.join(HERE, "out"), help="成品 .ipa 输出目录")
    args = ap.parse_args()
    token = args.token.strip()
    if not token:
        print("错误：请提供 --token 或设置环境变量 GITHUB_TOKEN", file=sys.stderr)
        sys.exit(2)
    global MASK_TOKEN
    MASK_TOKEN = token

    # 1) 校验 token
    log("校验 GitHub token …")
    user = api("GET", "/user", token)
    owner = user["login"]
    log(f"token 有效，账号：{owner}")

    # 2) 检查 / 创建仓库
    repo_path = f"/repos/{owner}/{args.repo_name}"
    created = False
    try:
        repo = api("GET", repo_path, token)
        log(f"复用已有仓库：{repo['html_url']}")
    except RuntimeError:
        log(f"创建仓库 {args.repo_name} …")
        repo = api("POST", "/user/repos", token, {
            "name": args.repo_name,
            "private": args.private,
            "auto_init": False,
            "description": "言简纪要 iOS App 云端编译（AltStore 侧载用）"
        })
        created = True
        log(f"仓库已创建：{repo['html_url']}")

    # 3) 推送代码
    if not args.skip_push:
        log("准备 git 仓库并推送源码 …")
        run_cmd(["git", "init"], cwd=HERE)
        run_cmd(["git", "branch", "-M", "main"], cwd=HERE, check=False)
        run_cmd(["git", "config", "user.email", "build@localhost"], cwd=HERE)
        run_cmd(["git", "config", "user.name", "MeetingScribe Build"], cwd=HERE)
        # 排除输出与备份，避免把凭证/大文件推上去
        gi = os.path.join(HERE, ".gitignore")
        with open(gi, "a", encoding="utf-8") as f:
            for line in ["out/", "*.ipa", "*.zip", "__pycache__/"]:
                if line not in open(gi, encoding="utf-8").read():
                    f.write("\n" + line)
        run_cmd(["git", "add", "-A"], cwd=HERE)
        run_cmd(["git", "commit", "-m", "build ipa via actions"], cwd=HERE, check=False)
        auth_remote = f"https://x-access-token:{token}@github.com/{owner}/{args.repo_name}.git"
        run_cmd(["git", "remote", "remove", "origin"], cwd=HERE, check=False, quiet=True)
        run_cmd(["git", "remote", "add", "origin", auth_remote], cwd=HERE, quiet=True)
        try:
            run_cmd(["git", "push", "-f", "origin", "main"], cwd=HERE)
        finally:
            # 立刻把带 token 的 remote 清掉，凭证不落盘
            clean_remote = f"https://github.com/{owner}/{args.repo_name}.git"
            run_cmd(["git", "remote", "set-url", "origin", clean_remote], cwd=HERE, check=False, quiet=True)
            log("已清除 git remote 中的 token")
        time.sleep(3)  # 等 GitHub 识别 workflow 文件

    # 4) 触发 workflow
    log("触发云端编译 …")
    wf = "build-ipa.yml"
    api("POST", f"/repos/{owner}/{args.repo_name}/actions/workflows/{wf}/dispatches", token, {"ref": "main"})
    log("已触发，等待构建（约 3–10 分钟）…")

    # 5) 轮询
    run_id = None
    deadline = time.time() + 20 * 60
    last_status = None
    while time.time() < deadline:
        runs = api("GET", f"/repos/{owner}/{args.repo_name}/actions/runs?event=workflow_dispatch&per_page=5", token)
        items = runs.get("workflow_runs", [])
        if items:
            top = items[0]
            rid = top["id"]
            if run_id is None:
                run_id = rid
                log(f"构建 run id={rid}，状态={top['status']}")
            if rid == run_id:
                st = top["status"]
                if st != last_status:
                    log(f"构建状态：{st}")
                    last_status = st
                if st == "completed":
                    conclusion = top.get("conclusion")
                    log(f"构建结束：{conclusion}")
                    log(f"构建日志：{top['html_url']}")
                    if conclusion != "success":
                        raise RuntimeError(f"云端编译失败（{conclusion}），请查看日志：{top['html_url']}")
                    break
        time.sleep(20)
    else:
        raise RuntimeError("等待构建超时（20 分钟）")

    # 6) 下载 artifact
    log("下载构建产物 …")
    arts = api("GET", f"/repos/{owner}/{args.repo_name}/actions/runs/{run_id}/artifacts", token)
    target = next((a for a in arts.get("artifacts", []) if a["name"] == "MeetingScribe-unsigned-ipa"), None)
    if not target:
        raise RuntimeError("未找到 artifact：MeetingScribe-unsigned-ipa")
    os.makedirs(args.out, exist_ok=True)
    zip_path = os.path.join(args.out, "artifact.zip")
    url = target["archive_download_url"]
    run_cmd(["curl", "-sSL", "-H", f"Authorization: Bearer {token}",
             "-H", "Accept: application/vnd.github+json", "-o", zip_path, url], quiet=True)
    if not os.path.exists(zip_path) or os.path.getsize(zip_path) < 1000:
        raise RuntimeError("artifact 下载失败或文件过小")
    with zipfile.ZipFile(zip_path) as z:
        names = z.namelist()
        log("artifact 内容：" + ", ".join(names[:10]))
        ipa = next((n for n in names if n.endswith(".ipa")), None)
        if not ipa:
            raise RuntimeError("artifact 中未找到 .ipa")
        dest = os.path.join(args.out, "MeetingScribe.ipa")
        with z.open(ipa) as src, open(dest, "wb") as f:
            shutil.copyfileobj(src, f)
    size = os.path.getsize(dest)
    log(f"完成！IPA 已保存：{dest}（{size/1024/1024:.2f} MB）")
    log("下一步：按 ALTSTORE_安装手册.md 用 AltStore 签名安装到 iPhone。")


if __name__ == "__main__":
    try:
        main()
    except Exception as e:
        print("错误：" + str(e), file=sys.stderr)
        sys.exit(1)
