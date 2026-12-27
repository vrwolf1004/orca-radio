import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'

// 릴리스 노트의 맨 위 버전이 매니페스트 버전과 같아야 한다 (버전을 올리고 노트를 빠뜨리는 실수 방지).
test('릴리스 노트 최신 버전이 orca-plugin.json 버전과 같다', () => {
  const manifest = JSON.parse(readFileSync(new URL('../orca-plugin.json', import.meta.url), 'utf8')) as { version: string }
  const notes = readFileSync(new URL('../docs/release-notes.md', import.meta.url), 'utf8')
  const latest = notes.match(/^## (\S+)$/m)?.[1]
  assert.equal(latest, manifest.version)
})
