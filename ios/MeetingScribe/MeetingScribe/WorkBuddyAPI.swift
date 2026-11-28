import Foundation

// MARK: - WorkBuddy Open API 直连（OAuth 2.1 + 云端任务 + ACP 通道）
// 官方文档：https://open.workbuddy.cn/docs/openapi
actor WorkBuddyAPI {
    struct TaskCreated: Decodable {
        let task_id: String?
        let status: String?
        let name: String?
        let link: String?
        let token: String?
        let expire_at: Int?
        enum CodingKeys: String, CodingKey { case task_id, status, name, link, token, expire_at }
        // 容错：部分响应包在 data 下
        init(from decoder: Decoder) throws {
            let c = try decoder.container(keyedBy: CodingKeys.self)
            task_id = try c.decodeIfPresent(String.self, forKey: .task_id)
            status = try c.decodeIfPresent(String.self, forKey: .status)
            name = try c.decodeIfPresent(String.self, forKey: .name)
            link = try c.decodeIfPresent(String.self, forKey: .link)
            token = try c.decodeIfPresent(String.self, forKey: .token)
            expire_at = try c.decodeIfPresent(Int.self, forKey: .expire_at)
        }
    }

    struct TaskStatus: Decodable {
        let status: String?
        let link: String?
        let token: String?
    }

    struct Profile: Decodable { let nickname: String? }

    enum APIError: LocalizedError {
        case noToken, badResponse(String), http(Int, String), noTaskInfo, timeout
        var errorDescription: String? {
            switch self {
            case .noToken: return "请先在设置中填写 access_token 或配置 OAuth 服务端"
            case .badResponse(let s): return "响应解析失败：\(s)"
            case .http(let c, let m): return "HTTP \(c)：\(m)"
            case .noTaskInfo: return "创建任务未返回 task_id / link"
            case .timeout: return "处理超时（12 分钟），请到 WorkBuddy 查看任务"
            }
        }
    }

    private let settings: AppSettings
    init(settings: AppSettings) { self.settings = settings }

    private var base: String { settings.apiBase.trimmingCharacters(in: .whitespacesAndNewlines).trimmingCharacters(in: CharacterSet(charactersIn: "/")) }

    // token：个人调试模式直接用；OAuth 模式须由服务端换取后回填到 settings.token
    private var token: String { settings.token.trimmingCharacters(in: .whitespacesAndNewlines) }

    private func request(_ path: String, method: String = "GET", body: Data? = nil,
                         bearer: String? = nil) async throws -> Data {
        guard let url = URL(string: base + path) else { throw APIError.badResponse("错误 API 域名") }
        var req = URLRequest(url: url)
        req.httpMethod = method
        req.setValue("application/json", forHTTPHeaderField: "Accept")
        if let b = body { req.setValue("application/json", forHTTPHeaderField: "Content-Type"); req.httpBody = b }
        if let t = bearer ?? (token.isEmpty ? nil : token) {
            req.setValue("Bearer " + t, forHTTPHeaderField: "Authorization")
        }
        let (data, resp) = try await URLSession.shared.data(for: req)
        let code = (resp as? HTTPURLResponse)?.statusCode ?? 0
        guard (200..<300).contains(code) else {
            let s = String(data: data, encoding: .utf8)?.prefix(200) ?? ""
            throw APIError.http(code, String(s))
        }
        return data
    }

    func testConnection() async throws -> String {
        guard !token.isEmpty else { throw APIError.noToken }
        let d = try await request("/openapi/v2/user/profile")
        let p = try? JSONDecoder().decode(Profile.self, from: d)
        return p?.nickname ?? "连接成功（未返回昵称）"
    }

    func createTask(prompt: String, name: String) async throws -> TaskCreated {
        guard !token.isEmpty else { throw APIError.noToken }
        let body = try JSONEncoder().encode(["prompt": prompt, "name": name])
        let d = try await request("/openapi/v2/tasks", method: "POST", body: body)
        // 兼容 data 包装
        if let t = try? JSONDecoder().decode(TaskCreated.self, from: d), t.task_id != nil { return t }
        struct Wrapper: Decodable { let data: TaskCreated }
        if let w = try? JSONDecoder().decode(Wrapper.self, from: d) { return w.data }
        throw APIError.badResponse(String(data: d, encoding: .utf8)?.prefix(300) ?? "")
    }

    func taskStatus(_ id: String) async throws -> TaskStatus {
        let d = try await request("/openapi/v2/tasks/\(id)")
        return try JSONDecoder().decode(TaskStatus.self, from: d)
    }

    // MARK: ACP 通道：建立 SSE 并依次发送 initialize / session/load / session/prompt
    // 返回逐次累积的文本流（AsyncThrowingStream）
    func streamPrompt(task: TaskCreated, audioData: Data, audioMime: String,
                      instruction: String) -> AsyncThrowingStream<String, Error> {
        AsyncThrowingStream { cont in
            Task {
                do {
                    guard let link = task.link, let taskId = task.task_id else { throw APIError.noTaskInfo }
                    let acpToken = task.token ?? self.token
                    guard let sseURL = URL(string: link) else { throw APIError.badResponse("ACP link 无效") }
                    var sseReq = URLRequest(url: sseURL)
                    sseReq.setValue("Bearer " + acpToken, forHTTPHeaderField: "Authorization")
                    sseReq.setValue("text/event-stream", forHTTPHeaderField: "Accept")
                    let (sseData, sseResp) = try await URLSession.shared.bytes(for: sseReq)
                    let connId = (sseResp as? HTTPURLResponse)?.value(forHTTPHeaderField: "Acp-Connection-Id") ?? ""
                    guard !connId.isEmpty else { throw APIError.badResponse("未返回 Acp-Connection-Id") }

                    func send(_ method: String, _ params: [String: Any], _ id: Int) async throws {
                        var r = URLRequest(url: sseURL)
                        r.httpMethod = "POST"
                        r.setValue("Bearer " + acpToken, forHTTPHeaderField: "Authorization")
                        r.setValue("application/json", forHTTPHeaderField: "Content-Type")
                        r.setValue(connId, forHTTPHeaderField: "Acp-Connection-Id")
                        let rpc: [String: Any] = ["jsonrpc": "2.0", "id": id, "method": method, "params": params]
                        r.httpBody = try JSONSerialization.data(withJSONObject: rpc)
                        _ = try await URLSession.shared.data(for: r)
                    }
                    try await send("initialize", [
                        "protocolVersion": 1,
                        "clientCapabilities": ["fs": ["readTextFile": false, "writeTextFile": false]]
                    ], 1)
                    try await send("session/load", [
                        "sessionId": taskId, "cwd": "/workspace", "mcpServers": []
                    ], 2)
                    let blocks: [[String: Any]] = [
                        ["type": "audio", "mimeType": audioMime, "data": audioData.base64EncodedString()],
                        ["type": "text", "text": instruction]
                    ]
                    try await send("session/prompt", ["sessionId": taskId, "prompt": blocks], 3)

                    // 读取 SSE 增量
                    var buf = ""
                    for try await line in sseData.lines {
                        if line.hasPrefix("data:") {
                            let s = String(line.dropFirst(5)).trimmingCharacters(in: .whitespaces)
                            if let j = try? JSONSerialization.jsonObject(with: Data(s.utf8)) as? [String: Any] {
                                func extract(_ obj: Any?) -> String? {
                                    guard let d = obj as? [String: Any] else { return nil }
                                    if let c = d["content"] as? [String: Any], let t = c["text"] as? String { return t }
                                    if let u = d["update"] as? [String: Any], let t = extract(u) { return t }
                                    if let t = d["text"] as? String { return t }
                                    return nil
                                }
                                if let t = extract(j["params"]) ?? extract(j["result"]) { cont.yield(t) }
                            }
                        }
                        buf += line
                    }
                    cont.finish()
                } catch { cont.finish(throwing: error) }
            }
        }
    }
}
