import { execFileSync } from 'node:child_process'

function git(...args) {
  return execFileSync('git',args,{encoding:'utf8'}).trim()
}
function clean() {
  if (git('status','--porcelain')) {
    console.error('工作区有变化。请检查 git status、预览并提交需要公开的内容后重试。')
    process.exit(1)
  }
}
function run(program,...args) {
  execFileSync(program,args,{stdio:'inherit'})
}
if (git('branch','--show-current') !== 'main') throw Error('请从 main 发布')
clean()
run('git','fetch','origin','main')
git('merge-base','--is-ancestor','origin/main','HEAD')
run(process.execPath,'scripts/wechat.mjs','pull')
clean()
run('hugo','--gc','--minify','--panicOnWarning')
run(process.execPath,'scripts/wechat.mjs','push')
run('git','push','origin','main')
