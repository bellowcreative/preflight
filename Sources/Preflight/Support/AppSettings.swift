import Foundation

/// Typed access to the stored default-settings values. Keys here match the
/// @AppStorage keys used in SettingsView, so both the settings UI and each
/// tool's config factory read/write the same UserDefaults entries.
enum AppSettings {
    enum Keys {
        static let defaultViewport = "defaultViewportSelection"
        static let defaultMaxPages = "defaultMaxPages"
    }

    static var defaultViewport: ViewportOption {
        let raw = UserDefaults.standard.string(forKey: Keys.defaultViewport) ?? ViewportOption.both.rawValue
        return ViewportOption(rawValue: raw) ?? .both
    }

    static var defaultMaxPages: Int {
        let stored = UserDefaults.standard.integer(forKey: Keys.defaultMaxPages)
        return stored > 0 ? stored : 50
    }
}
