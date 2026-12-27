/**
 * Setup encryption of persisted ApolloClient state.
 * Import this module before other import statements in a root level module, so that
 *  this module gets executed before initializations of InMemoryCacheSynced and invocations of makeVarSynced.
 * @packageDocumentation
 */

import { SessionEncryption } from 'apollo-state-sync'

/**
 * Initialize the encryption based on configurations from local storage.
 * The configurations are done by Playwright test cases.
 */
const customEncrypt = localStorage.getItem('custom-encrypt')
if (customEncrypt === 'true') {
  SessionEncryption.setCustomEncrypt(
    async (plainText) => `encrpytion-padding-${plainText}`
  )
}

const customDeccrypt = localStorage.getItem('custom-decrypt')
if (customDeccrypt === 'true') {
  SessionEncryption.setCustomDecrypt(async (encryptedString) =>
    encryptedString.slice('encrpytion-padding-'.length)
  )
}
const authToken = localStorage.getItem('auth-token-value')

if (authToken) await SessionEncryption.setSecretKey(authToken)

//
