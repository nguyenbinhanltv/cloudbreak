/**
 * Runs in a worker, behind three.js's basis_transcoder.js in the same script (see Transcoder.ts): turns a KTX2 file in one of
 * the two formats of Basis Universal into blocks for the graphics card. Plain JavaScript, because it is loaded as text.
 *
 * In:  { module, table }  once, then  { id, file }
 * Out: { id, codes… } or { id, error }; an error without an id means that the transcoder does not run here at all.
 */
/* global BASIS */
let basis = null;
let table = null;

const start = async (module) => {
  basis = await new Promise((resolve, reject) => {
    BASIS({
      instantiateWasm: (imports, done) => {
        WebAssembly.instantiate(module, imports).then((instance) => done(instance, module), reject);
        return {};
      },
      onAbort: (what) => reject(new Error(String(what))),
    }).then(resolve, reject);
  });
  basis.initializeBasis();
};

/** All mip levels, the largest first; the layers of a level follow each other. */
const unpack = (bytes) => {
  const file = new basis.KTX2File(new Uint8Array(bytes));
  try {
    if (!file.isValid()) throw new Error('not a KTX2 file of Basis Universal');
    const alpha = file.getHasAlpha() ? 1 : 0;
    const target = table[file.isUASTC() ? 'uastc' : 'etc1s'][alpha];
    if (!target) throw new Error('no format of this graphics card');
    if (!file.startTranscoding()) throw new Error('damaged file');
    const layers = Math.max(1, file.getLayers());
    const levels = [];
    for (let level = 0; level < file.getLevels(); level++) {
      const { origWidth: width, origHeight: height } = file.getImageLevelInfo(level, 0, 0);
      const size = file.getImageTranscodedSizeInBytes(level, 0, 0, target.code);
      const data = new Uint8Array(size * layers);
      for (let layer = 0; layer < layers; layer++) {
        // A view: the transcoder writes straight into its layer.
        const part = new Uint8Array(size);
        if (!file.transcodeImage(part, level, layer, 0, target.code, 0, -1, -1)) throw new Error('damaged level');
        data.set(part, size * layer);
      }
      levels.push({ data, width, height });
    }
    return { format: target.format, layers, levels };
  } finally {
    file.close();
    file.delete();
  }
};

let ready = null;
self.onmessage = async ({ data }) => {
  if (data.module) {
    table = data.table;
    ready = start(data.module);
    ready.catch((error) => self.postMessage({ error: String(error) }));
    return;
  }
  try {
    await ready;
    const made = unpack(data.file);
    self.postMessage({ id: data.id, ...made }, made.levels.map((l) => l.data.buffer));
  } catch (error) {
    self.postMessage({ id: data.id, error: String(error) });
  }
};
