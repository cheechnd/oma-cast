import QtQuick

WheelHandler {
  id: wheel

  required property ListView view
  required property real rowHeight
  signal scrolling()

  acceptedDevices: PointerDevice.Mouse | PointerDevice.TouchPad
  target: null

  // Move immediately, then spread the rest over a few frames. Keep pending
  // distance between touchpad events, but drop it on direction changes.
  property NumberAnimation glide: NumberAnimation {
    target: wheel.view
    property: "contentY"
    duration: 50
    easing.type: Easing.OutQuad
  }

  // Wayland can omit ScrollEnd. Estimate release speed over recent samples
  // and fall back to a short idle interval when no end event arrives.
  property real lastTime: 0
  property real velocity: 0
  property real travel: 0
  property Timer release: Timer {
    interval: 48
    onTriggered: wheel.finishSwipe()
  }
  property NumberAnimation coast: NumberAnimation {
    target: wheel.view
    property: "contentY"
    easing.type: Easing.OutQuad
  }

  function resetSwipe() {
    release.stop()
    velocity = travel = lastTime = 0
  }

  function stop() {
    resetSwipe()
    glide.stop()
    coast.stop()
  }

  function track(delta, now) {
    var dt = now - lastTime
    if (!lastTime || dt > release.interval || travel * delta < 0) {
      velocity = 0
      travel = delta
    } else {
      travel += delta
      // Smooth over roughly 32 ms, including events delivered in one frame.
      velocity = (velocity * 32 + delta * 1000) / (32 + dt)
    }
    lastTime = now
    release.restart()
  }

  function finishSwipe() {
    var speed = Math.min(10000, Math.abs(velocity) - 900)
    var direction = travel < 0 ? 1 : -1
    var distance = Math.abs(travel)
    resetSwipe()
    if (speed < 500 || distance < rowHeight * 2) return
    var list = wheel.view
    var top = list.originY
    var bottom = top + Math.max(0, list.contentHeight - list.height)
    var start = glide.running ? glide.to : list.contentY
    var duration = Math.min(900, speed / 10)
    var end = start + direction * speed * duration / 2000
    coast.to = Math.max(top, Math.min(bottom, end))
    // Shorten the animation near an edge so it doesn't crawl to a stop.
    coast.duration = Math.min(duration, 2000 * Math.abs(coast.to - list.contentY) / speed)
    glide.stop()
    coast.start()
  }

  function scroll(pixels, angle, phase, now) {
    if (phase === Qt.ScrollBegin) stop()
    // A phased gesture can have only angle deltas. Ordinary wheel notches
    // have no phase and should always move exactly three rows.
    var gesture = pixels || phase === Qt.ScrollBegin || phase === Qt.ScrollUpdate || phase === Qt.ScrollMomentum || phase === Qt.ScrollEnd
    var delta = pixels ? pixels * 4.2 : angle / 120 * wheel.rowHeight * 3
    if (!delta) {
      if (phase === Qt.ScrollEnd) finishSwipe()
      return phase === Qt.ScrollEnd || phase === Qt.ScrollBegin
    }
    coast.stop()
    // Keep flick velocity independent of the direct scrolling sensitivity.
    if (gesture && phase !== Qt.ScrollMomentum)
      track(pixels ? pixels * 7 : delta, now === undefined ? Date.now() : now)
    else resetSwipe()
    var list = wheel.view
    var pending = glide.running ? glide.to - list.contentY : 0
    glide.stop()
    if (gesture && pending * delta < 0) delta -= pending
    if (list.flicking) list.cancelFlick()
    // Jumping through variable-height delegates can shift the list origin.
    var top = list.originY
    var bottom = top + Math.max(0, list.contentHeight - list.height)
    var next = Math.max(top, Math.min(bottom, list.contentY - delta))
    if (next !== list.contentY) {
      wheel.scrolling()
      if (gesture && Math.abs(next - list.contentY) > 1) {
        list.contentY += (next - list.contentY) * 0.4
        glide.to = next
        glide.start()
      } else list.contentY = next
    }
    if (phase === Qt.ScrollEnd) finishSwipe()
    return true
  }

  onWheel: function(event) {
    event.accepted = wheel.scroll(event.pixelDelta.y, event.angleDelta.y, event.phase)
  }
}
