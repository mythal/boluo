import assert from 'node:assert/strict'
import { afterEach, test } from 'node:test'

import { listSystem } from './listSystem'
import { UP } from './stateFlagsSystem'
import * as u from './urx'

import type { ListState } from './listStateSystem'

const originalNavigator = Object.getOwnPropertyDescriptor(globalThis, 'navigator')
const originalRequestAnimationFrame = globalThis.requestAnimationFrame

afterEach(() => {
  if (originalNavigator) {
    Object.defineProperty(globalThis, 'navigator', originalNavigator)
  } else {
    Reflect.deleteProperty(globalThis, 'navigator')
  }
  globalThis.requestAnimationFrame = originalRequestAnimationFrame
})

function listState(totalHeight: number): ListState {
  return {
    bottom: totalHeight,
    firstItemIndex: 0,
    items: [{ index: 5, offset: totalHeight - 50, originalIndex: 5, size: 50 }],
    offsetBottom: 0,
    offsetTop: totalHeight - 50,
    top: totalHeight - 50,
    topItems: [],
    topListHeight: 0,
    totalCount: 10,
  }
}

function useIPadOSNavigator() {
  Object.defineProperty(globalThis, 'navigator', {
    configurable: true,
    value: {
      maxTouchPoints: 5,
      userAgent:
        'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1',
    },
  })
}

function useAnimationFrameQueue() {
  const callbacks: FrameRequestCallback[] = []
  globalThis.requestAnimationFrame = (callback: FrameRequestCallback) => {
    callbacks.push(callback)
    return callbacks.length
  }
  return {
    flush() {
      const callback = callbacks.shift()
      assert.ok(callback, 'expected a queued animation frame')
      callback!(performance.now())
    },
  }
}

function startUpwardMeasurementChange() {
  const system = u.init(listSystem)
  u.publish(system.scrollTop, 50)
  u.publish(system.scrollDirection, UP)
  u.publish(system.isScrolling, true)
  u.publish(system.listState, listState(1_000))
  u.publish(system.listState, listState(1_100))
  return system
}

test('keeps immediate upward correction outside iOS', () => {
  Object.defineProperty(globalThis, 'navigator', {
    configurable: true,
    value: {
      maxTouchPoints: 0,
      userAgent: 'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 Chrome/140.0.0.0 Safari/537.36',
    },
  })
  const system = u.init(listSystem)
  const scrollByOffsets: number[] = []
  u.subscribe(system.scrollBy, ({ top }) => {
    if (top !== undefined) {
      scrollByOffsets.push(top)
    }
  })

  u.publish(system.scrollTop, 50)
  u.publish(system.scrollDirection, UP)
  u.publish(system.isScrolling, true)
  u.publish(system.listState, listState(1_000))
  u.publish(system.listState, listState(1_100))

  assert.deepEqual(scrollByOffsets, [100])
  assert.equal(u.getValue(system.deviation), 0)
  assert.equal(u.getValue(system.iosScrollFixInProgress), false)
})

test('corrects changes above the visible item without following growth below it', () => {
  const system = u.init(listSystem)
  const offsets: (number | undefined)[] = []
  u.subscribe(system.scrollBy, ({ top }) => offsets.push(top))

  const measuredList = (growthAbove: number, growthBelow: number): ListState => {
    const bottom = 1050 + growthAbove + growthBelow
    return {
      ...listState(bottom),
      items: [
        { index: 5, offset: 900, originalIndex: 5, size: 50 + growthAbove },
        { index: 6, offset: 950 + growthAbove, originalIndex: 6, size: 50 },
        { index: 7, offset: 1000 + growthAbove, originalIndex: 7, size: 50 + growthBelow },
      ],
      offsetTop: 900,
      top: 900,
    }
  }

  u.publish(system.scrollTop, 975)
  u.publish(system.scrollDirection, UP)
  u.publish(system.listState, measuredList(0, 0))
  u.publish(system.listState, measuredList(0, 200))
  assert.deepEqual(offsets, [])

  u.publish(system.listState, measuredList(25, 175))
  assert.deepEqual(offsets, [25])
})

test('defers iPadOS upward correction until scrolling stops', async () => {
  useIPadOSNavigator()
  const animationFrames = useAnimationFrameQueue()
  const system = startUpwardMeasurementChange()
  const events: string[] = []

  u.subscribe(system.deviation, (value) => {
    events.push(`deviation:${value}`)
  })
  u.subscribe(system.scrollBy, ({ top }) => {
    events.push(`scrollBy:${top}`)
  })

  assert.equal(u.getValue(system.deviation), -100)
  assert.deepEqual(events, ['deviation:-100'])

  u.publish(system.isScrolling, false)
  await new Promise((resolve) => setTimeout(resolve, 5))

  assert.deepEqual(events, ['deviation:-100'])
  assert.equal(u.getValue(system.iosScrollFixInProgress), true)

  animationFrames.flush()
  assert.deepEqual(events, ['deviation:-100', 'scrollBy:100', 'deviation:0'])

  animationFrames.flush()
  assert.equal(u.getValue(system.iosScrollFixInProgress), false)
})

test('normalizes a deferred correction that reaches the top edge', async () => {
  useIPadOSNavigator()
  useAnimationFrameQueue()
  const system = startUpwardMeasurementChange()
  const scrollTargets: number[] = []

  u.subscribe(system.scrollTo, ({ top }) => {
    if (top !== undefined) {
      scrollTargets.push(top)
    }
  })

  u.publish(system.scrollTop, 0)

  assert.equal(u.getValue(system.deviation), 0)
  assert.equal(u.getValue(system.iosScrollFixInProgress), true)

  await new Promise((resolve) => setTimeout(resolve, 0))

  assert.deepEqual(scrollTargets, [0])
  assert.equal(u.getValue(system.iosScrollFixInProgress), false)
})

test('corrects growth above that pushes the visible item past the rendered items', () => {
  const system = u.init(listSystem)
  const offsets: (number | undefined)[] = []
  u.subscribe(system.scrollBy, ({ top }) => offsets.push(top))

  u.publish(system.propsReady, true)
  u.publish(system.totalCount, 40)
  u.publish(system.sizeRanges, [{ endIndex: 39, size: 50, startIndex: 0 }])
  u.publish(system.viewportHeight, 100)
  u.publish(system.scrollContainerState, { scrollHeight: 2_000, scrollTop: 1_000, viewportHeight: 100 })
  // Scrolling up: item 19 at 950 is cut by the top edge, item 20 at 1000 is the first fully in view.
  u.publish(system.scrollContainerState, { scrollHeight: 2_000, scrollTop: 975, viewportHeight: 100 })
  assert.ok(u.getValue(system.listState).items.some((item) => item.originalIndex === 20))

  // Item 19 is measured 100px taller, which moves item 20 to 1100, below the rendered items.
  u.publish(system.sizeRanges, [{ endIndex: 19, size: 150, startIndex: 19 }])
  assert.ok(!u.getValue(system.listState).items.some((item) => item.originalIndex === 20))

  assert.deepEqual(offsets, [100])
})

function uniformList(scrollTop: number) {
  const system = u.init(listSystem)
  const offsets: (number | undefined)[] = []
  u.subscribe(system.scrollBy, ({ top }) => offsets.push(top))

  u.publish(system.propsReady, true)
  u.publish(system.totalCount, 40)
  u.publish(system.sizeRanges, [{ endIndex: 39, size: 50, startIndex: 0 }])
  u.publish(system.viewportHeight, 100)
  u.publish(system.scrollContainerState, { scrollHeight: 2_000, scrollTop: scrollTop + 25, viewportHeight: 100 })
  u.publish(system.scrollContainerState, { scrollHeight: 2_000, scrollTop, viewportHeight: 100 })
  return { offsets, system }
}

test('corrects a second growth above before the first correction is reported', () => {
  const { offsets, system } = uniformList(975)

  // The scroll position is not reported between the two measurements.
  u.publish(system.sizeRanges, [{ endIndex: 19, size: 150, startIndex: 19 }])
  u.publish(system.sizeRanges, [{ endIndex: 19, size: 200, startIndex: 19 }])

  assert.deepEqual(offsets, [100, 50])
})

test('corrects growth of an item that fills the viewport while scrolling up', () => {
  const { offsets, system } = uniformList(1_000)
  // Item 19 at 950 fills the viewport from 1000 to 1100.
  u.publish(system.sizeRanges, [{ endIndex: 19, size: 300, startIndex: 19 }])
  u.publish(system.scrollContainerState, { scrollHeight: 2_250, scrollTop: 1_000, viewportHeight: 100 })
  assert.ok(!u.getValue(system.listState).items.some((item) => item.offset >= 1_000))
  offsets.length = 0

  // Its content above the viewport grows, as when first measured while scrolling up.
  u.publish(system.sizeRanges, [{ endIndex: 19, size: 330, startIndex: 19 }])

  assert.deepEqual(offsets, [30])
})
