// import { clientHandles } from '@packages/common-utils/mocks'
import { clientHandles } from '@packages/common-utils/mocks'
import { beforeAll, beforeEach, vi } from 'vitest'
import { SessionEncryption } from './src/util/encryption'
import { restoringPersistedState } from './src/util/restoringPersistedState'

beforeAll(() => {
  vi.useFakeTimers()
})

beforeEach(() => {
  vi.clearAllMocks()
  clientHandles.splice(0, clientHandles.length)
  SessionEncryption.resetParameters()

  resetRestoreState()
})

/** Reset the state of restoring persisted state used to track async decryption. */
function resetRestoreState() {
  const restoreResolvers = Promise.withResolvers<boolean>()
  Object.assign(restoringPersistedState, {
    restoreStarted: false,
    ...restoreResolvers,
    isResolvedValue: false,
    resolve(value) {
      this.isResolvedValue = true
      restoreResolvers.resolve(value)
    },
  } satisfies Omit<typeof restoringPersistedState, 'isResolved'>)
}
