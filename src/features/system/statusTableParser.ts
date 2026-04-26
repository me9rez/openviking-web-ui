export interface ParsedStatusTable {
  rows: string[][]
}

function isDividerLine(line: string) {
  return /^[+\-| ]+$/.test(line)
}

function isPipeOnlyLine(line: string) {
  return /^[| ]+$/.test(line)
}

function splitPipeColumns(line: string) {
  const parts = line.split('|').map((part) => part.trim())
  return parts.filter((part) => part.length > 0)
}

function splitWhitespaceColumns(line: string) {
  return line.split(/\s{2,}/).map((part) => part.trim()).filter(Boolean)
}

function parseLine(line: string) {
  if (line.includes('|')) {
    return splitPipeColumns(line)
  }

  return splitWhitespaceColumns(line)
}

export function parseStatusTable(raw?: string): ParsedStatusTable {
  if (!raw?.trim()) {
    return { rows: [] }
  }

  const rows = raw
    .split('\n')
    .map((line) => line.trim())
    .filter((line) => line.length > 0)
    .filter((line) => !isDividerLine(line))
    .filter((line) => !isPipeOnlyLine(line))
    .map(parseLine)
    .filter((row) => row.length > 0)

  return { rows }
}
