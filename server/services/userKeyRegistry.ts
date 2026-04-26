import { mkdir, readFile, writeFile } from 'node:fs/promises'
import path from 'node:path'

export interface UserCredentialRecord {
  account_id: string
  user_id: string
  user_key: string
  updated_at: string
}

interface UserKeyRegistryPayload {
  version: 1
  items: UserCredentialRecord[]
}

function makeKey(accountId: string, userId: string) {
  return `${accountId}::${userId}`
}

export class UserKeyRegistryService {
  private filePath: string

  constructor(filePath: string) {
    this.filePath = path.resolve(filePath)
  }

  async init() {
    await mkdir(path.dirname(this.filePath), { recursive: true })
    try {
      await readFile(this.filePath, 'utf8')
    } catch {
      const initial: UserKeyRegistryPayload = {
        version: 1,
        items: [],
      }
      await writeFile(this.filePath, JSON.stringify(initial, null, 2), 'utf8')
    }
  }

  private async readAll() {
    const raw = await readFile(this.filePath, 'utf8')
    const parsed = JSON.parse(raw) as Partial<UserKeyRegistryPayload>
    return Array.isArray(parsed.items) ? parsed.items : []
  }

  private async writeAll(items: UserCredentialRecord[]) {
    const payload: UserKeyRegistryPayload = {
      version: 1,
      items,
    }
    await writeFile(this.filePath, JSON.stringify(payload, null, 2), 'utf8')
  }

  async upsert(input: { account_id: string; user_id: string; user_key: string }) {
    const all = await this.readAll()
    const now = new Date().toISOString()
    const incoming: UserCredentialRecord = {
      account_id: input.account_id,
      user_id: input.user_id,
      user_key: input.user_key,
      updated_at: now,
    }

    const map = new Map<string, UserCredentialRecord>()
    for (const item of all) {
      map.set(makeKey(item.account_id, item.user_id), item)
    }
    map.set(makeKey(input.account_id, input.user_id), incoming)

    const next = [...map.values()].sort((a, b) => {
      if (a.account_id !== b.account_id) {
        return a.account_id.localeCompare(b.account_id)
      }
      return a.user_id.localeCompare(b.user_id)
    })
    await this.writeAll(next)
    return incoming
  }

  async list() {
    const items = await this.readAll()
    return items.sort((a, b) => {
      if (a.account_id !== b.account_id) {
        return a.account_id.localeCompare(b.account_id)
      }
      return a.user_id.localeCompare(b.user_id)
    })
  }
}
