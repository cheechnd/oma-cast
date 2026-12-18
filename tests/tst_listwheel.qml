import QtQuick
import QtTest
import "../ui" as Ui

TestCase {
  name: "ListWheel"
  when: windowShown
  width: 500
  height: 350
  visible: true

  ListView {
    id: list
    anchors.fill: parent
    boundsBehavior: Flickable.StopAtBounds
    cacheBuffer: 320
    reuseItems: true
    model: 200
    delegate: Item {
      required property int index
      width: list.width
      height: index % 10 === 0 ? 30 : 42
    }
    Ui.ListWheel { id: wheel; view: list; rowHeight: 42 }
  }

  function init() {
    wheel.stop()
    list.model = 200
    list.forceLayout()
    list.positionViewAtBeginning()
    wait(30)
  }

  function test_wheelAndTouchpad() {
    var start = list.contentY
    mouseWheel(list, 100, 100, 0, -120)
    compare(list.contentY, start + 126)
    verify(wheel.scroll(-25, -12))
    verify(list.contentY > start + 126 && list.contentY < start + 231)
    verify(!wheel.scroll(0, 0))
    tryCompare(list, "contentY", start + 231)
  }

  function test_touchpadBurstAndInterruption() {
    var start = list.contentY
    for (var i = 0; i < 5; i++) wheel.scroll(-4, 0, Qt.ScrollUpdate, 100 + i * 36)
    tryCompare(list, "contentY", start + 84)
    wheel.scroll(-10, 0)
    var beforeReverse = list.contentY
    wheel.scroll(4, 0)
    verify(list.contentY < beforeReverse)
    wheel.stop()
    list.positionViewAtBeginning()
    wait(100)
    compare(list.contentY, list.originY)
  }

  function fastSwipe() {
    for (var i = 0; i < 8; i++)
      wheel.scroll(-12, 0, Qt.ScrollUpdate, 100 + i * 10)
  }

  function test_fastSwipeCoastsThroughCommands() {
    list.model = 400
    list.forceLayout()
    var start = list.contentY
    fastSwipe()
    verify(wheel.scroll(0, 0, Qt.ScrollEnd))
    verify(wheel.coast.running)
    tryVerify(function() { return !wheel.coast.running }, 1500)
    verify(list.contentY - start > 5 * list.height)
    verify(!list.atYEnd)
  }

  function test_missingEndAndReversal() {
    fastSwipe()
    tryVerify(function() { return wheel.coast.running })
    wait(80)
    var before = list.contentY
    wheel.scroll(3, 0)
    verify(!wheel.coast.running)
    wait(100)
    verify(list.contentY < before)
  }

  function test_angleOnlyGestureAndMouseInterruption() {
    for (var i = 0; i < 8; i++)
      wheel.scroll(0, -60, Qt.ScrollUpdate, 100 + i * 10)
    wheel.scroll(0, 0, Qt.ScrollEnd)
    verify(wheel.coast.running)
    wait(80)
    var before = list.contentY
    mouseWheel(list, 100, 100, 0, -120)
    wait(100)
    fuzzyCompare(list.contentY, before + 126, 0.5)
  }

  function test_stopCancelsMomentum() {
    fastSwipe()
    wheel.finishSwipe()
    wait(70)
    wheel.stop()
    var stopped = list.contentY
    wait(100)
    compare(list.contentY, stopped)
  }

  function test_systemMomentumDoesNotCoastTwice() {
    fastSwipe()
    wheel.scroll(-3, 0, Qt.ScrollMomentum)
    wheel.scroll(0, 0, Qt.ScrollEnd)
    wait(80)
    verify(!wheel.coast.running)
  }

  function test_jumpThenScroll() {
    list.positionViewAtIndex(130, ListView.Contain)
    wait(40)
    for (var i = 0; i < 4; i++) {
      wheel.scroll(0, 3600)
      wait(25)
    }
    compare(list.contentY, list.originY)
    verify(list.atYBeginning)
    for (var j = 0; j < 4; j++) {
      wheel.scroll(0, -3600)
      wait(25)
    }
    verify(list.atYEnd)
    compare(list.contentY, list.originY + list.contentHeight - list.height)
  }

  function test_shortList() {
    list.model = 2
    list.forceLayout()
    wheel.scroll(0, -120)
    compare(list.contentY, list.originY)
  }
}
