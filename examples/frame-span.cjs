const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const ts = require('typescript');

const root = path.resolve(__dirname, '../src');

function load(filename, modules) {
  if (modules.has(filename)) {
    return modules.get(filename).exports;
  }
  const source = fs.readFileSync(filename, 'utf8');
  const result = ts.transpileModule(source, {
    fileName: filename,
    compilerOptions: {
      target: ts.ScriptTarget.ES2020,
      module: ts.ModuleKind.CommonJS
    }
  });
  const module = { exports: {} };
  modules.set(filename, module);
  const localRequire = (spec) => {
    if (!spec.startsWith('.')) {
      return require(spec);
    }
    let resolved = path.resolve(path.dirname(filename), spec);
    if (!fs.existsSync(resolved) && fs.existsSync(resolved + '.js')) {
      resolved += '.js';
    }
    if (!fs.existsSync(resolved) && fs.existsSync(resolved + '.ts')) {
      resolved += '.ts';
    }
    return load(resolved, modules);
  };
  const wrapped = '(function (exports, require, module, __filename, __dirname) {\n' + result.outputText + '\n})';
  const fn = vm.runInThisContext(wrapped, { filename });
  fn(module.exports, localRequire, module, filename, path.dirname(filename));
  return module.exports;
}

function ueBits(value) {
  const text = (value + 1).toString(2);
  return '0'.repeat(text.length - 1) + text;
}

function buildSPS(widthMbs, heightMbs, aspect) {
  let bits = '';
  const u = (n, v) => {
    bits += v.toString(2).padStart(n, '0');
  };
  u(8, 0x67);
  u(8, 66);
  u(8, 0);
  u(8, 31);
  bits += ueBits(0) + ueBits(0) + ueBits(0) + ueBits(0) + ueBits(1);
  u(1, 0);
  bits += ueBits(widthMbs - 1) + ueBits(heightMbs - 1);
  u(1, 1);
  u(1, 1);
  u(1, 0);
  u(1, 1);
  u(1, 1);
  u(8, aspect);
  u(1, 0);
  u(1, 0);
  u(1, 0);
  u(1, 0);
  while (bits.length % 8) {
    bits += '0';
  }
  const bytes = new Uint8Array(bits.length / 8);
  for (let i = 0; i < bytes.length; i++) {
    bytes[i] = parseInt(bits.slice(i * 8, i * 8 + 8), 2);
  }
  return bytes;
}

function fixed(bytes, offset) {
  const raw = bytes[offset] * 16777216 + bytes[offset + 1] * 65536 + bytes[offset + 2] * 256 + bytes[offset + 3];
  return raw / 65536;
}

function line(key, value) {
  process.stdout.write(key + ' ' + value + '\n');
}

function num(value) {
  return Number(value).toFixed(4);
}

const SPS = load(path.join(root, 'demux/sps-parser.js'), new Map()).default;
const MP4 = load(path.join(root, 'remux/mp4-generator.js'), new Map()).default;

function report(name, widthMbs, heightMbs, aspect) {
  const info = SPS.parseSPS(buildSPS(widthMbs, heightMbs, aspect));
  const box = MP4.tkhd({
    id: 1,
    duration: 1000,
    presentWidth: info.present_size.width,
    presentHeight: info.present_size.height
  });
  line(name + '-codec-w', info.codec_size.width);
  line(name + '-codec-h', info.codec_size.height);
  line(name + '-show-w', num(info.present_size.width));
  line(name + '-show-h', num(info.present_size.height));
  line(name + '-box-w', num(fixed(box, box.length - 8)));
  line(name + '-box-h', num(fixed(box, box.length - 4)));
}

report('wide', 40, 30, 5);
report('mid', 12, 12, 4);
report('even', 15, 15, 14);
report('square', 20, 15, 1);
