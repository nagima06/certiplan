// dist-artifact/index.html → 미리보기 페이지(page.html) 변환: 문서 골격 없이 본문만, 외부 글꼴은 Google Fonts 로 대체
const fs = require('fs')
const path = require('path')
const dir = path.join(__dirname, '../dist-artifact')
const html = fs.readFileSync(path.join(dir, 'index.html'), 'utf8')
const tags = [...html.matchAll(/<(script|link)\b[^>]*(?:src|href)="\.\/assets\/[^"]+"[^>]*>(?:<\/script>)?/g)].map((m) => m[0])
const page = [
  '<title>CertiPlan</title>',
  '<meta name="description" content="ICT 자격증 추천과 학습 일정 자동 관리 (데모)">',
  '<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Noto+Sans+KR:wght@400;500;600;700;800&display=swap">',
  '<style>:root{color-scheme:light}body{background:#f8fafc}</style>',
  ...tags,
  '<div id="root"></div>',
].join('\n')
fs.writeFileSync(path.join(dir, 'page.html'), page + '\n')
const files = fs.readdirSync(path.join(dir, 'assets'))
fs.writeFileSync(path.join(dir, 'files.json'), JSON.stringify(Object.fromEntries(files.map((f) => [`assets/${f}`, `dist-artifact/assets/${f}`])), null, 1))
console.log(tags.length, 'tags,', files.length, 'asset files')
