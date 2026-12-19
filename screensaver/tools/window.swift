// Part of the check tool: runs the built screensaver the way the system does, as a bundle that is loaded and put in a window.

import AppKit
import ScreenSaver

private func cpuSeconds() -> Double {
    var usage = rusage()
    getrusage(RUSAGE_SELF, &usage)
    return Double(usage.ru_utime.tv_sec + usage.ru_stime.tv_sec) + Double(usage.ru_utime.tv_usec + usage.ru_stime.tv_usec) / 1e6
}

private func frames(_ view: ScreenSaverView) -> Int { Mirror(reflecting: view).children.first { $0.label == "framesDrawn" }?.value as? Int ?? -1 }

/// Two copies in turn, as the system makes them: the second must take over from the first, and a dismissal must stop it.
func runInWindow(seconds: Double) {
    let app = NSApplication.shared
    app.setActivationPolicy(.accessory)
    guard let kind = Bundle(url: saver)?.principalClass as? ScreenSaverView.Type else { print("the bundle did not load"); exit(1) }
    let area = NSRect(x: 80, y: 80, width: 960, height: 620)
    let window = NSWindow(contentRect: area, styleMask: [.titled], backing: .buffered, defer: false)
    let holder = NSView(frame: NSRect(origin: .zero, size: area.size))
    window.contentView = holder
    window.orderFront(nil)

    func show() -> ScreenSaverView {
        let view = kind.init(frame: holder.bounds, isPreview: false)!
        holder.addSubview(view)
        view.startAnimation()
        return view
    }
    func after(_ delay: Double, _ work: @escaping () -> Void) { DispatchQueue.main.asyncAfter(deadline: .now() + delay, execute: work) }

    let first = show()
    after(2) {
        let firstCount = frames(first), second = show(), cpu = cpuSeconds()
        after(seconds) {
            let drawn = frames(second)
            print("first copy: \(firstCount) frames in 2 s, then \(frames(first) - firstCount) more once replaced")
            print(String(format: "second copy: %d frames in %.0f s (%.1f a second), %.1f%% of one CPU core", drawn, seconds, Double(drawn) / seconds, (cpuSeconds() - cpu) / seconds * 100))
            // the message the system sends to say a screensaver is going away
            DistributedNotificationCenter.default().post(name: Notification.Name("com.apple.screensaver.willstop"), object: nil)
            after(0.5) {
                let atStop = frames(second)
                after(2) { print("after dismissal: \(frames(second) - atStop) more frames"); exit(0) }
            }
        }
    }
    app.run()
}
