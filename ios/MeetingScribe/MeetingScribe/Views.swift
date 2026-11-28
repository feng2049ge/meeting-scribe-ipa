import SwiftUI
import UIKit
import AVFoundation
import UniformTypeIdentifiers

// MARK: - 根视图（Tab）
struct RootView: View {
    @EnvironmentObject var store: AppStore
    var body: some View {
        TabView {
            RecordView().tabItem { Label("录音", systemImage: "mic.circle") }
            RecordsView().tabItem { Label("记录", systemImage: "folder") }
            TemplatesView().tabItem { Label("模板", systemImage: "doc.on.doc") }
            SettingsView().tabItem { Label("设置", systemImage: "gear") }
        }
        .accentColor(.blue)
    }
}

// MARK: - 录音页
struct RecordView: View {
    @EnvironmentObject var store: AppStore
    @StateObject private var rec = AudioRecorder()
    @State private var purpose: Purpose = .meeting
    @State private var processing = false
    @State private var stage: Int = 0
    @State private var log = ""
    @State private var resultText = ""
    @State private var showResult = false
    @State private var showPermissionInfo = false

    private var activeTmpl: DocTemplate { store.activeTemplate(for: purpose) }

    var body: some View {
        NavigationView {
            ScrollView {
                VStack(spacing: 18) {
                    // 用途
                    VStack(alignment: .leading, spacing: 8) {
                        Text("整理为").font(.headline)
                        HStack(spacing: 10) {
                            ForEach(Purpose.allCases) { p in
                                Button {
                                    purpose = p
                                } label: {
                                    VStack(spacing: 6) {
                                        Image(systemName: p.icon).font(.title2)
                                        Text(p.rawValue).font(.caption)
                                    }
                                    .frame(maxWidth: .infinity).padding(.vertical, 12)
                                    .background(p == purpose ? Color.blue.opacity(0.14) : Color(.systemGray6))
                                    .cornerRadius(12)
                                    .overlay(RoundedRectangle(cornerRadius: 12)
                                        .stroke(p == purpose ? Color.blue : Color.clear, lineWidth: 1.5))
                                }
                                .buttonStyle(.plain)
                            }
                        }
                        Text("模板：\(activeTmpl.name)").font(.caption).foregroundColor(.secondary)
                    }
                    .frame(maxWidth: .infinity, alignment: .leading)
                    .padding().background(Color(.secondarySystemBackground)).cornerRadius(14)

                    // 录音控制
                    VStack(spacing: 14) {
                        Text(fmtDuration(rec.elapsed)).font(.system(size: 34, weight: .semibold, design: .monospace))
                        ZStack(alignment: .leading) {
                            Capsule().fill(Color(.systemGray5)).frame(height: 6)
                            Capsule().fill(Color.blue).frame(width: max(4, CGFloat(rec.level) * 240), height: 6)
                        }.frame(width: 240)
                        Button {
                            if rec.isRecording { rec.stop() }
                            else { Task { await rec.start() } }
                        } label: {
                            Image(systemName: rec.isRecording ? "stop.circle.fill" : "mic.circle.fill")
                                .font(.system(size: 72))
                                .foregroundColor(rec.isRecording ? .red : .blue)
                        }
                        if let e = rec.errorMessage { Text(e).font(.caption).foregroundColor(.red) }
                        if let url = rec.lastURL {
                            HStack {
                                Button("播放") { play(url) }
                                Button("重录") { rec.discard() }
                            }.buttonStyle(.bordered)
                        }
                    }
                    .frame(maxWidth: .infinity).padding(.vertical, 10)

                    // 选项
                    VStack(alignment: .leading, spacing: 6) {
                        Toggle("去除口语冗余词", isOn: $store.settings.removeFiller)
                        Toggle("纠正识别错误", isOn: $store.settings.correctErrors)
                        Toggle("保留转写原文供核查", isOn: $store.settings.keepRaw)
                    }
                    .frame(maxWidth: .infinity, alignment: .leading)
                    .padding().background(Color(.secondarySystemBackground)).cornerRadius(14)

                    if let url = rec.lastURL {
                        Button {
                            Task { await process(url: url) }
                        } label: {
                            HStack { Image(systemName: "sparkles"); Text("提交智能体整理") }
                                .frame(maxWidth: .infinity).padding().background(Color.blue).foregroundColor(.white).cornerRadius(12)
                        }
                        .disabled(processing)
                    }

                    if processing {
                        VStack(alignment: .leading, spacing: 10) {
                            Text("正在处理（步骤 \(stage + 1)/4）").font(.headline)
                            ProgressView(value: Float(stage + 1), total: 4)
                            Text(log).font(.caption2).foregroundColor(.secondary)
                                .frame(maxWidth: .infinity, alignment: .leading)
                        }
                        .frame(maxWidth: .infinity).padding().background(Color(.secondarySystemBackground)).cornerRadius(14)
                    }
                }
                .padding()
            }
            .navigationTitle("言简纪要")
            .toolbar {
                ToolbarItem(placement: .navigationBarTrailing) {
                    Button { showPermissionInfo = true } label: { Image(systemName: "info.circle") }
                }
            }
            .sheet(isPresented: $showPermissionInfo) { PermissionInfoView() }
            .sheet(isPresented: $showResult) {
                ResultView(text: $resultText, purpose: purpose, templateName: activeTmpl.name)
            }
        }
        .navigationViewStyle(.stack)
    }

    private func play(_ url: URL) {
        // 通过系统分享面板播放（无需额外依赖）
        let ac = UIActivityViewController(activityItems: [url], applicationActivities: nil)
        UIApplication.shared.windows.first?.rootViewController?.present(ac, animated: true)
    }

    private func instruction(_ t: DocTemplate) -> String {
        let secs = t.sections.enumerated().map { "\($0.offset + 1). \($0.element)" }.joined(separator: "\n")
        return """
        【任务】把一段录音整理为正式文档。
        【文档类型】\(purpose.rawValue)
        【处理要求】\(t.instruction)
        \(store.settings.removeFiller ? "- 必须去除全部口语冗余词与重复语句。" : "- 保留口语原貌，仅作分段。")
        \(store.settings.correctErrors ? "- 纠正明显识别错误；不确定处用[待核实]标注，不得编造。" : "")
        【输出模板结构】
        \(secs)
        【输出格式】仅输出正式文档正文（Markdown），不要输出解释或过程。
        """
    }

    private func process(url: URL) async {
        processing = true; stage = 0; log = "校验智能体连接…"
        defer { processing = false }
        let api = WorkBuddyAPI(settings: store.settings)
        do {
            _ = try await api.testConnection()
            stage = 1; log += "\n✓ 连接成功\n创建云端任务…"
            let prompt = instruction(activeTmpl)
            let task = try await api.createTask(prompt: prompt, name: "\(purpose.rawValue) · \(Date())")
            guard let id = task.task_id else { throw WorkBuddyAPI.APIError.noTaskInfo }
            stage = 2; log += "\n✓ 任务 \(id)\n上传音频与处理指令…"
            let data = try Data(contentsOf: url)
            var full = ""
            let stream = api.streamPrompt(task: task, audioData: data,
                                          audioMime: "audio/mp4", instruction: prompt)
            for try await chunk in stream {
                full += chunk
                log = String(full.suffix(400))
            }
            stage = 3; log += "\n拉取任务产物…"
            // 轮询状态
            let deadline = Date().addingTimeInterval(12 * 60)
            while Date() < deadline {
                let st = try? await api.taskStatus(id)
                if let s = st?.status, ["completed", "failed", "archived"].contains(s) { break }
                try? await Task.sleep(nanoseconds: 5_000_000_000)
            }
            // 从 ACP 结果或任务详情获取最终文本（简化：以流式文本为准）
            if full.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty {
                full = "未获取到文档正文，请到 WorkBuddy 任务 \(id) 查看产物。"
            }
            let fileName = url.lastPathComponent
            let r = RecordItem(id: UUID().uuidString, purpose: purpose,
                               templateName: activeTmpl.name, createdAt: Date(),
                               duration: rec.elapsed, audioFileName: fileName,
                               text: full, rawText: store.settings.keepRaw ? "（转写原文见任务产物）" : "",
                               taskId: id)
            store.addRecord(r)
            resultText = full; showResult = true
        } catch {
            log += "\n✗ \(error.localizedDescription)"
        }
    }
}

// MARK: - 权限说明
struct PermissionInfoView: View {
    @Environment(\.dismiss) var dismiss
    var body: some View {
        NavigationView {
            VStack(alignment: .leading, spacing: 14) {
                Text("应用需要三项授权").font(.title2.bold())
                Label("麦克风：现场录音。首次录音时系统弹窗，请点“允许”。", systemImage: "mic")
                Label("存储：录音与整理结果保存到 App 文档目录，离线可查。", systemImage: "folder")
                Label("智能体连通：在 设置 中填写 WorkBuddy access_token（个人调试）或配置 OAuth 服务端换取 token。client_secret 绝不可填在手机端。", systemImage: "network")
                Text("音频仅在你主动点击“提交智能体整理”后上传；其余时间只留在本机。")
                    .font(.caption).foregroundColor(.secondary)
                Spacer()
            }.padding().navigationTitle("权限说明")
            .toolbar { ToolbarItem(placement: .navigationBarTrailing) { Button("完成") { dismiss() } } }
        }
    }
}

// MARK: - 结果页
struct ResultView: View {
    @Binding var text: String
    let purpose: Purpose
    let templateName: String
    @Environment(\.dismiss) var dismiss
    var body: some View {
        NavigationView {
            VStack(spacing: 12) {
                Text("\(purpose.rawValue) · \(templateName)").font(.caption).foregroundColor(.secondary)
                TextEditor(text: $text).font(.system(size: 15)).overlay(RoundedRectangle(cornerRadius: 10).stroke(Color(.systemGray4)))
                HStack {
                    Button("复制全文") {
                        UIPasteboard.general.string = text
                    }.buttonStyle(.borderedProminent)
                    Button("导出文件") { export() }.buttonStyle(.bordered)
                }
            }.padding().navigationTitle("整理结果")
            .toolbar { ToolbarItem(placement: .navigationBarTrailing) { Button("完成") { dismiss() } } }
        }
    }
    private func export() {
        let name = "\(purpose.rawValue)_\(ISO8601DateFormatter().string(from: Date()).prefix(10)).md"
        let url = FileManager.default.temporaryDirectory.appendingPathComponent(name)
        try? text.write(to: url, atomically: true, encoding: .utf8)
        // 通过系统分享
        let ac = UIActivityViewController(activityItems: [url], applicationActivities: nil)
        UIApplication.shared.windows.first?.rootViewController?.present(ac, animated: true)
    }
}

// MARK: - 记录页
struct RecordsView: View {
    @EnvironmentObject var store: AppStore
    var body: some View {
        NavigationView {
            List {
                ForEach(store.records) { r in
                    VStack(alignment: .leading, spacing: 4) {
                        HStack {
                            Text(r.purpose.rawValue).font(.headline)
                            Spacer()
                            Text(r.createdAt, style: .date).font(.caption).foregroundColor(.secondary)
                        }
                        Text("\(r.templateName) · \(fmtDuration(r.duration)) · \(r.text.count) 字")
                            .font(.caption).foregroundColor(.secondary)
                        Text(r.text.prefix(80)).font(.caption2).lineLimit(2).foregroundColor(.secondary)
                    }
                    .swipeActions(edge: .trailing) {
                        Button(role: .destructive) { store.deleteRecord(r) } label: { Label("删除", systemImage: "trash") }
                    }
                }
            }
            .navigationTitle("记录")
            .overlay(if: store.records.isEmpty) {
                Text("暂无记录。先录一段试试。").foregroundColor(.secondary)
            }
        }
    }
}

// MARK: - 模板页
struct TemplatesView: View {
    @EnvironmentObject var store: AppStore
    @State private var showAdd = false
    @State private var editing: DocTemplate?
    var body: some View {
        NavigationView {
            List {
                Section("内置模板") {
                    ForEach(DocTemplate.builtins) { t in row(t, builtin: true) }
                }
                Section("我的模板") {
                    ForEach(store.customTemplates) { t in row(t, builtin: false) }
                }
            }
            .navigationTitle("模板库")
            .toolbar { ToolbarItem(placement: .navigationBarTrailing) { Button { showAdd = true } label: { Image(systemName: "plus") } } }
            .sheet(isPresented: $showAdd) { TemplateEditView(tmpl: nil) }
            .sheet(item: $editing) { TemplateEditView(tmpl: $0) }
        }
    }
    private func row(_ t: DocTemplate, builtin: Bool) -> some View {
        VStack(alignment: .leading, spacing: 4) {
            HStack {
                Text(t.name).font(.headline)
                Spacer()
                if store.preferred[t.purpose.rawValue] == t.id {
                    Text("优先").font(.caption2).padding(.horizontal, 6).background(Color.green.opacity(0.15)).cornerRadius(4)
                }
            }
            Text("\(t.purpose.rawValue) · \(t.desc)").font(.caption).foregroundColor(.secondary)
            if !builtin {
                HStack {
                    Button("设为优先") { store.preferred[t.purpose.rawValue] = t.id }
                    Button("编辑") { editing = t }
                    Button("删除") { store.deleteTemplate(t) }.foregroundColor(.red)
                }.font(.caption).buttonStyle(.borderless)
            }
        }.padding(.vertical, 4)
    }
}

struct TemplateEditView: View {
    @EnvironmentObject var store: AppStore
    @Environment(\.dismiss) var dismiss
    let tmpl: DocTemplate?
    @State private var name = ""
    @State private var purpose: Purpose = .meeting
    @State private var sections = ""
    @State private var instruction = ""

    var body: some View {
        NavigationView {
            Form {
                Section("基本信息") {
                    TextField("模板名称", text: $name)
                    Picker("用途", selection: $purpose) { ForEach(Purpose.allCases) { Text($0.rawValue).tag($0) } }
                }
                Section("结构（每行一节，可用 [占位符]）") {
                    TextEditor(text: $sections).frame(minHeight: 140)
                }
                Section("处理指令") {
                    TextEditor(text: $instruction).frame(minHeight: 100)
                }
                Section {
                    Button("导入 TXT/MD 文件") { showImporter = true }
                }
            }
            .navigationTitle(tmpl == nil ? "新建模板" : "编辑模板")
            .toolbar {
                ToolbarItem(placement: .navigationBarLeading) { Button("取消") { dismiss() } }
                ToolbarItem(placement: .navigationBarTrailing) { Button("保存") { save() } }
            }
            .onAppear {
                if let t = tmpl {
                    name = t.name; purpose = t.purpose
                    sections = t.sections.joined(separator: "\n"); instruction = t.instruction
                }
            }
            .fileImporter(isPresented: $showImporter, allowedContentTypes: [.plainText, .markdown]) { result in
                if case .success(let url) = result {
                    let ok = url.startAccessingSecurityScopedResource()
                    if let s = try? String(contentsOf: url) {
                        sections = s.split(separator: "\n").map(String.init).filter { !$0.isEmpty }.prefix(60).joined(separator: "\n")
                        if name.isEmpty { name = url.deletingPathExtension().lastPathComponent }
                    }
                    if ok { url.stopAccessingSecurityScopedResource() }
                }
            }
        }
    }
    @State private var showImporter = false
    private func save() {
        let secs = sections.split(separator: "\n").map(String.init).filter { !$0.isEmpty }
        guard !name.isEmpty, !secs.isEmpty else { return }
        let t = DocTemplate(id: tmpl?.id ?? "c_\(UUID().uuidString)", name: name, purpose: purpose,
                            sections: secs, instruction: instruction.isEmpty ? "按模板结构整理，删除口语冗余，纠正识别错误。" : instruction,
                            desc: "\(secs.count) 节 · 用户模板", builtin: false, version: 1)
        if tmpl == nil { store.addTemplate(t) } else { store.updateTemplate(t) }
        dismiss()
    }
}

// MARK: - 设置页
struct SettingsView: View {
    @EnvironmentObject var store: AppStore
    @State private var connResult = ""
    var body: some View {
        NavigationView {
            Form {
                Section("智能体连接 · WorkBuddy 官方接口") {
                    Picker("接入方式", selection: $store.settings.mode) {
                        Text("个人调试：access_token").tag("token")
                        Text("OAuth + 服务端换 token").tag("oauth")
                    }
                    if store.settings.mode == "token" {
                        SecureField("access_token（24 小时有效）", text: $store.settings.token)
                    } else {
                        TextField("client_id", text: $store.settings.clientId)
                        TextField("token 交换服务地址", text: $store.settings.tokenProxy)
                        Text("客户端严禁存放 client_secret，须由服务端换取 access_token 后回填到本页 token 字段。")
                            .font(.caption).foregroundColor(.secondary)
                        SecureField("access_token（服务端回填）", text: $store.settings.token)
                    }
                    TextField("API 域名", text: $store.settings.apiBase)
                    Button("测试连接") {
                        Task {
                            do {
                                let n = try await WorkBuddyAPI(settings: store.settings).testConnection()
                                connResult = "✓ \(n)"
                            } catch { connResult = "✗ \(error.localizedDescription)" }
                        }
                    }
                    Text(connResult).font(.caption).foregroundColor(connResult.hasPrefix("✓") ? .green : .secondary)
                }
                Section("处理偏好") {
                    Toggle("去除口语冗余词", isOn: $store.settings.removeFiller)
                    Toggle("纠正识别错误", isOn: $store.settings.correctErrors)
                    Toggle("保留转写原文", isOn: $store.settings.keepRaw)
                }
                Section("模板在线更新") {
                    TextField("模板清单 URL（可选）", text: $store.settings.templateURL)
                    Text("内置模板可随 URL 清单更新，不覆盖您上传的模板。").font(.caption).foregroundColor(.secondary)
                }
                Section("说明") {
                    Text("录音与文档仅存本机 App 文档目录；音频仅在点击“提交智能体整理”后上传。")
                        .font(.caption).foregroundColor(.secondary)
                }
            }
            .navigationTitle("设置")
        }
    }
}

// MARK: - View 条件修饰
extension View {
    @ViewBuilder func overlay(if condition: Bool, content: () -> some View) -> some View {
        if condition { self.overlay(content()) } else { self }
    }
}
