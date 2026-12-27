// 실행: node --test tests/logic.test.ts  (Node 24 의 타입 제거 기능 사용, 빌드 없음)
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { FREQ_MAX, FREQ_MIN, isBlockedByOverlay, needleLeftPercent, settleWithin, stepVolume, validUrl, validVolume } from '../src/logic.ts'
import { STATIONS } from '../src/stations.ts'

test('바늘: 눈금 양 끝과 가운데', () => {
  assert.equal(needleLeftPercent(FREQ_MIN), 0)
  assert.equal(needleLeftPercent(FREQ_MAX), 100)
  assert.ok(Math.abs(needleLeftPercent((FREQ_MIN + FREQ_MAX) / 2) - 50) < 1e-9)
})

test('바늘: 방송 주파수는 모두 눈금 안', () => {
  for (const s of STATIONS) {
    const left = needleLeftPercent(s.freq)
    assert.ok(left >= 0 && left <= 100, `${s.name} ${left}`)
  }
})

test('url: http(s) 만 통과, 그 밖은 invalid', () => {
  assert.equal(validUrl('https://example.com/a.mp3'), 'https://example.com/a.mp3')
  assert.equal(validUrl('http://example.com/a.mp3'), 'http://example.com/a.mp3')
  assert.equal(validUrl('ftp://example.com/a'), null)
  assert.equal(validUrl('file:///C:/x.mp3'), null)
  assert.equal(validUrl(''), null)
  assert.equal(validUrl(undefined), null)
  assert.equal(validUrl(42), null)
})

test('volume: 0~1 숫자만 통과, 문자열과 범위 밖은 invalid', () => {
  assert.equal(validVolume(0), 0)
  assert.equal(validVolume(1), 1)
  assert.equal(validVolume(0.5), 0.5)
  assert.equal(validVolume(-0.01), null)
  assert.equal(validVolume(1.01), null)
  assert.equal(validVolume('0.5'), null)
  assert.equal(validVolume(null), null)
  assert.equal(validVolume(undefined), null)
  assert.equal(validVolume(NaN), null)
})

test('키보드 볼륨: 0.05 단위로 움직이고 0~1 에서 멈춘다', () => {
  assert.equal(stepVolume(0.8, 0.05), 0.85)
  assert.equal(stepVolume(0.8, -0.05), 0.75)
  assert.equal(stepVolume(0.98, 0.05), 1)
  assert.equal(stepVolume(0.02, -0.05), 0)
  assert.equal(stepVolume(0.1, 0.05), 0.15)
})

test('방송 목록: 이름, http(s) 주소, 주파수 범위, 개수 28', () => {
  assert.equal(STATIONS.length, 28)
  for (const s of STATIONS) {
    assert.ok(s.name.trim().length > 0, 'name')
    assert.ok(/^https?:\/\//.test(s.url), `url ${s.url}`)
    assert.ok(s.freq >= FREQ_MIN && s.freq <= FREQ_MAX, `freq ${s.freq}`)
  }
})

test('오버레이: 도움말이나 모달이 떠 있으면 재생, 볼륨, 방송 이동 키를 막는다', () => {
  for (const key of ['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', ' ']) {
    assert.equal(isBlockedByOverlay(key, true), true, `${key} 는 막혀야 한다`)
    assert.equal(isBlockedByOverlay(key, false), false, `${key} 는 닫혀 있으면 통과`)
  }
})

test('오버레이: F2 와 다른 키는 떠 있어도 막지 않는다', () => {
  for (const key of ['F2', 'h', 'Enter', 'Escape']) {
    assert.equal(isBlockedByOverlay(key, true), false, `${key} 는 막지 않는다`)
  }
})

test('settleWithin: 기한 안에 끝나면 onTimeout 을 부르지 않는다', async () => {
  let timedOut = false
  await settleWithin(Promise.resolve(), 500, () => { timedOut = true })
  assert.equal(timedOut, false)
})

test('settleWithin: 끝나지 않으면 onTimeout 을 한 번 부르고 resolve 한다', async () => {
  let timedOut = 0
  await settleWithin(new Promise<void>(() => {}), 20, () => { timedOut += 1 })
  assert.equal(timedOut, 1)
})

test('settleWithin: 실패(reject)도 끝난 것으로 보고 onTimeout 은 부르지 않는다', async () => {
  let timedOut = false
  await settleWithin(Promise.reject(new Error('boom')), 500, () => { timedOut = true })
  assert.equal(timedOut, false)
})
