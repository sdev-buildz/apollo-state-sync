const restoringPersistedStateResolvers = Promise.withResolvers<boolean>()

/**
 * Used to indicate that the persisted state is being restored.
 * This is useful to avoid making redundant network requests before the cache gets restored.
 */
export const restoringPersistedState = {
  /**
   * Set to true if InMemoryCache is to be restored.
   * @default false - Unless user enables persistance
   */
  isResolvedValue: false,
  restoreStarted: false,
  ...restoringPersistedStateResolvers,
  get isResolved(): boolean {
    return this.isResolvedValue
  },
  resolve(value: boolean) {
    this.isResolvedValue = true
    restoringPersistedStateResolvers.resolve(value)
  },
}
