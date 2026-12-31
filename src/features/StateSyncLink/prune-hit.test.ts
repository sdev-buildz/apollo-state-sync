import { parse, print } from 'graphql'
import { describe, expect, test } from 'vitest'
import { pruneQueryToMissing } from './prune-hit'

describe('pruneQueryToMissing', () => {
  test('keeps only missing nested and aliased fields', () => {
    const query = parse(`
      query Query($unused: Boolean!, $missingFlag: Boolean!) {
        saved: field1
        notNeeded @include(if: $unused)
        nested {
          saved
          missing @include(if: $missingFlag)
        }
      }
    `)

    const result = pruneQueryToMissing(
      query,
      {
        saved: 'missing field',
        nested: { missing: 'missing field' },
      },
      'Query'
    )

    expect(print(result)).toBe(
      print(
        parse(`
        query Query($missingFlag: Boolean!) {
          saved: field1
          nested {
            missing @include(if: $missingFlag)
          }
        }
      `)
      )
    )
  })

  test('expands only missing fragment fields and drops unused fragments', () => {
    const query = parse(`
      query Query {
        saved
        ...Fields
      }

      fragment Fields on Query {
        missing
        alsoSaved
      }
    `)

    const result = pruneQueryToMissing(
      query,
      { missing: 'missing field' },
      'Query'
    )

    expect(print(result)).toBe(
      print(
        parse(`
        query Query {
          ... on Query {
            missing
          }
        }
      `)
      )
    )
  })

  test('preserves fragments needed by other operations and nested fragments', () => {
    const query = parse(`
      query Selected {
        ...SelectedFields
      }

      query Other {
        ...OtherFields
      }

      fragment SelectedFields on Query {
        missing
      }

      fragment OtherFields on Query {
        ...NestedFields
      }

      fragment NestedFields on Query {
        other
      }
    `)

    const result = pruneQueryToMissing(
      query,
      { missing: 'missing field' },
      'Selected'
    )

    expect(print(result)).toBe(
      print(
        parse(`
        query Selected {
          ... on Query {
            missing
          }
        }

        query Other {
          ...OtherFields
        }

        fragment OtherFields on Query {
          ...NestedFields
        }

        fragment NestedFields on Query {
          other
        }
      `)
      )
    )
  })

  test('returns the original query when no selection can be pruned', () => {
    const query = parse(`
      query Query {
        nested {
          saved
        }
        ... on Query {
          saved
        }
      }
    `)

    expect(pruneQueryToMissing(query, { nested: {} }, 'Query')).toBe(query)
    expect(
      pruneQueryToMissing(query, { saved: 'missing field' }, 'Other')
    ).toBe(query)

    const missingFragment = parse(`
      query Query {
        ...AbsentFragment
      }
    `)
    expect(
      pruneQueryToMissing(
        missingFragment,
        { missing: 'missing field' },
        'Query'
      )
    ).toBe(missingFragment)
  })
})
