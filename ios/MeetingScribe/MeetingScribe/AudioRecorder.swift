import Foundation
import AVFoundation
import Combine

@MainActor
final class AudioRecorder: NSObject, ObservableObject {
    @Published var isRecording = false
    @Published var elapsed: TimeInterval = 0
    @Published var level: Float = 0
    @Published var lastURL: URL?
    @Published var errorMessage: String?

    private var recorder: AVAudioRecorder?
    private var timer: Timer?
    private var meteringTimer: Timer?
    private var startTime: Date = Date()

    private func settings() -> [String: Any] {
        // m4a / AAC，WorkBuddy 支持 format
        return [
            AVFormatIDKey: Int(kAudioFormatMPEG4AAC),
            AVSampleRateKey: 44100,
            AVNumberOfChannelsKey: 1,
            AVEncoderAudioQualityKey: AVAudioQuality.high.rawValue
        ]
    }

    func requestPermission() async -> Bool {
        switch AVCaptureDevice.authorizationStatus(for: .audio) {
        case .authorized: return true
        case .notDetermined: return await AVCaptureDevice.requestAccess(for: .audio)
        default: return false
        }
    }

    func start() async {
        errorMessage = nil
        guard await requestPermission() else {
            errorMessage = "未获得麦克风权限，请在 设置 > 隐私与安全性 > 麦克风 中开启"
            return
        }
        let session = AVAudioSession.sharedInstance()
        do {
            try session.setCategory(.playAndRecord, mode: .default, options: [.defaultToSpeaker])
            try session.setActive(true)
        } catch { errorMessage = "音频会话失败：\(error.localizedDescription)"; return }

        let name = "rec_\(Int(Date().timeIntervalSince1970)).m4a"
        let url = FileManager.default.urls(for: .documentDirectory, in: .userDomainMask)[0]
            .appendingPathComponent(name)
        do {
            recorder = try AVAudioRecorder(url: url, settings: settings())
            recorder?.isMeteringEnabled = true
            recorder?.record()
            isRecording = true
            startTime = Date(); elapsed = 0
            timer = Timer.scheduledTimer(withTimeInterval: 0.5, repeats: true) { [weak self] _ in
                Task { @MainActor in self?.elapsed = Date().timeIntervalSince(self!.startTime) }
            }
            meteringTimer = Timer.scheduledTimer(withTimeInterval: 0.15, repeats: true) { [weak self] _ in
                guard let self = self, let r = self.recorder else { return }
                r.updateMeters()
                Task { @MainActor in self.level = max(0, r.averagePower(forChannel: 0) + 60) / 60 }
            }
        } catch { errorMessage = "录音启动失败：\(error.localizedDescription)" }
    }

    func stop() {
        recorder?.stop()
        timer?.invalidate(); meteringTimer?.invalidate()
        timer = nil; meteringTimer = nil
        isRecording = false
        lastURL = recorder?.url
        recorder = nil
    }

    func discard() {
        if let u = lastURL { try? FileManager.default.removeItem(at: u) }
        lastURL = nil; elapsed = 0
    }

    deinit {
        timer?.invalidate(); meteringTimer?.invalidate()
    }
}

func fmtDuration(_ t: TimeInterval) -> String {
    let m = Int(t) / 60, s = Int(t) % 60
    return String(format: "%02d:%02d", m, s)
}
