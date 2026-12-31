import type { MissingTree } from '@apollo/client/cache'
import {
  Kind,
  visit,
  type DocumentNode,
  type FragmentDefinitionNode,
  type InlineFragmentNode,
  type OperationDefinitionNode,
  type SelectionNode,
  type SelectionSetNode,
} from 'graphql'

/**
 * Keeps only fields represented in the cache's missing-field tree.
 * @param selectionSet - Query selection set to prune.
 * @param missing - Cache fields missing from the selection set.
 * @param fragments - Fragment definitions available in the query.
 * @param fragmentPath - Fragments already expanded along the current path.
 * @returns The pruned selection set, or undefined when it contains no missing fields.
 */
const pruneSelectionSet = (
  selectionSet: SelectionSetNode,
  missing: MissingTree,
  fragments: ReadonlyMap<string, FragmentDefinitionNode>,
  fragmentPath: ReadonlySet<string>
): SelectionSetNode | undefined => {
  if (typeof missing === 'string') return selectionSet

  const selections: SelectionNode[] = []

  for (const selection of selectionSet.selections) {
    if (selection.kind === Kind.FIELD) {
      const responseKey = selection.alias?.value ?? selection.name.value
      const fieldMissing = missing[responseKey]

      if (fieldMissing === undefined) continue
      if (typeof fieldMissing === 'string' || !selection.selectionSet) {
        selections.push(selection)
        continue
      }

      const nestedSelectionSet = pruneSelectionSet(
        selection.selectionSet,
        fieldMissing,
        fragments,
        fragmentPath
      )

      if (nestedSelectionSet)
        selections.push({ ...selection, selectionSet: nestedSelectionSet })
      continue
    }

    if (selection.kind === Kind.INLINE_FRAGMENT) {
      const nestedSelectionSet = pruneSelectionSet(
        selection.selectionSet,
        missing,
        fragments,
        fragmentPath
      )

      if (nestedSelectionSet)
        selections.push({ ...selection, selectionSet: nestedSelectionSet })
      continue
    }

    const fragment = fragments.get(selection.name.value)
    if (!fragment || fragmentPath.has(fragment.name.value)) continue

    const nextFragmentPath = new Set(fragmentPath)
    nextFragmentPath.add(fragment.name.value)
    const nestedSelectionSet = pruneSelectionSet(
      fragment.selectionSet,
      missing,
      fragments,
      nextFragmentPath
    )

    if (!nestedSelectionSet) continue

    const inlineFragment: InlineFragmentNode = {
      kind: Kind.INLINE_FRAGMENT,
      typeCondition: fragment.typeCondition,
      directives: [
        ...(selection.directives ?? []),
        ...(fragment.directives ?? []),
      ],
      selectionSet: nestedSelectionSet,
    }
    selections.push(inlineFragment)
  }

  return selections.length > 0 ? { ...selectionSet, selections } : undefined
}

const pruneUnusedVariables = (
  operation: OperationDefinitionNode
): OperationDefinitionNode => {
  if (!operation.variableDefinitions?.length) return operation

  const variableNames = new Set<string>()
  const operationWithoutDefinitions = {
    ...operation,
    variableDefinitions: [],
  }

  visit(operationWithoutDefinitions, {
    enter(node) {
      if (node.kind === Kind.VARIABLE) variableNames.add(node.name.value)
    },
  })

  return {
    ...operation,
    variableDefinitions: operation.variableDefinitions.filter((definition) =>
      variableNames.has(definition.variable.name.value)
    ),
  }
}

/**
 * Finds fragments reachable from operation definitions.
 * @param definitions - Definitions from the query document.
 * @returns Names of reachable fragment definitions.
 */
const getUsedFragments = (
  definitions: DocumentNode['definitions']
): Set<string> => {
  const fragments = new Map(
    definitions
      .filter(
        (definition): definition is FragmentDefinitionNode =>
          definition.kind === Kind.FRAGMENT_DEFINITION
      )
      .map((fragment) => [fragment.name.value, fragment])
  )
  const usedFragments = new Set<string>()
  const pendingFragments: string[] = []

  visit(
    {
      kind: Kind.DOCUMENT,
      definitions: definitions.filter(
        (definition) => definition.kind === Kind.OPERATION_DEFINITION
      ),
    },
    {
      enter(node) {
        if (node.kind === Kind.FRAGMENT_SPREAD)
          pendingFragments.push(node.name.value)
      },
    }
  )

  for (const fragmentName of pendingFragments) {
    if (usedFragments.has(fragmentName)) continue
    usedFragments.add(fragmentName)

    const fragment = fragments.get(fragmentName)
    if (!fragment) continue

    visit(fragment, {
      enter(node) {
        if (node.kind === Kind.FRAGMENT_SPREAD)
          pendingFragments.push(node.name.value)
      },
    })
  }

  return usedFragments
}

/**
 * Builds a query document containing only the selections missing from cache.
 * @param document - Original GraphQL query document.
 * @param missing - Missing-field tree returned by Apollo cache diff.
 * @param operationName - Name of the selected operation, if named.
 * @returns A document pruned to missing selections.
 */
export const pruneQueryToMissing = (
  document: DocumentNode,
  missing: MissingTree,
  operationName: string | undefined
): DocumentNode => {
  const fragments = new Map(
    document.definitions
      .filter(
        (definition): definition is FragmentDefinitionNode =>
          definition.kind === Kind.FRAGMENT_DEFINITION
      )
      .map((fragment) => [fragment.name.value, fragment])
  )

  let prunedOperationFound = false
  const definitions = document.definitions.map((definition) => {
    if (definition.kind !== Kind.OPERATION_DEFINITION) return definition
    if (
      (operationName && definition.name?.value !== operationName) ||
      (!operationName && definition.name)
    )
      return definition

    const selectionSet = pruneSelectionSet(
      definition.selectionSet,
      missing,
      fragments,
      new Set()
    )

    if (!selectionSet) return definition
    prunedOperationFound = true
    return pruneUnusedVariables({ ...definition, selectionSet })
  })

  if (!prunedOperationFound) return document

  const usedFragments = getUsedFragments(definitions)
  const definitionsWithUsedFragments = definitions.filter(
    (definition) =>
      definition.kind !== Kind.FRAGMENT_DEFINITION ||
      usedFragments.has(definition.name.value)
  )

  return { ...document, definitions: definitionsWithUsedFragments }
}
