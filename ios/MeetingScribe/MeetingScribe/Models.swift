import Foundation
import Combine

// MARK: - 用途
enum Purpose: String, Codable, CaseIterable, Identifiable {
    case meeting = "会议纪要"
    case research = "调研报告"
    case course = "课程笔记"
    var id: String { rawValue }
    var icon: String {
        switch self { case .meeting: return "doc.text"; case .research: return "magnifyingglass"; case .course: return "book" }
    }
}

// MARK: - 模板
struct DocTemplate: Codable, Identifiable {
    let id: String
    let name: String
    let purpose: Purpose
    let sections: [String]
    let instruction: String
    let desc: String
    var builtin: Bool
    var version: Int
}

extension DocTemplate {
    static let builtins: [DocTemplate] = [
        DocTemplate(
            id: "builtin_meeting", name: "正式会议纪要（国企通用）", purpose: .meeting,
            sections: [
                "标题：[单位名称] [会议名称]纪要",
                "一、会议基本信息：会议名称、时间（起止）、地点、主持人、记录人、出席人员、列席人员、缺席人员（注明原因）",
                "二、会议议题：逐项列明讨论事项",
                "三、会议主要内容：按议题概述汇报与讨论要点，使用“会议听取了”“会议讨论了”等第三人称表述",
                "四、议定事项：逐条写明结论，每条含 事项 + 责任部门/责任人 + 完成时限；不写“原则同意”等模糊表述",
                "五、风险控制要点：会议提及的风险及应对措施",
                "六、会议总结与下一步要求",
                "落款：主持人签字、记录人签字、审核人签字、存档日期"
            ],
            instruction: "你是正式公文写作助手。请把会议录音转写内容整理为规范会议纪要：①使用第三人称与“会议认为/会议指出/会议决定/会议要求”等惯用语；②只写结论与依据，不写讨论流水账；③每条议定事项必须包含责任人/责任部门与完成时限，缺失的写[待确认]；④删除全部口语冗余；⑤纠正同音错字，专有名词与数字不确定处标注[待核实]；⑥严格按模板分节输出 Markdown。",
            desc: "会议基本信息 / 议题 / 议定事项（含责任人与时限）/ 风险提示 / 签发存档",
            builtin: true, version: 3),
        DocTemplate(
            id: "builtin_research", name: "交流调研报告（机关／国企）", purpose: .research,
            sections: [
                "标题：关于[调研主题]的调研报告（或 主题＋现状、问题及对策）",
                "前言（导语）：调研背景与目的、时间、地点、对象与范围、调研方式、人员组成",
                "一、基本情况：调研对象现状，客观陈述事实与数据",
                "二、主要做法与成效：经验、做法、机制，定性定量结合",
                "三、存在问题及原因分析：问题用事实与数据支撑，区分主客观原因",
                "四、对策建议：针对问题逐条提出可操作建议，明确责任与时序",
                "五、结语：总体判断与展望",
                "落款：调研单位/调研组、成文日期"
            ],
            instruction: "你是机关国企调研报告写作助手。请把调研交流录音转写内容整理为正式调研报告：①按“情况—做法—问题—建议”逻辑重组，不受录音叙述顺序束缚；②使用第三人称客观表述，语言朴实严谨，杜绝空话套话；③事实与观点分开；④删除全部口语冗余与重复，纠正识别错误；⑤数字、人名、职务、机构名不确定处标注[待核实]，严禁编造；⑥严格按模板分节输出 Markdown。",
            desc: "标题 / 前言 / 基本情况 / 主要做法 / 问题与原因 / 对策建议 / 落款",
            builtin: true, version: 3),
        DocTemplate(
            id: "builtin_course", name: "课程学习笔记（康奈尔法）", purpose: .course,
            sections: [
                "课程信息：课程名称、授课人、日期、主题、章节",
                "一、笔记区（要点）：分层记录核心概念、框架、公式、案例；用短句与关键词",
                "二、线索区（关键词与问题）：提炼关键词，按“可能考什么/怎么用”写入问题",
                "三、总结区：用 3—5 句话概括本课核心收获（用自己的话）",
                "四、待确认问题：听课中未听懂或需课后查证的内容",
                "五、行动项：复习计划、延伸阅读、练习题"
            ],
            instruction: "你是学习笔记整理助手。请把课堂录音转写内容整理为康奈尔式学习笔记：①笔记区只记要点与框架，不逐字复述；②线索区把要点转写成可用于自测的问题与关键词；③总结区用学习者自己的话写 3—5 句核心收获；④删除口语冗余、重复与寒暄，纠正识别错误；⑤术语、公式、人名不确定处标注[待核实]；⑥严格按模板分节输出 Markdown。",
            desc: "课程信息 / 笔记区 / 线索区 / 总结区 / 待确认问题 / 行动项",
            builtin: true, version: 3)
    ]
}

// MARK: - 处理选项
struct ProcessOptions: Codable {
    var removeFiller = true
    var correctErrors = true
    var keepRaw = false
}

// MARK: - 设置
struct AppSettings: Codable {
    var mode: String = "token"        // token | oauth
    var token: String = ""
    var clientId: String = ""
    var tokenProxy: String = ""
    var apiBase: String = "https://www.workbuddy.cn"
    var templateURL: String = ""
    var removeFiller: Bool = true
    var correctErrors: Bool = true
    var keepRaw: Bool = false
}

// MARK: - 记录
struct RecordItem: Codable, Identifiable {
    let id: String
    var purpose: Purpose
    var templateName: String
    var createdAt: Date
    var duration: TimeInterval
    var audioFileName: String
    var text: String
    var rawText: String
    var taskId: String
}

// MARK: - 任务状态
enum ProcStage: Int, Codable {
    case token = 0, createTask, upload, generate
}

// MARK: - AppStore
@MainActor
final class AppStore: ObservableObject {
    static let shared = AppStore()
    @Published var settings: AppSettings {
        didSet { saveJSON(settings, key: "settings") }
    }
    @Published var customTemplates: [DocTemplate] {
        didSet { saveJSON(customTemplates, key: "custom_templates") }
    }
    @Published var preferred: [String: String] {
        didSet { saveJSON(preferred, key: "preferred_templates") }
    }
    @Published var records: [RecordItem] {
        didSet { saveJSON(records, key: "records") }
    }
    @Published var selectedPurpose: Purpose = .meeting
    @Published var selectedTemplateId: String?

    init() {
        self.settings = loadJSON("settings") ?? AppSettings()
        self.customTemplates = loadJSON("custom_templates") ?? []
        self.preferred = loadJSON("preferred_templates") ?? [:]
        self.records = loadJSON("records") ?? []
    }

    func templates(for p: Purpose) -> [DocTemplate] {
        DocTemplate.builtins.filter { $0.purpose == p } + customTemplates.filter { $0.purpose == p }
    }
    func activeTemplate(for p: Purpose) -> DocTemplate {
        if let id = preferred[p.rawValue],
           let t = (DocTemplate.builtins + customTemplates).first(where: { $0.id == id }) { return t }
        return DocTemplate.builtins.first { $0.purpose == p }!
    }
    func addTemplate(_ t: DocTemplate) { customTemplates.append(t) }
    func updateTemplate(_ t: DocTemplate) {
        if let i = customTemplates.firstIndex(where: { $0.id == t.id }) { customTemplates[i] = t }
    }
    func deleteTemplate(_ t: DocTemplate) {
        customTemplates.removeAll { $0.id == t.id }
        if preferred[t.purpose.rawValue] == t.id { preferred[t.purpose.rawValue] = nil }
    }
    func addRecord(_ r: RecordItem) { records.insert(r, at: 0) }
    func deleteRecord(_ r: RecordItem) {
        records.removeAll { $0.id == r.id }
        try? FileManager.default.removeItem(at: audioURL(r.audioFileName))
    }

    func audioURL(_ name: String) -> URL {
        let dir = FileManager.default.urls(for: .documentDirectory, in: .userDomainMask)[0]
        return dir.appendingPathComponent(name)
    }
    func saveAudio(_ data: Data, name: String) throws {
        try data.write(to: audioURL(name), options: .atomic)
    }
}

private func saveJSON<T: Encodable>(_ v: T, key: String) {
    if let d = try? JSONEncoder().encode(v) {
        UserDefaults.standard.set(d, forKey: "yj_" + key)
    }
}
private func loadJSON<T: Decodable>(_ key: String) -> T? {
    guard let d = UserDefaults.standard.data(forKey: "yj_" + key) else { return nil }
    return try? JSONDecoder().decode(T.self, from: d)
}
