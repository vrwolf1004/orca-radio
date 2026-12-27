// 순수 계산과 입력 검증. 패널(src/panel.ts)과 워커(src/worker.ts)가 함께 쓰고, tests/logic.test.ts 로 검증한다.

export const FREQ_MIN = 89.1
export const FREQ_MAX = 108.0

// 바늘 위치(%): 주파수를 눈금 범위(FREQ_MIN~FREQ_MAX)의 비율로 놓는다.
export function needleLeftPercent(freq: number): number {
  return ((freq - FREQ_MIN) / (FREQ_MAX - FREQ_MIN)) * 100
}

// 신뢰 경계: 패널에서 온 값은 http(s) 주소만 통과시킨다. 아니면 null.
// 로컬호스트, file:// 등 위험한 주소는 필터링한다.
export function validUrl(value: unknown): string | null {
  if (typeof value !== 'string') return null
  if (!/^https?:\/\//.test(value)) return null
  
  // 로컬호스트 차단
  if (/^https?:\/\/(localhost|127\.|192\.168\.|10\.|172\.(1[6-9]|2[0-9]|3[01])\.)/i.test(value)) {
    return null
  }
  
  // URL 길이 제한 (버퍼 오버플로우 방지, 일반적으로 2048 이상은 비정상)
  if (value.length > 2048) return null
  
  return value
}

// 0~1 사이 숫자만 통과. 문자열이나 범위 밖은 null.
export function validVolume(value: unknown): number | null {
  return typeof value === 'number' && value >= 0 && value <= 1 ? value : null
}

// 키보드 볼륨 조절: 0~1 범위에 맞추고 부동소수 오차를 0.01 단위로 정리한다.
export function stepVolume(current: number, delta: number): number {
  return Math.min(1, Math.max(0, Math.round((current + delta) * 100) / 100))
}

// 도움말이나 mpv 모달이 떠 있으면 재생, 볼륨, 방송 이동 키를 막는다. F2 와 Ctrl+H 는 막지 않는다.
const OVERLAY_BLOCKED_KEYS = ['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', ' ']
export function isBlockedByOverlay(key: string, overlayOpen: boolean): boolean {
  return overlayOpen && OVERLAY_BLOCKED_KEYS.includes(key)
}

// task 가 ms 안에 끝나면 끝난 뒤 resolve 한다. 끝나지 않으면 onTimeout 을 부르고 resolve 한다.
// 실패(reject)도 끝난 것으로 본다. 기다리는 쪽이 영원히 멈추지 않게 하는 용도다.
export function settleWithin(task: Promise<void>, ms: number, onTimeout: () => void): Promise<void> {
  return new Promise((resolve) => {
    const timer = setTimeout(() => {
      onTimeout()
      resolve()
    }, ms)
    const done = () => {
      clearTimeout(timer)
      resolve()
    }
    task.then(done, done)
  })
}
