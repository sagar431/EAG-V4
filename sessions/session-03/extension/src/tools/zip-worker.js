// Run CRC calculation and ZIP assembly off the panel's event loop.
import { createZip } from '../lib/binary.js';
self.onmessage = async ({ data: files }) => {
  try {
    const entries = [];
    for (const { name, blob, data } of files)
      entries.push({ name, data: data ?? new Uint8Array(await blob.arrayBuffer()) });
    const zip = createZip(entries);
    self.postMessage({ zip }, [zip.buffer]);
  } catch (e) {
    self.postMessage({ error: e.message });
  }
};
