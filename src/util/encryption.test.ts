import { describe, expect, it } from 'vitest'
import { SessionEncryption } from './encryption'

describe('SessionEncryption', () => {
  it.each<{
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
  ])(`encrypts and decrypts. $testTitleSuffix`, async (testParams) => {
    await SessionEncryption.setSecretKey(testParams.secretKey)

    const plaintext = 'session state: \u4e16\u754c'
    const encrypted = await SessionEncryption.encryptText(plaintext)

    if (testParams.disabled) {
      expect(encrypted).toBe(plaintext)
    } else expect(encrypted).not.toBe(plaintext)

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
})
