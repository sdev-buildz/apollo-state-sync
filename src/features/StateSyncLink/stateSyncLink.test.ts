import {
  ApolloClient,
  ApolloLink,
  execute,
  gql,
  InMemoryCache,
  Observable,
} from '@apollo/client'
import { waitForNextTick } from '@root/src/util/waitForNextTick'
import { OperationTypeNode, print } from 'graphql'
import type { Sink, SubscribePayload } from 'graphql-ws'
import { setTimeout } from 'node:timers/promises'
import type { Subscriber } from 'rxjs'
import { type Observer } from 'rxjs'
import { typedObjectEntries } from 'ts-strict-utils'
import { beforeEach, describe, expect, test, vi, type Mock } from 'vitest'
import { restoringPersistedState } from '../../util/restoringPersistedState'
import { synchronizationDebouncer } from '../../util/synchronizationDebouncer'
import { stateSyncLink } from './stateSyncLink'

type OperationName = string
const gqlOperations: Record<
  OperationName,
  {
    observers: Subscriber<unknown>[]
    subscribePayload: SubscribePayload
  }
> = {}
const emitResponse = <ResType = unknown>(
  operationName: OperationName,
  response: ResType,
  cbName: keyof Sink = 'next'
) => {
  const apiObj = controlledServer.gqlOperations[operationName]!
  apiObj.observers.forEach((observer) => observer[cbName](response))
}

const controlledServer = {
  gqlOperations,
  emitResponse,
}

describe('StateSyncLink', () => {
  const testOperationBase: Omit<
    ApolloLink.Operation,
    'operationName' | 'query'
  > = {
    operationType: OperationTypeNode.QUERY,
    variables: {},
    client: {} as ApolloClient,
    extensions: {},
    getContext: () => ({}),
    setContext: (context) => {},
  }

  const operation1: ApolloLink.Operation = {
    ...testOperationBase,
    operationName: 'testJestQuery1',
    query: gql`
      query testJestQuery1 {
        field1
      }
    `,
  }
  const operation2: ApolloLink.Operation = {
    ...testOperationBase,
    operationName: 'testJestQuery2',
    query: gql`
      query testJestQuery2 {
        field2
      }
    `,
  }
  controlledServer.gqlOperations[operation1.operationName!] = {
    observers: [],
    subscribePayload: {
      query: print(operation1.query),
      operationName: operation1.operationName,
    },
  }
  controlledServer.gqlOperations[operation2.operationName!] = {
    observers: [],
    subscribePayload: {
      query: print(operation2.query),
      operationName: operation2.operationName,
    },
  }

  const sampleRes1 = { data: { field1: 'value1' } }
  const sampleRes2 = { data: { field2: 'value1' } }

  const observerMock: Observer<unknown> = {
    next: vi.fn(),
    error: vi.fn(),
    complete: vi.fn(),
  }

  const syncDebouncerSpy: Record<
    Extract<
      keyof typeof synchronizationDebouncer,
      'graphqlRequestStarted' | 'graphqlRequestCompleted'
    >,
    Mock
  > = {
    graphqlRequestStarted: vi.spyOn(
      synchronizationDebouncer,
      'graphqlRequestStarted'
    ),
    graphqlRequestCompleted: vi.spyOn(
      synchronizationDebouncer,
      'graphqlRequestCompleted'
    ),
  }
  const terminatingLinkHandlerMock: ApolloLink.RequestHandler = vi.fn(
    (operation, forward) => {
      return new Observable((observer) => {
        controlledServer.gqlOperations[operation.operationName]?.observers.push(
          observer
        )
      })
    }
  ) as ApolloLink.RequestHandler
  const terminatingLink = new ApolloLink(terminatingLinkHandlerMock)
  const linkChain = ApolloLink.from([stateSyncLink, terminatingLink])

  beforeEach(() => {
    vi.clearAllMocks()
    for (const [_, apiObj] of typedObjectEntries(
      controlledServer.gqlOperations
    )) {
      apiObj.observers = []
    }
  })

  test.each<{
    hitType: 'full' | 'partial' | 'none'
    operationType: OperationTypeNode
    awaits: boolean
    forwards: boolean
    testTitle: string
  }>([
    {
      hitType: 'full',
      operationType: 'query',
      awaits: true,
      forwards: false,
      testTitle:
        'GraphQL query reqs await restoration, and skips on full cache hit.',
    },
    {
      hitType: 'partial',
      operationType: 'query',
      awaits: true,
      forwards: true,
      testTitle:
        'GraphQL query reqs await restoration, and forwards on partial cache hit.',
    },
    {
      hitType: 'none',
      operationType: 'query',
      awaits: true,
      forwards: true,
      testTitle:
        'GraphQL query reqs await restoration, and forwards on cache miss.',
    },
    {
      hitType: 'full',
      operationType: 'mutation',
      awaits: false,
      forwards: true,
      testTitle: `GraphQL mutation reqs don't await restoration, and are forwarded.`,
    },
    {
      hitType: 'full',
      operationType: 'subscription',
      awaits: false,
      forwards: true,
      testTitle: `GraphQL subcription reqs await restoration, and are forwarded`,
    },
  ])('$testTitle', async (testParams) => {
    restoringPersistedState.restoreStarted = true

    const client = new ApolloClient({
      cache: new InMemoryCache(),
      link: linkChain,
    })

    const testOperation: ApolloLink.Operation = {
      ...testOperationBase,
      operationType: testParams.operationType,
      operationName: 'testJestQuery1',
      query: gql`
          ${testParams.operationType} testJestQuery1 {
            field1
            field2
          }
        `,
    }

    //  Initiating GraphQL request
    const subscription = execute(linkChain, testOperation, {
      client,
    }).subscribe()

    if (!testParams.awaits) {
      expect(terminatingLinkHandlerMock).toHaveBeenCalledTimes(1)
      return
    }

    expect(terminatingLinkHandlerMock).not.toHaveBeenCalled()
    await waitForNextTick()
    expect(terminatingLinkHandlerMock).not.toHaveBeenCalled()

    const testWriteQuery = gql`
      query testQuery {
        field1
        ${testParams.hitType === 'partial' ? '' : 'field2'}
      }
    `

    await setTimeout(200)

    if (testParams.hitType !== 'none')
      // Cache gets filled during restoration
      client.cache.writeQuery({
        query: testWriteQuery,
        data:
          testParams.hitType === 'full'
            ? { field1: 'value1', field2: 'value1' }
            : { field1: 'value1' },
      })

    restoringPersistedState.resolve(true)
    await restoringPersistedState.promise

    if (!testParams.forwards)
      expect(terminatingLinkHandlerMock).not.toHaveBeenCalled()
    else {
      expect(terminatingLinkHandlerMock).toHaveBeenCalledTimes(1)

      if (testParams.hitType === 'partial') {
        const forwardedOperation = vi.mocked(terminatingLinkHandlerMock).mock
          .calls[0]?.[0]
        if (!forwardedOperation)
          throw new Error('Expected the partial query to be forwarded.')

        expect(print(forwardedOperation.query)).toBe(
          print(gql`
            query testJestQuery1 {
              field2
            }
          `)
        )
      }
    }

    subscription.unsubscribe()
  })

  test(`GraphQL request operations should be forwarded.`, () => {
    execute(linkChain, operation1, {
      client: {} as ApolloClient,
    })
    expect(terminatingLinkHandlerMock).toHaveBeenCalledWith(
      expect.objectContaining({ operationName: operation1.operationName }),
      expect.anything()
    )
    expect(terminatingLinkHandlerMock).toHaveBeenCalledTimes(1)
  })

  test(`GraphQL request operations should be forwarded even if multiple requests are made.`, () => {
    // First request is made
    execute(linkChain, operation1, { client: {} as ApolloClient })
    expect(terminatingLinkHandlerMock).toHaveBeenCalledWith(
      expect.objectContaining({ operationName: operation1.operationName }),
      expect.anything()
    )
    expect(terminatingLinkHandlerMock).toHaveBeenCalledTimes(1)

    expect(terminatingLinkHandlerMock).toHaveBeenCalledTimes(1)

    // Second request is made
    execute(linkChain, operation2, { client: {} as ApolloClient })
    expect(terminatingLinkHandlerMock).toHaveBeenCalledWith(
      expect.objectContaining({ operationName: operation2.operationName }),
      expect.anything()
    )
    expect(terminatingLinkHandlerMock).toHaveBeenCalledTimes(2)
  })

  test('The returned observable should emit the response', () => {
    const obs = execute(linkChain, operation1, { client: {} as ApolloClient })
    obs.subscribe(observerMock)

    expect(observerMock.next).not.toHaveBeenCalled()

    controlledServer.emitResponse(operation1.operationName!, sampleRes1)

    expect(observerMock.next).toHaveBeenCalledWith(sampleRes1)
    expect(observerMock.next).toHaveBeenCalledTimes(1)

    controlledServer.emitResponse(
      operation1.operationName!,
      sampleRes1,
      'complete'
    )
    expect(observerMock.complete).toHaveBeenCalledTimes(1)
  })

  test(`The returned observable should emit all the responses in case of multiple requests.`, () => {
    // First requset is made.
    const obs1 = execute(linkChain, operation1, { client: {} as ApolloClient })
    obs1.subscribe(observerMock)

    // Second requset is made.
    const obs2 = execute(linkChain, operation2, { client: {} as ApolloClient })

    obs2.subscribe(observerMock)

    expect(observerMock.next).not.toHaveBeenCalled()

    controlledServer.emitResponse(operation1.operationName!, sampleRes1)

    // First request's response is received
    expect(observerMock.next).toHaveBeenCalledWith(sampleRes1)
    expect(observerMock.next).toHaveBeenCalledTimes(1)

    controlledServer.emitResponse(operation2.operationName!, sampleRes2)
    // Second request's response is received
    expect(observerMock.next).toHaveBeenCalledWith(sampleRes2)
    expect(observerMock.next).toHaveBeenCalledTimes(2)
  })

  test(`synchronizationDebouncer should be notified whenever requests or responses are received.`, () => {
    const resObs = execute(linkChain, operation1, {
      client: {} as ApolloClient,
    })
    expect(syncDebouncerSpy.graphqlRequestStarted).toHaveBeenCalledTimes(1)
    resObs.subscribe(observerMock)

    expect(syncDebouncerSpy.graphqlRequestCompleted).not.toHaveBeenCalled()

    controlledServer.emitResponse(operation1.operationName!, sampleRes1)
    expect(syncDebouncerSpy.graphqlRequestCompleted).toHaveBeenCalledTimes(1)
  })

  test(`synchronizationDebouncer should be notified whenever requests result in error.`, () => {
    const resObs = execute(linkChain, operation1, {
      client: {} as ApolloClient,
    })
    expect(syncDebouncerSpy.graphqlRequestStarted).toHaveBeenCalledTimes(1)
    resObs.subscribe(observerMock)

    expect(syncDebouncerSpy.graphqlRequestCompleted).not.toHaveBeenCalled()

    controlledServer.emitResponse(
      operation1.operationName!,
      new Error('test error.'),
      'error'
    )
    expect(syncDebouncerSpy.graphqlRequestCompleted).toHaveBeenCalled()
  })

  test(`synchronizationDebouncer should be notified when client unsubsribed, because rxjs stops listening on unsubscription.`, () => {
    const resObs = execute(linkChain, operation1, {
      client: {} as ApolloClient,
    })
    expect(syncDebouncerSpy.graphqlRequestStarted).toHaveBeenCalledTimes(1)
    const subscription = resObs.subscribe(observerMock)

    expect(syncDebouncerSpy.graphqlRequestCompleted).not.toHaveBeenCalled()

    subscription.unsubscribe()

    expect(syncDebouncerSpy.graphqlRequestCompleted).toHaveBeenCalledTimes(1)
  })

  test(`synchronizationDebouncer should not be notified, for GraphQL subscriptions.`, () => {
    const subscriptionRequest: ApolloLink.Operation = {
      ...testOperationBase,
      operationName: 'testSubscriptionQuery',
      query: gql`
        subscription testSubscriptionQuery {
          iterator
        }
      `,
    }
    subscriptionRequest.operationType = OperationTypeNode.SUBSCRIPTION

    const resObs = execute(linkChain, subscriptionRequest, {
      client: {} as ApolloClient,
    })

    expect(terminatingLinkHandlerMock).toHaveBeenCalled()
    resObs.subscribe(observerMock)

    controlledServer.emitResponse(operation1.operationName!, sampleRes1)

    expect(syncDebouncerSpy.graphqlRequestStarted).not.toHaveBeenCalled()
    expect(syncDebouncerSpy.graphqlRequestCompleted).not.toHaveBeenCalled()
  })

  test(`synchronizationDebouncer should be notified even when there are multiple requests or responses.`, () => {
    // First requset is made.
    const resObs1 = execute(linkChain, operation1, {
      client: {} as ApolloClient,
    })
    expect(syncDebouncerSpy.graphqlRequestStarted).toHaveBeenCalledTimes(1)
    resObs1.subscribe(observerMock)

    expect(syncDebouncerSpy.graphqlRequestCompleted).not.toHaveBeenCalled()

    // Second requset is made after 900 ms.
    const resObs2 = execute(linkChain, operation2, {
      client: {} as ApolloClient,
    })

    resObs2.subscribe(observerMock)
    expect(syncDebouncerSpy.graphqlRequestStarted).toHaveBeenCalledTimes(2)

    expect(syncDebouncerSpy.graphqlRequestCompleted).not.toHaveBeenCalled()

    // First request's response is received
    controlledServer.emitResponse(operation1.operationName!, sampleRes1)

    expect(syncDebouncerSpy.graphqlRequestCompleted).toHaveBeenCalledTimes(1)

    controlledServer.emitResponse(operation2.operationName!, sampleRes2)

    // Second request's response is received
    expect(syncDebouncerSpy.graphqlRequestStarted).toHaveBeenCalledTimes(2)
    expect(syncDebouncerSpy.graphqlRequestCompleted).toHaveBeenCalledTimes(2)
  })
})
