import SwiftUI

struct ContentView: View {
    @Environment(DemoStore.self) private var store
    @Environment(\.scenePhase) private var scenePhase

    var body: some View {
        @Bindable var store = store

        NavigationStack {
            ScrollView {
                VStack(spacing: 28) {
                    StatusView(
                        entitlementID: store.config.entitlementID,
                        entitlement: store.proEntitlement,
                        appUserID: store.appUserID,
                        isRefreshing: store.isRefreshing,
                        onRefresh: { Task { await store.refreshCustomerInfo() } },
                        onReset: { Task { await store.resetUser() } }
                    )

                    PaywallView(
                        offering: store.offering,
                        isLoading: store.isLoadingOffering,
                        errorMessage: store.offeringError,
                        isPro: store.isPro,
                        activeProductID: store.isPro ? store.proEntitlement?.productIdentifier : nil,
                        onBuy: { store.buyOnWeb($0) },
                        onRetry: { Task { await store.loadOffering() } }
                    )

                    flowFootnote
                }
                .padding(.horizontal, 20)
                .padding(.bottom, 32)
            }
            .background(Color(.systemGroupedBackground))
            .navigationTitle("Dodo Pro")
            .refreshable { await store.refreshAll() }
        }
        .overlay(alignment: .bottom) {
            if let notice = store.notice {
                NoticeBanner(notice: notice)
                    .padding(.horizontal, 20)
                    .padding(.bottom, 12)
                    .transition(.move(edge: .bottom).combined(with: .opacity))
                    .task(id: notice.id) {
                        try? await Task.sleep(for: .seconds(5))
                        if store.notice?.id == notice.id { store.notice = nil }
                    }
                    .onTapGesture { store.notice = nil }
            }
        }
        .animation(.spring(duration: 0.4), value: store.notice)
        .fullScreenCover(item: $store.checkout, onDismiss: { store.checkoutDidClose() }) { link in
            SafariView(url: link.url) { store.checkout = nil }
                .ignoresSafeArea()
        }
        .task { await store.start() }
        .onOpenURL { url in
            Task { await store.handleOpenURL(url) }
        }
        .onChange(of: scenePhase) { _, phase in
            // Back from another app (or the external browser): ask RevenueCat right away.
            if phase == .active {
                Task { await store.refreshCustomerInfo() }
            }
        }
    }

    private var flowFootnote: some View {
        VStack(spacing: 6) {
            Text("Paywall → RevenueCat Web Purchase Link → Dodo checkout → RevenueCat → back here")
            Text("RevenueCat Test Store · sandbox")
        }
        .font(.caption)
        .foregroundStyle(.tertiary)
        .multilineTextAlignment(.center)
        .frame(maxWidth: .infinity)
        .accessibilityIdentifier("footer.flow")
    }
}

private struct NoticeBanner: View {
    let notice: DemoStore.Notice

    var body: some View {
        Label {
            Text(notice.message)
                .font(.subheadline.weight(.medium))
                .fixedSize(horizontal: false, vertical: true)
        } icon: {
            Image(systemName: symbol)
                .foregroundStyle(color)
        }
        .padding(.horizontal, 16)
        .padding(.vertical, 12)
        .frame(maxWidth: .infinity, alignment: .leading)
        .background(.regularMaterial, in: RoundedRectangle(cornerRadius: 16, style: .continuous))
        .shadow(color: .black.opacity(0.12), radius: 12, y: 4)
        .accessibilityElement(children: .combine)
        .accessibilityIdentifier("notice")
    }

    private var symbol: String {
        switch notice.kind {
        case .info: "info.circle.fill"
        case .success: "checkmark.circle.fill"
        case .failure: "exclamationmark.triangle.fill"
        }
    }

    private var color: Color {
        switch notice.kind {
        case .info: .accentColor
        case .success: .green
        case .failure: .orange
        }
    }
}
