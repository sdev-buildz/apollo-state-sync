const restoringPersistedStateResolvers = Promise.withResolvers<boolean>()
let isResolved = false

/**
 * Used to indicate that the persisted state is being restored.
 * This is useful to avoid making redundant network requests before the cache gets restored.
 */
export const restoringPersistedState = {
  ...restoringPersistedStateResolvers,
  get isResolved() {
    return isResolved
  },
  resolve(value: boolean) {
    isResolved = true
    restoringPersistedStateResolvers.resolve(value)
  },
}
