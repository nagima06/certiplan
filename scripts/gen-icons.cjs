// 앱 아이콘 PNG 생성 (public/icons/icon.svg → 각 크기). 실행: node scripts/gen-icons.cjs
const { chromium } = require('playwright')
const fs = require('fs')
const path = require('path')
const svg = fs.readFileSync(path.join(__dirname, '../public/icons/icon.svg'), 'utf8')
const out = (n) => path.join(__dirname, '../public/icons', n)
;(async () => {
  const browser = await chromium.launch()
  const page = await browser.newPage()
  const render = async (name, size, { pad = 0, bg = 'transparent', mono = false } = {}) => {
    await page.setViewportSize({ width: size, height: size })
    const inner = size - pad * 2
    const body = mono ? svg.replace(/url\(#g\)/, '#000') : svg
    await page.setContent(`<html><body style="margin:0;background:${bg};display:flex;align-items:center;justify-content:center;width:${size}px;height:${size}px">${body.replace('<svg ', `<svg width="${inner}" height="${inner}" `)}</body></html>`)
    await page.screenshot({ path: out(name), omitBackground: bg === 'transparent' })
  }
  await render('icon-192.png', 192)
  await render('icon-512.png', 512)
  await render('apple-touch-icon.png', 180, { bg: '#ffffff', pad: 0 })
  await render('icon-maskable-512.png', 512, { bg: '#4f46e5', pad: 64 })
  await render('badge-72.png', 72, { mono: true })
  await browser.close()
  console.log('icons generated')
})()
