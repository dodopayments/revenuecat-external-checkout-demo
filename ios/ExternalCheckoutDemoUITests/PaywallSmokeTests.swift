import XCTest

/// Launches as a brand-new customer and checks the paywall renders the offering, locked.
/// Needs network access and a Test Store key in Config/Demo.xcconfig.
final class PaywallSmokeTests: XCTestCase {
    private let packages = ["$rc_monthly", "$rc_lifetime"]

    override func setUp() {
        continueAfterFailure = false
    }

    @MainActor
    func testLaunchShowsPackagesAndLockedEntitlement() {
        let app = XCUIApplication()
        app.launchArguments = ["-freshDemoUser"]
        app.launch()

        XCTAssertFalse(
            app.descendants(matching: .any)["config.error"].exists,
            "Config/Demo.xcconfig is missing RC_API_KEY"
        )

        let status = app.staticTexts["status.entitlement"]
        XCTAssertTrue(status.waitForExistence(timeout: 15), "Entitlement status not shown")

        let appUserID = app.staticTexts["status.appUserID"]
        XCTAssertTrue(appUserID.exists)
        XCTAssertTrue(appUserID.label.hasPrefix("demo-"), "Unexpected App User ID \(appUserID.label)")

        for identifier in packages {
            let buy = app.buttons["package.\(identifier).buy"]
            XCTAssertTrue(buy.waitForExistence(timeout: 30), "Package \(identifier) not shown")
            XCTAssertTrue(buy.isEnabled, "Buy on the web is disabled for \(identifier)")
            XCTAssertTrue(app.staticTexts["package.\(identifier).title"].exists)
            XCTAssertTrue(app.staticTexts["package.\(identifier).period"].exists)
        }

        XCTAssertEqual(status.label, "Locked")
        XCTAssertTrue(app.buttons["status.resetUser"].exists)

        let screenshot = XCTAttachment(screenshot: app.screenshot())
        screenshot.name = "Paywall"
        screenshot.lifetime = .keepAlways
        add(screenshot)
    }
}
