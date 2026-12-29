import {
  makeVarSynced,
  SessionEncryption,
  type ReactiveVarSynced,
} from 'apollo-state-sync'
import { createContext } from 'react'

/** LocalStorage key for session-token or auth-token */
export const tokenKey = 'auth-token'

/**
 * Example auth-token for this example app.
 * In production apps, this will be retreived from the backend server.
 */
export const authToken = '12341234'

// SessionEncryption.setTokenKey(tokenKey)
SessionEncryption.setCustomEncrypt(async (text) => {
  const prom = Promise.withResolvers<void>()
  setTimeout(() => prom.resolve(), 200)
  await prom.promise
  return text
})

SessionEncryption.setCustomDecrypt(async (enc) => {
  const prom = Promise.withResolvers<void>()
  setTimeout(() => prom.resolve(), 200)
  await prom.promise
  return enc
})

/**
 * Type for the {@link AppContext}
 */
export interface AppContextType {
  isLoggedIn: ReactiveVarSynced<boolean>
}

/**
 * To initiate the AppContext with dummy values.
 * These values are only to initialize and not meant to be used by the consuming components.
 */
export const defaultAppContext: AppContextType = {
  isLoggedIn: makeVarSynced(false, 'isLoggedIn'),
}

/**
 * The AppContext is used to provide global context variables.
 */
export const AppContext = createContext<AppContextType>(defaultAppContext)
