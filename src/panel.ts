// 사이드바 라디오 패널 로직. 재생은 워커(src/worker.ts)가 띄운 mpv 가 맡는다. 패널은 요청만 보낸다.
// 요소 id 는 panel/index.html 과의 계약이다. 바꾸면 panel/index.html 도 같이 바꾼다.

import { STATIONS, type Station } from './stations'
import { isBlockedByOverlay, needleLeftPercent, stepVolume } from './logic'
import { applyI18n, cycleLang, t, type Key } from './i18n'
import type { PlayerStatus, PlayRequest, PlayResponse, VolumeRequest, StatusResponse } from './types'

// 패널 프레임의 orca 전역 (sandboxed-ui). 워커의 orca.panels.handle(name) 을 부른다.
declare const orca: {
  plugin: { request(name: string, input?: unknown): Promise<unknown> }
  storage?: { get(key: string): Promise<unknown>; set(key: string, value: unknown): Promise<void> }
}

// 개발 모드: 콘솔 로깅 활성화
const DEBUG = false

const KEY_VOLUME_STEP = 0.05
const DEFAULT_VOLUME = 0.8
const POLL_MS = 1000
// 재생 요청 뒤 mpv 가 뜨기까지 기다려 주는 시간. 이 안에는 '오류'로 바꾸지 않는다.
const START_GRACE_MS = 3000

function byId<T extends HTMLElement>(id: string): T {
  const el = document.getElementById(id)
  if (!el) throw new Error(`panel element #${id} not found`)
  return el as T
}

function byClass<T extends HTMLElement>(selector: string): T {
  const el = document.querySelector<T>(selector)
  if (!el) throw new Error(`panel element ${selector} not found`)
  return el
}

const playButton = byId<HTMLButtonElement>('play')
const stopButton = byId<HTMLButtonElement>('stop')
const prevButton = byId<HTMLButtonElement>('prev')
const nextButton = byId<HTMLButtonElement>('next')
const volumeInput = byId<HTMLInputElement>('volume')
const stationName = byId<HTMLElement>('station-name')
const statusText = byId<HTMLElement>('status')
const errorMsg = byId<HTMLElement>('error-msg')
const channelToggle = byId<HTMLButtonElement>('channel-toggle')
const channelDrawer = byId<HTMLElement>('channel-drawer')
const channelWindow = byId<HTMLElement>('channel-window')
const stationList = byId<HTMLUListElement>('station-list')
const radio = byClass<HTMLElement>('.radio')
const needle = byClass<HTMLElement>('.needle')

// 상태 관리: 단일 객체로 통합하여 불일치 방지
const playerState = {
  currentIndex: 0,
  wantPlaying: false,
  playStartedAt: 0,
}

let listItems: HTMLElement[] = []
let statusKey: Key = 'status.stopped'

function currentStation(): Station {
  return STATIONS[playerState.currentIndex]
}

function renderStationList(): void {
  stationList.replaceChildren()
  // DocumentFragment 사용으로 DOM 조작 횟수 최소화 (repaint/reflow 감소)
  const fragment = document.createDocumentFragment()
  listItems = STATIONS.map((station, i) => {
    const li = document.createElement('li')
    const button = document.createElement('button')
    button.type = 'button'
    const name = document.createElement('span')
    name.textContent = station.name
    const freq = document.createElement('span')
    freq.textContent = station.freq.toFixed(1)
    button.append(name, freq)
    button.addEventListener('click', () => {
      setWindowOpen(false)
      choose(i)
    })
    li.append(button)
    fragment.append(li)
    return li
  })
  stationList.append(fragment)
}

function isWindowOpen(): boolean {
  return channelDrawer.classList.contains('is-open')
}

function setWindowOpen(open: boolean): void {
  channelDrawer.classList.toggle('is-open', open)
  channelToggle.setAttribute('aria-expanded', String(open))
  if (open) updateHighlights()
}

function toggleWindow(): void {
  setWindowOpen(!isWindowOpen())
}

function updateHighlights(): void {
  listItems.forEach((li, i) => {
    const isActive = i === playerState.currentIndex
    li.classList.toggle('is-active', isActive)
    // 현재 방송을 aria-current="page"로 표시 (스크린 리더 대응)
    if (isActive) {
      li.setAttribute('aria-current', 'page')
    } else {
      li.removeAttribute('aria-current')
    }
  })
}

function renderStation(): void {
  stationName.textContent = currentStation().name
  needle.style.left = `${needleLeftPercent(currentStation().freq)}%`
  updateHighlights()
}

function setStatus(key: Key): void {
  statusKey = key
  statusText.textContent = t(key)
  // 상태가 바뀌면 이전 에러 메시지 제거
  if (key !== 'status.error') {
    errorMsg.textContent = ''
  }
  // 개발 모드: 상태 전환 로깅
  if (DEBUG) console.log(`[Status] ${key}`)
}

function setErrorMessage(message: string): void {
  errorMsg.textContent = message
}

function changeLang(): void {
  cycleLang()
  applyI18n()
  statusText.textContent = t(statusKey)
}

function setPlayingUi(playing: boolean): void {
  radio.classList.toggle('is-playing', playing)
}

// 워커 요청: 타입별 호출 함수
async function callPlay(input: PlayRequest): Promise<PlayResponse> {
  return (await orca.plugin.request('play', input)) as PlayResponse
}

async function callStop(): Promise<void> {
  await orca.plugin.request('stop')
}

async function callVolume(input: VolumeRequest): Promise<boolean> {
  return (await orca.plugin.request('volume', input)) as boolean
}

async function callStatus(): Promise<StatusResponse> {
  return (await orca.plugin.request('status')) as StatusResponse
}

// 워커 요청. 실패하면 상태를 '오류'로 두고, 사용자에게 에러 메시지를 표시한다.
async function call<T = unknown>(name: string, input?: unknown): Promise<T> {
  try {
    return (await orca.plugin.request(name, input)) as T
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error)
    console.error(`radio: ${name} 실패`, error)
    setStatus('status.error')
    setErrorMessage(message)
    throw error
  }
}

// mpv 설치 안내 모달. 닫기: 오른쪽 아래 닫기 버튼 또는 Esc.
const MPV_INSTALL_URL = 'https://mpv.io/installation/'
const mpvModal = byId<HTMLElement>('mpv-modal')
byId<HTMLButtonElement>('mpv-modal-close').addEventListener('click', () => { mpvModal.hidden = true })
// 설치 페이지 링크는 Orca 가 기본 브라우저로 연다 (사용자 클릭이 있어야 동작). 호스트가 없으면 링크 주소가 그대로 보인다.
byId<HTMLAnchorElement>('mpv-link').addEventListener('click', (event) => {
  event.preventDefault()
  if (!orca.shell) return
  orca.shell.openExternal(MPV_INSTALL_URL).catch((error) => console.error('radio: 브라우저 열기 실패', error))
})
function showMpvModal(): void {
  mpvModal.hidden = false
}

// 재생을 시작할 때 슬라이더 값을 함께 보낸다. 워커가 mpv 에 적용한 실제 값을 돌려주면 슬라이더를 거기에 맞춘다.
async function play(): Promise<void> {
  playerState.wantPlaying = true
  playerState.playStartedAt = Date.now()
  setStatus('status.connecting')
  let reply: PlayResponse | undefined
  try {
    reply = await orca.plugin.request('play', { url: currentStation().url, volume: Number(volumeInput.value) }) as PlayResponse
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error)
    if (message.includes('mpv_not_found')) {
      // mpv 가 없으면 설치 방법을 모달로 알리고 멈춘다. 다음 방송으로 넘기지 않는다.
      playerState.wantPlaying = false
      setStatus('status.error')
      showMpvModal()
      console.error('radio: mpv 가 설치되어 있지 않음', error)
      return
    }
    console.error('radio: play 실패', error)
    setStatus('status.error')
    setErrorMessage(message)
  }
  if (reply?.volume !== null && typeof reply?.volume === 'number') {
    volumeInput.value = String(reply.volume)
  }
}

function togglePlay(): void {
  if (playerState.wantPlaying) void stop()
  else void play()
}

function setVolume(value: number): void {
  volumeInput.value = String(value)
  void call('volume', { value }).catch(() => undefined)
  // 볼륨 저장
  void saveState()
}

// Storage 에 현재 상태 저장 (방송국 인덱스, 볼륨)
async function saveState(): Promise<void> {
  if (!orca.storage) return
  try {
    await orca.storage.set('radio.state', {
      stationIndex: playerState.currentIndex,
      volume: Number(volumeInput.value),
    })
  } catch (error) {
    if (DEBUG) console.log('[Storage] save failed', error)
  }
}

// Storage 에서 저장된 상태 복구 (방송국 인덱스, 볼륨)
async function loadState(): Promise<void> {
  if (!orca.storage) return
  try {
    const state = await orca.storage.get('radio.state') as { stationIndex?: number; volume?: number } | null
    if (state?.stationIndex !== undefined && state.stationIndex >= 0 && state.stationIndex < STATIONS.length) {
      playerState.currentIndex = state.stationIndex
    }
    if (state?.volume !== undefined && state.volume >= 0 && state.volume <= 1) {
      volumeInput.value = String(state.volume)
    }
  } catch (error) {
    if (DEBUG) console.log('[Storage] load failed', error)
  }
}

async function stop(): Promise<void> {
  playerState.wantPlaying = false
  setPlayingUi(false)
  setStatus('status.stopped')
  await call('stop').catch(() => undefined)
}

// 이전/다음 조작. 재생 중이었다면 새 방송국을 바로 이어서 튼다 (워커가 이전 mpv 를 끝내고 새로 띄운다).
function selectStation(next: number): void {
  playerState.currentIndex = next
  renderStation()
  void saveState()
  if (playerState.wantPlaying) void play()
}

// 채널 창에서 고른 방송국은 재생 여부와 상관없이 바로 튼다.
function choose(next: number): void {
  playerState.currentIndex = next
  renderStation()
  void play()
}

function move(delta: number): void {
  selectStation((playerState.currentIndex + delta + STATIONS.length) % STATIONS.length)
}

// 워커 상태를 화면에 반영한다. 재생 중 여부는 mpv 프로세스가 살아 있는지로만 판정한다.
async function refreshStatus(): Promise<void> {
  let status: PlayerStatus
  try {
    status = (await orca.plugin.request('status')) as PlayerStatus
  } catch {
    return
  }
  if (status.state === 'playing') {
    playerState.wantPlaying = true
    setPlayingUi(true)
    setStatus('status.playing')
    return
  }
  setPlayingUi(false)
  if (!playerState.wantPlaying) {
    setStatus('status.stopped')
    return
  }
  // 재생을 요청했는데 mpv 가 없다: 뜨는 중이면 기다리고, 시간이 지나면 오류로 본다.
  if (Date.now() - playerState.playStartedAt > START_GRACE_MS) {
    playerState.wantPlaying = false
    setStatus('status.error')
    if (status.lastError) {
      setErrorMessage(status.lastError)
      console.error('radio: mpv 가 실행되지 않음', status.lastError)
    }
    // 재생 실패 시 다음 방송으로 자동 넘어가기
    setTimeout(() => {
      if (!playerState.wantPlaying && playerState.currentIndex < STATIONS.length) {
        move(1)
      }
    }, 2000)
  }
}

playButton.addEventListener('click', () => void play())
stopButton.addEventListener('click', () => void stop())
prevButton.addEventListener('click', () => move(-1))
nextButton.addEventListener('click', () => move(1))
channelToggle.addEventListener('click', toggleWindow)
volumeInput.addEventListener('input', () => {
  void call('volume', { value: Number(volumeInput.value) }).catch(() => undefined)
})
// 키보드: 입력 칸(볼륨 슬라이더 포함)에 포커스가 있으면 건드리지 않는다.
const helpEl = byId<HTMLElement>('help')
helpEl.addEventListener('click', () => { helpEl.hidden = true })
document.addEventListener('keydown', (event) => {
  const target = event.target as HTMLElement
  if (event.ctrlKey && event.key.toLowerCase() === 'h') {
    event.preventDefault()
    helpEl.hidden = !helpEl.hidden
    return
  }
  if (event.key === 'Escape' && !helpEl.hidden) helpEl.hidden = true
  if (event.key === 'Escape' && !mpvModal.hidden) mpvModal.hidden = true
  if (event.key === 'Escape' && isWindowOpen()) setWindowOpen(false)
  if (target.closest('input, textarea, select, [contenteditable]')) return
  // 도움말이나 mpv 모달이 떠 있으면 재생, 볼륨, 방송 이동 키를 무시한다.
  // 포커스가 재생 버튼에 있어도 Space 가 버튼 클릭으로 재생을 다시 시키지 않도록 기본 동작을 항상 막는다.
  if (isBlockedByOverlay(event.key, !helpEl.hidden || !mpvModal.hidden)) {
    event.preventDefault()
    return
  }
  switch (event.key) {
    case 'ArrowLeft': move(-1); break
    case 'ArrowRight': move(1); break
    case 'ArrowUp': setVolume(stepVolume(Number(volumeInput.value), KEY_VOLUME_STEP)); break
    case 'ArrowDown': setVolume(stepVolume(Number(volumeInput.value), -KEY_VOLUME_STEP)); break
    case ' ': togglePlay(); break
    case 'F2': changeLang(); break
    default: return
  }
  // 방향키의 페이지 스크롤, 포커스된 버튼의 Space 클릭과 겹치지 않게 막는다.
  event.preventDefault()
})
// 창과 토글 버튼 둘 다 밖을 누르면 닫는다. 창 안의 빈 곳 클릭은 닫지 않는다.
document.addEventListener('pointerdown', (event) => {
  const target = event.target as Node
  if (isWindowOpen() && !channelWindow.contains(target) && !channelToggle.contains(target)) setWindowOpen(false)
})

volumeInput.value = String(DEFAULT_VOLUME)
renderStationList()
renderStation()
applyI18n()
setStatus('status.idle')
// 저장된 상태 복구
void loadState().then(() => {
  renderStation()
})
setInterval(() => void refreshStatus(), POLL_MS)
