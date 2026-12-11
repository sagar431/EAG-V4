// Parse large pasted tables and files without blocking panel input.
import { parseCsv } from '../lib/data.js';
self.onmessage = async ({ data }) => {
  try {
    const text = typeof data === 'string' ? data : await data.text();
    const { rows } = parseCsv(text);
    self.postMessage({ rows });
  } catch (error) {
    self.postMessage({ error: error.message });
  }
};
