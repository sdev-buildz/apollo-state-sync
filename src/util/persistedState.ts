import type { NormalizedCacheObject } from '@apollo/client'
import { canonicalSerialization, deserialize } from 'canonical-serialization'
import { globalConfig } from '../globalConfig'
import { SessionEncryption } from './encryption'

/**
 * Represents the structure of the Apollo Client state saved in persistent storage.
 */
export type PersistedStateType = {
  cache: NormalizedCacheObject
  reactiveVars: Record<string, unknown>
  expiresAt: number
}

/**
 * Reflects the unencrypted value of the persisted state.
 * Useful especially when the encryption is done server side,
 *  causing milliseconds of delays.
 */
const persistedStateInMemoryCopy: {
  state: PersistedStateType | undefined
} = {
  state: undefined,
}

/**
 * Setter for {@link persistedStateInMemoryCopy.state}.
 * Eported for resetting between unit test runs, since they share the same thread.
 */
export const setPersistedStateInMemoryCopy = (
  newState: (typeof persistedStateInMemoryCopy)['state']
) => {
  persistedStateInMemoryCopy.state = newState
}

/**
 * LocalStorage key for persisted state.
 */
export const persistedStateKey = 'apollo-persisted-state'

/**
 * Reads the persisted Apollo Client state from local storage.
 *
 * Returns `undefined` when local storage is unavailable, no state has been
 * saved, or the saved state has expired.
 * @returns the unexpired persisted state, if available.
 */
export const getPersistedState = async (): Promise<
  PersistedStateType | undefined
> => {
  try {
    if (typeof window === 'undefined') return undefined

    // If the state is already in in-memory cache, return it.
    if (persistedStateInMemoryCopy.state) {
      if ((persistedStateInMemoryCopy.state?.expiresAt ?? 0) <= Date.now()) {
        return undefined
      }
      return persistedStateInMemoryCopy.state
    }

    // Get the state from the local storage.
    const stringifiedState = localStorage.getItem(persistedStateKey)
    if (!stringifiedState) return
    const persistedState = deserialize(
      await SessionEncryption.decryptText(stringifiedState)
    ) as PersistedStateType

    if (persistedState && !('expiresAt' in persistedState)) {
      throw new Error('Persisted state is missing expiresAt property')
    }

    if ((persistedState?.expiresAt ?? 0) <= Date.now()) {
      return undefined
    }

    // Set the in-memory cache
    setPersistedStateInMemoryCopy(persistedState)

    return persistedState
  } catch (error) {
    // If decryption fails, the user must have logged out or the current user must be a different user.
    setPersistedStateInMemoryCopy(undefined)
    localStorage.removeItem(persistedStateKey)
  }
}

/**
 * Persists the new state.
 * Handles encryption.
 */
const commitPersistedState = async (
  /** The new state to persist */
  newState: PersistedStateType,
  /**
   * Used to avoid persisting outdated states.
   * Used to avoid race conditions caused by arbitrary completion of encryptText calls.
   * @example Persisted latest state could be overwritten by an outdated state, if
   *  network request to encrypt the outdated state arrives late after that of the latest state.
   */
  abortSignal: AbortSignal
) => {
  if (abortSignal.aborted) return
  const encryptedState = await SessionEncryption.encryptText(
    canonicalSerialization(newState)
  )

  if (abortSignal.aborted) return
  localStorage.setItem(persistedStateKey, encryptedState)
}

const abortStalePersistance: {
  abortController: AbortController | undefined
} = {
  abortController: undefined,
}

/**
 * Saves Apollo Client state to local storage.
 *
 * By default, preserves the expiration time of the existing unexpired state.
 * Set `overwriteExpiresAt` to `true` to use the expiration time in `state`.
 * @param state - the complete state object to persist.
 * @param overwriteExpiresAt - whether to replace an existing expiration time.
 */
export const setPersistedState = async (
  state: PersistedStateType,
  overwriteExpiresAt = false
): Promise<void> => {
  if (typeof window === 'undefined') return
  if (!overwriteExpiresAt) {
    const previousExpiresAt = (await getPersistedState())?.expiresAt
    state.expiresAt = previousExpiresAt ?? state.expiresAt
  }
  setPersistedStateInMemoryCopy(state)

  abortStalePersistance.abortController?.abort()

  abortStalePersistance.abortController = new AbortController()

  await commitPersistedState(
    state,
    abortStalePersistance.abortController.signal
  )
}

let persistanceLock: PromiseWithResolvers<void> | undefined = undefined

/**
 * In unit testing, used to reset lock state between test case runs,
 *  since they run in the same thread.  
 */
export const resetLock = () => (persistanceLock = undefined)

/**
 * Merges a partial update into the persisted Apollo Client state.
 *
 * Missing cache and reactive variable values are taken from the existing state.
 * When no expiration time is available, one is derived from the configured
 * persisted-cache expiry interval.
 * @param state - the state fields to add or replace.
 */
export const updatePersistedState = async (
  state: Partial<PersistedStateType>
): Promise<void> => {
  // acquire lock
  if (persistanceLock) await persistanceLock.promise
  persistanceLock = Promise.withResolvers()
  // lock is acquired

  const lastSetState = await getPersistedState()
  const stateToSet: PersistedStateType = {
    cache: state.cache ?? lastSetState?.cache ?? {},
    reactiveVars: { ...lastSetState?.reactiveVars, ...state.reactiveVars },
    expiresAt:
      state.expiresAt ??
      lastSetState?.expiresAt ??
      Date.now() + (globalConfig.persistedCacheExpiryMilliseconds ?? 0),
  }

  setPersistedStateInMemoryCopy(stateToSet)

  // release lock
  persistanceLock.resolve()
  // lock is released

  // persist into local storage

  // cancel any pending encryption
  abortStalePersistance.abortController?.abort()

  abortStalePersistance.abortController = new AbortController()

  // commit into local storage
  await commitPersistedState(
    stateToSet,
    abortStalePersistance.abortController.signal
  )
}
