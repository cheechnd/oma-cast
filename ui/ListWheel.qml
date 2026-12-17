import QtQuick

WheelHandler {
  id: wheel

  required property ListView view
  required property real rowHeight
  signal scrolling()

  acceptedDevices: PointerDevice.Mouse | PointerDevice.TouchPad
  target: null

  function scroll(pixels, angle) {
    // Omarchy's default Hyprland touchpad factor is 0.4 on layer surfaces.
    // Wayland can deliver touchpad pixels through a mouse device.
    var delta = pixels ? pixels / 0.4 : angle / 120 * wheel.rowHeight * 3
    if (!delta) return false
    var list = wheel.view
    list.cancelFlick()
    // Jumping through variable-height delegates can shift the list origin.
    var top = list.originY
    var bottom = top + Math.max(0, list.contentHeight - list.height)
    var next = Math.max(top, Math.min(bottom, list.contentY - delta))
    if (next !== list.contentY) {
      wheel.scrolling()
      list.contentY = next
    }
    return true
  }

  onWheel: function(event) {
    event.accepted = wheel.scroll(event.pixelDelta.y, event.angleDelta.y)
  }
}
