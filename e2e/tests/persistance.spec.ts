import {
  test as base,
  expect,
  type BrowserContext,
  type Page,
} from '@playwright/test'
import { waitForNextTick } from '@root/src/util/waitForNextTick'
import { deserialize } from 'canonical-serialization'
import { getLocators } from '../getLocators'
import { fulfillUsingMockServer } from '../setupMockServer'
import { waitForDebounce } from '../util'

/** The number of grpahql requests sent to the server. */
type GqlRequestsCountsType = {
  page1: number
  page2: number
  page3: number
  page4: number
  /** The count before the last page reload. */
  prev: {
    page1: number
    page2: number
    page3: number
    page4: number
  }
}

/** The LocalStorage of the persisted state. */
const persistedStateLsKey = 'apollo-persisted-state'

/**
 * Initializes Page fixtures.
 * Creates pages under same context and navigates both to localhost:3000.
 */
const initFixturesForPersistanceTest = (baseParam: typeof base) => {
  return baseParam.extend<{
    pageFixtures: {
      page1: Page
      page2: Page
      page3: Page
      page4: Page
      context: BrowserContext
      gqlRequestsCounts: GqlRequestsCountsType
    }
  }>({
    pageFixtures: async ({ browser, page }, use) => {
      const context = await browser.newContext()
      const page1 = await context.newPage()
      const page2 = await context.newPage()
      const page3 = await context.newPage()
      const page4 = await context.newPage()
      await page1.clock.install()
      await page2.clock.install()
      await page3.clock.install()
      await page4.clock.install()

      /**
       * To track the number of GraphQL API requests sent to the server.
       */
      const gqlRequestsCounts: GqlRequestsCountsType = {
        page1: 0,
        page2: 0,
        page3: 0,
        page4: 0,
        /** The count before the last page reload. */
        prev: {
          page1: 0,
          page2: 0,
          page3: 0,
          page4: 0,
        },
      }

      // 1. Intercept network requests to track hits to your API endpoint
      await page1.route('**/graphql', async (route) => {
        gqlRequestsCounts.page1 += 1
        await fulfillUsingMockServer(route)
      })
      await page2.route('**/graphql', async (route) => {
        gqlRequestsCounts.page2 += 1
        await fulfillUsingMockServer(route)
      })
      await page3.route('**/graphql', async (route) => {
        gqlRequestsCounts.page3 += 1
        await fulfillUsingMockServer(route)
      })
      await page4.route('**/graphql', async (route) => {
        gqlRequestsCounts.page4 += 1
        await fulfillUsingMockServer(route)
      })
      const pageFixtures = {
        page1,
        page2,
        page3,
        page4,
        context,
        gqlRequestsCounts,
      }
      await use(pageFixtures)
    },
  })
}

const test = initFixturesForPersistanceTest(base)

test.describe('persistance', () => {
  test('in-memory cache should be persisted and reused.', async ({
    pageFixtures: { page1, page2, page3, page4, context, gqlRequestsCounts },
  }) => {
    const locators = getLocators({
      pages: { page1, page2, page3, page4 },
      locators: {
        queriedValue: 'queriable-field-value',
        rvarInput: 'input-str-rvar-1',
        rvarUpdate: 'update-str-rvar-1',
        rvarValue: 'str-rvar-1-value',
      },
    })
    let queriedValue: string

    await test.step('Initial page load should request api server', async () => {
      await page1.goto('/')
      await waitForDebounce(page1)

      await expect
        .poll(() => gqlRequestsCounts.page1, { intervals: [50] })
        .toBeGreaterThan(gqlRequestsCounts.prev.page1)

      gqlRequestsCounts.prev.page1 = gqlRequestsCounts.page1
      queriedValue = await locators.page1.queriedValue.innerText()
    })
    const newRvarValue = 'lorem ipsum'

    const updateRvar = async (pageKey: keyof typeof locators = 'page1') => {
      await expect(locators[pageKey].rvarValue).not.toHaveText(newRvarValue)
      await locators[pageKey].rvarInput.fill(newRvarValue)
      await locators[pageKey].rvarUpdate.click()

      await expect(locators[pageKey].rvarValue).toHaveText(newRvarValue)
    }

    await test.step('setting reactive variable ', async () => updateRvar())

    const pageReloadUsesPersisted = async (isPage4 = false) => {
      const page = isPage4 ? page4 : page1
      const pageKey = isPage4 ? 'page4' : 'page1'
      await page.reload()
      await waitForDebounce(page)

      await test.step('no network requests should have been made because all the data are restored from persistant storage', async () => {
        await page4.clock.fastForward(500)
        expect(gqlRequestsCounts[pageKey]).toBe(gqlRequestsCounts.prev[pageKey])
      })

      await expect(locators[pageKey].queriedValue).toHaveText(queriedValue)
      await expect(locators[pageKey].rvarValue).toHaveText(newRvarValue)
    }

    await test.step('Subsequent page reloads should use cached data and should skip api requests.', async () =>
      await pageReloadUsesPersisted())

    await test.step('Opening multiple browser tabs, should use cached data and should skip api requests', async () => {
      await page2.goto('/')
      await waitForDebounce(page1)

      await test.step('no network requests should have been made because all the data are restored from persistant storage', () => {
        expect(gqlRequestsCounts.page2).toBe(gqlRequestsCounts.prev.page2)
      })

      await expect(locators.page2.queriedValue).toHaveText(queriedValue)
      await expect(locators.page2.rvarValue).toHaveText(newRvarValue)
    })

    await test.step('Closing all the browser tabs and reopening, should use cached data and should skip api requests', async () => {
      await Promise.all([page1.close(), page2.close()])
      await page3.goto('/')
      await waitForDebounce(page3)

      await test.step('no network requests should have been made because all the data are restored from persistant storage', () => {
        expect(gqlRequestsCounts.page3).toBe(gqlRequestsCounts.prev.page3)
      })

      await expect(locators.page3.queriedValue).toHaveText(queriedValue)
      await expect(locators.page3.rvarValue).toHaveText(newRvarValue)
    })

    await test.step('Expired cache should not be restored.', async () => {
      await page3.clock.fastForward(1000 * 60 * 60 * 4)

      await page3.reload()

      await expect(locators.page3.queriedValue).not.toHaveText(queriedValue)
      await expect(locators.page3.rvarValue).not.toHaveText(newRvarValue)

      expect(gqlRequestsCounts.page3).toBeGreaterThan(
        gqlRequestsCounts.prev.page3
      )
    })

    await test.step('encryption', async () => {
      const setAuthToken = async (
        authToken: string = 'token-1',
        deleteToken: boolean = false
      ) => {
        if (deleteToken) await page4.localStorage.removeItem('auth-token-value')
        else await page4.localStorage.setItem('auth-token-value', authToken)
      }

      const setServerSideEncryption = async (
        deleteFunction: boolean = false
      ) => {
        if (deleteFunction) {
          await page4.localStorage.removeItem('custom-encrypt')
          await page4.localStorage.removeItem('custom-decrypt')
        } else {
          await page4.localStorage.setItem('custom-encrypt', 'true')
          await page4.localStorage.setItem('custom-decrypt', 'true')
        }
      }

      const setEncryptionAndReload = async (
        authToken: string = 'token-1',
        deleteToken: boolean = false,
        isServerSide: boolean = false,
        restores: boolean = false
      ) => {
        // Configure the SessionEncryption
        if (isServerSide) await setServerSideEncryption(deleteToken)
        else await setAuthToken(authToken, deleteToken)

        await page4.reload()
        if (isServerSide) await page4.clock.fastForward(500)
        await waitForDebounce(page4)
        if (restores) {
          await expect(locators.page4.queriedValue).toHaveText(queriedValue)
          await expect(locators.page4.rvarValue).toHaveText(newRvarValue)
          expect(gqlRequestsCounts.page4).toBe(gqlRequestsCounts.prev.page4)
        } else {
          await expect(locators.page4.queriedValue).not.toHaveText(queriedValue)
          await expect(locators.page4.rvarValue).not.toHaveText(newRvarValue)
          await expect
            .poll(() => gqlRequestsCounts.page4, { intervals: [50] })
            .toBeGreaterThan(gqlRequestsCounts.prev.page4)
        }

        gqlRequestsCounts.prev.page4 = gqlRequestsCounts.page4
        queriedValue = await locators.page4.queriedValue.innerText()
        await waitForNextTick()
        /**
         *  The state will be restored when there are no custom functions for encryption,
         *    in which case the persisted state will not be encrypted.
         */
        if (!deleteToken) {
          await test.step('the encrypted state cannot be deserialized before decryption.', async () => {
            await expect
              .poll(() => page4.localStorage.getItem(persistedStateLsKey))
              .toBeTruthy()
            const persistedString =
              await page4.localStorage.getItem(persistedStateLsKey)

            expect(persistedString).toBeTruthy()
            expect(() => deserialize(persistedString!)).toThrow()
          })
        }
      }

      /** Different encryption modes to be tested. */
      const encryptionModes = ['server-side', 'auth-token'] as const

      /** Test every encryption mode. */
      for (const encMode of encryptionModes) {
        await test.step(`Enabling encryption with ${encMode} encryption, ignores previous unencrypted state.`, async () => {
          await page4.goto('/')
          if (encMode === 'server-side')
            await setEncryptionAndReload(undefined, undefined, true)
          else await setEncryptionAndReload()
        })

        await test.step('setting reactive variable ', async () => {
          await updateRvar('page4')
          if (encMode === 'server-side') await page4.clock.fastForward(500)
        })

        await test.step(`Reloading the page with same ${encMode === 'server-side' ? 'server-side encryption' : 'auth-token for encryption'}, uses persisted state`, async () =>
          await pageReloadUsesPersisted(true))

        if (encMode === 'auth-token') {
          await test.step(`Changing auth-token in ls , ignores encrypted state of previous auth-token}.`, async () => {
            await setEncryptionAndReload('token-2')
            await updateRvar('page4')
          })
        }

        await test.step(`Reloading with the same new ${encMode === 'server-side' ? 'server-side function' : 'auth-token'}, uses already persisted state encrypted with the ${encMode === 'server-side' ? 'function' : 'auth-token'}.`, async () =>
          encMode === 'server-side'
            ? await setEncryptionAndReload(undefined, undefined, true, true)
            : await setEncryptionAndReload(
                'token-2',
                undefined,
                undefined,
                true
              ))

        await test.step(`Deleting ${encMode === 'server-side' ? 'function for server-side encryption' : 'auth-token from ls'} disables encryption, ignores encrypted state.`, async () => {
          if (encMode === 'server-side')
            await setEncryptionAndReload(undefined, true, true)
          else await setEncryptionAndReload(undefined, true)
        })
      }
    })
  })
})
