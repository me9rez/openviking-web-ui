import { describe, expect, it } from 'vitest'
import { parseStatusTable } from './statusTableParser'

describe('parseStatusTable', () => {
  it('parses ascii table strings and strips divider noise', () => {
    const input = `
| Queue | Pending | In Progress | Processed | Errors | Total |
|-------|---------|-------------|-----------|--------|-------|
| Semantic-Nodes | 0 | 0 | 0 | 0 | 0 |
| TOTAL | 0 | 0 | 0 | 0 | 0 |
`

    const result = parseStatusTable(input)
    expect(result.rows).toEqual([
      ['Queue', 'Pending', 'In Progress', 'Processed', 'Errors', 'Total'],
      ['Semantic-Nodes', '0', '0', '0', '0', '0'],
      ['TOTAL', '0', '0', '0', '0', '0'],
    ])
  })

  it('parses multi-space separated status rows', () => {
    const input = `provider_model  healthy  detail
dense_embedding  yes  text-embedding-3-small
rerank  yes  bge-reranker-v2-m3`

    const result = parseStatusTable(input)
    expect(result.rows).toEqual([
      ['provider_model', 'healthy', 'detail'],
      ['dense_embedding', 'yes', 'text-embedding-3-small'],
      ['rerank', 'yes', 'bge-reranker-v2-m3'],
    ])
  })

  it('drops divider-like and pipe-only lines', () => {
    const input = `
|
+----------------+---------+-------+
|    |
`

    const result = parseStatusTable(input)
    expect(result.rows).toEqual([])
  })

  it('keeps valid data lines around ascii borders', () => {
    const input = `
+-----------+------------+--------------+---------+
| Collection | Index Count | Vector Count | Status |
+-----------+------------+--------------+---------+
| context | 1 | 55 | OK |
+-----------+------------+--------------+---------+
| TOTAL | 1 | 55 | OK |
`

    const result = parseStatusTable(input)
    expect(result.rows).toEqual([
      ['Collection', 'Index Count', 'Vector Count', 'Status'],
      ['context', '1', '55', 'OK'],
      ['TOTAL', '1', '55', 'OK'],
    ])
  })
})
