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

let persistedStateUpdateQueue: Promise<void> = Promise.resolve()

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
    return persistedState
  } catch (error) {
    // If decryption fails, the user must have logged out or the current user must be a different user.
    localStorage.removeItem(persistedStateKey)
  }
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
  localStorage.setItem(
    persistedStateKey,
    await SessionEncryption.encryptText(canonicalSerialization(state))
  )
}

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
  const update = persistedStateUpdateQueue
    .catch(() => undefined)
    .then(async () => {
      const lastSetState = await getPersistedState()
      const stateToSet: PersistedStateType = {
        cache: state.cache ?? lastSetState?.cache ?? {},
        reactiveVars: { ...lastSetState?.reactiveVars, ...state.reactiveVars },
        expiresAt:
          state.expiresAt ??
          lastSetState?.expiresAt ??
          Date.now() + (globalConfig.persistedCacheExpiryMilliseconds ?? 0),
      }
      await setPersistedState(stateToSet, true)
    })

  persistedStateUpdateQueue = update
  await update
}
