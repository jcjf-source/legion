import { env } from './env';

/** Everything that separates one art style from another. The models and the rules are the same in all of them. */
export interface Style {
  name: string;
  /** Hard steps of light instead of soft shading, 0 to 1. */
  bands: number;
  /** Fades out fine surface detail, 0 to 1. */
  flat: number;
  /** Below 1 lifts surface colours towards pastel, above 1 deepens them. */
  gamma: number;
  /** Colour strength of surfaces. */
  colour: number;
  sun: number; sky: number;
  /** Strength of cloud shadows. */
  clouds: number;
  /** Haze: how close it starts, compared with the plain look. */
  clear: number;
  /** Strength of sunbeams and glowing haze. */
  air: number;
  ink: number; dots: number;
  /** Sheen on surfaces, like painted wood or plastic. */
  gloss: number;
  grass: boolean;
  /** Extra brightness during night sieges. */
  night: number;
  /** How far moonlight drains colour from dark areas, the way eyes do. */
  moon: number;
  contrast: number; saturation: number; exposure: number; vignette: number; glow: number; focus: number; grain: number;
  /** Colour pushed into dark areas, and multiplied into bright ones. */
  shade: [number, number, number]; light: [number, number, number];
}

export type StyleId = 'cinematic' | 'toy' | 'comic';
export const STYLES: Record<StyleId, Style> = {
  cinematic: {
    name: 'Cinematic', bands: 0, flat: 0, gamma: 1.12, colour: 0.82, sun: 1.42, sky: 0.8, clouds: 0.95, clear: 0.95, air: 1, ink: 0, dots: 0, gloss: 0, grass: true, night: 1.12, moon: 0.62,
    contrast: 1.2, saturation: 0.98, exposure: 1.3, vignette: 0.95, glow: 1.15, focus: 0.45, grain: 1.6,
    shade: [-0.006, 0.012, 0.024], light: [1.05, 1, 0.92],
  },
  toy: {
    name: 'Toy town', bands: 0, flat: 1, gamma: 0.72, colour: 1.5, sun: 1, sky: 1.75, clouds: 0, clear: 2, air: 0.4, ink: 0, dots: 0, gloss: 0.3, grass: false, night: 0.95, moon: 0.25,
    contrast: 1.06, saturation: 1.12, exposure: 1.12, vignette: 0, glow: 0.75, focus: 1.1, grain: 0,
    shade: [0.03, 0.01, 0.05], light: [1.02, 1, 0.98],
  },
  comic: {
    name: 'Comic', bands: 1, flat: 0.9, gamma: 0.8, colour: 1.12, sun: 1.15, sky: 1.25, clouds: 0, clear: 2.2, air: 0, ink: 1, dots: 1, gloss: 0, grass: false, night: 1.2, moon: 0.3,
    contrast: 1.12, saturation: 1.12, exposure: 1.18, vignette: 0.2, glow: 0.7, focus: 0, grain: 0,
    shade: [0.01, 0, 0.045], light: [1.03, 1.01, 0.97],
  },
};

export function applyStyle(s: Style) {
  env.uBands.value = s.bands;
  env.uFlat.value = s.flat;
  env.uGloss.value = s.gloss;
  env.uTone.value.set(s.gamma, s.colour);
}
