// The windowed Options panel (threejs-ui), from earth-threejs's App.jsx: the panel stack in the
// top-left corner (a copy per eye in 3D: SBS), its buttons, groups, dropdowns, sliders and wells,
// the resize corner, and the keys (and the gamepad, via menuNav) stepping through it.

import { Fragment, useEffect, useRef, useState } from 'react';
import Icon from './Icon.jsx';
import { playTick } from './sound.js';
import { useKeepPlace } from './keepPlace.js';
import { MENU_TOGGLE, colorId, menuNav, menuPointer, settingItems, slideEndId, slideId, splitLabel } from './menu.js';
import { isToggle, switchState, toggleProps } from './toggle.js';

// The windowed panels with the keys that move you (the sticks' stand-ins),
// while the mouse is over a panel: they work the panel instead of the world,
// as a stick does in XR while its controller points at one. W / S or up /
// down step through its buttons, settings and choices, starting at the one
// under the mouse; A / D or left / right set a slider, or go across where
// choices sit side by side (up / down keeping to the column); Enter or Space presses
// the one lit; Backspace goes up a level (closes its group or dropdown). Up from the
// first goes round to the last, down from the last to the first.
const MENU_KEYS = {
  KeyW: 'up',
  ArrowUp: 'up',
  KeyS: 'down',
  ArrowDown: 'down',
  KeyA: 'left',
  ArrowLeft: 'left',
  KeyD: 'right',
  ArrowRight: 'right',
  Enter: 'press',
  NumpadEnter: 'press',
  Space: 'press',
  Backspace: 'back',
};
const MENU_CONTROLS = '.hud button.collapse, .hud button.menu-btn, .hud .menu-option, .hud input[type="range"], .hud input[type="color"], .hud input[type="search"], .hud .menu-well a';

/**
 * Where a step goes from `list[at]`, by the grid as it's drawn: left / right to the next in the row (or
 * nowhere), up / down to the nearest across in the row above or below, round from the last to the first.
 */
function stepGrid(list, at, action) {
  const cells = list.map((c) => {
    const { left, top, height } = (c.closest('label') ?? c).getBoundingClientRect(); // (a slider's whole button, not its track)
    return { left, mid: top + height / 2, height };
  });
  const from = cells[at];
  const sameRow = (a, b) => Math.abs(a.mid - b.mid) < Math.min(a.height, b.height) / 2;
  const nearest = (row) => row.reduce((best, i) => (best < 0 || Math.abs(cells[i].left - from.left) < Math.abs(cells[best].left - from.left) ? i : best), -1);
  const rowOf = (cell) => cells.flatMap((c, i) => (sameRow(c, cell) ? [i] : []));
  if (action === 'left' || action === 'right') {
    const side = action === 'left' ? -1 : 1;
    return list[nearest(rowOf(from).filter((i) => (cells[i].left - from.left) * side > 1))] ?? list[at];
  }
  const by = action === 'up' ? -1 : 1;
  for (let k = 1; k < list.length; k++) {
    const cell = cells[(at + by * k + list.length * k) % list.length];
    if (!sameRow(cell, from)) return list[nearest(rowOf(cell))];
  }
  return list[at];
}

/**
 * A step on the result card, as through a panel: 'up' | 'down' | 'left' | 'right' light the next of its
 * controls, 'press' presses the one lit. Returns whether there was one to press (a name field isn't).
 */
export function cardAct(action, { release = false } = {}) {
  if (release) return false;
  const list = [...document.querySelectorAll('.card button, .card input')].filter((c) => !c.disabled);
  const at = list.indexOf(document.activeElement);
  if (action === 'press') {
    if (at < 0 || !list[at].matches('button')) return false;
    list[at].click();
    return true;
  }
  const next = at < 0 ? list[0] : stepGrid(list, at, action);
  if (next && next !== list[at]) {
    next.focus({ focusVisible: true });
    playTick();
  }
  return false;
}

/** The keys that move you work the panel under the mouse instead (see above); `selectRef`: ref to onSelect. */
export function useMenuKeys(selectRef) {
  useEffect(() => {
    let stack = null; // the panels under the mouse (in 3D: SBS, one eye's copy)
    let hovered = null; // the control under the mouse, as last seen
    let started = null; // ...when the keys last took over from it
    let sliding = null; // a slider being set with the keys: its id
    const controlOf = (el) => {
      const c = el?.closest?.('button, label.menu-slider, label.menu-color, .menu-well a');
      return c?.matches('label') ? c.querySelector('input') : c;
    };
    // (the gamepad's: no mouse over a panel, so the first panel stack's, the left eye's in 3D: SBS)
    const controls = () => [...(stack ?? document.querySelector('.hud-stack') ?? document).querySelectorAll(MENU_CONTROLS)].filter((c) => !c.disabled && !c.closest('.menu-sizer'));
    const onMove = (e) => {
      const over = Boolean(e.target.closest?.('.hud:not([data-panel="performance"])')); // (Performance takes no focus: the keys go on moving you)
      menuPointer.over = over;
      if (over) stack = e.target.closest('.hud-stack');
      hovered = over ? controlOf(e.target) : null;
    };
    const onLeave = () => {
      menuPointer.over = false;
      hovered = null;
    };
    const onKey = (e) => {
      const action = MENU_KEYS[e.code];
      if (!action || !menuPointer.over || !menuNav.open) return; // (closed, the mouse may still rest on its button: the keys are the game's)
      // typing in the search field: the keys are its (W and S letters too), but the arrows up and down still move through the panel
      if (e.target.matches?.('input[type="search"]') && e.code !== 'ArrowUp' && e.code !== 'ArrowDown') return;
      if (e.type === 'keyup') return void act(action, { release: true });
      e.preventDefault(); // (no scrolling, no native presses or slider steps, and the world doesn't move: see DesktopControls)
      act(action, { repeat: e.repeat });
    };
    /** A step through the panel: 'up' | 'down' | 'left' | 'right' | 'press' | 'back' (`release`: let go; `repeat`: held; `exit`: 'back' with no level left to go up closes Options). The keys' and the gamepad's (see menuNav). */
    const act = (action, { repeat = false, release = false, exit = false } = {}) => {
      if (release) {
        if (sliding && (action === 'left' || action === 'right')) {
          selectRef.current?.(slideEndId(sliding));
          sliding = null;
        }
        return;
      }
      if (!menuNav.open) return;
      const list = controls();
      if (!list.length) return;
      let at = list.indexOf(document.activeElement);
      // the mouse has moved onto another control since: the keys go on from there
      if (hovered && hovered !== started && list.includes(hovered)) {
        at = list.indexOf(hovered);
        started = hovered;
        if (action === 'up' || action === 'down') {
          hovered.focus({ focusVisible: true });
          playTick();
          return;
        }
      }
      if (at < 0) {
        // nothing lit yet, nor under the mouse: up / down light the first
        if (action === 'up' || action === 'down') {
          list[0].focus({ focusVisible: true });
          playTick();
        }
        if (action === 'back' && exit) selectRef.current?.(MENU_TOGGLE);
        return;
      }
      const control = list[at];
      const across = action === 'left' || action === 'right';
      if (action === 'up' || action === 'down' || (across && control.type !== 'range')) {
        const next = stepGrid(list, at, action);
        if (next !== control) {
          next.focus({ focusVisible: true });
          next.scrollIntoView({ block: 'nearest' });
          playTick();
        }
      } else if (across) {
        control.focus({ focusVisible: true });
        const step = Number(control.step) || 1;
        const value = Math.min(Number(control.max), Math.max(Number(control.min), +(Number(control.value) + (action === 'left' ? -step : step)).toFixed(4)));
        if (value === Number(control.value)) return;
        sliding = control.dataset.id;
        selectRef.current?.(slideId(sliding, value));
      } else if (action === 'press') {
        if (repeat || control.type === 'range') return;
        control.focus({ focusVisible: true });
        control.click();
      } else if (action === 'back') {
        const parent = control.closest('.menu-group, .menu-options')?.previousElementSibling;
        if (!parent?.matches('button')) {
          if (exit) selectRef.current?.(MENU_TOGGLE);
          return;
        }
        parent.click();
        parent.focus({ focusVisible: true });
      }
    };
    menuNav.act = act;
    menuNav.select = (id) => selectRef.current?.(id);
    window.addEventListener('pointermove', onMove, true);
    document.documentElement.addEventListener('pointerleave', onLeave);
    window.addEventListener('keydown', onKey, true);
    window.addEventListener('keyup', onKey, true);
    return () => {
      window.removeEventListener('pointermove', onMove, true);
      document.documentElement.removeEventListener('pointerleave', onLeave);
      window.removeEventListener('keydown', onKey, true);
      window.removeEventListener('keyup', onKey, true);
      menuPointer.over = false;
      menuNav.act = null;
      menuNav.select = null;
    };
  }, [selectRef]);
}

/** "Name: Value": the name on the left, the value against the right edge; `toggle`: an On or Off as a switch (toggle.js). */
function Label({ text, toggle }) {
  const { name, value } = splitLabel(text);
  return (
    <span className="label">
      <span className="name">{value ? `${name}:` : name}</span>
      {value && (
        <span className="value" data-switch={toggle ? switchState(value) : undefined}>
          {value}
        </span>
      )}
    </span>
  );
}

function MenuButtons({ items, labels, sliderNames = [], onSelect }) {
  return (
    <div className="menu-items">
      <MenuList items={items} onSelect={onSelect} />
      {/* invisible, zero-height copies of every possible label and dropdown
          choice, indented like the settings in a group: they set the panel's width */}
      <div className="menu-sizer menu-group" aria-hidden="true">
        {labels.map((label) =>
          sliderNames.includes(splitLabel(label).name) ? (
            <div key={label} className="menu-btn menu-slider">
              <Icon name="layers" />
              <Label text={label} toggle />
              <input type="range" tabIndex={-1} />
            </div>
          ) : (
            <div key={label} className="menu-btn">
              <Icon name="layers" />
              <Label text={label} toggle />
              <Icon name="dropdown" />
            </div>
          ),
        )}
        <div className="menu-options">
          {settingItems(items).flatMap((item) =>
            (item.dropdown?.wide ? [] : item.dropdown?.options ?? []).map((option) => ( // (a wide dropdown's, the places found, are cut to the panel)
              <div key={option.id} className="menu-option">
                {option.icon && <Icon name={option.icon} />}
                <span className="option-label">{option.label}</span>
                <Icon name="check" />
              </div>
            )),
          )}
        </div>
      </div>
    </div>
  );
}

/** Buttons, each followed when open by its group's settings or its dropdown's choices. */
function MenuList({ items, onSelect }) {
  return items.map((item) => {
    const open = (item.group ?? item.dropdown)?.open;
    if (item.row) {
      // settings side by side, sharing the row
      return (
        <div key={item.id} className="menu-row">
          <MenuList items={item.row} onSelect={onSelect} />
        </div>
      );
    }
    if (item.well) {
      // read-only: names dimmed, values beside them
      return (
        <div key={item.id} className={`menu-well${item.selectable ? ' selectable' : ''}`}>
          {/* (a row's third: a bar, 0–1 full, reddish while `warn`, and what it means: the Performance panel's) */}
          {item.well.map(([name, value, { meter, warn, title } = {}]) => (
            <Fragment key={name}>
              <span className="well-name" title={title}>{name}</span>
              <span className={`well-value${meter != null ? ' metered' : ''}${warn ? ' warn' : ''}`} title={title}>
                {item.links?.[name] ? (
                  <a href={item.links[name]} target="_blank" rel="noreferrer">
                    {value}
                  </a>
                ) : (
                  value
                )}
                {meter != null && (
                  <span className="menu-meter" role="progressbar" aria-label={name} aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(meter * 100)}>
                    <span style={{ width: `${(meter * 100).toFixed(1)}%` }} />
                  </span>
                )}
              </span>
            </Fragment>
          ))}
        </div>
      );
    }
    if (item.color) {
      // a colour: its value, and a swatch that opens the browser's colour picker
      return (
        <label key={item.id} className={`menu-btn menu-color${item.disabled ? ' disabled' : ''}`} title={item.title}>
          <Icon name={item.icon} />
          <Label text={item.label} />
          <input
            type="color"
            value={item.color.value}
            disabled={item.disabled}
            aria-label={splitLabel(item.label).name}
            data-id={item.id}
            onChange={(e) => onSelect(colorId(item.id, e.target.value))}
          />
        </label>
      );
    }
    if (item.slider) {
      const { min, max, step, value } = item.slider;
      return (
        <label key={item.id} className={`menu-btn menu-slider${item.disabled ? ' disabled' : ''}`} title={item.title}>
          <Icon name={item.icon} />
          <Label text={item.label} />
          <input
            type="range"
            min={min}
            max={max}
            step={step}
            value={value}
            disabled={item.disabled}
            aria-label={splitLabel(item.label).name}
            data-id={item.id}
            onChange={(e) => onSelect(slideId(item.id, Number(e.target.value)))}
            onPointerUp={() => onSelect(slideEndId(item.id))}
            onKeyUp={() => onSelect(slideEndId(item.id))}
          />
        </label>
      );
    }
    return (
      <Fragment key={item.id}>
        <button
          className="menu-btn"
          data-id={item.id}
          disabled={item.disabled}
          title={item.title}
          aria-expanded={item.group || item.dropdown ? open : undefined}
          {...toggleProps(item)}
          onClick={() => onSelect(item.id)}
        >
          <Icon name={item.icon} />
          <Label text={item.label} toggle={isToggle(item)} />
          {(item.group || item.dropdown) && <Icon name={open ? 'dropdownOpen' : 'dropdown'} />}
          {item.more && <Icon name="more" />}
        </button>
        {item.group?.open && (
          <div className="menu-group">
            <MenuList items={item.group.items} onSelect={onSelect} />
            {/* Controls: a drawing of what the input last touched does (controlsGuide.js) */}
            {item.group.guide && <div className="controls-guide" dangerouslySetInnerHTML={{ __html: item.group.guide.svg }} />}
          </div>
        )}
        {item.dropdown?.open && (
          <div className="menu-options" role="listbox">
            {item.dropdown.options.map((option) => (
              <button
                key={option.id}
                className={`menu-option${option.selected ? ' selected' : ''}`}
                data-id={option.id}
                role="option"
                aria-selected={option.selected}
                disabled={option.disabled}
                title={option.title}
                onClick={() => onSelect(option.id)}
              >
                {option.icon && <Icon name={option.icon} />}
                <span className="option-label">{option.label}</span>
                {option.selected && <Icon name="check" />}
              </button>
            ))}
          </div>
        )}
      </Fragment>
    );
  });
}

/** Calls `onOutside` for a click or tap (not a drag) outside `ref`'s element while `active`. */
function useClickOutside(ref, active, onOutside) {
  const latest = useRef(onOutside);
  latest.current = onOutside;
  useEffect(() => {
    if (!active) return;
    let down = null;
    const onDown = (e) => {
      down = ref.current?.contains(e.target) || e.target.closest?.('.hud-stack') ? null : { x: e.clientX, y: e.clientY };
    };
    const onUp = (e) => {
      if (down && Math.hypot(e.clientX - down.x, e.clientY - down.y) < 6) latest.current();
      down = null;
    };
    document.addEventListener('pointerdown', onDown, true);
    document.addEventListener('pointerup', onUp, true);
    return () => {
      document.removeEventListener('pointerdown', onDown, true);
      document.removeEventListener('pointerup', onUp, true);
    };
  }, [ref, active]);
}

/**
 * 3D: SBS draws each panel twice, a copy for each eye: scrolling either
 * copy's body (wheel, drag, keys) scrolls the other's to match, so both
 * eyes see the same. `ref`: the element round both copies (.sbs-eyes).
 */
function useMirroredScroll(ref, active) {
  useEffect(() => {
    const root = ref.current;
    if (!active || !root) return;
    let mirroring = false;
    const onScroll = (e) => {
      const el = e.target;
      if (mirroring || !(el instanceof Element) || !el.classList.contains('hud-body')) return;
      const eye = el.closest('.sbs-eye');
      const index = [...eye.querySelectorAll('.hud-body')].indexOf(el);
      mirroring = true;
      for (const other of root.querySelectorAll('.sbs-eye')) {
        if (other === eye) continue;
        const body = other.querySelectorAll('.hud-body')[index];
        if (body) body.scrollTop = el.scrollTop;
      }
      requestAnimationFrame(() => (mirroring = false));
    };
    // (scroll events don't bubble: caught on the way down)
    root.addEventListener('scroll', onScroll, true);
    return () => root.removeEventListener('scroll', onScroll, true);
  }, [ref, active]);
}

const TWINS = ['button', 'input', '.menu-well a', '.hud-resize'].map((field) => `${field}:not(.menu-sizer *)`).join(', ');
/**
 * ...and what's lit in one eye's copy (pointed at, or stepped to by the keys or the gamepad) is lit in the other's:
 * `data-twin`, `hover` and / or `lit` (styles.css). Looked at each frame, as the panels are drawn anew.
 */
function useMirroredLight(active) {
  useEffect(() => {
    if (!active) return;
    let frame = 0;
    const look = () => {
      frame = requestAnimationFrame(look);
      for (const root of document.querySelectorAll('.sbs-eyes')) {
        const eyes = [...root.querySelectorAll('.sbs-eye')].map((eye) => [...eye.querySelectorAll(TWINS)]);
        if (eyes.length !== 2) continue;
        eyes.forEach((fields, k) => {
          fields.forEach((field, i) => {
            const twin = eyes[1 - k][i];
            const light = twin ? [twin.matches(':hover') && 'hover', twin.matches(':focus-visible') && 'lit'].filter(Boolean).join(' ') : '';
            if (light === (field.dataset.twin ?? '')) return;
            if (light) field.dataset.twin = light;
            else delete field.dataset.twin;
          });
        });
      }
    };
    look();
    return () => cancelAnimationFrame(frame); // (out of 3D: SBS, both copies go)
  }, [active]);
}

const HUD_SIZE_KEY = 'archery.hudSize';
const PERFORMANCE_SIZE_KEY = 'archery.performanceSize';

/** A panel's size as dragged, remembered (threejs-ui): [{ width, height } or null, set]. */
function usePanelSize(key) {
  const [size, setSize] = useState(() => {
    try {
      return JSON.parse(localStorage.getItem(key)) ?? null;
    } catch {
      return null;
    }
  });
  return [
    size,
    (next) => {
      setSize(next);
      localStorage.setItem(key, JSON.stringify(next));
    },
  ];
}

/** The windowed panels, stacked in the top-left corner (in 3D: SBS a copy for each eye). A click outside them closes Options. */
export default function Hud({ panels, onSelect, error, sbs, resizable }) {
  const panel = useRef(null);
  const [size, setSize] = usePanelSize(HUD_SIZE_KEY);
  const [perfSize, setPerfSize] = usePanelSize(PERFORMANCE_SIZE_KEY);
  useClickOutside(panel, panels[0].open, () => onSelect(MENU_TOGGLE));
  useMirroredScroll(panel, sbs);
  useMirroredLight(Boolean(sbs));
  useKeepPlace(panel, panels[0].open, MENU_CONTROLS);
  // Options opened, or open as the page starts: its button (top left) lit, the keys and the gamepad stepping on from it
  // (threejs-ui; the button's drawn anew as the panel opens, so the focus it had is gone). In 3D: SBS, the left eye's copy.
  const wasOpen = useRef(false);
  useEffect(() => {
    if (panels[0].open && !wasOpen.current) panel.current?.querySelector('button.collapse')?.focus({ focusVisible: true });
    // (closed: the keys are the game's again, nothing in the panel left lit)
    else if (!panels[0].open && wasOpen.current && document.activeElement?.closest('.hud')) document.activeElement.blur();
    wasOpen.current = panels[0].open;
  }, [panels[0].open]);
  // (by the panel's id: those that can be resized)
  const sizes = resizable ? { options: { size, onResize: setSize }, performance: { size: perfSize, onResize: setPerfSize } } : {};
  const panelProps = { panels, onSelect, error, sizes };
  if (!sbs) return <HudPanel {...panelProps} panelRef={panel} />;
  return (
    <div className={`sbs-eyes ${sbs}`} ref={panel}>
      {[0, 1].map((eye) => (
        <div key={eye} className="sbs-eye" aria-hidden={eye === 1 || undefined}>
          <HudPanel {...panelProps} stretch={sbs === 'half' ? 2 : 1} />
        </div>
      ))}
    </div>
  );
}

const HUD_MIN_WIDTH = 200;
const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
const HUD_MIN_HEIGHT = 120;

export function ResizeHandle({ stretch = 1, onResize }) {
  const onPointerDown = (e) => {
    if (e.button !== 0) return;
    e.preventDefault();
    const handle = e.currentTarget;
    const hud = handle.closest('.hud');
    const start = { x: e.clientX, y: e.clientY, width: hud.offsetWidth, height: hud.offsetHeight };
    handle.setPointerCapture(e.pointerId);
    const onMove = (m) =>
      onResize({
        width: clamp(start.width + (m.clientX - start.x) * stretch, HUD_MIN_WIDTH, window.innerWidth - 24),
        height: clamp(start.height + m.clientY - start.y, HUD_MIN_HEIGHT, window.innerHeight - 24),
      });
    const onEnd = () => {
      handle.removeEventListener('pointermove', onMove);
      handle.removeEventListener('pointerup', onEnd);
      handle.removeEventListener('pointercancel', onEnd);
    };
    handle.addEventListener('pointermove', onMove);
    handle.addEventListener('pointerup', onEnd);
    handle.addEventListener('pointercancel', onEnd);
  };
  return <div className="hud-resize" onPointerDown={onPointerDown} onDoubleClick={() => onResize(null)} title="Resize (double-click to fit)" />;
}

function HudPanel({ panelRef, panels, onSelect, error, sizes, stretch }) {
  return (
    <div className="hud-stack" ref={panelRef}>
      {panels.map((panel, i) => (
        <Panel key={panel.id} panel={panel} onSelect={onSelect} error={panel.id === 'performance' ? error : null} {...sizes[panel.id]} stretch={stretch} />
      ))}
    </div>
  );
}

function Panel({ panel, onSelect, error, size, onResize, stretch }) {
  const { toggle, open } = panel;
  // (a press in Performance leaves the focus where it is)
  const aside = { 'data-panel': panel.id, onMouseDown: panel.id === 'performance' ? (e) => e.preventDefault() : undefined };
  const button = (
    <button className="collapse" onClick={() => onSelect(toggle.id)} aria-label={toggle.label} aria-expanded={panel.items.length ? open : undefined} title={toggle.label}>
      <Icon name={toggle.icon} />
    </button>
  );
  if (!open) {
    return (
      <aside className="hud collapsed" {...aside}>
        <header>{button}</header>
      </aside>
    );
  }
  const status = (Array.isArray(panel.status) ? panel.status : [panel.status]).filter(Boolean);
  return (
    <aside className="hud" {...aside} style={size ? { '--hud-width': `${size.width}px`, '--hud-height': `${size.height}px` } : undefined}>
      <header>
        {button}
        <h1>{panel.title}</h1>
        {panel.corner && (
          <button className="corner" onClick={() => onSelect(panel.corner.id)} title={panel.corner.title}>
            {panel.corner.label}
          </button>
        )}
      </header>
      <div className="hud-body">
        {status.map((line) => (
          <p key={line} className="stats">
            {line}
          </p>
        ))}
        <MenuButtons items={panel.items} labels={panel.labels} sliderNames={panel.sliderNames} onSelect={onSelect} />
        {error && (
          <p className="note error" role="alert">
            {error}
          </p>
        )}
      </div>
      {onResize && <ResizeHandle stretch={stretch} onResize={onResize} />}
    </aside>
  );
}

