import logo from './china-telecom.png?inline'

// The square icon shows the left-hand symbol of the same 500 × 144 lockup.
// Keep the original PNG embedded so the standalone page works without a network.
const icon = document.querySelector<HTMLLinkElement>('link[rel="icon"]')
if (icon) {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 148 148"><image y="2" width="500" height="144" href="${logo}"/></svg>`
  icon.type = 'image/svg+xml'
  icon.href = 'data:image/svg+xml,' + encodeURIComponent(svg)
}

export default logo
