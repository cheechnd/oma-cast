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
    list.model = 200
    list.forceLayout()
    list.positionViewAtBeginning()
    wait(30)
  }

  function test_wheelAndTouchpad() {
    var start = list.contentY
    mouseWheel(list, 100, 100, 0, -120)
    compare(list.contentY, start + 126)
    verify(wheel.scroll(-10, -12))
    verify(list.contentY > start + 126 && list.contentY < start + 161)
    verify(!wheel.scroll(0, 0))
    tryCompare(list, "contentY", start + 161)
  }

  function test_touchpadBurstAndInterruption() {
    var start = list.contentY
    for (var i = 0; i < 5; i++) wheel.scroll(-4, 0)
    tryCompare(list, "contentY", start + 70)
    wheel.scroll(-10, 0)
    var beforeReverse = list.contentY
    wheel.scroll(4, 0)
    verify(list.contentY < beforeReverse)
    wheel.stop()
    list.positionViewAtBeginning()
    wait(100)
    compare(list.contentY, list.originY)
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
