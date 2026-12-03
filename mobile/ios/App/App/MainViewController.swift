import Capacitor
import UIKit

/// ScamOwl's main screen: the ScamOwl app (scamowl.app) plus the iPhone's own protection.
class MainViewController: CAPBridgeViewController {
    override open func capacitorDidLoad() {
        bridge?.registerPluginInstance(ScamOwlProtectPlugin())
        ScamOwlProtectPlugin.refreshIfOld()
    }
}
