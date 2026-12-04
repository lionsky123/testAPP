import SwiftUI

@main
struct WestLakeApp: App {
    @State private var mixedSpace = LakeImmersionState()
    @AppStorage(AppLanguage.preferenceKey) private var language = AppLanguage.chinese

    var body: some Scene {
        WindowGroup(language.text("西湖景区", "West Lake"), id: "selection") {
            ModelSelectionView(mixedSpace: mixedSpace, language: $language)
                .environment(\.locale, language.locale)
        }
        .windowResizability(.contentSize)

        ImmersiveSpace(id: LakeImmersion.mixedLake.id) {
            MixedLakeView(state: mixedSpace, language: $language)
        }
        .immersionStyle(selection: .constant(.mixed), in: .mixed)

        ImmersiveSpace(id: LakeImmersion.panoramaSpaceID) {
            panoramaContent
        }
        .immersionStyle(selection: .constant(.full), in: .full)
    }

    @ViewBuilder
    private var panoramaContent: some View {
        if case let .panorama(site, returnToViewer)? = mixedSpace.destination {
            ImmersiveView(state: mixedSpace, site: site, returnToViewer: returnToViewer, language: $language)
                .environment(\.locale, language.locale)
        }
    }
}
