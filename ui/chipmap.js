// SVG map of every GPIO of a chip, coloured by what the checker found. Not a physical board pinout:
// pins are laid out in numeric order around the package so any devkit can be read from it.
const COLORS = {
  critical: ['#b42318', '#fff'], warning: ['#d99a3a', '#1c1a17'], used: ['#1f5f99', '#fff'],
  reserved: ['#3f3a33', '#f7f4ee'], free: ['#fffdf9', '#6b655c'],
};

export function chipMap(chip, result) {
  const status = new Map();
  for (const p of chip.gpios) status.set(p, chip.flash.includes(p) || chip.usbJtag.includes(p) ? 'reserved' : 'free');
  if (result) {
    for (const u of result.uses) if (Number.isInteger(u.resolved) && status.has(u.resolved) && status.get(u.resolved) !== 'reserved') status.set(u.resolved, 'used');
    for (const f of [...result.findings].reverse()) {
      if (f.severity === 'info') continue;
      if (status.has(f.pin) && status.get(f.pin) !== 'critical') status.set(f.pin, f.severity);
    }
  }
  const pins = chip.gpios;
  const per = Math.ceil(pins.length / 4);
  const side = 34, W = per * side + 140, H = W;
  const box = { x: 70, y: 70, w: W - 140, h: H - 140 };
  let out = `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="${chip.name} GPIO map"><rect x="${box.x}" y="${box.y}" width="${box.w}" height="${box.h}" rx="10" fill="#26231f"/>`;
  out += `<text x="${W / 2}" y="${H / 2 - 6}" text-anchor="middle" fill="#f7f4ee" font-family="Georgia,serif" font-size="26" font-weight="700">${chip.name}</text>`;
  out += `<text x="${W / 2}" y="${H / 2 + 20}" text-anchor="middle" fill="#a8a29e" font-family="system-ui" font-size="12">${pins.length} GPIOs · numeric order</text>`;
  pins.forEach((p, i) => {
    const s = Math.floor(i / per), k = i % per;
    const off = box.x + 10 + k * ((box.w - 20) / per);
    const cw = (box.w - 20) / per - 4;
    let x, y, w, h;
    if (s === 0) { x = off; y = box.y - 46; w = cw; h = 40; }
    else if (s === 1) { x = box.x + box.w + 6; y = box.y + 10 + k * ((box.h - 20) / per); w = 40; h = cw; }
    else if (s === 2) { x = box.x + box.w - 10 - (k + 1) * ((box.w - 20) / per) + 4; y = box.y + box.h + 6; w = cw; h = 40; }
    else { x = box.x - 46; y = box.y + box.h - 10 - (k + 1) * ((box.h - 20) / per) + 4; w = 40; h = cw; }
    const st = status.get(p);
    const [fill, txt] = COLORS[st];
    const label = `GPIO${p}: ${st}`;
    out += `<g><title>${label}</title><rect x="${x}" y="${y}" width="${w}" height="${h}" rx="5" fill="${fill}" stroke="#1c1a17" stroke-width="1.2"/>`;
    out += `<text x="${x + w / 2}" y="${y + h / 2 + 5}" text-anchor="middle" fill="${txt}" font-family="ui-monospace,Menlo,monospace" font-size="14" font-weight="700">${p}</text></g>`;
  });
  out += '</svg>';
  const legend = `<div class="legend"><span><i style="background:#b42318"></i>critical</span><span><i style="background:#d99a3a"></i>warning</span><span><i style="background:#1f5f99"></i>used, no issue</span><span><i style="background:#3f3a33"></i>reserved (flash / USB)</span><span><i style="background:#fffdf9;border:1px solid #1c1a17"></i>free</span></div>`;
  return `<div class="chipmap">${out}${legend}</div>`;
}
