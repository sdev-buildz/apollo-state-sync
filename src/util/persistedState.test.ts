import {
  afterAll,
  afterEach,
  beforeEach,
  describe,
  expect,
  it,
  test,
  vi,
} from 'vitest'
import { SessionEncryption } from './encryption'
import {
  getPersistedState,
  persistedStateKey,
  setPersistedState,
  updatePersistedState,
} from './persistedState'

describe('when window is undefined', () => {
  beforeEach(() => {
    vi.stubGlobal('window', undefined)
  })
  afterEach(() => {
    vi.unstubAllGlobals()
  })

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

test('serializes concurrent partial updates.', async () => {
  SessionEncryption.resetParameters()
  await setPersistedState(
    { cache: {}, expiresAt: Date.now() + 1000 * 60, reactiveVars: {} },
    true
  )

  await Promise.all([
    updatePersistedState({ reactiveVars: { first: 1 } }),
    updatePersistedState({ reactiveVars: { second: 2 } }),
  ])

  expect((await getPersistedState())?.reactiveVars).toStrictEqual({
    first: 1,
    second: 2,
  })
})

describe('encryption', () => {
  it.each<{ newUser: boolean }>([{ newUser: false }, { newUser: true }])(
    `removes persisted state, if the user had logged out or the user session had expired`,
    async (testParams) => {
      //  User logs in
      SessionEncryption.setSecretKey('first-user-token')

      const expiresAt = Date.now() + 1000 * 60 * 60
      localStorage.setItem('a', '1')
      console.log(localStorage.getItem('a'))
      // State is persisted
      await setPersistedState({
        cache: {},
        expiresAt,
        reactiveVars: { sampleVar: 1 },
      })

      const persistedValue = await getPersistedState()

      expect(persistedValue).toBeDefined()
      expect(localStorage.getItem(persistedStateKey)).toBeDefined()

      //  User logs out
      SessionEncryption.setSecretKey(
        testParams.newUser ? 'second-user-token' : undefined
      )

      const valueAfterExpiry = await getPersistedState()

      expect(valueAfterExpiry).toBe(undefined)

      expect(localStorage.getItem(persistedStateKey)).toBeNull()
    }
  )
})
