// The Camera Tracking Calibration panel's shared parts. One panel holds every camera feature's
// calibration: the camera's picture and a 3D map at the top, then sections that open one at a time:
// Camera Settings (the display, the camera's place and turn, the fields of view, Set Home Position:
// the same for every feature), then Head Tracking and Head Turning, each with its own
// settings and its calibration. Opening Head Tracking or Head Turning shows its own map and steps
// (HeadWizard.jsx, EyeWizard.jsx draw the panel, each with these parts); the map's view is kept
// between them.

import { useState } from 'react';
import { defaultMapView } from './awarenessMap.js';
import { ResizeHandle } from '../Hud.jsx';
import {
  CAMERA_FOV,
  CAMERA_PAN,
  CAMERA_TILT,
  CAMERA_X,
  CAMERA_Y,
  CAMERA_Z,
  DISPLAY_HEIGHT,
  DISPLAY_WIDTH,
  cameraPanLabel,
  cameraTiltLabel,
  fitAspect,
} from './display.js';
import { NumberField, SliderField } from './EyeWizard.jsx';
import { GAME_FOV } from '../menu.js';
import { playTick } from '../sound.js';
import Icon from '../Icon.jsx';

export const PANEL_TITLE = 'Camera Tracking Calibration';

/** The map's view, one for the panel: kept as its sections swap the map. */
export const sharedMapView = { current: defaultMapView() };

const SIZE_KEY = 'archery.calPanel';

/**
 * The panel itself, a threejs-ui menu panel centred over the game: its corner toggle (closes it, as
 * Back), its title, the body scrolling beneath, and the resize corner (bottom right; centred, it grows
 * both ways), its size kept.
 */
export function CalPanel({ onClose, children }) {
  const [size, setSize] = useState(() => {
    try {
      const s = JSON.parse(localStorage.getItem(SIZE_KEY));
      return s?.width > 0 && s?.height > 0 ? s : null;
    } catch {
      return null;
    }
  });
  const resize = (s) => {
    setSize(s);
    if (s) localStorage.setItem(SIZE_KEY, JSON.stringify(s));
    else localStorage.removeItem(SIZE_KEY);
  };
  return (
    <aside className="hud cal-panel" style={size ? { '--hud-width': `${size.width}px`, '--hud-height': `${size.height}px` } : undefined}>
      <header>
        <button className="collapse" onClick={onClose} aria-label="Close" title="Close (Esc, or the pad's B)">
          <Icon name="calibrate" />
        </button>
        <h1>{PANEL_TITLE}</h1>
      </header>
      <div className="hud-body">{children}</div>
      <ResizeHandle stretch={2} onResize={resize} />
    </aside>
  );
}

/** A section's button (as the menu's groups: its icon, name, a chevron), its contents beneath when open. */
export function Section({ id, open, onOpen, icon, label, value, title, children }) {
  const isOpen = open === id;
  return (
    <>
      <button className="menu-btn cal-section" aria-expanded={isOpen} onClick={() => onOpen(isOpen ? null : id)} title={title}>
        <Icon name={icon} />
        <span className="label">
          <span className="name">{value ? `${label}:` : label}</span>
          {value && <span className="value">{value}</span>}
        </span>
        <Icon name={isOpen ? 'dropdownOpen' : 'dropdown'} />
      </button>
      {isOpen && <div className="cal-section-body">{children}</div>}
    </>
  );
}

/**
 * Camera Settings: the display's size, Set Home Position, the camera's place and turn on the display,
 * and the camera's and game's fields of view. `home`: home's distance from the camera (cm; null: none
 * set), shown with Set Home Position.
 */
export function CameraSettings({ display, setDisplay, canSetHead, onSetHead, home, gameFov, headMode, onSetting }) {
  const windowed = headMode === 'window';
  return (
    <div className="eye-display">
      <div className="eye-row">
        <NumberField icon="calWidth" label="Display Width" spec={DISPLAY_WIDTH} value={display.width} onChange={(width) => setDisplay({ ...display, width })} />
        <NumberField icon="calHeight" label="Display Height" spec={DISPLAY_HEIGHT} value={display.height} onChange={(height) => setDisplay(fitAspect({ ...display, height }, 'height'))} />
        <button
          className="menu-btn"
          disabled={!canSetHead}
          onClick={onSetHead}
          title="Set where you sit now as your home position: home for Head Tracking, and a dashed outline of your head on the camera's picture (or R3, or a right click on the picture). The distance is home's, from the camera"
        >
          <Icon name="calSeat" />
          <span className="label">
            <span className="name">Set Home Position{home != null && ':'}</span>
            {home != null && <span className="value">{home} cm</span>}
          </span>
        </button>
      </div>
      <div className="eye-row">
        <NumberField icon="calWidth" label="Camera Across" spec={CAMERA_X} value={display.cameraX} onChange={(cameraX) => setDisplay({ ...display, cameraX })} title="How far the camera sits right of the display's middle, as you face it (left: negative)" />
        <NumberField icon="calHeight" label="Camera Elevation" spec={CAMERA_Y} value={display.cameraY} onChange={(cameraY) => setDisplay({ ...display, cameraY })} title="How far the camera sits above the display's top edge (below: negative)" />
        <NumberField icon="calDepth" label="Camera Depth" spec={CAMERA_Z} value={display.cameraZ} onChange={(cameraZ) => setDisplay({ ...display, cameraZ })} title="How far the camera sits forward of the display's face, toward you (behind it: negative)" />
      </div>
      <div className="eye-row">
        <SliderField
          icon="calTilt"
          label={`Camera Tilt: ${cameraTiltLabel(display.tilt)}`}
          spec={CAMERA_TILT}
          value={display.tilt}
          onChange={(tilt) => setDisplay({ ...display, tilt })}
          title="How far the camera's aimed up (or down) against the display's facing"
        />
        <SliderField
          icon="calPan"
          label={`Camera Pan: ${cameraPanLabel(display.pan)}`}
          spec={CAMERA_PAN}
          value={display.pan}
          onChange={(pan) => setDisplay({ ...display, pan })}
          title="How far the camera's turned toward your right (or left) against the display's facing, as you face it"
        />
      </div>
      <div className="eye-row">
        <SliderField
          icon="calCamera"
          label={`Camera FoV: ${display.fov}°`}
          spec={CAMERA_FOV}
          value={display.fov}
          onChange={(fov) => setDisplay({ ...display, fov })}
          title="Your camera's field of view, corner to corner (diagonal; 78° is usual). Press Set Home Position, then set this until the distance shown there matches your face's real distance from the camera as you pressed it: every feature's sense of depth hangs on it"
        />
        <SliderField
          icon="calEye"
          label={`Game FoV: ${gameFov}°`}
          spec={GAME_FOV}
          value={gameFov}
          disabled={windowed}
          onChange={(v) => onSetting({ gameFov: v })}
          title={
            windowed
              ? "Head Tracking's Window takes the game camera's view from your display: its size, the browser's part of it, and your distance"
              : "The game camera's view, top to bottom (Display → Field of View): wider sees more, smaller. Drawing the bow narrows it"
          }
        />
      </div>
    </div>
  );
}

