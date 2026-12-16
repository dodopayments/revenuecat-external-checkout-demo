import SwiftUI

@main
struct ExternalCheckoutDemoApp: App {
    private enum Boot {
        case ready(DemoStore)
        case misconfigured(String)
    }

    @State private var boot: Boot

    init() {
        switch AppConfig.load() {
        case let .success(config):
            _boot = State(initialValue: .ready(DemoStore(config: config)))
        case let .failure(error):
            _boot = State(initialValue: .misconfigured(error.message))
        }
    }

    var body: some Scene {
        WindowGroup {
            switch boot {
            case let .ready(store):
                ContentView()
                    .environment(store)
            case let .misconfigured(message):
                ContentUnavailableView {
                    Label("Configuration needed", systemImage: "key.slash")
                } description: {
                    Text(message)
                }
                .accessibilityIdentifier("config.error")
            }
        }
    }
}
