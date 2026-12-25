import type { ApolloClient } from '@apollo/client'
import { ApolloProvider } from '@apollo/client/react'
import { SessionEncryption } from 'apollo-state-sync'
import { StrictMode } from 'react'
import ReactDOM from 'react-dom/client'
import { HtmlHeadChildren } from './HtmlHeadChildren'
import './index.css'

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

const [{ App }, { apolloClient }] = await Promise.all([
  import('./App'),
  import('./contexts/ApolloClient'),
])
/**
 * Mounts the children of the head tag such as Script tags, Link tags, etc...
 *  onto the HTML head tag.
 */
const mountHeadTag = () => {
  const headTag = document.getElementsByTagName('head')[0]
  if (headTag) {
    const headRoot = ReactDOM.createRoot(headTag)
    headRoot.render(<HtmlHeadChildren />)
  }
}

mountHeadTag()

/**
 * Mounts our React app into the HTML document.
 */
const mountApp = () => {
  const root = ReactDOM.createRoot(
    document.getElementById('root') ?? document.body
  )

  root.render(
    <StrictMode>
      <ApolloProvider client={apolloClient as unknown as ApolloClient}>
        <App />
      </ApolloProvider>
    </StrictMode>
  )
}
mountApp()
