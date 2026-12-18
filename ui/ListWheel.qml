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

  function stop() { glide.stop() }

  function scroll(pixels, angle) {
    // Wayland can deliver touchpad pixels through a mouse device.
    var delta = pixels ? pixels * 3.5 : angle / 120 * wheel.rowHeight * 3
    if (!delta) return false
    var list = wheel.view
    var pending = glide.running ? glide.to - list.contentY : 0
    glide.stop()
    if (pixels && pending * delta < 0) delta -= pending
    if (list.flicking) list.cancelFlick()
    // Jumping through variable-height delegates can shift the list origin.
    var top = list.originY
    var bottom = top + Math.max(0, list.contentHeight - list.height)
    var next = Math.max(top, Math.min(bottom, list.contentY - delta))
    if (next !== list.contentY) {
      wheel.scrolling()
      if (pixels && Math.abs(next - list.contentY) > 1) {
        list.contentY += (next - list.contentY) * 0.4
        glide.to = next
        glide.start()
      } else list.contentY = next
    }
    return true
  }

  onWheel: function(event) {
    event.accepted = wheel.scroll(event.pixelDelta.y, event.angleDelta.y)
  }
}
