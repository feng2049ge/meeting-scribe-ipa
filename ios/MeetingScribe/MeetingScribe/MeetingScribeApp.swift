import SwiftUI

@main
struct MeetingScribeApp: App {
    @StateObject private var store = AppStore.shared
    var body: some Scene {
        WindowGroup {
            RootView()
                .environmentObject(store)
        }
    }
}
