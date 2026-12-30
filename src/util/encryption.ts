import { setPersistedStateInMemoryCopy } from './persistedState'

/**
 *  AES-GCM 256-bit encryption for session data.
 *  Can use session token, auth-token, user password, etc... as the secret key.
 */
export class SessionEncryption {
  private static secretKey: string | undefined = undefined
  private static lsKey: string | undefined

  private static nonce: Uint8Array<ArrayBuffer> = new Uint8Array(12).fill(0)

  /**
   * Custom function to encrypt state.
   * Can be used to perform server-side encryption.
   */
  public static customEncrypt:
    typeof SessionEncryption.encryptText | undefined = undefined

  /**
   * Custom function to decrypt encrypted state.
   * Can be used to perform server-side decryption.
   */
  public static customDecrypt:
    typeof SessionEncryption.decryptText | undefined = undefined

  /**
   * To set the function which performs encryption of state.
   * Can be used to perform server-side encryption.
   */
  public static setCustomEncrypt(
    newFun: NonNullable<typeof SessionEncryption.customEncrypt>
  ) {
    SessionEncryption.customEncrypt = newFun
  }

  /**
   * To set the function which performs decryption of encrypted state.
   * Can be used to perform server-side decryption.
   */
  public static setCustomDecrypt(
    newFun: NonNullable<typeof SessionEncryption.customDecrypt>
  ) {
    SessionEncryption.customDecrypt = newFun
  }

  /** Set the value of auth-token or session-token with which the persisted state will be encrypted */
  public static setSecretKey(secretKey: string | undefined) {
    setPersistedStateInMemoryCopy(undefined)
    SessionEncryption.secretKey = secretKey
  }

  /**
   * Set the local storage key of the session-token or auth-token.
   */
  public static setTokenKey(lsKey: typeof SessionEncryption.lsKey) {
    setPersistedStateInMemoryCopy(undefined)
    SessionEncryption.lsKey = lsKey
  }

  private static getAesKey() {
    const secretKey = SessionEncryption.lsKey
      ? localStorage.getItem(SessionEncryption.lsKey)
      : SessionEncryption.secretKey

    if (!secretKey) return undefined

    return SessionEncryption.getAesKeyFromString(secretKey)
  }

  /**
   * Set value of nonce ( IV - Initialization Vector ).
   * Strings should be either a comma-separated list of bytes or a string that will be converted to bytes using UTF-8 encoding.
   */
  public static setNonce(nonce: Uint8Array | string) {
    let nonceBytes: Uint8Array

    if (typeof nonce === 'string') {
      nonceBytes = nonce.includes(',')
        ? new Uint8Array(nonce.split(',').map((value) => Number(value.trim())))
        : new TextEncoder().encode(nonce)
    } else {
      nonceBytes = nonce
    }

    SessionEncryption.nonce = Uint8Array.from(
      { length: 12 },
      (_, index) => nonceBytes[index] ?? 0
    )
  }

  /**
   * Sets AES encryption key and nonce ( IV - Initialization Vector ).
   * @param secretKey - The secret key used for AES encryption.
   * @param nonce - The nonce (IV) used for AES encryption, either as a Uint8Array or a string.
   *                If a string is provided, it can be either a comma-separated list of bytes or a regular string that will be converted to bytes using UTF-8 encoding.
   *                The nonce will be truncated or padded to ensure it is exactly 12 bytes long.
   */
  public static setParameters(secretKey: string, nonce: Uint8Array | string) {
    SessionEncryption.setSecretKey(secretKey)
    SessionEncryption.setNonce(nonce)
  }

  /**
   * Resets the AES encryption key and nonce (IV) to their default values.
   * Used when user logs out.
   */
  public static resetParameters() {
    SessionEncryption.setSecretKey(undefined)
    SessionEncryption.setTokenKey(undefined)
    SessionEncryption.customEncrypt = undefined
    SessionEncryption.customDecrypt = undefined
    SessionEncryption.nonce = new Uint8Array(12).fill(0)
  }

  /** Gets AES encryption key {@link CryptoKey} from the secret string */
  private static async getAesKeyFromString(secret: string): Promise<CryptoKey> {
    const enc = new TextEncoder()

    // 1. Hash the string with SHA-256 to guarantee a 32-byte (256-bit) buffer
    const keyHash = await window.crypto.subtle.digest(
      'SHA-256',
      enc.encode(secret)
    )

    // 2. Import the 32-byte hash directly as an AES-256-GCM key
    return window.crypto.subtle.importKey(
      'raw',
      keyHash,
      { name: 'AES-GCM' },
      false,
      ['encrypt', 'decrypt']
    )
  }

  /**
   * Encrypt plaintext string and encode into Base64 string.
   * If there is no encryption key or function set, returns the original plaintext.
   */
  public static async encryptText(plaintext: string): Promise<string> {
    // Use custom function if set.
    if (SessionEncryption.customEncrypt)
      return SessionEncryption.customEncrypt(plaintext)

    const aesKey = await SessionEncryption.getAesKey()
    if (!aesKey) return plaintext

    const encoder = new TextEncoder()
    const dataArrBuff = encoder.encode(plaintext)

    // Generate a unique 12-byte (96-bit) Initialization Vector (IV) per encryption
    // const iv = window.crypto.getRandomValues(new Uint8Array(12))
    const iv = SessionEncryption.nonce ?? new Uint8Array(12).fill(0)

    const ciphertextBuffer = await window.crypto.subtle.encrypt(
      { name: 'AES-GCM', iv },
      aesKey,
      dataArrBuff
    )

    // Combine IV and ciphertext into one array for storage/transmission
    const combined = new Uint8Array(iv.length + ciphertextBuffer.byteLength)
    combined.set(iv, 0)
    combined.set(new Uint8Array(ciphertextBuffer), iv.length)

    // Convert to Base64 for easy handling
    return btoa(String.fromCharCode(...combined))
  }

  /**
   * Decrypt Base64 string and decode into plaintext string.
   * If there is no encryption key or function set, returns the given string.
   */
  public static async decryptText(base64Ciphertext: string): Promise<string> {
    if (SessionEncryption.customDecrypt) {
      const decryptedResult = SessionEncryption.customDecrypt(base64Ciphertext)
      return decryptedResult
    }

    const aesKey = await SessionEncryption.getAesKey()

    if (!aesKey) return base64Ciphertext

    const binaryString = atob(base64Ciphertext)
    const combined = Uint8Array.from(binaryString, (character) =>
      character.charCodeAt(0)
    )

    const iv = combined.slice(0, 12)
    const ciphertext = combined.slice(12)

    const plaintextBuffer = await window.crypto.subtle.decrypt(
      { name: 'AES-GCM', iv },
      aesKey,
      ciphertext
    )

    return new TextDecoder().decode(plaintextBuffer)
  }
}
