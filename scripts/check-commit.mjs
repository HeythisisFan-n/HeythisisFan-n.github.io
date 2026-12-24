import { readFileSync } from 'node:fs'

const message = readFileSync(process.argv[2], 'utf8')
  .split(/\r?\n/).filter(line => !line.startsWith('#')).join('\n').trimEnd()
const header = message.split('\n')[0]
if (!/^[a-z][a-z0-9-]*(?:\([a-z0-9][a-z0-9._/-]*\))?!?: [A-Za-z].+$/u.test(header)
    || /\p{Script=Han}/u.test(message)) {
  console.error('Use English Conventional Commits, e.g. feat(blog): add profile icons')
  process.exitCode = 1
}
