const { ensurePty } = require('./ensure-pty.cjs')

if (process.env.ZSHELL_SKIP_REBUILD === '1') process.exit(0)

try {
  ensurePty()
} catch (error) {
  console.warn('[zshell] node-pty rebuild failed:', error.message)
  console.warn('[zshell] Run: zshell --doctor after installing Xcode Command Line Tools')
}

process.exit(0)
