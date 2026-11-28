#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""通过 GitHub REST API 上传源码（绕过 git push 的代理问题），触发云端编译并下载 .ipa。
Token 从环境变量 GITHUB_TOKEN 读取，不落盘、不打印。"""
import base64, json, os, shutil, subprocess, sys, time, urllib.request, urllib.error, urllib.parse, zipfile

API = "https://api.github.com"
HERE = os.path.dirname(os.path.abspath(__file__))
OWNER = "feng2049ge"
REPO = "meeting-scribe-ipa"
TOKEN = os.environ.get("GITHUB_TOKEN", "").strip()


def log(m):
    print(f"[{time.strftime('%H:%M:%S')}] {m}", flush=True)


def api(method, path, body=None, timeout=90):
    url = API + path
    data = json.dumps(body).encode() if body is not None else None
    req = urllib.request.Request(url, data=data, method=method)
    req.add_header("Accept", "application/vnd.github+json")
    req.add_header("Authorization", "Bearer " + TOKEN)
    req.add_header("X-GitHub-Api-Version", "2022-11-28")
    req.add_header("User-Agent", "meetingscribe-build")
    if data:
        req.add_header("Content-Type", "application/json")
    try:
        with urllib.request.urlopen(req, timeout=timeout) as r:
            raw = r.read()
            return json.loads(raw) if raw else {}
    except urllib.error.HTTPError as e:
        detail = e.read().decode("utf-8", "replace").replace(TOKEN, "***TOKEN***")[:600]
        raise RuntimeError(f"API {method} {path} -> {e.code}: {detail}")


def collect_files():
    skip_dirs = {".git", "out", "__pycache__"}
    files = []
    for dp, dn, fn in os.walk(HERE):
        dn[:] = [d for d in dn if d not in skip_dirs]
        for f in fn:
            if f.endswith((".zip", ".ipa", ".pyc")):
                continue
            p = os.path.join(dp, f)
            rel = os.path.relpath(p, HERE).replace("\\", "/")
            files.append((rel, p))
    return files


def upload():
    files = collect_files()
    log(f"待上传文件 {len(files)} 个")
    for i, (rel, p) in enumerate(files, 1):
        enc = urllib.parse.quote(rel, safe="/")
        path = f"/repos/{OWNER}/{REPO}/contents/{enc}"
        content = base64.b64encode(open(p, "rb").read()).decode()
        payload = {"message": f"upload {rel}", "content": content, "branch": "main"}
        ok = False
        for attempt in range(3):
            try:
                api("PUT", path, payload)
                ok = True
                break
            except RuntimeError as e:
                if attempt == 2:
                    raise
                time.sleep(2)
        if i % 5 == 0 or i == len(files):
            log(f"已上传 {i}/{len(files)}")
    log("源码上传完成")


def main():
    if not TOKEN:
        sys.exit("缺少 GITHUB_TOKEN")
    who = api("GET", "/user")
    log(f"token 有效：{who['login']}")
    upload()

    log("触发云端编译 …")
    api("POST", f"/repos/{OWNER}/{REPO}/actions/workflows/build-ipa.yml/dispatches", {"ref": "main"})
    time.sleep(5)

    run_id, deadline = None, time.time() + 20 * 60
    last = None
    while time.time() < deadline:
        runs = api("GET", f"/repos/{OWNER}/{REPO}/actions/runs?event=workflow_dispatch&per_page=5")
        items = runs.get("workflow_runs", [])
        if items:
            rid = items[0]["id"]
            if run_id is None:
                run_id = rid
                log(f"run id={rid}, status={items[0]['status']}")
            if rid == run_id:
                st = items[0]["status"]
                if st != last:
                    log(f"构建状态：{st}")
                    last = st
                if st == "completed":
                    c = items[0].get("conclusion")
                    log(f"构建结束：{c}；日志：{items[0]['html_url']}")
                    if c != "success":
                        raise RuntimeError(f"编译失败（{c}），见日志：{items[0]['html_url']}")
                    break
        time.sleep(20)
    else:
        raise RuntimeError("等待编译超时")

    arts = api("GET", f"/repos/{OWNER}/{REPO}/actions/runs/{run_id}/artifacts")
    art = next((a for a in arts.get("artifacts", []) if a["name"] == "MeetingScribe-unsigned-ipa"), None)
    if not art:
        raise RuntimeError("未找到 artifact")
    outdir = os.path.join(HERE, "out")
    os.makedirs(outdir, exist_ok=True)
    zp = os.path.join(outdir, "artifact.zip")
    r = subprocess.run(["curl", "-sSL", "-H", f"Authorization: Bearer {TOKEN}",
                        "-H", "Accept: application/vnd.github+json", "-o", zp,
                        art["archive_download_url"]], capture_output=True)
    if r.returncode != 0 or not os.path.exists(zp) or os.path.getsize(zp) < 1000:
        raise RuntimeError("artifact 下载失败：" + r.stderr.decode("utf-8", "replace").replace(TOKEN, "***")[:300])
    with zipfile.ZipFile(zp) as z:
        names = z.namelist()
        log("artifact 内容：" + ", ".join(names[:8]))
        ipa = next((n for n in names if n.endswith(".ipa")), None)
        if not ipa:
            raise RuntimeError("artifact 中无 .ipa")
        dest = os.path.join(outdir, "MeetingScribe.ipa")
        with z.open(ipa) as src, open(dest, "wb") as f:
            shutil.copyfileobj(src, f)
    log(f"完成：{dest}（{os.path.getsize(dest)/1024/1024:.2f} MB）")


if __name__ == "__main__":
    try:
        main()
    except Exception as e:
        print("错误：" + str(e).replace(TOKEN, "***TOKEN***"), file=sys.stderr)
        sys.exit(1)
