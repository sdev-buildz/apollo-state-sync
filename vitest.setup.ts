// import { clientHandles } from '@packages/common-utils/mocks'
import { clientHandles } from '@packages/common-utils/mocks'
import { beforeAll, beforeEach, vi } from 'vitest'
import { SessionEncryption } from './src/util/encryption'

beforeAll(() => {
  vi.useFakeTimers()
})

beforeEach(() => {
  vi.clearAllMocks()
  clientHandles.splice(0, clientHandles.length)
  SessionEncryption.resetParameters()
})
