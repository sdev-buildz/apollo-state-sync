import { afterAll, describe, expect, test, vi } from 'vitest'
import {
  getPersistedState,
  setPersistedState,
  updatePersistedState,
} from './persistedState'

describe('when window is undefined', () => {
  vi.stubGlobal('window', undefined)
  afterAll(() => {
    vi.unstubAllGlobals()
  })
  test('getPersistedState returns undefiend.', async () => {
    expect(await getPersistedState()).toBeUndefined()
  })
  test('updatePersistedState returns undefiend.', async () => {
    expect(await updatePersistedState({ cache: {} })).toBeUndefined()
  })
  test('setPersistedState returns undefiend.', async () => {
    expect(
      await setPersistedState(
        { cache: {}, expiresAt: Date.now() + 1000, reactiveVars: {} },
        true
      )
    ).toBeUndefined()
  })
})
