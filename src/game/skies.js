// Display → Skybox: every picture in public/img, each laid round the range as the background, with
// the light and the haze that go with it. A new picture: put it in public/img and add it here.
// All but space.jpg are from freestylized.com (free licence); space.jpg is ESO/S. Brunier's Milky Way
// panorama (CC BY 4.0), recoloured. Credited in Options → About (src/about.js): a new picture's too.

/**
 * `file`: in public/img. `sun`: where the picture's sun is, across it (0 left – 1 right): the sky is
 * turned so it stands over the light the shadows fall from; or `rotation` ([x, y, z]) as it is.
 * `light`: the hemisphere's sky, ground and strength, the sun's colour and strength, the haze (the
 * picture's horizon).
 */
export const SKIES = [
  {
    id: 'space', // (the projects' shared skybox: a moonlit night, dimmer and bluer, still enough to aim by)
    label: 'Space',
    file: 'space.jpg',
    rotation: [1.05, 0.6, 0], // (the Milky Way tilted up across the sky, rather than lying along the horizon behind the woods)
    intensity: 0.9,
    light: { sky: '#8fa6d6', ground: '#28331f', hemi: 0.85, sun: '#cdd9ff', sunIntensity: 1.5, fog: '#0d1322' },
  },
  {
    id: 'golden-clouds',
    label: 'Golden Clouds',
    file: 'golden-clouds.jpg',
    sun: 0.177,
    light: { sky: '#a9bcd8', ground: '#4f5230', hemi: 1, sun: '#ffd592', sunIntensity: 2.2, fog: '#d9bd78' },
  },
  {
    id: 'purple-dusk',
    label: 'Purple Dusk',
    file: 'purple-dusk.jpg',
    sun: 0.425,
    light: { sky: '#b79ad6', ground: '#46382f', hemi: 0.95, sun: '#ffab8c', sunIntensity: 1.8, fog: '#e2926f' },
  },
  {
    id: 'pale-dawn',
    label: 'Pale Dawn',
    file: 'pale-dawn.jpg',
    sun: 0.008,
    light: { sky: '#c9d6dc', ground: '#565c34', hemi: 1.1, sun: '#ffe9c0', sunIntensity: 2.3, fog: '#ecdcab' },
  },
  {
    id: 'red-sunset',
    label: 'Red Sunset',
    file: 'red-sunset.jpg',
    sun: 0.518,
    light: { sky: '#a9bccb', ground: '#4d4a2e', hemi: 1, sun: '#ffbd85', sunIntensity: 2, fog: '#b3b07f' },
  },
  {
    id: 'cloud-break',
    label: 'Cloud Break',
    file: 'cloud-break.jpg',
    sun: 0.455,
    light: { sky: '#c3d2e2', ground: '#535c34', hemi: 1.1, sun: '#ffe6bd', sunIntensity: 2.2, fog: '#c9bf9f' },
  },
];

/** The sky called `id`; Space, if there's none (the Day Sky, saved before it went). */
export const skyById = (id) => SKIES.find((s) => s.id === id) ?? SKIES[0];
