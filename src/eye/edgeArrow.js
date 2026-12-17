// "Move head": a pulsing amber arrow just inside the edge of a view, on the side the head has gone
// toward, pointing back in (the way to move), with the words beside it, toward the middle. Shared by
// the game's overlay (Game.js) and the calibrations' camera pictures (EyeWizard.jsx's drawPreview).

/**
 * Draws it about the view's middle (where `g` stands, in CSS pixels): `hw`, `hh` the view's half-size;
 * (`dx`, `dy`) the way to move, on the screen (y down; any length, none: the words alone, at the top).
 */
export function drawEdgeArrow(g, hw, hh, dx, dy, text = 'Move head') {
  // (the menu's font and size: 14px × Accessibility → Text Size)
  const scale = parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--text-scale')) || 1;
  const len = Math.hypot(dx, dy);
  g.save();
  g.globalAlpha = 0.6 + 0.4 * Math.sin(performance.now() / 180);
  g.font = `${14 * scale}px system-ui, -apple-system, 'Segoe UI', Roboto, sans-serif`;
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.fillStyle = '#ffc85a';
  g.strokeStyle = '#ffc85a';
  g.shadowColor = 'rgba(0, 0, 0, 0.7)';
  g.shadowBlur = 6;
  if (len < 1e-3) {
    g.fillText(text, 0, -hh + 40);
    g.restore();
    return;
  }
  // its tail where a line from the middle meets the far edge (the side the head went), inset; its tip toward the middle
  const ux = dx / len;
  const uy = dy / len;
  const inset = Math.min(46, hw * 0.25, hh * 0.25);
  const ex = hw - inset;
  const ey = hh - inset;
  const t = Math.min(Math.abs(ux) > 1e-6 ? ex / Math.abs(ux) : Infinity, Math.abs(uy) > 1e-6 ? ey / Math.abs(uy) : Infinity);
  const S = 26;
  const tx = -ux * t + ux * S * 1.6;
  const ty = -uy * t + uy * S * 1.6;
  g.lineWidth = 6;
  g.lineCap = 'round';
  g.lineJoin = 'round';
  g.beginPath();
  g.moveTo(tx - ux * S * 1.6, ty - uy * S * 1.6);
  g.lineTo(tx, ty);
  g.moveTo(tx - ux * S - uy * S * 0.7, ty - uy * S + ux * S * 0.7);
  g.lineTo(tx, ty);
  g.lineTo(tx - ux * S + uy * S * 0.7, ty - uy * S - ux * S * 0.7);
  g.stroke();
  const lx = Math.max(-hw + 60, Math.min(hw - 60, tx + ux * 70));
  const ly = Math.max(-hh + 20, Math.min(hh - 12, ty + uy * 50));
  g.fillText(text, lx, ly);
  g.restore();
}
