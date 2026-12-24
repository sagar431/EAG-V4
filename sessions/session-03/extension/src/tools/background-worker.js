import { eraseBackground, removeBackdrop } from '../lib/image.js';
self.onmessage = ({ data: { pixels, width, height, color, tolerance, edges, smooth, protect } }) => {
  if (protect) removeBackdrop(pixels,width,height,color,tolerance,smooth);
  else eraseBackground(pixels, width, height, color, tolerance, edges, smooth);
  self.postMessage(pixels, [pixels.buffer]);
};
