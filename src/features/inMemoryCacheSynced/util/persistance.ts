import type { InMemoryCache } from '@apollo/client'
import {
  getPersistedState,
  updatePersistedState,
} from '../../../util/persistedState'
import { restoringPersistedState } from '../../../util/restoringPersistedState'

/**
 * Persists the state of the cache to the the local storage,
 *  so that new browsing contexts can rettore.
 */
export const persistInMemoryCache = async (
  inMemoryStore: Pick<InMemoryCache, 'extract'>
) => {
  const data = inMemoryStore.extract()
  await updatePersistedState({
    cache: data,
  })
}

/**
 * Restores from local storage. Used when web page loads.
 */
export const restorePersisted = async (
  inMemoryStore: Pick<InMemoryCache, 'extract' | 'restore'>
) => {
  try {
    restoringPersistedState.restoreStarted = true
    const persistedState = await getPersistedState()

    if (!persistedState || Date.now() > persistedState.expiresAt) {
      /** If the cache is expired, do not restore */
      return
    }

    inMemoryStore.restore({
      ...inMemoryStore.extract(),
      ...persistedState.cache,
    })
  } catch (err) {
    console.error('Error while restoring persisted cache state.\n', err)
    return
  } finally {
    restoringPersistedState.resolve(true)
  }
}
