// Draws an open umbrella seen from above: eight panels, one of them in a third colour, with the edge pulled in between the ribs.
const COLOURS = { ink: '#14150f', white: '#ffffff', violet: '#6b3fd4', lime: '#c9f24d', stone: '#b9b4ab' }

function drawUmbrella(svg) {
  const [a, b, c = a] = svg.dataset.umbrella.split(' ').map(name => COLOURS[name])
  const at = (angle, r) => [Math.cos(angle) * r, Math.sin(angle) * r].map(n => n.toFixed(2)).join(' ')
  let panels = '', ribs = ''
  for (let i = 0; i < 8; i++) {
    const from = (i - 0.5) * Math.PI / 4, to = from + Math.PI / 4
    panels += `<path fill="${i === 6 ? c : i % 2 ? b : a}" d="M0 0L${at(from, 98)}Q${at(from + Math.PI / 8, 80)} ${at(to, 98)}Z"/>`
    ribs += `<path d="M0 0L${at(from, 98)}"/><circle cx="${at(from, 98).split(' ')[0]}" cy="${at(from, 98).split(' ')[1]}" r="1.6"/>`
  }
  svg.setAttribute('viewBox', '-100 -100 200 200')
  svg.innerHTML = `<g>${panels}<g stroke="#b9b4ab" stroke-width=".7" fill="#b9b4ab">${ribs}</g><circle r="4.5" fill="#b9b4ab"/></g>`
}
