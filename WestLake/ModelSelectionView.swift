import SwiftUI

struct ModelSelectionView: View {
    @Environment(\.openURL) private var openURL
    @Environment(\.openImmersiveSpace) private var openSpace
    @Environment(\.dismissImmersiveSpace) private var closeSpace
    @Environment(\.scenePhase) private var scenePhase
    let mixedSpace: LakeImmersionState
    @Binding var language: AppLanguage
    @State private var openingPage = false
    @State private var webError: WebOpenError?
    @State private var pendingDestination: LakeImmersion?
    @State private var switchingSpace = false

    private enum WebOpenError {
        case browserUnavailable, serverUnavailable

        func message(in language: AppLanguage) -> String {
            switch self {
            case .browserUnavailable:
                language.text("请确认设备可以打开浏览器，然后重试。",
                              "Make sure your device can open a browser, then try again.")
            case .serverUnavailable:
                language.text("未能启动网页沙盘，请重试。", "Couldn’t start the web viewer. Try again.")
            }
        }
    }

    var body: some View {
        VStack(alignment: .leading, spacing: 24) {
            HStack {
                Label(language.text("西湖景区", "West Lake"), systemImage: "water.waves")
                    .font(.headline)
                    .foregroundStyle(.secondary)
                Spacer()
                LanguagePicker(language: $language)
            }

            Button {
                Task { await toggleImmersion() }
            } label: {
                HStack(spacing: 16) {
                    Image(systemName: "visionpro").font(.title2)
                    VStack(alignment: .leading, spacing: 3) {
                        Text(immersionButtonTitle)
                            .font(.title3.weight(.semibold))
                        Text(mixedSpace.detail(in: language))
                            .font(.subheadline).foregroundStyle(.secondary)
                    }
                    Spacer()
                    if mixedSpace.phase == .loading || mixedSpace.phase == .opening {
                        ProgressView()
                    }
                }
                .padding(.horizontal, 14)
                .frame(maxWidth: .infinity, minHeight: 64)
            }
            .buttonBorderShape(.roundedRectangle(radius: 18))
            .disabled(mixedSpace.isTransitioning || switchingSpace || openingPage)

            if let error = mixedSpace.error {
                Text(error.message(in: language)).font(.callout).foregroundStyle(.secondary)
            }

            Button {
                openingPage = true
                Task { await showWebModel() }
            } label: {
                HStack(spacing: 16) {
                    Image(systemName: "globe").font(.title2)
                    Text(language.text("网页渲染", "Web Viewer")).font(.title3.weight(.semibold))
                    Spacer()
                    Image(systemName: "chevron.right").accessibilityHidden(true)
                }
                .padding(.horizontal, 14)
                .frame(maxWidth: .infinity, minHeight: 56)
            }
            .buttonBorderShape(.roundedRectangle(radius: 18))
            .disabled(openingPage || mixedSpace.isTransitioning || switchingSpace)
        }
        .padding(36)
        .frame(width: 460)
        .fixedSize(horizontal: false, vertical: true)
        .onOpenURL { url in
            guard let destination = LakeImmersion(url: url) else { return }
            if let incomingLanguage = AppLanguage(link: url) { language = incomingLanguage }
            pendingDestination = destination
            handlePendingLink()
        }
        .onChange(of: scenePhase) {
            handlePendingLink()
        }
        .onChange(of: mixedSpace.phase) {
            handlePendingLink()
        }
        .alert(language.text("网页未能打开", "Couldn’t Open Web Viewer"), isPresented: Binding(
            get: { webError != nil },
            set: { if !$0 { webError = nil } }
        )) {
            Button(language.text("好", "OK")) { webError = nil }
        } message: {
            Text(webError?.message(in: language) ?? "")
        }
    }

    private var immersionButtonTitle: String {
        if mixedSpace.destination?.panoramaSite != nil { return language.text("退出全景", "Exit Panorama") }
        return mixedSpace.canExit ? language.text("退出 MR", "Exit MR") : language.text("进入 MR", "Enter MR")
    }

    private func toggleImmersion() async {
        if mixedSpace.canExit {
            await closeCurrentSpace()
        } else {
            await enterSpace(.mixedLake)
        }
    }

    private func handlePendingLink() {
        guard scenePhase == .active, !mixedSpace.isTransitioning, !switchingSpace,
              let destination = pendingDestination else { return }
        pendingDestination = nil
        Task { await enterSpace(destination) }
    }

    private func enterSpace(_ destination: LakeImmersion) async {
        guard !switchingSpace, mixedSpace.destination != destination else { return }
        switchingSpace = true
        defer {
            switchingSpace = false
            handlePendingLink()
        }
        await closeCurrentSpace()
        guard mixedSpace.phase == .closed else { return }
        mixedSpace.error = nil
        mixedSpace.destination = destination
        mixedSpace.phase = .opening
        switch await openSpace(id: destination.id) {
        case .opened: break
        case .userCancelled: mixedSpace.didClose(destination)
        default:
            mixedSpace.didClose(destination)
            mixedSpace.error = LakeImmersionError.openFailed(destination)
        }
    }

    private func closeCurrentSpace() async {
        guard mixedSpace.canExit, let destination = mixedSpace.destination else { return }
        mixedSpace.phase = .closing
        await closeSpace()
        mixedSpace.didClose(destination)
    }

    private func showWebModel() async {
        defer { openingPage = false }
        await closeCurrentSpace()
        do {
            let url = try await WebModelServer.shared.pageURL()
            openURL(url.withLanguage(language)) { opened in
                if !opened { webError = .browserUnavailable }
            }
        } catch {
            webError = .serverUnavailable
        }
    }
}
