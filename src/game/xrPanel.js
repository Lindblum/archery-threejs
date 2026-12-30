// A panel in XR (threejs-ui: one template, two renderers): the menu model's panel (menu.js
// optionsPanel, or a card App.jsx builds: a title, status lines, buttons, wells) drawn on a canvas
// onto a 1 cm slab, since WebXR can't show page elements. Ported from earth-threejs's
// XRMenuPanel.jsx to plain three.js: the same layout and drawing (toggle, title, status, "Name:
// Value" buttons, groups, dropdowns two to a row, sliders with their 280 px track, wells, the
// Controls guide), scrolling past MAX_VIEW_H with arrows, a thumb and the thumbstick. No resize grip.
// The game (xr.js) points controller rays at it: pick() names the control under a point.

import * as THREE from 'three';
import { iconSvg } from '../Icon.jsx';
import { parseSlide, settingItems, slideId, snapToSlider, splitLabel } from '../menu.js';
import { guideImage } from '../controlsGuide.js';
import { subscribeTheme, ui } from '../theme.js';
import { SWITCH_W, drawSwitch, isToggle, switchState } from '../toggle.js';

const W = 1000; // canvas px of the reference width...
const WIDTH_M = 0.44; // ...which is this many metres
export const PX_M = WIDTH_M / W;
const PAD = 32;
const TITLE_Y = 68;
const LINE_H = 40;
const BUTTON_H = 62;
const GAP = 16;
const ICON = 44;
const ICON_GAP = 28;
const TOGGLE = 72;
const GEAR_ICON = 40;
const MAX_VIEW_H = 1150;
const SCROLL_COLUMN = 44;
const SCROLL_GAP = 16;
const ARROW = 40;
const BAR = 12;
export const SCROLL_UP = 'menu:scrollUp';
export const SCROLL_DOWN = 'menu:scrollDown';
export const SCROLL_TRACK = 'menu:scrollTrack';
const FONT = 'system-ui, -apple-system, "Segoe UI", Roboto, sans-serif';
const BUTTON_FONT = `500 34px ${FONT}`;
const TITLE_FONT = `650 46px ${FONT}`;
const INSET = 18;
const VALUE_GAP = 40;
const TRAILING = 36;
const OPTION_FONT = `400 30px ${FONT}`;
const OPTION_H = 52;
const OPTION_GAP = 10;
const OPTION_INDENT = 54;
const CHECK = 30;
const OPTION_ICON = 32;
const OPTION_ICON_GAP = 14;
const WELL_PAD = 18;
const KV_ROW = 42;
const KV_FONT = `600 28px ${FONT}`;
const KV_VALUE_FONT = `400 28px ${FONT}`;
/** The lines a well's row takes: its third if a number; one with a bar ({ meter, warn }), or nothing: 1. */
const rowLines = (row) => (typeof row[2] === 'number' ? row[2] : 1);
const wellHeight = (rows) => 2 * WELL_PAD + rows.reduce((n, row) => n + rowLines(row), 0) * KV_ROW;
const METER_EASE = 6; // per second: how quickly a row's bar closes on its value (most of the way between two of perf.js's updates)
const TRACK = 280;
const KNOB = 17;
const SLAB_DEPTH_M = 0.01;
const SLAB_GAP_M = 0.0005;
const FRAME_RADIUS = 40;

const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));

const iconImages = new Map();
function iconImage(name, onLoad) {
  const key = `${ui.strong} ${name}`; // (one for each theme's colour)
  if (!iconImages.has(key)) {
    const img = new Image();
    img.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(iconSvg(name, ui.strong))}`;
    iconImages.set(key, img);
  }
  const img = iconImages.get(key);
  if (!img.complete) img.addEventListener('load', onLoad, { once: true });
  return img;
}

const WELL_NAME_GAP = 28;
/** A well's names' column, `w` wide: as wide as its widest name, at most 45 % of it. */
const wellNameWidth = (rows, w) => Math.min(w * 0.45, Math.max(0, ...rows.map(([name]) => textWidth(name, KV_FONT))));
/** A well's rows, `w` wide, a row's lines 0 (as many as its value takes: About's) counted (as earth-threejs's). */
function wellRows(rows, w) {
  if (!rows.some((row) => row[2] === 0)) return rows;
  const room = w - 2 * WELL_PAD - wellNameWidth(rows, w) - WELL_NAME_GAP;
  return rows.map(([name, value, lines]) => (lines === 0 ? [name, value, wrapText(String(value), room, KV_VALUE_FONT).length] : [name, value, lines]));
}

let measureCtx;
/** `text` in lines no wider than `maxWidth` (a longer word gets a line to itself). */
function wrapText(text, maxWidth, font) {
  const out = [];
  let current = '';
  for (const word of text.split(' ')) {
    const next = current ? `${current} ${word}` : word;
    if (current && textWidth(next, font) > maxWidth) {
      out.push(current);
      current = word;
    } else current = next;
  }
  return [...out, current];
}
function textWidth(text, font) {
  measureCtx ??= document.createElement('canvas').getContext('2d');
  measureCtx.font = font;
  return measureCtx.measureText(text).width;
}

function labelWidth(label) {
  const { name, value } = splitLabel(label);
  const least = switchState(value) ? SWITCH_W : 0;
  return value ? textWidth(`${name}:`, BUTTON_FONT) + VALUE_GAP + Math.max(least, textWidth(value, BUTTON_FONT)) : textWidth(name, BUTTON_FONT);
}

const sliderTrack = (r) => ({ x0: r.x + r.w - INSET - KNOB - TRACK, x1: r.x + r.w - INSET - KNOB });
/** Slider `item`'s value at canvas x `px` on button rect `r`, snapped to its steps. */
function sliderValueAt(item, r, px) {
  const { x0, x1 } = sliderTrack(r);
  const { min, max } = item.slider;
  return snapToSlider(item.slider, min + clamp((px - x0) / (x1 - x0), 0, 1) * (max - min));
}

function panelWidth(title, labels, choices, sliderLabels, minWidth = 560) {
  // (as deep as the deepest settings: a group's group, Controls' submenus)
  const button = 2 * OPTION_INDENT + INSET + ICON + ICON_GAP + Math.max(0, ...labels.map(labelWidth)) + ICON_GAP + TRAILING + INSET;
  const slider = 2 * OPTION_INDENT + Math.max(0, ...sliderLabels.map((l) => INSET + ICON + ICON_GAP + labelWidth(l) + 24 + TRACK + KNOB + INSET));
  const choiceWidth = ({ label, icon }) => textWidth(label, OPTION_FONT) + (icon ? OPTION_ICON + OPTION_ICON_GAP : 0);
  const choice = 2 * INSET + CHECK + 10 + Math.max(0, ...choices.map(choiceWidth));
  const choiceRow = 3 * OPTION_INDENT + 2 * choice + OPTION_GAP;
  const titleRow = TOGGLE + 24 + textWidth(title, TITLE_FONT);
  return Math.ceil(Math.max(2 * PAD + Math.max(button, slider, choiceRow, titleRow), minWidth));
}

const bodyTop = (lines) => TITLE_Y + 34 + lines * LINE_H + 10;

/** Canvas size and hit rectangles: { id, x, y, w, h } plus `item`, `option`, `well` or `guide`. */
function layout(toggleId, open, items, lines, panelW) {
  const rects = [{ id: toggleId, x: PAD, y: TITLE_Y - TOGGLE / 2, w: TOGGLE, h: TOGGLE }];
  if (!open) return { width: 2 * PAD + TOGGLE, height: 2 * (TITLE_Y - TOGGLE / 2) + TOGGLE, rects };
  let y = bodyTop(lines);
  const place = (list, x) => {
    const w = panelW - PAD - x;
    for (const item of list) {
      if (item.well) {
        const well = wellRows(item.well, w);
        const h = wellHeight(well);
        rects.push({ id: item.id, well, x, y, w, h });
        y += h + GAP;
        continue;
      }
      rects.push({ id: item.id, item, x, y, w, h: BUTTON_H });
      y += BUTTON_H + GAP;
      if (item.group?.open) place(item.group.items, x + OPTION_INDENT);
      if (item.group?.open && item.group.guide) {
        const gx = x + OPTION_INDENT;
        const gw = panelW - PAD - gx;
        const gh = Math.round(((gw - 2 * WELL_PAD) * item.group.guide.height) / item.group.guide.width) + 2 * WELL_PAD; // (in a well, padded)
        rects.push({ id: `guide:${item.id}`, guide: item.group.guide, x: gx, y, w: gw, h: gh });
        y += gh + GAP;
      }
      if (!item.dropdown?.open) continue;
      const optionW = (w - OPTION_INDENT - OPTION_GAP) / 2;
      item.dropdown.options.forEach((option, i) => {
        rects.push({ id: option.id, option, x: x + OPTION_INDENT + (i % 2) * (optionW + OPTION_GAP), y: y + Math.floor(i / 2) * (OPTION_H + OPTION_GAP), w: optionW, h: OPTION_H });
      });
      y += Math.ceil(item.dropdown.options.length / 2) * (OPTION_H + OPTION_GAP) + GAP - OPTION_GAP;
    }
  };
  place(items, PAD);
  return { width: panelW, height: y - GAP + PAD, rects };
}

function roundRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, r);
}

function fit(ctx, text, maxWidth) {
  if (ctx.measureText(text).width <= maxWidth) return text;
  let t = text;
  while (t.length > 1 && ctx.measureText(`${t}…`).width > maxWidth) t = t.slice(0, -1);
  return `${t}…`;
}

function centredText(ctx, text, x, cy) {
  ctx.textBaseline = 'alphabetic';
  const m = ctx.measureText(text);
  ctx.fillText(text, x, cy + (m.actualBoundingBoxAscent - m.actualBoundingBoxDescent) / 2);
}

/** A well's dark framed box. */
function drawWellFrame(ctx, r) {
  roundRect(ctx, r.x, r.y, r.w, r.h, 18);
  ctx.fillStyle = ui.well;
  ctx.fill();
  ctx.strokeStyle = ui.wellBorder;
  ctx.lineWidth = 2;
  ctx.stroke();
}

/** `shown(name)`: a row's bar as eased so far. */
function drawWell(ctx, r, shown) {
  drawWellFrame(ctx, r);
  ctx.textAlign = 'left';
  const nameW = wellNameWidth(r.well, r.w);
  const vx = r.x + WELL_PAD + nameW + WELL_NAME_GAP;
  const room = r.x + r.w - WELL_PAD - vx;
  let line = 0;
  for (const row of r.well) {
    const [name, value] = row;
    const lines = rowLines(row);
    const { meter, warn } = row[2] ?? {};
    const cy = (i) => r.y + WELL_PAD + (line + i + 0.5) * KV_ROW;
    ctx.font = KV_FONT;
    ctx.fillStyle = ui.muted;
    centredText(ctx, fit(ctx, name, nameW), r.x + WELL_PAD, cy(0));
    ctx.font = KV_VALUE_FONT;
    if (meter != null) {
      // its bar, at the right: a slider's track, no knob
      const x = r.x + r.w - WELL_PAD - TRACK;
      const track = (w, fill) => {
        roundRect(ctx, x, cy(0) - 5, w, 10, 5);
        ctx.fillStyle = fill;
        ctx.fill();
      };
      track(TRACK, ui.ink(0.25));
      const full = Math.min(1, shown?.(name) ?? meter) * TRACK;
      if (full > 1) track(full, warn ? ui.warnBar : ui.accent());
    }
    ctx.fillStyle = warn ? ui.warn : ui.text;
    const texts = lines > 1 ? wrapText(String(value), room, KV_VALUE_FONT) : [String(value)];
    texts.forEach((text, i) => centredText(ctx, fit(ctx, text, meter != null ? room - TRACK - 24 : room), vx, cy(i)));
    line += lines;
  }
}

function drawButtonFrame(ctx, r, { hot, disabled, primary }) {
  roundRect(ctx, r.x, r.y, r.w, r.h, 18);
  ctx.fillStyle = disabled ? ui.ink(0.04) : hot ? ui.accent(0.42) : primary ? ui.accent(0.28) : ui.ink(0.10);
  ctx.fill();
  ctx.strokeStyle = hot ? ui.accent() : primary ? ui.accent(0.8) : ui.ink(0.16);
  ctx.lineWidth = hot ? 4 : 2;
  ctx.stroke();
}

const SLAB_MATERIALS = [
  new THREE.MeshBasicMaterial({ color: ui.slab, transparent: true, opacity: 0.8, depthWrite: false }),
  new THREE.MeshBasicMaterial({ color: ui.slabEdge, transparent: true, opacity: 0.9, depthWrite: false }),
];
subscribeTheme(() => {
  SLAB_MATERIALS[0].color.set(ui.slab);
  SLAB_MATERIALS[1].color.set(ui.slabEdge);
});

function slabGeometry(w, h) {
  const r = Math.min(FRAME_RADIUS * PX_M, w / 2, h / 2);
  const [x0, y0, x1, y1] = [-w / 2, -h / 2, w / 2, h / 2];
  const shape = new THREE.Shape();
  shape.moveTo(x0 + r, y0);
  shape.lineTo(x1 - r, y0);
  shape.absarc(x1 - r, y0 + r, r, -Math.PI / 2, 0);
  shape.lineTo(x1, y1 - r);
  shape.absarc(x1 - r, y1 - r, r, 0, Math.PI / 2);
  shape.lineTo(x0 + r, y1);
  shape.absarc(x0 + r, y1 - r, r, Math.PI / 2, Math.PI);
  shape.lineTo(x0, y0 + r);
  shape.absarc(x0 + r, y0 + r, r, Math.PI, Math.PI * 1.5);
  return new THREE.ExtrudeGeometry(shape, { depth: SLAB_DEPTH_M - SLAB_GAP_M, bevelEnabled: false, curveSegments: 6 }).translate(0, 0, -SLAB_DEPTH_M);
}

export class XRPanel {
  constructor() {
    this.group = new THREE.Group(); // (placed by the game; the panel's top-left corner stays put as it grows)
    this.canvas = document.createElement('canvas');
    this.texture = new THREE.CanvasTexture(this.canvas);
    this.texture.colorSpace = THREE.SRGBColorSpace;
    this.texture.anisotropy = 8;
    this.mesh = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({ map: this.texture, transparent: true, alphaTest: 0.01, depthWrite: false, toneMapped: false }));
    this.mesh.renderOrder = 2;
    this.slab = new THREE.Mesh(new THREE.BufferGeometry(), SLAB_MATERIALS);
    this.slab.renderOrder = 1;
    this.slab.raycast = () => {};
    this.group.add(this.slab, this.mesh);
    this.model = null;
    this.hover = null;
    this.scroll = 0;
    this.key = '';
    this.redraws = 0;
    this.meters = new Map(); // the wells' bars as drawn, by row: eased toward their values
  }

  /** Each frame: the wells' bars slid toward their values, redrawn while they move. */
  ease(dt) {
    let moved = false;
    for (const item of this.model?.items ?? []) {
      for (const [name, , row] of item.well ?? []) {
        const meter = row?.meter;
        if (meter == null) this.meters.delete(name);
        else {
          const shown = this.meters.get(name) ?? meter;
          const next = Math.abs(meter - shown) < 0.002 ? meter : shown + (meter - shown) * (1 - Math.exp(-dt * METER_EASE));
          if (next !== this.meters.get(name)) moved = true;
          this.meters.set(name, next);
        }
      }
    }
    if (moved && this.model.open) this.refresh(true);
  }

  /** The panel to show (menu.js's panel shape: { toggle, title, status, items, labels, open }), or null to hide it. */
  setModel(panel) {
    this.model = panel;
    this.group.visible = Boolean(panel);
    if (panel) this.refresh();
  }

  setHover(key) {
    if (key === this.hover) return;
    this.hover = key;
    this.refresh();
  }

  scrollBy(dy) {
    if (!this.scrollable) return;
    this.scroll = clamp(this.scroll + dy, 0, this.scrollMax);
    this.refresh();
  }

  /** Lays the panel out and draws it again, if anything shown has changed. */
  refresh(force = false) {
    const m = this.model;
    if (!m) return;
    const statusLines = (Array.isArray(m.status) ? m.status : [m.status]).filter(Boolean);
    const key = JSON.stringify([ui.id, m.title, m.open, statusLines, m.items, m.labels, m.minWidth, this.hover, this.scroll, this.redraws]);
    if (key === this.key && !force) return;
    this.key = key;
    const lines = statusLines.length;
    const settings = settingItems(m.items);
    const choices = settings.flatMap((item) => item.dropdown?.options ?? []);
    const labels = m.labels ?? settings.filter((i) => i.label).map((i) => i.label);
    // (Performance's rows with a bar leave room for it, as sliders do, figures there yet or not)
    const barred = m.id === 'performance' ? m.sliderNames : [];
    const sliderLabels = labels.filter((l) => barred.includes(splitLabel(l).name) || settings.some((i) => i.slider && splitLabel(i.label).name === splitLabel(l).name));
    const panelW = panelWidth(m.title, labels, choices, sliderLabels, m.minWidth);
    const full = layout(m.toggle.id, m.open, m.items, lines, panelW);
    this.scrollable = m.open && full.height > MAX_VIEW_H;
    const scrollColumn = this.scrollable ? SCROLL_GAP + SCROLL_COLUMN - PAD / 2 : 0;
    const width = full.width + scrollColumn;
    const height = this.scrollable ? MAX_VIEW_H : full.height;
    this.scrollMax = Math.max(0, full.height - height);
    this.scroll = clamp(this.scroll, 0, this.scrollMax);
    const viewTop = bodyTop(lines) - 6;
    const viewBottom = height - PAD + 6;
    let bar = null;
    if (this.scrollable) {
      const x = full.width - PAD + SCROLL_GAP;
      const up = { id: SCROLL_UP, x, y: viewTop + 6, w: SCROLL_COLUMN, h: ARROW };
      const down = { id: SCROLL_DOWN, x, y: viewBottom - 6 - ARROW, w: SCROLL_COLUMN, h: ARROW };
      const track = { id: SCROLL_TRACK, x, y: up.y + ARROW + 8, w: SCROLL_COLUMN, h: down.y - 8 - (up.y + ARROW + 8) };
      const thumbH = Math.max(48, (track.h * height) / full.height);
      bar = { up, down, track, thumb: { y: track.y + ((track.h - thumbH) * this.scroll) / (this.scrollMax || 1), h: thumbH } };
    }
    Object.assign(this, { rects: full.rects, width, height, viewTop, viewBottom, bar });

    if (this.canvas.width !== width || this.canvas.height !== height) {
      this.canvas.width = width;
      this.canvas.height = height;
      this.texture.dispose(); // (a new size: a new texture on the GPU)
      this.mesh.geometry.dispose();
      this.mesh.geometry = new THREE.PlaneGeometry(width * PX_M, height * PX_M);
      this.slab.geometry.dispose();
      this.slab.geometry = slabGeometry(width * PX_M, height * PX_M);
      // (the top-left corner at the group's origin)
      this.mesh.position.set((width / 2) * PX_M, (-height / 2) * PX_M, 0);
      this.slab.position.copy(this.mesh.position);
    }
    this.draw(statusLines);
  }

  draw(statusLines) {
    const { canvas, width, height, rects, viewTop, viewBottom, bar } = this;
    const m = this.model;
    const ctx = canvas.getContext('2d');
    const redraw = () => {
      this.redraws++;
      this.refresh();
    };
    const hovered = this.hover;
    ctx.clearRect(0, 0, width, height);
    roundRect(ctx, 4, 4, width - 8, height - 8, 40);
    ctx.fillStyle = ui.panelXR;
    ctx.fill();
    ctx.strokeStyle = ui.ink(0.18);
    ctx.lineWidth = 4;
    ctx.stroke();
    ctx.textAlign = 'left';
    ctx.fillStyle = ui.strong;
    ctx.font = TITLE_FONT;
    if (m.open) centredText(ctx, fit(ctx, m.title, width - 2 * PAD - TOGGLE - 24), PAD + TOGGLE + 24, TITLE_Y);
    if (m.open && statusLines.length) {
      ctx.fillStyle = ui.muted;
      ctx.font = `400 26px ${FONT}`;
      statusLines.forEach((line, i) => centredText(ctx, fit(ctx, line, width - 2 * PAD), PAD, TITLE_Y + 34 + LINE_H * (i + 0.5)));
    }
    const button = rects[0];
    drawButtonFrame(ctx, button, { hot: hovered === m.toggle.id });
    const icon = iconImage(m.toggle.icon, redraw);
    if (icon.complete && icon.naturalWidth) ctx.drawImage(icon, button.x + (button.w - GEAR_ICON) / 2, button.y + (button.h - GEAR_ICON) / 2, GEAR_ICON, GEAR_ICON);

    ctx.save();
    ctx.beginPath();
    ctx.rect(0, viewTop, width, viewBottom - viewTop);
    ctx.clip();
    ctx.translate(0, -this.scroll);
    for (const r of rects.slice(1)) {
      if (r.y + r.h < viewTop + this.scroll || r.y > viewBottom + this.scroll) continue;
      if (r.well) {
        drawWell(ctx, r, (name) => this.meters.get(name));
        continue;
      }
      if (r.guide) {
        drawWellFrame(ctx, r);
        const w = r.w - 2 * WELL_PAD;
        const img = guideImage(r.guide, w, redraw);
        if (img.complete && img.naturalWidth) ctx.drawImage(img, r.x + WELL_PAD, r.y + WELL_PAD, w, r.h - 2 * WELL_PAD);
        continue;
      }
      if (r.option) {
        const { option } = r;
        roundRect(ctx, r.x, r.y, r.w, r.h, 14);
        const hot = option.id === hovered && !option.disabled;
        ctx.fillStyle = hot ? ui.accent(0.42) : option.selected ? ui.accent(0.28) : ui.ink(0.05);
        ctx.fill();
        ctx.strokeStyle = hot ? ui.accent(0.9) : option.selected ? ui.accent(0.7) : ui.ink(0.12);
        ctx.lineWidth = hot ? 4 : 2;
        ctx.stroke();
        ctx.globalAlpha = option.disabled ? 0.4 : 1;
        let tx = r.x + INSET;
        if (option.icon) {
          const img = iconImage(option.icon, redraw);
          if (img.complete && img.naturalWidth) ctx.drawImage(img, tx, r.y + (r.h - OPTION_ICON) / 2, OPTION_ICON, OPTION_ICON);
          tx += OPTION_ICON + OPTION_ICON_GAP;
        }
        ctx.fillStyle = ui.strong;
        ctx.font = OPTION_FONT;
        centredText(ctx, fit(ctx, option.label, r.x + r.w - INSET - tx - (option.selected ? CHECK + 10 : 0)), tx, r.y + r.h / 2);
        if (option.selected) {
          const check = iconImage('check', redraw);
          if (check.complete && check.naturalWidth) ctx.drawImage(check, r.x + r.w - INSET - CHECK, r.y + (r.h - CHECK) / 2, CHECK, CHECK);
        }
        ctx.globalAlpha = 1;
        continue;
      }
      const { item } = r;
      const hot = (item.id === hovered || parseSlide(hovered)?.id === item.id) && !item.disabled;
      drawButtonFrame(ctx, r, { hot, disabled: item.disabled, primary: item.primary });
      ctx.globalAlpha = item.disabled ? 0.4 : 1;
      let tx = r.x + INSET;
      if (item.icon) {
        const img = iconImage(item.icon, redraw);
        if (img.complete && img.naturalWidth) ctx.drawImage(img, r.x + INSET, r.y + (r.h - ICON) / 2, ICON, ICON);
        tx += ICON + ICON_GAP;
      }
      ctx.fillStyle = ui.strong;
      ctx.font = BUTTON_FONT;
      let right = r.x + r.w - INSET;
      if (item.slider) {
        const { x0, x1 } = sliderTrack(r);
        const { min, max, value } = item.slider;
        const kx = x0 + ((value - min) / (max - min)) * (x1 - x0);
        const ty = r.y + r.h / 2;
        ctx.lineCap = 'round';
        ctx.lineWidth = 10;
        ctx.strokeStyle = ui.ink(0.25);
        ctx.beginPath();
        ctx.moveTo(x0, ty);
        ctx.lineTo(x1, ty);
        ctx.stroke();
        ctx.strokeStyle = ui.accent();
        ctx.beginPath();
        ctx.moveTo(x0, ty);
        ctx.lineTo(kx, ty);
        ctx.stroke();
        if (hot) {
          ctx.fillStyle = ui.ink(0.5);
          ctx.beginPath();
          ctx.arc(kx, ty, KNOB + 7, 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.fillStyle = ui.accent();
        ctx.beginPath();
        ctx.arc(kx, ty, KNOB, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = ui.strong; // (the label white again after the knob's blue)
        right = x0 - 24;
      }
      const list = item.group ?? item.dropdown;
      if (list || item.more) {
        const img = iconImage(item.more ? 'more' : list.open ? 'dropdownOpen' : 'dropdown', redraw);
        if (img.complete && img.naturalWidth) ctx.drawImage(img, right - TRAILING, r.y + (r.h - TRAILING) / 2, TRAILING, TRAILING);
        right -= TRAILING + ICON_GAP;
      }
      const { name, value } = splitLabel(item.label);
      const nameText = value ? `${name}:` : name;
      if (item.centred && !value) {
        ctx.textAlign = 'center';
        centredText(ctx, fit(ctx, nameText, r.w - 2 * INSET), r.x + r.w / 2, r.y + r.h / 2);
        ctx.textAlign = 'left';
      } else centredText(ctx, fit(ctx, nameText, right - tx), tx, r.y + r.h / 2);
      if (isToggle(item)) drawSwitch(ctx, right, r.y + r.h / 2, value === 'On');
      else if (value) {
        ctx.textAlign = 'right';
        centredText(ctx, fit(ctx, value, right - tx - ctx.measureText(nameText).width - VALUE_GAP), right, r.y + r.h / 2);
        ctx.textAlign = 'left';
      }
      ctx.globalAlpha = 1;
    }
    ctx.restore();

    if (bar) {
      for (const [r, name, end] of [
        [bar.up, 'dropdownOpen', this.scroll <= 0],
        [bar.down, 'dropdown', this.scroll >= this.scrollMax],
      ]) {
        drawButtonFrame(ctx, r, { hot: hovered === r.id && !end, disabled: end });
        ctx.globalAlpha = end ? 0.4 : 1;
        const img = iconImage(name, redraw);
        if (img.complete && img.naturalWidth) ctx.drawImage(img, r.x + (r.w - TRAILING) / 2, r.y + (r.h - TRAILING) / 2, TRAILING, TRAILING);
        ctx.globalAlpha = 1;
      }
      const x = bar.track.x + (bar.track.w - BAR) / 2;
      roundRect(ctx, x, bar.track.y, BAR, bar.track.h, BAR / 2);
      ctx.fillStyle = ui.ink(0.08);
      ctx.fill();
      roundRect(ctx, x, bar.thumb.y, BAR, bar.thumb.h, BAR / 2);
      ctx.fillStyle = hovered === SCROLL_TRACK ? ui.ink(0.7) : ui.ink(0.4);
      ctx.fill();
    }
    this.texture.needsUpdate = true;
  }

  /** The canvas point (px, y down) of a point on the panel's plane, in the world. */
  canvasPoint(world) {
    const local = this.group.worldToLocal(world.clone());
    return { x: local.x / PX_M, y: -local.y / PX_M };
  }

  /** The control at canvas point `p`: the toggle, a scroll control, a setting or choice in view (a slider: its value there). */
  pick(p) {
    if (!this.model || !this.rects) return null;
    const { x: px, y: py } = p;
    if (px < 0 || py < 0 || px > this.width || py > this.height) return null;
    const inside = (q, y = q.y) => px >= q.x && px <= q.x + q.w && py >= y && py <= y + q.h;
    if (inside(this.rects[0])) return this.model.toggle.id;
    if (this.bar) for (const q of [this.bar.up, this.bar.down, this.bar.track]) if (inside(q)) return q.id;
    if (py < this.viewTop || py > this.viewBottom) return null;
    const r = this.rects.slice(1).find((q) => inside(q, q.y - this.scroll));
    if (!r || r.guide || r.well || r.item?.disabled || r.option?.disabled) return null;
    if (r.item?.slider && px >= sliderTrack(r).x0 - 2 * KNOB) return slideId(r.id, sliderValueAt(r.item, r, px));
    return r.id;
  }

  /** Slider `id`'s value at canvas x `px` (for a drag along it, on or off the panel), or null. */
  slideAt(id, px) {
    const r = this.rects?.find((q) => q.id === id && q.item?.slider);
    return r ? slideId(id, sliderValueAt(r.item, r, px)) : null;
  }

  /** A press on the scroll controls: true if it was one (the panel handles it). */
  pressScroll(key, py) {
    if (key === SCROLL_UP) this.scrollBy(-2 * (BUTTON_H + GAP));
    else if (key === SCROLL_DOWN) this.scrollBy(2 * (BUTTON_H + GAP));
    else if (key === SCROLL_TRACK && this.bar) this.scrollBy(Math.sign(py - this.bar.thumb.y - this.bar.thumb.h / 2) * (this.viewBottom - this.viewTop));
    else return false;
    return true;
  }

  /** The panel's size in metres (as it stands, before the group's scale). */
  get size() {
    return { w: (this.width ?? 0) * PX_M, h: (this.height ?? 0) * PX_M };
  }

  dispose() {
    this.texture.dispose();
    this.mesh.geometry.dispose();
    this.slab.geometry.dispose();
  }
}
