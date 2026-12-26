// Options → About (threejs-ui): what this is, which build, what it's made with and from, and what stays on
// the device, as a well's rows: [name, value, 0 (as many lines as it takes)]. The version, commit and
// date come from the build (vite.config.js); three's and React's versions from themselves.

import { REVISION } from 'three';
import { version as REACT } from 'react';

const { version, commit, date } = __BUILD__;

const SOURCE = 'github.com/Lindblum/archery-threejs';
/** The rows whose value is a link (windowed; in XR it's text: a page opened would leave the session). */
export const ABOUT_LINKS = { Source: `https://${SOURCE}` };

export const aboutRows = (title) => [
  [title, 'Walk the range, draw and loose at targets, at your own pace or against the clock', 0],
  ['Version', commit ? `${version} (${commit}), ${date}` : `${version} (development)`, 0],
  ['Built With', `three.js r${REVISION}, React ${REACT}, MediaPipe, Lineicons`, 0],
  ['Source', SOURCE, 0],
  // (game/skies.js: space.jpg is the projects' shared skybox, credited as in earth-threejs)
  ['Assets', 'Space sky: ESO/S. Brunier (CC BY 4.0), recoloured. Other skies: freestylized.com. Face model: MediaPipe (Google)', 0],
  ['Privacy', 'The camera, if you turn it on, is read on this device and never sent. Settings, calibrations and scores are kept in this browser', 0],
];
