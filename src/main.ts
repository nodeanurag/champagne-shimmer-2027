import './style.css';
import { mountChampagneReveal } from './champagneReveal';

declare global {
  interface Window {
    __FILM__?: {
      frames: number;
      fps: number;
      ready: boolean;
      setFrame(n: number): void;
    };
  }
}

const params = new URLSearchParams(window.location.search);
const filmMode = params.get('film') === '1';

if (filmMode) {
  document.body.classList.add('film-mode');
}

const canvas = document.getElementById('gl-canvas') as HTMLCanvasElement;
const handle = mountChampagneReveal(canvas, { filmMode });

window.__FILM__ = {
  frames: handle.totalFrames,
  fps: handle.fps,
  ready: true,
  setFrame: (n: number) => handle.setFrame(n),
};
