import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { readTextFile, writeTextFile } from './files'

let tempDir = ''

beforeEach(async () => {
  tempDir = await fs.promises.mkdtemp(path.join(os.tmpdir(), 'zshell-files-'))
})

afterEach(async () => {
  if (tempDir) await fs.promises.rm(tempDir, { recursive: true, force: true })
})

async function makeFile(name: string, content: string | Buffer): Promise<string> {
  const target = path.join(tempDir, name)
  await fs.promises.writeFile(target, content)
  return target
}

describe('readTextFile', () => {
  it('reads a UTF-8 text file', async () => {
    const target = await makeFile('hello.php', '<?php echo "hi";\n')
    const result = await readTextFile(target)
    expect(result.ok).toBe(true)
    expect(result.path).toBe(target)
    expect(result.content).toBe('<?php echo "hi";\n')
    expect(result.eol).toBe('\n')
    expect(result.size).toBe(Buffer.byteLength('<?php echo "hi";\n'))
    expect(result.mtime).toBeGreaterThan(0)
  })

  it('normalizes CRLF and reports the original line ending', async () => {
    const target = await makeFile('windows.css', '.a {\r\n  color: red;\r\n}\r\n')
    const result = await readTextFile(target)
    expect(result.ok).toBe(true)
    expect(result.content).toBe('.a {\n  color: red;\n}\n')
    expect(result.eol).toBe('\r\n')
  })

  it('reports a missing file', async () => {
    const result = await readTextFile(path.join(tempDir, 'missing.txt'))
    expect(result.ok).toBe(false)
    expect(result.error).toBe('File not found')
  })

  it('rejects directories', async () => {
    const result = await readTextFile(tempDir)
    expect(result.ok).toBe(false)
    expect(result.error).toBe('Not a regular file')
  })

  it('rejects binary files', async () => {
    const target = await makeFile('image.png', Buffer.from([0x89, 0x50, 0x00, 0x4e, 0x47]))
    const result = await readTextFile(target)
    expect(result.ok).toBe(false)
    expect(result.error).toContain('Binary file')
  })

  it('rejects files above the read limit', async () => {
    const target = await makeFile('huge.txt', Buffer.alloc(2 * 1024 * 1024 + 1, 0x61))
    const result = await readTextFile(target)
    expect(result.ok).toBe(false)
    expect(result.error).toContain('too large')
  })

  it('reports missing paths', async () => {
    const result = await readTextFile('')
    expect(result.ok).toBe(false)
    expect(result.error).toBe('No file path')
  })
})

describe('writeTextFile', () => {
  it('writes content and returns new metadata', async () => {
    const target = await makeFile('app.js', 'const a = 1\n')
    const read = await readTextFile(target)
    const result = await writeTextFile(target, 'const a = 2\n', {
      expectedMtime: read.mtime
    })
    expect(result.ok).toBe(true)
    expect(result.path).toBe(target)
    expect(result.size).toBe(Buffer.byteLength('const a = 2\n'))
    expect(result.mtime).toBeGreaterThanOrEqual(read.mtime)
    expect(await fs.promises.readFile(target, 'utf8')).toBe('const a = 2\n')
  })

  it('writes CRLF bytes exactly as sent', async () => {
    const target = await makeFile('crlf.txt', 'a\r\nb\r\n')
    const read = await readTextFile(target)
    const result = await writeTextFile(target, 'a\r\nc\r\n', { expectedMtime: read.mtime })
    expect(result.ok).toBe(true)
    expect(await fs.promises.readFile(target, 'utf8')).toBe('a\r\nc\r\n')
  })

  it('detects conflicts when the file changed on disk', async () => {
    const target = await makeFile('conflict.txt', 'one')
    const read = await readTextFile(target)
    await fs.promises.writeFile(target, 'two')
    const future = (await fs.promises.stat(target)).mtimeMs + 5000
    await fs.promises.utimes(target, future / 1000, future / 1000)

    const result = await writeTextFile(target, 'three', { expectedMtime: read.mtime })
    expect(result.ok).toBe(false)
    expect(result.conflict).toBe(true)
    expect(result.error).toContain('changed on disk')
    expect(await fs.promises.readFile(target, 'utf8')).toBe('two')
  })

  it('overwrites on request even when a conflict exists', async () => {
    const target = await makeFile('force.txt', 'one')
    const read = await readTextFile(target)
    await fs.promises.writeFile(target, 'two')
    const future = (await fs.promises.stat(target)).mtimeMs + 5000
    await fs.promises.utimes(target, future / 1000, future / 1000)

    const result = await writeTextFile(target, 'three', {
      expectedMtime: read.mtime,
      force: true
    })
    expect(result.ok).toBe(true)
    expect(await fs.promises.readFile(target, 'utf8')).toBe('three')
  })

  it('preserves file permissions', async () => {
    const target = await makeFile('script.sh', 'echo one\n')
    await fs.promises.chmod(target, 0o755)
    const result = await writeTextFile(target, 'echo two\n')
    expect(result.ok).toBe(true)
    const stat = await fs.promises.stat(target)
    expect(stat.mode & 0o777).toBe(0o755)
  })

  it('reports a file that disappeared', async () => {
    const result = await writeTextFile(path.join(tempDir, 'gone.txt'), 'data')
    expect(result.ok).toBe(false)
    expect(result.error).toBe('File no longer exists')
  })

  it('rejects directories and non-string content', async () => {
    const dirResult = await writeTextFile(tempDir, 'data')
    expect(dirResult.ok).toBe(false)
    expect(dirResult.error).toBe('Not a regular file')

    const target = await makeFile('bad.txt', 'ok')
    const badResult = await writeTextFile(target, 42 as unknown as string)
    expect(badResult.ok).toBe(false)
    expect(badResult.error).toBe('Invalid file content')
  })

  it('rejects writes above the size limit', async () => {
    const target = await makeFile('big.txt', 'ok')
    const result = await writeTextFile(target, 'a'.repeat(4 * 1024 * 1024 + 1))
    expect(result.ok).toBe(false)
    expect(result.error).toContain('too large')
    expect(await fs.promises.readFile(target, 'utf8')).toBe('ok')
  })

  it('writes through a symlink without replacing the link', async () => {
    const realTarget = await makeFile('real.txt', 'old')
    const link = path.join(tempDir, 'link.txt')
    await fs.promises.symlink(realTarget, link)
    const result = await writeTextFile(link, 'new')
    expect(result.ok).toBe(true)
    const stat = await fs.promises.lstat(link)
    expect(stat.isSymbolicLink()).toBe(true)
    expect(await fs.promises.readFile(realTarget, 'utf8')).toBe('new')
  })
})
