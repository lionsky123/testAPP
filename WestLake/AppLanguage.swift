import SwiftUI

enum AppLanguage: String, CaseIterable, Identifiable {
    case chinese = "zh-Hans"
    case english = "en"

    static let preferenceKey = "westLakeLanguage"

    var id: String { rawValue }
    var locale: Locale { Locale(identifier: rawValue) }
    var name: String { text("简体中文", "English") }

    func text(_ chinese: String, _ english: String) -> String {
        self == .english ? english : chinese
    }

    init?(link: URL) {
        guard let value = URLComponents(url: link, resolvingAgainstBaseURL: false)?
            .queryItems?.first(where: { $0.name == "lang" })?.value else { return nil }
        self.init(rawValue: value)
    }
}

protocol AppLocalizedError: Error {
    func message(in language: AppLanguage) -> String
}

struct LanguagePicker: View {
    @Binding var language: AppLanguage

    var body: some View {
        Picker(selection: $language) {
            ForEach(AppLanguage.allCases) { option in
                Text(option.name).tag(option)
            }
        } label: {
            Label(language.text("语言", "Language"), systemImage: "globe")
        }
        .pickerStyle(.menu)
        .fixedSize()
        .accessibilityIdentifier("language-picker")
    }
}
