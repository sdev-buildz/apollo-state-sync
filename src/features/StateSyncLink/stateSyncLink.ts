import { ApolloLink } from '@apollo/client'
import type { createSharedClient } from 'graphql-shared-ws'
import { catchError, finalize, from, map, Observable, switchMap } from 'rxjs'
import { restoringPersistedState } from '../../util/restoringPersistedState'
import { synchronizationDebouncer } from '../../util/synchronizationDebouncer'
import { pruneQueryToMissing } from './prune-hit'

/**
 * A non-terminating {@link ApolloLink}, which tracks the count of in-flight GraphQL requests.
 * Used to debounce the syncing to avoid race conditions.
 * Used to avoid redundant network requests when the persisted cache is being restored.
 * @remarks
 * This link is **required** when using the `apollo-state-sync` library.
 * @see [diagram](assets/sync-debouncer.png) that explains the logic with an example.
 * @example
 * ```ts
 * import { GraphQLWsLink } from '@apollo/client'
 * import { stateSyncLink } from 'apollo-state-sync'
 * import { createSharedClient } from 'graphql-shared-ws'
 *
 * const wsLink = new GraphQLWsLink(
 *   createSharedClient({
 *     url: 'wss://localhost:443/api/graphql',
 *   })
 * )
 *
 * const apolloClient = new ApolloClient({
 *   link: ApolloLink.from([
 *     authMiddleware,
 *
 *     // use stateSyncLink
 *     stateSyncLink,
 *
 *     wsLink,
 *   ]),
 *   cache: inMemoryStore,
 * })
 * ```
 */
export const stateSyncLink = new ApolloLink((operation, forward) => {
  /** GraphQL Subscriptions should be handled using {@link createSharedClient | Apollo Shared WS}. */
  if (operation.operationType === 'subscription') return forward(operation)

  synchronizationDebouncer.graphqlRequestStarted(operation)

  const response$ =
    restoringPersistedState.isResolved ||
    !restoringPersistedState.restoreStarted ||
    operation.operationType === 'mutation'
      ? forward(operation)
      : // Wait unitl persisted state gets restored
        from(restoringPersistedState.promise).pipe(
          switchMap(() => {
            const cache = operation.client.cache
            const diff = cache.diff<Record<string, unknown>>({
              query: operation.query,
              variables: operation.variables,
              returnPartialData: false,
              optimistic: false,
            })

            /** Whether all the queried data are in the cache after restore */
            const fullCacheHit = diff.complete === true && !diff.missing

            if (fullCacheHit)
              return new Observable<ApolloLink.Result>((observer) => {
                observer.next({ data: diff.result })
                observer.complete()
              })

            const missing = diff.missing?.missing
            if (!missing) return forward(operation)

            const query = pruneQueryToMissing(
              operation.query,
              missing,
              operation.operationName
            )
            return forward({ ...operation, query })
          })
        )

  return response$.pipe(
    map((response) => {
      synchronizationDebouncer.graphqlRequestCompleted(operation)
      return response
    }),
    finalize(() => {
      synchronizationDebouncer.graphqlRequestCompleted(operation)
    }),
    catchError((err) => {
      console.log(err)
      synchronizationDebouncer.graphqlRequestCompleted(operation)
      throw err
    })
  )
})
