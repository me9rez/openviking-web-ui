const USER_KEYS_STORAGE_KEY = 'openviking.admin.userkeys.v1'

type UserKeysRecord = Record<string, string>

function isBrowser() {
  return typeof window !== 'undefined' && typeof window.localStorage !== 'undefined'
}

function readRecord(): UserKeysRecord {
  if (!isBrowser()) {
    return {}
  }

  const raw = window.localStorage.getItem(USER_KEYS_STORAGE_KEY)
  if (!raw) {
    return {}
  }

  try {
    const parsed = JSON.parse(raw)
    return parsed && typeof parsed === 'object' ? (parsed as UserKeysRecord) : {}
  } catch {
    return {}
  }
}

function saveRecord(record: UserKeysRecord) {
  if (!isBrowser()) {
    return
  }

  window.localStorage.setItem(USER_KEYS_STORAGE_KEY, JSON.stringify(record))
}

function keyFor(accountId: string, userId: string) {
  return `${accountId}:${userId}`
}

export function getStoredUserKey(accountId: string, userId: string) {
  const record = readRecord()
  return record[keyFor(accountId, userId)] ?? ''
}

export function setStoredUserKey(accountId: string, userId: string, userKey: string) {
  const record = readRecord()
  record[keyFor(accountId, userId)] = userKey
  saveRecord(record)
}

export function getStoredUserKeysByAccount(accountId: string) {
  const record = readRecord()
  const entries = Object.entries(record)
  const result: Record<string, string> = {}

  for (const [compositeKey, value] of entries) {
    const [currentAccountId, userId] = compositeKey.split(':')
    if (currentAccountId === accountId && userId) {
      result[userId] = value
    }
  }

  return result
}
