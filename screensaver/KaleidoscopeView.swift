// The screensaver itself: the clock, the frame rate, the drawing size, and knowing when to stop.

import Metal
import QuartzCore
import ScreenSaver
import os

private let log = Logger(subsystem: "local.endless-kaleidoscope.saver", category: "saver")

/// Frames a second in the small preview, in Low Power Mode and when the Mac is hot. Otherwise it is as many as the screen shows.
private let SAVING_POWER: Float = 30

/// Drawing sizes, as a share of the screen's own pixels, tried from sharpest to cheapest.
private let SCALES: [CGFloat] = [1, 0.85, 0.7, 0.55]

/// Every showing opens somewhere in this many scenes, so it is not always the same picture first.
private let OPENINGS = 400

@objc(KaleidoscopeView)
public final class KaleidoscopeView: ScreenSaverView {
    private static let resources = Bundle(for: KaleidoscopeView.self).resourceURL
    private static let renderer = resources.flatMap { Renderer(resources: $0) }
    private static let script = resources.flatMap { try? String(contentsOf: $0.appendingPathComponent("director.js"), encoding: .utf8) }

    private let canvas = CAMetalLayer()
    private let inFlight = DispatchSemaphore(value: 2)
    private var director: Director?
    private var link: CADisplayLink?
    private var upkeep: Timer?
    private var wanted = false                 // asked to animate, and not since asked to stop
    private var lastFrame: CFTimeInterval = 0
    private var framesDrawn = 0
    private var scaleIndex = 0, slow = 0, quick = 0

    public override init?(frame: NSRect, isPreview: Bool) {
        super.init(frame: frame, isPreview: isPreview)
        animationTimeInterval = 1              // the system's own timer is not used, so keep it out of the way
        canvas.device = Self.renderer?.device
        canvas.pixelFormat = Renderer.format
        canvas.colorspace = CGColorSpace(name: CGColorSpace.sRGB)     // the colours a browser shows
        canvas.isOpaque = true
        canvas.backgroundColor = CGColor(gray: 0, alpha: 1)
        wantsLayer = true
        Showings.shared.add(self)
    }

    public required init?(coder: NSCoder) { nil }

    public override func makeBackingLayer() -> CALayer { canvas }
    public override func draw(_ rect: NSRect) {}
    public override func animateOneFrame() {}
    public override var hasConfigureSheet: Bool { false }
    public override var configureSheet: NSWindow? { nil }

    // ---------- starting and stopping ----------

    public override func startAnimation() {
        super.startAnimation()
        wanted = true
        Showings.shared.started(self)
        begin()
    }

    public override func stopAnimation() {
        super.stopAnimation()
        halt()
    }

    public override func viewDidMoveToWindow() {
        super.viewDidMoveToWindow()
        if window == nil { pause() } else if wanted { begin() }
    }

    private func begin() {
        guard link == nil, window != nil, let renderer = Self.renderer, let script = Self.script else { return }
        if director == nil {
            director = Director(script: script, start: Double(Int.random(in: 1...OPENINGS)), opening: true)
            // the opening scene's own shader first, so the picture comes up as soon as possible
            renderer.prepare(director?.upcoming(scenes: 1) ?? [], now: true)
        }
        fit()
        lastFrame = 0
        let link = displayLink(target: Ticker(self), selector: #selector(Ticker.tick(_:)))
        link.add(to: .main, forMode: .common)
        self.link = link
        let upkeep = Timer(timeInterval: 2, repeats: true) { [weak self] timer in
            if let self { self.maintain() } else { timer.invalidate() }
        }
        RunLoop.main.add(upkeep, forMode: .common)
        self.upkeep = upkeep
        maintain()
        log.notice("started: \(Int(self.bounds.width))x\(Int(self.bounds.height)), preview \(self.isPreview)")
    }

    private func pause() {
        guard link != nil else { return }
        link?.invalidate()
        upkeep?.invalidate()
        link = nil
        upkeep = nil
        log.notice("stopped after \(self.framesDrawn) frames")
    }

    /// Stops for good, or until asked to start again.
    func halt() {
        wanted = false
        pause()
    }

    deinit {
        link?.invalidate()
        upkeep?.invalidate()
    }

    /// Every couple of seconds: get coming shaders ready, and match the frame rate to the screen, or hold back to save power.
    private func maintain() {
        if let director { Self.renderer?.prepare(director.upcoming(scenes: 2)) }
        let rate = isPreview || savingPower() ? SAVING_POWER : Float(window?.screen?.maximumFramesPerSecond ?? 60)
        if link?.preferredFrameRateRange.preferred != rate {
            link?.preferredFrameRateRange = CAFrameRateRange(minimum: rate, maximum: rate, preferred: rate)
        }
    }

    private func savingPower() -> Bool {
        let process = ProcessInfo.processInfo
        return process.isLowPowerModeEnabled || process.thermalState.rawValue >= ProcessInfo.ThermalState.serious.rawValue
    }

    // ---------- drawing size ----------

    public override func setFrameSize(_ size: NSSize) {
        super.setFrameSize(size)
        fit()
    }

    public override func viewDidChangeBackingProperties() {
        super.viewDidChangeBackingProperties()
        fit()
    }

    private func fit() {
        let density = window?.backingScaleFactor ?? 2, scale = density * SCALES[scaleIndex]
        let size = CGSize(width: max(2, (bounds.width * scale).rounded()), height: max(2, (bounds.height * scale).rounded()))
        canvas.contentsScale = density
        if canvas.drawableSize != size { canvas.drawableSize = size }
    }

    /// Steps the size down when the GPU cannot keep up, and back up after a long easy spell.
    private func tune(gpuTime: Double) {
        guard let rate = link?.preferredFrameRateRange.preferred, rate > 0 else { return }
        let load = gpuTime * Double(rate)                       // share of each frame's time spent drawing
        slow = load > 0.85 ? slow + 1 : max(0, slow - 1)
        quick = load < 0.35 ? quick + 1 : 0
        if slow > 30, scaleIndex < SCALES.count - 1 { scaleIndex += 1 }
        else if quick > 1800, scaleIndex > 0 { scaleIndex -= 1 }
        else { return }
        slow = 0
        quick = 0
        fit()
    }

    // ---------- one frame ----------

    fileprivate func tick(_ link: CADisplayLink) {
        guard let renderer = Self.renderer, let director else { return }
        let now = link.targetTimestamp, elapsed = lastFrame == 0 ? 0 : min(0.1, max(0, now - lastFrame))
        guard inFlight.wait(timeout: .now()) == .success else { return }       // still busy with the last two: skip this one
        var handedOver = false
        defer { if !handedOver { inFlight.signal() } }

        let size = canvas.drawableSize
        director.pack(width: Int(size.width), height: Int(size.height))
        guard let shader = renderer.shader(for: director.key) else {           // black until the first one is built. Later, the last picture stays while one is not ready
            if renderer.gaveUp(on: director.key) { director.advance(by: elapsed); lastFrame = now }        // go on to a moment that can be drawn
            return
        }
        guard let drawable = canvas.nextDrawable(), let commands = renderer.queue.makeCommandBuffer() else { return }
        renderer.draw(director.frame, with: shader, into: drawable.texture, commands: commands)
        commands.present(drawable)
        let busy = inFlight
        commands.addCompletedHandler { [weak self] done in
            busy.signal()
            let time = done.gpuEndTime - done.gpuStartTime
            DispatchQueue.main.async { self?.tune(gpuTime: time) }
        }
        commands.commit()
        handedOver = true
        framesDrawn += 1
        lastFrame = now
        director.advance(by: elapsed)
    }
}

/// A display link holds on to its target. This stands between, so that a view the system has dropped can go.
private final class Ticker: NSObject {
    private weak var view: KaleidoscopeView?
    init(_ view: KaleidoscopeView) { self.view = view }
    @objc func tick(_ link: CADisplayLink) {
        if let view { view.tick(link) } else { link.invalidate() }
    }
}

/// Keeps track of every copy of the screensaver in this process, because the system does not.
///
/// Since macOS 14 it no longer calls stopAnimation when a screensaver is dismissed, and it makes a new view each time one
/// starts. Left alone, the old ones would go on drawing unseen. So: listen for the dismissal, stop then, and end the
/// process that hosts us, which is the only way to be sure nothing is left behind. The system starts a new one when needed.
private final class Showings: NSObject {
    static let shared = Showings()
    private let views = NSHashTable<KaleidoscopeView>.weakObjects()
    private var leaving: DispatchWorkItem?

    private override init() {
        super.init()
        let center = DistributedNotificationCenter.default()
        for name in ["com.apple.screensaver.willstop", "com.apple.screensaver.didstop", "com.apple.screenIsUnlocked"] {
            // at once: otherwise they may be held back for as long as the process is not the one in front, which one that hosts a screensaver need not be
            center.addObserver(self, selector: #selector(heard(_:)), name: Notification.Name(name), object: nil, suspensionBehavior: .deliverImmediately)
        }
    }

    @objc private func heard(_ message: Notification) {
        let name = message.name.rawValue
        DispatchQueue.main.async { self.dismissed(name) }
    }

    func add(_ view: KaleidoscopeView) { views.add(view) }

    /// A new full-size showing replaces any older one on the same screen.
    func started(_ view: KaleidoscopeView) {
        guard !view.isPreview else { return }
        leaving?.cancel()
        leaving = nil
        for other in views.allObjects where other !== view && !other.isPreview {
            if other.window == nil || (other.window?.screen == view.window?.screen && other.bounds.size == view.bounds.size) { other.halt() }
        }
    }

    private func dismissed(_ reason: String) {
        let full = views.allObjects.filter { !$0.isPreview }
        guard !full.isEmpty else { return }
        log.notice("dismissed by \(reason)")
        full.forEach { $0.halt() }
        guard ProcessInfo.processInfo.processName.hasPrefix("legacyScreenSaver"), leaving == nil else { return }
        let leave = DispatchWorkItem { exit(0) }
        leaving = leave
        DispatchQueue.main.asyncAfter(deadline: .now() + 2, execute: leave)     // long enough for the fade back to the desktop
    }
}
