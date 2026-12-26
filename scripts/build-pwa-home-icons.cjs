// Dedicated full-bleed home-screen and favicon artwork. iOS/Android apply their own mask;
// never bake the inset macOS icon tile into an apple-touch/maskable icon.
// Run: pnpm exec electron scripts/build-pwa-home-icons.cjs
const { app, BrowserWindow, nativeImage } = require('electron')
const fs = require('node:fs/promises')
const path = require('node:path')
const os = require('node:os')
const assert = require('node:assert/strict')
async function run() {
  const root = path.resolve(__dirname, '..')
  const temporary = await fs.mkdtemp(path.join(os.tmpdir(), 'polyhedron-home-icons-'))
  app.setPath('userData', temporary)
  await app.whenReady()
  app.dock?.hide()
  const source = await fs.readFile(path.join(root, 'src/renderer/src/assets/polyhedron-logo.svg'), 'utf8')
  const logoPath = source.match(/<path\b[^>]*\bd="([^"]+)"/)?.[1]
  assert(logoPath, 'Use the original vector Polyhedron P mark')
  // iOS uses a rounded-square mask: fill ~66% of height. Android's
  // maskable assets retain the smaller artwork inside the safe circle.
  const artwork = (size, rounded = false) => {
    const height = size === 180 ? 660 : size <= 64 ? 700 : 560
    const width = Math.round(height * (1551 / 1814))
    const bg = rounded
      ? `<rect x="48" y="48" width="928" height="928" rx="210" fill="url(#background)" stroke="#ffffff" stroke-opacity="0.12" stroke-width="12"/>`
      : `<rect width="1024" height="1024" fill="url(#background)"/>`
    return `<svg xmlns="http://www.w3.org/2000/svg" width="1024" height="1024" viewBox="0 0 1024 1024"><defs><linearGradient id="background" x2="0" y2="1"><stop stop-color="#1E1F24"/><stop offset="1" stop-color="#0E0F12"/></linearGradient></defs>${bg}<svg x="${Math.round((1024 - width) / 2)}" y="${Math.round((1024 - height) / 2)}" width="${width}" height="${height}" viewBox="0 0 1551 1814"><path fill="#A7F175" d="${logoPath}"/></svg></svg>`
  }
  const window = new BrowserWindow({ show:false })
  await window.loadURL('data:text/html,<meta http-equiv="Content-Security-Policy" content="default-src %27none%27; img-src data:">')
  const render = async (size, rounded = false) => window.webContents.executeJavaScript(`(async () => {
    const image = new Image(); image.src = 'data:image/svg+xml;base64,${Buffer.from(artwork(size, rounded)).toString('base64')}'; await image.decode();
    const canvas = document.createElement('canvas'); canvas.width = canvas.height = 1024;
    canvas.getContext('2d').drawImage(image,0,0); return canvas.toDataURL('image/png');
  })()`)
  const output = path.join(root, 'pwa/public/icons')
  await fs.mkdir(output, { recursive:true })
  // Opaque full-bleed home-screen icons
  for (const size of [180,192,512]) {
    const icon = nativeImage.createFromDataURL(await render(size, false))
    const resized = icon.resize({ width:size, height:size, quality:'best' })
    const pixels = resized.toBitmap()
    assert.equal(pixels.length, size * size * 4)
    for (let i = 3; i < pixels.length; i += 4) assert.equal(pixels[i],255,'Home-screen icons must be fully opaque, including all corners')
    const png = resized.toPNG()
    await fs.writeFile(path.join(output, `polyhedron-home-${size === 180 ? 'v3' : 'v2'}-${size}.png`), png)
    if (size === 180) await fs.writeFile(path.join(output, 'polyhedron-home-v2-180.png'), png)
    await fs.writeFile(path.join(output, `icon-${size}.png`), png)
    await fs.writeFile(path.join(output, `polyhedron-${size}.png`), png)
  }
  // Rounded favicons
  for (const size of [32, 64]) {
    const icon = nativeImage.createFromDataURL(await render(size, true))
    const png = icon.resize({ width: size, height: size, quality: 'best' }).toPNG()
    await fs.writeFile(path.join(output, `polyhedron-${size}.png`), png)
    if (size === 32) await fs.writeFile(path.join(output, 'favicon-32.png'), png)
  }
  await fs.writeFile(
    path.join(output, 'polyhedron-logo.svg'),
    `<?xml version="1.0" encoding="UTF-8"?>\n<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1551 1814">\n  <path fill="#A7F175" d="${logoPath}" />\n</svg>\n`
  )
  await fs.rm(path.join(output, 'polyhedron-dragon.svg'), { force: true })
  window.destroy()
  console.log('Generated opaque 180/192/512px home-screen icons and favicons from the vector Polyhedron P mark.')
  app.quit()
}
run().catch(error => { console.error(error); app.exit(1) })
