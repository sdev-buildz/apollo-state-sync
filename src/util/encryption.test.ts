import { describe, expect, it } from 'vitest'
import { SessionEncryption } from './encryption'

describe('SessionEncryption', () => {
  it.each<{
    tokenKey?: string
    secretKey: Parameters<(typeof SessionEncryption)['setSecretKey']>[0]
    testTitleSuffix: string
    disabled?: boolean
  }>([
    {
      secretKey: 'small-1',
      testTitleSuffix: 'accepts encryption keys of length < 12',
    },
    {
      secretKey: '123456789012',
      testTitleSuffix: 'accepts encryption keys of length = 12',
    },
    {
      secretKey: '12345678901234567890123456789012',
      testTitleSuffix: 'accepts encryption keys of length > 12',
    },
    {
      secretKey: '',
      testTitleSuffix: 'accepts empty encryption keys.',
    },
    {
      secretKey: undefined,
      testTitleSuffix:
        'assign undefined to encryption key to disable encrypt/decrypt.',
      disabled: true,
    },
    {
      secretKey: '1234',
      tokenKey: 'session-token',
      testTitleSuffix: 'uses secret from local storage.',
    },
  ])(`encrypts and decrypts. $testTitleSuffix`, async (testParams) => {
    if (testParams.tokenKey) {
      localStorage.setItem(testParams.tokenKey, testParams.secretKey ?? '')
      SessionEncryption.setTokenKey(testParams.tokenKey)
    } else {
      SessionEncryption.setSecretKey(testParams.secretKey)
    }

    const plaintext = 'session state: \u4e16\u754c'
    const encrypted = await SessionEncryption.encryptText(plaintext)

    if (testParams.disabled) {
      expect(encrypted).toBe(plaintext)
    } else expect(encrypted).not.toBe(plaintext)

    await expect(SessionEncryption.decryptText(encrypted)).resolves.toBe(
      plaintext
    )
  })

  it.only(`supports server-side and custom functions to encrypt or decrypt.`, async () => {
    const plaintext = 'session state: \u4e16\u754c'

    const encryptedString = 'encrypted by custom function'

    SessionEncryption.setCustomEncrypt(async () => encryptedString)
    SessionEncryption.setCustomDecrypt(async () => plaintext)

    const encrypted = await SessionEncryption.encryptText(plaintext)

    expect(encrypted).not.toBe(plaintext)
    expect(encrypted).toBe(encryptedString)

    await expect(SessionEncryption.decryptText(encrypted)).resolves.toBe(
      plaintext
    )
  })

  it('supports nonce ( IV - Initialization Vector ).', async () => {
    await SessionEncryption.setSecretKey('test-secret')
    await SessionEncryption.setNonce('1234')

    const plaintext = 'session state: \u4e16\u754c'
    const encrypted = await SessionEncryption.encryptText(plaintext)

    await expect(SessionEncryption.decryptText(encrypted)).resolves.toBe(
      plaintext
    )
  })

  it('supports comma-separated nonce bytes and truncates long arrays.', async () => {
    await SessionEncryption.setParameters(
      'test-secret',
      '1,2,3,4,5,6,7,8,9,10,11,12'
    )

    const plaintext = 'session state'
    const encrypted = await SessionEncryption.encryptText(plaintext)

    await expect(SessionEncryption.decryptText(encrypted)).resolves.toBe(
      plaintext
    )
  })

  it.each([
    {
      nonce: new Uint8Array([1, 2, 3, 4]),
      expectedNonce: [1, 2, 3, 4, 0, 0, 0, 0, 0, 0, 0, 0],
      description: 'shorter than 12 bytes',
    },
    {
      nonce: new Uint8Array([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12]),
      expectedNonce: [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12],
      description: 'exactly 12 bytes',
    },
    {
      nonce: new Uint8Array([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14]),
      expectedNonce: [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12],
      description: 'longer than 12 bytes',
    },
  ])(
    'normalizes a nonce that is $description',
    async ({ nonce, expectedNonce }) => {
      await SessionEncryption.setParameters('test-secret', nonce)

      const encrypted = await SessionEncryption.encryptText('session state')
      const encryptedBytes = Uint8Array.from(atob(encrypted), (character) =>
        character.charCodeAt(0)
      )

      expect(Array.from(encryptedBytes.slice(0, 12))).toEqual(expectedNonce)
    }
  )

  it('resets the key and nonce to their defaults.', async () => {
    await SessionEncryption.setParameters(
      'test-secret',
      '1,2,3,4,5,6,7,8,9,10,11,12'
    )
    await SessionEncryption.resetParameters()
    const plaintext = 'session state'
    await expect(SessionEncryption.encryptText(plaintext)).resolves.toBe(
      plaintext
    )

    await SessionEncryption.setSecretKey('test-secret')
    const encrypted = await SessionEncryption.encryptText(plaintext)
    const encryptedBytes = Uint8Array.from(atob(encrypted), (character) =>
      character.charCodeAt(0)
    )

    expect(Array.from(encryptedBytes.slice(0, 12))).toEqual(
      new Array(12).fill(0)
    )
    await expect(SessionEncryption.decryptText(encrypted)).resolves.toBe(
      plaintext
    )
  })
})
