import SwiftUI

@main
struct PreflightApp: App {
    @State private var historyStores = AppHistoryStores()

    init() {
        LegacyHistoryMigrator.migrateIfNeeded()
    }

    var body: some Scene {
        WindowGroup {
            ContentView()
                .environment(historyStores)
                .frame(minWidth: 860, minHeight: 600)
        }
        .windowResizability(.contentSize)

        Settings {
            SettingsView()
                .environment(historyStores)
        }
    }
}
