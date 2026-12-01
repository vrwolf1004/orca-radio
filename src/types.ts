// 플러그인 타입 정의. 패널(src/panel.ts)과 워커(src/worker.ts)가 함께 사용한다.

export interface PlayerStatus {
  state: 'playing' | 'stopped'
  pid: number | null
  volume: number | null
  lastError: string | null
  lastErrorTime: number
}

export interface PlayRequest {
  url: string
  volume: number
}

export interface PlayResponse {
  volume: number | null
}

export interface VolumeRequest {
  value: number
}

export interface StatusResponse extends PlayerStatus {}

// 워커 요청 핸들러: 입력과 출력을 명시적으로 정의
export type RequestHandler<T = unknown, R = unknown> = (input: T) => Promise<R> | R
