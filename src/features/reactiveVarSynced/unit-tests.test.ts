import type { ApolloLink } from '@apollo/client'
import { canonicalSerialization } from 'canonical-serialization'
import { beforeEach, describe, expect, it, test, vi } from 'vitest'
import { globalConfig } from '../../globalConfig'
import { MockBroadcastChannel } from '../../lib/MockBroadcastChannel'
import { getPersistedState } from '../../util/persistedState'
import { synchronizationDebouncer } from '../../util/synchronizationDebouncer'
import { waitForNextTick } from '../../util/waitForNextTick'
import { ChannelNames, makeVarSynced } from './makeVarSynced'
import { persistReactiveVar } from './util/persistance'
import type {
  RVarSyncedConfigType,
  SetRVarSyncedOptionsType,
} from './util/types'

vi.useFakeTimers()

type ShouldBroadcastTestParamType = {
  testName: string
  config?: RVarSyncedConfigType
  updateOptions?: SetRVarSyncedOptionsType
  expectToBebroadcast: boolean
  expectToBePersisted: boolean
  testVarInitialValue?: unknown
  testVarNewValue?: unknown
}

function resetChannelNames() {
  ChannelNames.names = new Set()
  ChannelNames.namesMap = new WeakMap()
}

const localStorageSetSpy = vi.spyOn(Storage.prototype, 'setItem')

beforeEach((c) => {
  localStorage.clear()
  resetChannelNames()
})

const testVarData = {
  name: 'testVar',
  value: 2,
}

it('includes the features of normal reactive variables.', () => {
  const initialValue = 'initValue'

  const var1 = makeVarSynced<string | boolean>(initialValue, 'var1')
  expect(var1()).toBe(initialValue)
  expect(var1()).toBe(initialValue)

  const newValue = 'newValue'
  expect(var1(newValue)).toBe(newValue)
  expect(var1()).toBe(newValue)

  expect(var1(undefined)).toBe(undefined)
  expect(var1()).toBe(undefined)

  expect(var1('')).toBe('')
  expect(var1()).toBe('')

  expect(var1(false)).toBe(false)
  expect(var1()).toBe(false)
})

test('restores persisted reactive variables during initialization', async () => {
  await persistReactiveVar(testVarData.name, testVarData.value)
  const testVar = makeVarSynced(1, testVarData.name)
  await waitForNextTick()

  expect(testVar()).toBe(testVarData.value)
})

test('should not restore expired reactive variables.', () => {
  persistReactiveVar(testVarData.name, testVarData.value)
  setTimeout(
    () => {
      const originalValue = 1
      const testVar = makeVarSynced(originalValue, testVarData.name)
      expect(testVar()).toBe(originalValue)
    },
    (globalConfig.persistedCacheExpiryMilliseconds ?? 0) + 2
  )
})

describe(`When reactive variable's value is changed`, () => {
  test.each<ShouldBroadcastTestParamType>(
    [
      {
        testName: `should broadcast and persist.`,
        config: {},
        expectToBebroadcast: true,
        expectToBePersisted: true,
      },
      {
        testName: `If shouldNotBroadcastFilter returns false, should broadcast.`,
        config: { shouldNotBroadcastFilter: () => false },
        expectToBebroadcast: true,
        expectToBePersisted: true,
      },
      {
        testName: `If shouldNotBroadcastFilter returns true, should not broadcast.`,
        config: { shouldNotBroadcastFilter: () => true },
        expectToBebroadcast: false,
        expectToBePersisted: true,
      },
      {
        testName: `If shouldNotPersistFilter returns false, should persist.`,
        config: { shouldNotPersistFilter: () => false },
        expectToBebroadcast: true,
        expectToBePersisted: true,
      },
      {
        testName: `If shouldNotPersistFilter returns true, should not persist.`,
        config: { shouldNotPersistFilter: () => true },
        expectToBebroadcast: true,
        expectToBePersisted: false,
      },
      {
        testName: `If the new value is the same as the previous value, should neither broadcase nor persist.`,
        config: {},
        expectToBebroadcast: false,
        expectToBePersisted: false,
        testVarInitialValue: [],
        testVarNewValue: [],
      },
      {
        testName: `If skipDefaultComparison is set to true, even if the new value is the same as the previous value, should broadcast and persist.`,
        config: {
          skipDefaultComparison: true,
          shouldNotBroadcastFilter: () => false,
        },
        expectToBebroadcast: true,
        expectToBePersisted: true,
        testVarInitialValue: [],
        testVarNewValue: [],
      },
      {
        testName: `if doNotBroadcast option is true, should not broadcast.`,
        updateOptions: { doNotBroadcast: true },
        expectToBebroadcast: false,
        expectToBePersisted: true,
      },
      {
        testName: `if doNotPersist option is true, should not persist.`,
        updateOptions: { doNotPersist: true },
        expectToBebroadcast: true,
        expectToBePersisted: false,
      },
      {
        testName: `syncs nested arrays.`,
        config: {},
        expectToBebroadcast: true,
        expectToBePersisted: true,
        testVarInitialValue: 'random',
        testVarNewValue: ['array', 10, ['nested', 'random-value']],
      },
      {
        testName: `syncs nested objects.`,
        config: {},
        expectToBebroadcast: true,
        expectToBePersisted: true,
        testVarInitialValue: 'random',
        testVarNewValue: {
          b: 3,
          key1: {
            m: 'n',
            nested: {
              123: 'random',
            },
          },
        },
      },
      {
        testName: `syncs nested objects and arrays.`,
        config: {},
        expectToBebroadcast: true,
        expectToBePersisted: true,
        testVarInitialValue: 'random',
        testVarNewValue: {
          b: 3,
          a: [
            'array',
            10,
            ['nested', { obj1: { obj2: {}, arr: [] } }, 'random-value'],
          ],
          key1: {
            m: 'n',
            nested: {
              123: 'random',
            },
          },
        },
      },
      {
        testName: `syncs and persists functions.`,
        config: {},
        expectToBebroadcast: true,
        expectToBePersisted: true,
        testVarInitialValue: 'random',
        testVarNewValue: {
          b: 3,
          key1: {
            m: 'n',
            nested: {
              123: 'random',
              fun: () => {
                return true
              },
            },
          },
        },
      },
    ].map((testParams: ShouldBroadcastTestParamType) => {
      if (
        !(
          ('testVarInitialValue' satisfies keyof typeof testParams) in
          testParams
        )
      )
        testParams.testVarInitialValue = 1
      if (
        !(('testVarNewValue' satisfies keyof typeof testParams) in testParams)
      )
        testParams.testVarNewValue = testVarData.value
      return testParams
    })
  )(`$testName`, async (testParams: ShouldBroadcastTestParamType) => {
    const testVarName = testVarData.name

    //  creating reactive variable
    const testVar = makeVarSynced(
      testParams.testVarInitialValue,
      testVarName,
      testParams.config
    )

    const debounceSpy = vi.spyOn(synchronizationDebouncer, 'debounce')

    //  updating the reactive variable
    testVar(testParams.testVarNewValue, testParams.updateOptions)

    if (testParams.expectToBebroadcast)
      expect(debounceSpy).toHaveBeenCalledTimes(1)
    else expect(debounceSpy).not.toHaveBeenCalled()

    const bc = MockBroadcastChannel.getBroadcastChannel()
    const postSpy = vi.spyOn(bc, 'postMessage')

    //  awaiting debounce timeout

    await vi.advanceTimersByTimeAsync(
      globalConfig.synchronizationDebounceTimeoutMs
    )

    if (testParams.expectToBebroadcast)
      expect(postSpy).toHaveBeenCalledWith(testParams.testVarNewValue)
    else expect(postSpy).not.toHaveBeenCalled()
    if (testParams.expectToBePersisted) {
      const persistedValue = (await getPersistedState())?.reactiveVars[
        testVarName
      ]
      expect(canonicalSerialization(persistedValue)).toBe(
        canonicalSerialization(testParams.testVarNewValue)
      )
    } else expect(localStorageSetSpy).not.toHaveBeenCalled()
  })
})

it('uses previous value instead of inital value in sync phases', async () => {
  const rvar = makeVarSynced('initial', 'test-rvar')
  const debounceSpy = vi.spyOn(synchronizationDebouncer, 'debounce')
  const bc = MockBroadcastChannel.getBroadcastChannel()
  const postSpy = vi.spyOn(bc, 'postMessage')

  // setting new value
  rvar('new')

  // reverting back to initial value
  vi.clearAllMocks()
  rvar('initial')
  expect(debounceSpy).toHaveBeenCalledTimes(1)

  //  awaiting debounce timeout
  vi.advanceTimersByTime(globalConfig.synchronizationDebounceTimeoutMs)

  expect(postSpy).toHaveBeenCalledTimes(2)
  expect(postSpy).toHaveBeenCalledWith('new')
  expect(postSpy).toHaveBeenCalledWith('initial')
})

test('listener applies incoming operations without re-broadcasting or persisting', () => {
  const testVarName = testVarData.name
  const testVar = makeVarSynced(1, testVarName)
  const bc = MockBroadcastChannel.getBroadcastChannel()
  const postSpy = vi.spyOn(bc, 'postMessage')

  bc.emitMessage(testVarData.value)
  expect(testVar()).toBe(testVarData.value)

  vi.advanceTimersByTime(globalConfig.synchronizationDebounceTimeoutMs)

  expect(postSpy).not.toHaveBeenCalledWith()
  expect(localStorageSetSpy).not.toHaveBeenCalled()
})

test('listener restores incoming functions', () => {
  const testVar = makeVarSynced(() => 'initial', testVarData.name)
  const bc = MockBroadcastChannel.getBroadcastChannel()

  bc.emitMessage(() => 'synced function')

  expect(testVar()()).toBe('synced function')
})

test.each<{ shouldDebounce: boolean; expectToBebroadcast: boolean }>([
  {
    shouldDebounce: false,
    expectToBebroadcast: false,
  },
  {
    shouldDebounce: true,
    expectToBebroadcast: true,
  },
])(
  `if isSubscriptionRes is true, should broadcast only if debouncer's timer is running.`,
  async (testParams) => {
    const testVarName = testVarData.name
    const testVar = makeVarSynced<number>(1, testVarName)
    const operation: ApolloLink.Operation = {} as ApolloLink.Operation
    if (testParams.shouldDebounce)
      synchronizationDebouncer.graphqlRequestStarted(operation)

    testVar(testVarData.value, { isSubscriptionRes: true })

    if (testParams.shouldDebounce)
      synchronizationDebouncer.graphqlRequestCompleted(operation)

    const bc = MockBroadcastChannel.getBroadcastChannel()
    const postSpy = vi.spyOn(bc, 'postMessage')

    vi.advanceTimersByTime(globalConfig.synchronizationDebounceTimeoutMs)

    if (testParams.expectToBebroadcast)
      expect(postSpy).toHaveBeenCalledWith(testVarData.value)
    else expect(postSpy).not.toHaveBeenCalled()
  }
)
