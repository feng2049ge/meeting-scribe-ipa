/* 言简纪要 PWA — 核心逻辑
   直连 WorkBuddy Open API (OAuth 2.1 + 云端任务 + ACP 通道)
   所有录音与文档仅存本机 IndexedDB；音频仅在提交时上传。 */
'use strict';

/* ============ 内置模板（可在线更新，不覆盖用户模板） ============ */
const BUILTIN_TEMPLATES = {
  meeting: {
    id: 'builtin_meeting', name: '正式会议纪要（国企通用）', purpose: 'meeting', builtin: true, version: 3,
    desc: '会议基本信息 / 议题 / 议定事项（含责任人与时限）/ 风险提示 / 签发存档',
    sections: [
      '标题：[单位名称] [会议名称]纪要',
      '一、会议基本信息：会议名称、时间（起止）、地点、主持人、记录人、出席人员、列席人员、缺席人员（注明原因）',
      '二、会议议题：逐项列明讨论事项',
      '三、会议主要内容：按议题概述汇报与讨论要点，使用"会议听取了""会议讨论了"等第三人称表述',
      '四、议定事项：逐条写明结论，每条含 事项 + 责任部门/责任人 + 完成时限；不写"原则同意"等模糊表述',
      '五、风险控制要点：会议提及的风险及应对措施',
      '六、会议总结与下一步要求',
      '落款：主持人签字、记录人签字、审核人签字、存档日期'
    ],
    instruction: '你是正式公文写作助手。请把会议录音转写内容整理为规范会议纪要：'
      + '①使用第三人称与"会议认为/会议指出/会议决定/会议要求"等惯用语；'
      + '②只写结论与依据，不写讨论流水账；'
      + '③每条议定事项必须包含责任人/责任部门与完成时限，缺失的写"[待确认]"；'
      + '④删除全部口语冗余（嗯、啊、这个、那个、就是、然后、对吧、重复语句）；'
      + '⑤纠正明显同音错字，专有名词与数字不确定处标注"[待核实]"；'
      + '⑥严格按模板分节输出 Markdown，不添加模板外内容。'
  },
  research: {
    id: 'builtin_research', name: '交流调研报告（机关／国企）', purpose: 'research', builtin: true, version: 3,
    desc: '标题 / 前言 / 基本情况 / 主要做法 / 问题与原因 / 对策建议 / 落款',
    sections: [
      '标题：关于[调研主题]的调研报告（或 主题＋现状、问题及对策）',
      '前言（导语）：调研背景与目的、时间、地点、对象与范围、调研方式（座谈交流/实地走访/查阅资料）、人员组成',
      '一、基本情况：调研对象现状，客观陈述事实与数据',
      '二、主要做法与成效：经验、做法、机制，定性定量结合',
      '三、存在问题及原因分析：问题用事实与数据支撑，区分主客观原因',
      '四、对策建议：针对问题逐条提出可操作建议，明确责任与时序',
      '五、结语：总体判断与展望',
      '落款：调研单位/调研组、成文日期'
    ],
    instruction: '你是机关国企调研报告写作助手。请把调研交流录音转写内容整理为正式调研报告：'
      + '①按"情况—做法—问题—建议"逻辑重组，不受录音叙述顺序束缚；'
      + '②使用第三人称客观表述，语言朴实严谨，杜绝空话套话；'
      + '③事实与观点分开，介绍经验用"做法+成效"，揭示问题用"事实+原因"；'
      + '④删除全部口语冗余与重复，纠正识别错误；'
      + '⑤数字、人名、职务、机构名不确定处标注"[待核实]"，严禁编造；'
      + '⑥严格按模板分节输出 Markdown，不添加模板外内容。'
  },
  course: {
    id: 'builtin_course', name: '课程学习笔记（康奈尔法）', purpose: 'course', builtin: true, version: 3,
    desc: '课程信息 / 笔记区（要点） / 线索区（关键词与问题） / 总结区 / 待确认问题',
    sections: [
      '课程信息：课程名称、授课人、日期、主题、章节',
      '一、笔记区（要点）：分层记录核心概念、框架、公式、案例；用短句与关键词，不逐字抄录',
      '二、线索区（关键词与问题）：提炼关键词，按"可能考什么/怎么用"写入问题',
      '三、总结区：用 3—5 句话概括本课核心收获（用自己的话）',
      '四、待确认问题：听课中未听懂或需课后查证的内容',
      '五、行动项：复习计划、延伸阅读、练习题'
    ],
    instruction: '你是学习笔记整理助手。请把课堂录音转写内容整理为康奈尔式学习笔记：'
      + '①笔记区只记要点与框架，不逐字复述；'
      + '②线索区把要点转写成可用于自测的问题与关键词；'
      + '③总结区用学习者自己的话写 3—5 句核心收获；'
      + '④删除口语冗余、重复与寒暄，纠正识别错误；'
      + '⑤术语、公式、人名不确定处标注"[待核实]"；'
      + '⑥严格按模板分节输出 Markdown，不添加模板外内容。'
  }
};

const PURPOSE_LABEL = { meeting: '会议纪要', research: '调研报告', course: '课程笔记' };
const API_BASE_DEFAULT = 'https://www.workbuddy.cn';

/* ============ 全局状态 ============ */
let S = {
  page: 'pg-perm', purpose: 'meeting', templateId: null,
  settings: { mode: 'token', token: '', clientId: '', proxy: '', api: API_BASE_DEFAULT,
              confirm: '1', export: 'md', tmplUrl: '' },
  opts: { filler: true, correct: true, raw: false },
  recorder: null, stream: null, chunks: [], blob: null, recStart: 0, timer: null,
  current: null, busy: false, db: null
};

/* ============ DOM / 工具 ============ */
const $ = id => document.getElementById(id);
function toast(msg, ms = 2400) {
  const t = $('toast'); t.textContent = msg; t.classList.add('show');
  clearTimeout(t._t); t._t = setTimeout(() => t.classList.remove('show'), ms);
}
function go(page) {
  document.querySelectorAll('.page').forEach(p => p.classList.toggle('active', p.id === page));
  S.page = page;
  const navMap = { 'pg-purpose': 'pg-purpose', 'pg-record': 'pg-purpose', 'pg-process': 'pg-purpose',
                   'pg-result': 'pg-purpose', 'pg-list': 'pg-list', 'pg-templates': 'pg-templates',
                   'pg-settings': 'pg-settings' };
  document.querySelectorAll('#nav button').forEach(b => b.classList.toggle('on', b.dataset.go === navMap[page]));
  window.scrollTo(0, 0);
  if (page === 'pg-list') renderList();
  if (page === 'pg-templates') renderTemplates();
  if (page === 'pg-purpose') refreshPurposeTemplate();
}
document.querySelectorAll('[data-go]').forEach(b => b.addEventListener('click', () => go(b.dataset.go)));

/* ============ IndexedDB ============ */
function openDB() {
  return new Promise((res, rej) => {
    const rq = indexedDB.open('yanjian_db', 1);
    rq.onupgradeneeded = e => {
      const db = e.target.result;
      if (!db.objectStoreNames.contains('records')) db.createObjectStore('records', { keyPath: 'id' });
      if (!db.objectStoreNames.contains('kv')) db.createObjectStore('kv', { keyPath: 'k' });
    };
    rq.onsuccess = e => res(e.target.result);
    rq.onerror = () => rej(rq.error);
  });
}
function idbPut(store, obj) {
  return new Promise((res, rej) => {
    const tx = S.db.transaction(store, 'readwrite'); tx.objectStore(store).put(obj);
    tx.oncomplete = res; tx.onerror = () => rej(tx.error);
  });
}
function idbAll(store) {
  return new Promise((res, rej) => {
    const rq = S.db.transaction(store, 'readonly').objectStore(store).getAll();
    rq.onsuccess = () => res(rq.result); rq.onerror = () => rej(rq.error);
  });
}
function idbGet(store, key) {
  return new Promise((res, rej) => {
    const rq = S.db.transaction(store, 'readonly').objectStore(store).get(key);
    rq.onsuccess = () => res(rq.result); rq.onerror = () => rej(rq.error);
  });
}
function idbDel(store, key) {
  return new Promise((res, rej) => {
    const tx = S.db.transaction(store, 'readwrite'); tx.objectStore(store).delete(key);
    tx.oncomplete = res; tx.onerror = () => rej(tx.error);
  });
}

/* ============ 设置持久化（localStorage） ============ */
function saveSettings() { localStorage.setItem('yj_settings', JSON.stringify(S.settings)); }
function loadSettings() {
  try { const x = JSON.parse(localStorage.getItem('yj_settings') || '{}'); Object.assign(S.settings, x); } catch (e) {}
  $('set-mode').value = S.settings.mode; $('set-token').value = S.settings.token;
  $('set-clientid').value = S.settings.clientId; $('set-proxy').value = S.settings.proxy;
  $('set-api').value = S.settings.api || API_BASE_DEFAULT;
  $('set-confirm').value = S.settings.confirm || '1';
  $('set-export').value = S.settings.export || 'md';
  $('set-tmpl-url').value = S.settings.tmplUrl || '';
  toggleOAuth();
}
function toggleOAuth() {
  const oauth = S.settings.mode === 'oauth';
  $('oauth-box').style.display = oauth ? 'block' : 'none';
  $('field-token').style.display = oauth ? 'none' : 'block';
}
['set-mode','set-token','set-clientid','set-proxy','set-api','set-confirm','set-export','set-tmpl-url'].forEach(id => {
  $(id).addEventListener('change', () => {
    S.settings.mode = $('set-mode').value; S.settings.token = $('set-token').value.trim();
    S.settings.clientId = $('set-clientid').value.trim(); S.settings.proxy = $('set-proxy').value.trim();
    S.settings.api = $('set-api').value.trim() || API_BASE_DEFAULT;
    S.settings.confirm = $('set-confirm').value; S.settings.export = $('set-export').value;
    S.settings.tmplUrl = $('set-tmpl-url').value.trim();
    saveSettings(); toggleOAuth();
  });
});

/* ============ 权限引导 ============ */
function paintPerm() {
  $('sw-mic').classList.toggle('on', !!localStorage.getItem('yj_perm_mic'));
  $('sw-store').classList.toggle('on', !!localStorage.getItem('yj_perm_store'));
  $('sw-agent').classList.toggle('on', !!(S.settings.token || S.settings.proxy));
}
$('btn-perm-all').onclick = async () => {
  try {
    const st = await navigator.mediaDevices.getUserMedia({ audio: true });
    st.getTracks().forEach(t => t.stop());
    localStorage.setItem('yj_perm_mic', '1');
    toast('麦克风权限已获得');
  } catch (e) { toast('未获得麦克风权限，可在浏览器设置中开启'); }
  localStorage.setItem('yj_perm_store', '1'); paintPerm();
};
$('btn-perm-next').onclick = () => { localStorage.setItem('yj_perm_store', '1'); go('pg-purpose'); };
$('sw-filler').onclick = e => { S.opts.filler = !S.opts.filler; e.currentTarget.classList.toggle('on', S.opts.filler); };
$('sw-correct').onclick = e => { S.opts.correct = !S.opts.correct; e.currentTarget.classList.toggle('on', S.opts.correct); };
$('sw-raw').onclick = e => { S.opts.raw = !S.opts.raw; e.currentTarget.classList.toggle('on', S.opts.raw); };

/* ============ 用途与模板 ============ */
document.querySelectorAll('#purpose-grid .purpose').forEach(el => {
  el.onclick = () => {
    document.querySelectorAll('#purpose-grid .purpose').forEach(x => x.classList.remove('on'));
    el.classList.add('on'); S.purpose = el.dataset.purpose; S.templateId = null;
    refreshPurposeTemplate();
  };
});
async function currentTemplate() {
  const customs = (await idbAll('kv')).find(x => x.k === 'custom_templates');
  const custom = customs ? customs.v : [];
  const pref = (await idbGet('kv', 'preferred_templates') || {}).v || {};
  if (pref[S.purpose]) {
    const t = custom.find(x => x.id === pref[S.purpose]);
    if (t) return t;
  }
  return BUILTIN_TEMPLATES[S.purpose];
}
async function refreshPurposeTemplate() {
  const t = await currentTemplate();
  $('purpose-tmpl-info').innerHTML = `<b>${t.name}</b> · ${t.purpose ? PURPOSE_LABEL[t.purpose] : ''}${t.builtin ? ' · 内置' : ' · 我的模板'}<br><span class="tiny">${t.desc || ''}</span>`;
}
$('btn-tmpl-change').onclick = () => go('pg-templates');
$('btn-rec-back').onclick = () => go('pg-purpose');
$('btn-go-record').onclick = () => {
  $('rec-purpose-label').textContent = `${PURPOSE_LABEL[S.purpose]} · ${S.opts.filler ? '去口语' : '保留口语'} · ${S.opts.correct ? '纠错' : '不纠错'}`;
  go('pg-record');
};

/* ============ 录音 ============ */
function fmtTime(s) { const m = Math.floor(s / 60), ss = String(s % 60).padStart(2, '0'); return `${String(m).padStart(2,'0')}:${ss}`; }
function buildWave() {
  const w = $('wave'); w.innerHTML = '';
  for (let i = 0; i < 30; i++) w.appendChild(document.createElement('i'));
}
buildWave();
function tickWave() {
  if (!S.recorder || S.recorder.state !== 'recording') return;
  document.querySelectorAll('#wave i').forEach((el, i) => {
    el.style.height = (4 + Math.random() * 36).toFixed(0) + 'px';
  });
}
$('btn-rec').onclick = async () => {
  if (S.recorder && S.recorder.state === 'recording') { S.recorder.stop(); return; }
  try {
    S.stream = await navigator.mediaDevices.getUserMedia({ audio: true });
  } catch (e) { toast('无法访问麦克风，请检查权限'); return; }
  const mime = ['audio/mp4','audio/mpeg','audio/webm;codecs=opus','audio/webm'].find(m => MediaRecorder.isTypeSupported(m)) || '';
  S.chunks = [];
  S.recorder = new MediaRecorder(S.stream, mime ? { mimeType: mime } : undefined);
  S.recorder.ondataavailable = e => { if (e.data.size) S.chunks.push(e.data); };
  S.recorder.onstop = () => {
    clearInterval(S.timer); clearInterval(S.waveTimer);
    S.stream.getTracks().forEach(t => t.stop());
    document.querySelectorAll('#wave i').forEach(el => { el.style.height = '4px'; $('wave').classList.add('idle'); });
    S.blob = new Blob(S.chunks, { type: S.chunks[0]?.type || 'audio/webm' });
    const url = URL.createObjectURL(S.blob);
    $('rec-audio').src = url; $('rec-preview-card').style.display = 'block';
    $('btn-rec').textContent = '开始录音'; $('btn-rec').classList.remove('recording');
    $('rec-hint').textContent = `录制完成 · ${(S.blob.size/1024/1024).toFixed(2)} MB`;
  };
  S.recorder.start(200);
  S.recStart = Date.now();
  $('btn-rec').textContent = '停止录音'; $('btn-rec').classList.add('recording');
  $('wave').classList.remove('idle');
  $('rec-preview-card').style.display = 'none';
  S.timer = setInterval(() => { $('rec-timer').textContent = fmtTime((Date.now() - S.recStart) / 1000); }, 300);
  S.waveTimer = setInterval(tickWave, 130);
};
$('btn-rerecord').onclick = () => { S.blob = null; $('rec-preview-card').style.display = 'none'; $('rec-timer').textContent = '00:00'; toast('可重新录制'); };
$('btn-submit').onclick = () => { if (!S.blob) return toast('请先录音'); submitAudio(S.blob); };

/* ============ WorkBuddy Open API 直连 ============ */
function apiBase() { return (S.settings.api || API_BASE_DEFAULT).replace(/\/$/, ''); }
async function getToken() {
  if (S.settings.mode === 'token') {
    if (!S.settings.token) throw new Error('请先在"设置"中填写 access_token');
    return S.settings.token;
  }
  if (!S.settings.clientId || !S.settings.proxy) throw new Error('OAuth 模式需填写 client_id 与 token 交换服务地址');
  // 授权码模式：本 App 只负责拉起授权页与接收 code；换取 token 由用户服务端完成
  const code = new URLSearchParams(location.search).get('code');
  if (!code) {
    const state = Math.random().toString(36).slice(2);
    sessionStorage.setItem('wb_state', state);
    const scope = 'user.task.invokable user.task.readable';
    const url = `${apiBase()}/openapi/v2/authorize?response_type=code&client_id=${encodeURIComponent(S.settings.clientId)}`
      + `&redirect_uri=${encodeURIComponent(location.href.split('?')[0])}&scope=${encodeURIComponent(scope)}&state=${state}`;
    location.href = url; return null;
  }
  const r = await fetch(S.settings.proxy, { method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ code, redirect_uri: location.href.split('?')[0] }) });
  const j = await r.json();
  if (!j.access_token) throw new Error('token 交换服务未返回 access_token');
  S.settings.token = j.access_token; saveSettings(); return j.access_token;
}
async function wbFetch(path, token, opts = {}) {
  const r = await fetch(apiBase() + path, { ...opts, headers: {
    'Authorization': 'Bearer ' + token, 'Accept': 'application/json',
    ...(opts.body ? { 'Content-Type': 'application/json' } : {}), ...(opts.headers || {}) } });
  const txt = await r.text();
  let j; try { j = JSON.parse(txt); } catch (e) { j = { raw: txt }; }
  if (!r.ok) throw new Error(`HTTP ${r.status} ${j.msg || j.message || txt.slice(0,120)}`);
  return j;
}
function b64(blob) {
  return new Promise((res, rej) => {
    const fr = new FileReader(); fr.onload = () => res(String(fr.result).split(',')[1]);
    fr.onerror = () => rej(fr.error); fr.readAsDataURL(blob);
  });
}
/* ACP：SSE 接收 + JSON-RPC POST 发送（浏览器用 fetch 流解析 SSE） */
async function acpSend(link, token, connId, method, params, id) {
  const r = await fetch(link, { method: 'POST', headers: {
    'Authorization': 'Bearer ' + token, 'Content-Type': 'application/json', 'Acp-Connection-Id': connId },
    body: JSON.stringify({ jsonrpc: '2.0', id, method, params }) });
  if (!r.ok) throw new Error('ACP POST 失败 HTTP ' + r.status);
}
function acpStream(link, token, onEvent) {
  return new Promise((resolve, reject) => {
    const ctrl = new AbortController();
    fetch(link, { headers: { 'Authorization': 'Bearer ' + token, 'Accept': 'text/event-stream' }, signal: ctrl.signal })
      .then(async r => {
        if (!r.ok) throw new Error('ACP SSE HTTP ' + r.status);
        const connId = r.headers.get('Acp-Connection-Id');
        if (!connId) throw new Error('未返回 Acp-Connection-Id');
        resolve({ connId, abort: () => ctrl.abort() });
        const reader = r.body.getReader(), dec = new TextDecoder(); let buf = '';
        while (true) {
          const { done, value } = await reader.read(); if (done) break;
          buf += dec.decode(value, { stream: true });
          let idx;
          while ((idx = buf.indexOf('\n\n')) >= 0) {
            const block = buf.slice(0, idx); buf = buf.slice(idx + 2);
            const line = block.split('\n').find(l => l.startsWith('data:'));
            if (line) { try { onEvent(JSON.parse(line.slice(5).trim())); } catch (e) {} }
          }
        }
      }).catch(reject);
  });
}

/* ============ 处理流程 ============ */
let procCancelled = false, procAbort = null;
function setStep(i, state) {
  const el = document.querySelector(`.step[data-step="${i}"]`);
  if (!el) return;
  el.classList.remove('done','active','fail');
  if (state) el.classList.add(state);
  const bar = [8, 25, 55, 88][i] || 8;
  $('proc-bar').style.width = (state === 'done' ? [25,55,88,100][i] : bar) + '%';
}
function plog(msg) { $('proc-log-card').style.display = 'block'; $('proc-log').textContent += (msg + '\n'); }
$('btn-proc-cancel').onclick = () => { procCancelled = true; if (procAbort) procAbort.abort(); go('pg-record'); toast('已取消'); };

async function submitAudio(blob) {
  if (S.busy) return; S.busy = true; procCancelled = false;
  $('proc-log').textContent = ''; $('proc-log-card').style.display = 'none';
  [0,1,2,3].forEach(i => setStep(i, '')); go('pg-process');
  const tmpl = await currentTemplate();
  const durSec = Math.round((Date.now() - S.recStart) / 1000);
  const b = await b64(blob);
  const mime = blob.type || 'audio/webm';
  const instruction = buildInstruction(tmpl, durSec);
  try {
    /* step 0: token */
    const token = await getToken();
    if (!token) return; // OAuth 跳转中
    if (procCancelled) return;
    setStep(0, 'done'); plog('✓ 智能体凭证就绪');

    /* step 1: 创建云端任务 */
    const name = `${PURPOSE_LABEL[S.purpose]} · ${new Date().toLocaleString('zh-CN',{hour12:false})}`;
    const task = await wbFetch('/openapi/v2/tasks', token, { method: 'POST',
      body: JSON.stringify({ prompt: instruction, name }) });
    const taskId = task.task_id || (task.data && task.data.task_id);
    const link = task.link || (task.data && task.data.link);
    const acpToken = task.token || (task.data && task.data.token) || token;
    if (!taskId || !link) throw new Error('创建任务未返回 task_id / link：' + JSON.stringify(task).slice(0,200));
    setStep(1, 'done'); plog(`✓ 云端任务已创建：${taskId}`);

    /* step 2: ACP 通道上传音频 + 指令 */
    setStep(2, 'active'); plog('正在建立 ACP 通道…');
    let resultText = '', rawText = '';
    let gotResult = false;
    const stream = await acpStream(link, acpToken, ev => {
      // 解析流式文本增量（不同版本字段略有差异，兼容处理）
      const t = ev?.params?.update?.content?.text || ev?.params?.content?.text
             || ev?.result?.content?.text || (typeof ev?.text === 'string' ? ev.text : '');
      if (t) { resultText += t; $('proc-log').textContent = resultText.slice(-1500); }
    });
    procAbort = stream;
    if (procCancelled) { stream.abort(); return; }
    await acpSend(link, acpToken, stream.connId, 'initialize', {
      protocolVersion: 1, clientCapabilities: { fs: { readTextFile: false, writeTextFile: false } } }, 1);
    await acpSend(link, acpToken, stream.connId, 'session/load',
      { sessionId: taskId, cwd: '/workspace', mcpServers: [] }, 2);
    const blocks = [];
    if (S.opts.raw || true) blocks.push({ type: 'audio', mimeType: mime, data: b });
    blocks.push({ type: 'text', text: instruction });
    await acpSend(link, acpToken, stream.connId, 'session/prompt',
      { sessionId: taskId, prompt: blocks }, 3);
    plog('✓ 音频与处理指令已提交，等待生成…');

    /* step 3: 轮询任务状态与产物（最多 12 分钟） */
    setStep(2, 'done'); setStep(3, 'active');
    const deadline = Date.now() + 12 * 60 * 1000;
    let finalText = '';
    while (Date.now() < deadline) {
      if (procCancelled) { stream.abort(); return; }
      await new Promise(r => setTimeout(r, 5000));
      let st; try { st = await wbFetch('/openapi/v2/tasks/' + taskId, token); } catch (e) { continue; }
      const status = st.status || (st.data && st.data.status);
      if (['completed','failed','archived'].includes(status)) {
        plog('任务状态：' + status);
        break;
      }
      if (resultText.length > finalText.length) finalText = resultText;
    }
    // 拉取产物（overview / media）
    try {
      const sandbox = String(link).replace(/\/acp\/?$/, '');
      const arts = await fetch(sandbox + '/api/session/artifacts', {
        headers: { 'Authorization': 'Bearer ' + acpToken } }).then(r => r.json());
      const arr = (((arts.data || {}).artifacts) || []);
      const ov = arr.find(x => x.artifact && x.artifact.type === 'overview');
      if (ov && ov.artifact.text) finalText = ov.artifact.text;
      const media = arr.filter(x => x.artifact && x.artifact.type === 'media');
      if (media.length) plog('媒体产物：' + media.map(x => x.artifact.name || x.artifact.uri).join(', '));
    } catch (e) { plog('产物拉取跳过：' + e.message); }
    if (!finalText && resultText) finalText = resultText;
    if (!finalText) throw new Error('未获取到文档内容，请到 WorkBuddy 网页端查看任务 ' + taskId);

    /* 保存记录 */
    const rec = {
      id: 'r_' + Date.now(), purpose: S.purpose, template: tmpl.name,
      createdAt: new Date().toISOString(), duration: durSec,
      audio: blob, audioType: mime, text: finalText, raw: S.opts.raw ? '（转写原文见任务产物）' : '',
      taskId
    };
    await idbPut('records', rec);
    S.current = rec;
    setStep(3, 'done'); stream.abort();
    showResult(rec);
  } catch (e) {
    setStep(3, 'fail'); plog('✗ ' + e.message);
    toast('处理失败：' + e.message, 5000);
  } finally { S.busy = false; }
}
function buildInstruction(tmpl, durSec) {
  const secs = tmpl.sections.map((s, i) => `${i+1}. ${s}`).join('\n');
  return `【任务】把一段约 ${Math.max(1,Math.round(durSec/60))} 分钟的录音整理为正式文档。\n`
    + `【文档类型】${PURPOSE_LABEL[S.purpose]}\n`
    + `【处理要求】\n${tmpl.instruction}\n`
    + (S.opts.filler ? '- 必须去除全部口语冗余词与重复语句。\n' : '- 保留口语原貌，仅作分段。\n')
    + (S.opts.correct ? '- 纠正明显语音识别错误；不确定处用 [待核实] 标注，不得编造。\n' : '')
    + `【输出模板结构】\n${secs}\n`
    + `【输出格式】仅输出正式文档正文（Markdown），不要输出解释、过程或模板说明。`;
}
function showResult(rec) {
  $('res-title').textContent = PURPOSE_LABEL[rec.purpose] + ' · 整理结果';
  $('res-purpose').textContent = rec.template || '';
  $('res-time').textContent = new Date(rec.createdAt).toLocaleString('zh-CN');
  $('res-body').textContent = rec.text || '';
  $('res-raw-card').style.display = rec.raw ? 'block' : 'none';
  $('res-raw').textContent = rec.raw || '';
  go('pg-result'); toast('整理完成');
}

/* ============ 结果导出 ============ */
function download(name, text, type) {
  const blob = new Blob([text], { type: type || 'text/plain;charset=utf-8' });
  const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name; a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 5000);
}
function safeName(s) { return String(s).replace(/[\\/:*?"<>|]/g, '_').slice(0, 60); }
$('btn-res-copy').onclick = async () => {
  try { await navigator.clipboard.writeText($('res-body').innerText); toast('已复制全文'); }
  catch (e) { toast('复制失败，请长按选择文本'); }
};
$('btn-res-md').onclick = () => {
  if (!S.current) return;
  download(safeName(PURPOSE_LABEL[S.current.purpose] + '_' + S.current.createdAt.slice(0,10)) + '.md', $('res-body').innerText, 'text/markdown;charset=utf-8');
  toast('已导出 Markdown');
};
$('btn-res-txt').onclick = () => {
  if (!S.current) return;
  download(safeName(PURPOSE_LABEL[S.current.purpose] + '_' + S.current.createdAt.slice(0,10)) + '.txt', $('res-body').innerText);
  toast('已导出 TXT');
};

/* ============ 记录列表 ============ */
async function renderList() {
  const recs = (await idbAll('records')).sort((a,b) => b.createdAt.localeCompare(a.createdAt));
  const box = $('rec-list'); box.innerHTML = '';
  if (!recs.length) { box.innerHTML = '<div class="card muted small">暂无记录。先录一段试试。</div>'; return; }
  recs.forEach(r => {
    const d = document.createElement('div'); d.className = 'list-item';
    d.innerHTML = `<div class="row between"><div class="t">${PURPOSE_LABEL[r.purpose] || '记录'}</div><span class="tag">${new Date(r.createdAt).toLocaleString('zh-CN',{hour12:false})}</span></div>`
      + `<div class="small muted" style="margin:4px 0 8px">${r.template || ''} · 时长 ${fmtTime(r.duration||0)} · ${(r.text||'').length} 字 · ${r.taskId ? '已处理' : '未处理'}</div>`
      + `<div class="row wrap"><button class="btn sm ghost act-view">查看结果</button><button class="btn sm line act-play">播放录音</button><button class="btn sm danger act-del">删除</button></div>`;
    d.querySelector('.act-view').onclick = () => { S.current = r; showResult(r); };
    d.querySelector('.act-play').onclick = () => { const u = URL.createObjectURL(r.audio); const a = new Audio(u); a.play(); };
    d.querySelector('.act-del').onclick = async () => { await idbDel('records', r.id); renderList(); toast('已删除'); };
    box.appendChild(d);
  });
}
$('btn-refresh').onclick = renderList;

/* ============ 模板管理 ============ */
async function allTemplates() {
  const kv = (await idbAll('kv')).find(x => x.k === 'custom_templates');
  return kv ? kv.v : [];
}
async function saveCustomTemplates(ts) { await idbPut('kv', { k: 'custom_templates', v: ts }); }
async function renderTemplates() {
  const tab = document.querySelector('.tabs button.on')?.dataset.ttab || 'builtin';
  const box = $('tmpl-list'); box.innerHTML = '';
  const pref = (await idbGet('kv', 'preferred_templates') || {}).v || {};
  let list = [];
  if (tab === 'builtin') list = Object.values(BUILTIN_TEMPLATES);
  else list = await allTemplates();
  if (!list.length) { box.innerHTML = '<div class="card muted small">还没有自己的模板，点下方按钮上传或新建。</div>'; return; }
  list.forEach(t => {
    const isPref = pref[t.purpose] === t.id;
    const d = document.createElement('div'); d.className = 'list-item';
    d.innerHTML = `<div class="row between"><div class="t">${t.name}</div>${isPref ? '<span class="tag ok">优先</span>' : ''}</div>`
      + `<div class="small muted" style="margin:3px 0 8px">${PURPOSE_LABEL[t.purpose] || ''} · ${t.desc || ''}</div>`
      + `<div class="row wrap">`
      + (tab === 'custom' ? `<button class="btn sm ghost act-pref">设为优先</button><button class="btn sm line act-edit">编辑</button><button class="btn sm danger act-del">删除</button>` : '')
      + `<button class="btn sm line act-detail">查看结构</button></div>`;
    d.querySelector('.act-detail').onclick = () => sheetTemplateDetail(t);
    if (tab === 'custom') {
      d.querySelector('.act-pref').onclick = async () => {
        pref[t.purpose] = t.id; await idbPut('kv', { k: 'preferred_templates', v: pref });
        renderTemplates(); toast(`已将「${t.name}」设为${PURPOSE_LABEL[t.purpose]}优先模板`);
      };
      d.querySelector('.act-edit').onclick = () => sheetTemplateForm(t);
      d.querySelector('.act-del').onclick = async () => {
        const ts = (await allTemplates()).filter(x => x.id !== t.id); await saveCustomTemplates(ts);
        if (pref[t.purpose] === t.id) { delete pref[t.purpose]; await idbPut('kv', {k:'preferred_templates',v:pref}); }
        renderTemplates(); toast('模板已删除');
      };
    }
    box.appendChild(d);
  });
}
document.querySelectorAll('.tabs button').forEach(b => b.onclick = () => {
  document.querySelectorAll('.tabs button').forEach(x => x.classList.remove('on'));
  b.classList.add('on'); renderTemplates();
});
function openSheet(html) { $('sheet').innerHTML = html; $('mask').classList.add('show'); }
function closeSheet() { $('mask').classList.remove('show'); }
$('mask').onclick = e => { if (e.target === $('mask')) closeSheet(); };
function sheetTemplateDetail(t) {
  openSheet(`<div class="row between"><h2 style="margin:0">${t.name}</h2><button class="btn sm line" onclick="closeSheet()">关闭</button></div>`
    + `<div class="spacer"></div><div class="small muted">用途：${PURPOSE_LABEL[t.purpose] || ''} ${t.builtin ? '· 内置模板（随版本更新）' : '· 我的模板'}</div>`
    + `<div class="spacer"></div><h3>结构</h3><div class="result-body" style="max-height:40vh">${(t.sections||[]).map((s,i)=>`${i+1}. ${s}`).join('\n')}</div>`
    + `<div class="spacer"></div><h3>处理指令</h3><div class="small muted">${t.instruction || '（无）'}</div>`);
}
$('btn-add-tmpl').onclick = () => sheetTemplateForm(null);
function sheetTemplateForm(t) {
  const isEdit = !!t;
  openSheet(`<div class="row between"><h2 style="margin:0">${isEdit ? '编辑模板' : '新建／上传模板'}</h2><button class="btn sm line" onclick="closeSheet()">关闭</button></div>`
    + `<div class="spacer"></div>`
    + `<div class="field"><label>模板名称</label><input type="text" id="tf-name" value="${isEdit ? escapeHtml(t.name) : ''}" placeholder="如： my company 会议纪要"></div>`
    + `<div class="field"><label>适用用途</label><select id="tf-purpose">`
    + Object.entries(PURPOSE_LABEL).map(([k,v]) => `<option value="${k}" ${isEdit && t.purpose===k?'selected':''}>${v}</option>`).join('')
    + `</select></div>`
    + `<div class="field"><label>结构（每行一节，可用 [占位符]）</label><textarea id="tf-sections" style="min-height:150px" placeholder="标题：[单位]会议纪要\n一、会议基本信息：…">${isEdit ? escapeHtml((t.sections||[]).join('\n')) : ''}</textarea></div>`
    + `<div class="field"><label>处理指令（告诉智能体如何整理）</label><textarea id="tf-instruction" style="min-height:110px" placeholder="删除口语冗余，纠正识别错误，按模板分节…">${isEdit ? escapeHtml(t.instruction||'') : ''}</textarea></div>`
    + `<div class="field"><label>或从 TXT／MD 文件导入结构</label><input type="file" id="tf-file" accept=".txt,.md,text/plain"></div>`
    + `<button class="btn block" id="tf-save">${isEdit ? '保存修改' : '添加模板'}</button>`);
  $('tf-file').onchange = async e => {
    const f = e.target.files[0]; if (!f) return;
    const txt = await f.text();
    $('tf-sections').value = txt.split('\n').filter(l => l.trim()).slice(0, 60).join('\n');
    if (!$('tf-name').value) $('tf-name').value = f.name.replace(/\.[^.]+$/, '');
    toast('已导入，请检查结构');
  };
  $('tf-save').onclick = async () => {
    const name = $('tf-name').value.trim(), purpose = $('tf-purpose').value;
    const sections = $('tf-sections').value.split('\n').map(x=>x.trim()).filter(Boolean);
    const instruction = $('tf-instruction').value.trim();
    if (!name || !sections.length) return toast('请填写名称与结构');
    const ts = await allTemplates();
    const obj = { id: isEdit ? t.id : 'c_' + Date.now(), name, purpose, sections,
                  instruction: instruction || '按模板结构整理，删除口语冗余，纠正识别错误。',
                  desc: sections.length + ' 节 · 用户模板', builtin: false };
    if (isEdit) { const i = ts.findIndex(x=>x.id===t.id); ts[i] = obj; } else ts.push(obj);
    await saveCustomTemplates(ts); closeSheet(); renderTemplates(); toast('模板已保存');
  };
}
function escapeHtml(s) { return String(s).replace(/[&<>"]/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c])); }

/* ============ 在线模板更新 ============ */
$('btn-update-tmpl').onclick = async () => {
  const url = $('set-tmpl-url').value.trim(); if (!url) return toast('请先填写模板清单 URL');
  try {
    const j = await fetch(url).then(r => r.json());
    const items = j.templates || j;
    let n = 0;
    for (const k of Object.keys(BUILTIN_TEMPLATES)) {
      if (items[k] && items[k].version > BUILTIN_TEMPLATES[k].version) {
        Object.assign(BUILTIN_TEMPLATES[k], items[k]); n++;
      }
    }
    localStorage.setItem('yj_builtin_tmpl', JSON.stringify(BUILTIN_TEMPLATES));
    toast(n ? `已更新 ${n} 个内置模板` : '已是最新版本');
  } catch (e) { toast('更新失败：' + e.message); }
};

/* ============ 测试连接 / 清除数据 ============ */
$('btn-test-conn').onclick = async () => {
  $('conn-result').textContent = '测试中…';
  try {
    const token = await getToken(); if (!token) return;
    const j = await wbFetch('/openapi/v2/user/profile', token);
    const nick = j.nickname || (j.data && j.data.nickname) || '（未返回昵称）';
    $('conn-result').textContent = `✓ 连接成功，用户：${nick}`;
    await idbPut('kv', { k:'perm_agent', v:1 }); paintPerm();
  } catch (e) { $('conn-result').textContent = '✗ ' + e.message; }
};
$('btn-clear').onclick = async () => {
  openSheet(`<h2>确认清除全部本机数据？</h2><div class="spacer"></div><div class="notice red">将删除所有录音、整理结果、模板与设置，且不可恢复。</div><div class="spacer"></div>`
    + `<div class="row"><button class="btn grow line" onclick="closeSheet()">取消</button><button class="btn grow danger" id="cfm-clear">确认清除</button></div>`);
  $('cfm-clear').onclick = async () => {
    S.db.close(); await new Promise(r => { const q = indexedDB.deleteDatabase('yanjian_db'); q.onsuccess = r; q.onerror = r; });
    localStorage.clear(); sessionStorage.clear(); location.reload();
  };
};

/* ============ 启动 ============ */
(async function init() {
  S.db = await openDB();
  loadSettings(); paintPerm();
  // 载入在线更新的内置模板
  try { const x = JSON.parse(localStorage.getItem('yj_builtin_tmpl') || 'null'); if (x) Object.assign(BUILTIN_TEMPLATES, x); } catch(e){}
  refreshPurposeTemplate();
  if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(()=>{});
})();
