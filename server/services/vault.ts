import { mkdir, readdir, readFile, rename, rm, stat, unlink, writeFile } from 'node:fs/promises'
import path from 'node:path'

export interface VaultNode {
  key: string
  name: string
  path: string
  isDir: boolean
  size?: number
  updatedAt?: string
  children?: VaultNode[]
}

export interface VaultDocument {
  path: string
  frontmatter: Record<string, string>
  content: string
}

function normalizeVaultPath(input: string) {
  return input.replace(/\\/g, '/').replace(/^\/+/, '')
}

function parseFrontmatter(raw: string) {
  if (!raw.startsWith('---\n')) {
    return {
      frontmatter: {} as Record<string, string>,
      content: raw,
    }
  }

  const end = raw.indexOf('\n---\n', 4)
  if (end === -1) {
    return {
      frontmatter: {} as Record<string, string>,
      content: raw,
    }
  }

  const block = raw.slice(4, end)
  const content = raw.slice(end + 5)
  const frontmatter: Record<string, string> = {}

  for (const line of block.split('\n')) {
    const idx = line.indexOf(':')
    if (idx <= 0) {
      continue
    }
    const key = line.slice(0, idx).trim()
    const value = line.slice(idx + 1).trim()
    if (key) {
      frontmatter[key] = value
    }
  }

  return {
    frontmatter,
    content,
  }
}

function stringifyFrontmatter(frontmatter: Record<string, string>) {
  const entries = Object.entries(frontmatter).filter(([key]) => Boolean(key.trim()))
  if (!entries.length) {
    return ''
  }

  const lines = entries.map(([key, value]) => `${key}: ${value}`)
  return `---\n${lines.join('\n')}\n---\n\n`
}

export class VaultService {
  private rootDir: string

  constructor(rootDir: string) {
    this.rootDir = path.resolve(rootDir)
  }

  async init() {
    await mkdir(this.rootDir, { recursive: true })
  }

  private resolveSafe(target = '') {
    const normalized = normalizeVaultPath(target)
    const abs = path.resolve(this.rootDir, normalized)

    if (abs !== this.rootDir && !abs.startsWith(`${this.rootDir}${path.sep}`)) {
      throw new Error('Path escapes vault root')
    }

    return {
      normalized,
      abs,
    }
  }

  private async walk(relativePath = ''): Promise<VaultNode[]> {
    const { abs, normalized } = this.resolveSafe(relativePath)
    const entries = await readdir(abs, { withFileTypes: true })

    const nodes = await Promise.all(
      entries
        .sort((a, b) => {
          if (a.isDirectory() && !b.isDirectory()) {
            return -1
          }
          if (!a.isDirectory() && b.isDirectory()) {
            return 1
          }
          return a.name.localeCompare(b.name)
        })
        .map(async (entry) => {
          const childPath = normalized ? `${normalized}/${entry.name}` : entry.name
          const childStat = await stat(path.resolve(abs, entry.name))

          if (entry.isDirectory()) {
            const children = await this.walk(childPath)
            return {
              key: childPath,
              name: entry.name,
              path: childPath,
              isDir: true,
              updatedAt: childStat.mtime.toISOString(),
              children,
            } satisfies VaultNode
          }

          return {
            key: childPath,
            name: entry.name,
            path: childPath,
            isDir: false,
            size: childStat.size,
            updatedAt: childStat.mtime.toISOString(),
          } satisfies VaultNode
        }),
    )

    return nodes
  }

  async tree() {
    return this.walk('')
  }

  async readDoc(targetPath: string): Promise<VaultDocument> {
    const { normalized, abs } = this.resolveSafe(targetPath)
    const raw = await readFile(abs, 'utf8')
    const { frontmatter, content } = parseFrontmatter(raw)

    return {
      path: normalized,
      frontmatter,
      content,
    }
  }

  async saveDoc(input: { path: string; frontmatter: Record<string, string>; content: string }) {
    const now = new Date().toISOString()
    const { abs } = this.resolveSafe(input.path)
    await mkdir(path.dirname(abs), { recursive: true })

    const mergedFrontmatter = {
      ...input.frontmatter,
      updated_at: input.frontmatter.updated_at ?? now,
    }

    const payload = `${stringifyFrontmatter(mergedFrontmatter)}${input.content}`
    await writeFile(abs, payload, 'utf8')

    return {
      path: normalizeVaultPath(input.path),
      updated_at: mergedFrontmatter.updated_at,
    }
  }

  async createDoc(input: { path: string; title?: string; template?: string }) {
    const now = new Date().toISOString()
    const normalizedPath = normalizeVaultPath(input.path)
    const title = input.title?.trim() || path.basename(normalizedPath, path.extname(normalizedPath))

    await this.saveDoc({
      path: normalizedPath,
      frontmatter: {
        title,
        created_at: now,
        updated_at: now,
      },
      content: input.template ?? `# ${title}\n\n`,
    })

    return {
      path: normalizedPath,
      title,
    }
  }

  async moveDoc(input: { from: string; to: string }) {
    const fromPath = this.resolveSafe(input.from)
    const toPath = this.resolveSafe(input.to)
    await mkdir(path.dirname(toPath.abs), { recursive: true })
    await rename(fromPath.abs, toPath.abs)

    return {
      from: fromPath.normalized,
      to: toPath.normalized,
    }
  }

  async deleteDoc(input: { path: string; recursive?: boolean }) {
    const target = this.resolveSafe(input.path)
    const targetStat = await stat(target.abs)

    if (targetStat.isDirectory()) {
      await rm(target.abs, {
        recursive: Boolean(input.recursive),
        force: false,
      })
    } else {
      await unlink(target.abs)
    }

    return {
      path: target.normalized,
    }
  }

  async search(query: string) {
    const keyword = query.trim().toLowerCase()
    if (!keyword) {
      return [] as Array<{ path: string; score: number; snippet: string }>
    }

    const queue = ['']
    const results: Array<{ path: string; score: number; snippet: string }> = []

    while (queue.length > 0) {
      const relative = queue.shift() ?? ''
      const { abs, normalized } = this.resolveSafe(relative)
      const entries = await readdir(abs, { withFileTypes: true })

      for (const entry of entries) {
        const child = normalized ? `${normalized}/${entry.name}` : entry.name
        if (entry.isDirectory()) {
          queue.push(child)
          continue
        }

        if (!/\.(md|markdown|txt|json|yaml|yml)$/i.test(entry.name)) {
          continue
        }

        const { abs: fileAbs } = this.resolveSafe(child)
        const text = await readFile(fileAbs, 'utf8')
        const plain = text.toLowerCase()
        const idx = plain.indexOf(keyword)
        if (idx === -1) {
          continue
        }

        const start = Math.max(0, idx - 40)
        const end = Math.min(text.length, idx + keyword.length + 120)

        results.push({
          path: child,
          score: 1,
          snippet: text.slice(start, end).replace(/\s+/g, ' ').trim(),
        })
      }
    }

    return results
  }
}
