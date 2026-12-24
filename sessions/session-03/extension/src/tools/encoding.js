// Base64, URL and HTML entity tools.
import { h, download, readFileAsBytes, formatBytes, copyText } from '../ui/dom.js';
import { fileDrop, kvTable, notice, button, options } from '../ui/components.js';
import { transformTool } from '../ui/transform.js';
import * as E from '../lib/encoding.js';
import * as T from '../lib/text.js';

export default [
  {
    id: 'base64-encoder', name: 'Base64 Encoder', category: 'Encoding', tags: ['text', 'image'], featured: false, popular: true,
    description: 'Encode text or files as Base64 and data URLs', keywords: 'base64 encode data url btoa file',
    render(root, ctx) {
      transformTool({
        sample: 'Hello, DevKit! ✨',
        options: [
          { id: 'urlSafe', label: 'URL-safe', type: 'checkbox' },
          { id: 'pad', label: 'Padding', type: 'checkbox', default: true },
          { id: 'wrap', label: 'Wrap at 76', type: 'checkbox' },
        ],
        run: (s, o) => {
          let out = E.base64Encode(s, { urlSafe: o.urlSafe, padding: o.pad });
          if (o.wrap) out = out.match(/.{1,76}/g).join('\n');
          return { output: out, meta: `${T.utf8Encode(s).length} → ${out.length} bytes` };
        },
      })(root, ctx);
      const result = h('div');
      root.append(h('h3', 'Encode a file'), fileDrop({
        label: 'Drop any file to get its Base64 and data URL',
        onfiles: async ([file]) => {
          const bytes = await readFileAsBytes(file);
          const b64 = E.bytesToBase64(bytes);
          const mime = file.type || E.sniffMime(bytes);
          const dataUrl = `data:${mime};base64,${b64}`;
          result.replaceChildren(
            kvTable([['File', file.name], ['Type', mime], ['Size', `${formatBytes(file.size)} → ${formatBytes(b64.length)} as Base64`]], { copyable: false }),
            options(
              button('Copy Base64', () => copyText(b64), { iconName: 'copy' }),
              button('Copy data URL', () => copyText(dataUrl), { iconName: 'copy' }),
              button('Download .txt', () => download(b64, `${file.name}.b64.txt`), { iconName: 'download', kind: 'ghost' }),
            ),
            mime.startsWith('image/') ? h('img.preview', { src: dataUrl, alt: file.name }) : null,
          );
        },
      }), result);
    },
  },
  {
    id: 'base64-decoder', name: 'Base64 Decoder', category: 'Encoding', tags: ['text'], description: 'Decode Base64 back to text or a file', keywords: 'base64 decode atob data url',
    render: transformTool({
      sample: 'SGVsbG8sIERldktpdCEg4pyo',
      placeholder: 'Base64, Base64URL or a data: URL…',
      run: (s) => {
        try {
          return { output: E.base64Decode(s) };
        } catch (e) {
          if (/UTF-8/.test(e.message)) return { output: '', binary: E.base64ToBytes(s), meta: 'Binary data' };
          throw e;
        }
      },
      after(extra, res, o, m, input) {
        const bytes = res.binary;
        if (!bytes && !/^data:/.test(input.trim())) {
          extra.append(button('Download as file', () => download(new Blob([E.base64ToBytes(input)]), 'decoded.bin'), { kind: 'ghost', iconName: 'download' }));
          return;
        }
        const raw = bytes ?? E.base64ToBytes(input);
        const mime = E.dataUrlMime(input) ?? E.sniffMime(raw);
        const ext = (mime.split('/')[1] ?? 'bin').replace('svg+xml', 'svg').replace('octet-stream', 'bin').replace('plain', 'txt');
        const blob = new Blob([raw], { type: mime });
        extra.append(
          notice(`Decoded ${formatBytes(raw.length)} of ${mime}.`),
          mime.startsWith('image/') ? h('img.preview', { src: URL.createObjectURL(blob), alt: 'Decoded image' }) : null,
          button(`Download .${ext}`, () => download(blob, `decoded.${ext}`), { iconName: 'download' }),
        );
      },
    }),
  },
  {
    id: 'url-encoder', name: 'URL Encoder', category: 'Web', tags: ['text'], description: 'Percent-encode text and parse query strings', keywords: 'url encode percent encodeURIComponent',
    render: transformTool({
      sample: 'name=Ana María&city=São Paulo/BR?x=1#top',
      options: [
        { id: 'mode', label: 'Mode', type: 'select', choices: [['component', 'Component (encodeURIComponent)'], ['uri', 'Full URI (encodeURI)'], ['strict', 'Strict RFC 3986']], default: 'component' },
        { id: 'plus', label: 'Spaces as +', type: 'checkbox' },
      ],
      run: (s, o) => E.urlEncode(s, { mode: o.mode, spaceAsPlus: o.plus }),
    }),
  },
  {
    id: 'url-decoder', name: 'URL Decoder', category: 'Web', tags: ['text'], description: 'Decode percent-encoded URLs and parameters', keywords: 'url decode percent decodeURIComponent',
    render: transformTool({
      sample: 'https%3A%2F%2Fexample.com%2Fsearch%3Fq%3Dcaf%25C3%25A9%26lang%3Den',
      options: [
        { id: 'plus', label: '+ as space', type: 'checkbox', default: true },
        { id: 'deep', label: 'Decode repeatedly', type: 'checkbox', default: true },
      ],
      run: (s, o) => {
        if (o.deep) {
          const r = E.fullyDecode(o.plus ? s.replace(/\+/g, ' ') : s);
          return { output: r.value, meta: r.rounds > 1 ? `Decoded ${r.rounds} layers` : '' };
        }
        return E.urlDecode(s, { plusAsSpace: o.plus });
      },
    }),
  },
  {
    id: 'html-encoder', name: 'HTML Encoder', category: 'Web', tags: ['text', 'html'], description: 'Escape text as HTML entities', keywords: 'html escape entities xss',
    render: transformTool({
      sample: '<a href="/x?a=1&b=2">Tom & Jerry’s “café”</a>',
      options: [
        { id: 'mode', label: 'Encode', type: 'select', choices: [['minimal', 'Only < > & " \''], ['all', 'Also non-ASCII']], default: 'minimal' },
        { id: 'named', label: 'Prefer named entities', type: 'checkbox', default: true },
      ],
      run: (s, o) => T.htmlEncode(s, o),
    }),
  },
  {
    id: 'html-decoder', name: 'HTML Decoder', category: 'Web', tags: ['text', 'html'], description: 'Turn &amp; and &#x27; back into characters', keywords: 'html unescape entities decode',
    render: transformTool({ sample: '&lt;p&gt;Tom &amp; Jerry&#x27;s &copy; 2025 &mdash; caf&eacute;&lt;/p&gt;', run: T.htmlDecode }),
  },
];
