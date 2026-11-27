/* xlsx-read.js — lector mínimo de .xlsx sin dependencias.
   Usa DecompressionStream('deflate-raw'), disponible en navegadores modernos y en Node 18+.
   Expone: window.XlsxLite.leerXlsx(arrayBuffer) -> Promise<{ sheets: [{nombre, filas}] }>
*/
(function (global) {
  'use strict';

  function dv(bytes) { return new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength); }

  function u16(v, o) { return v.getUint16(o, true); }
  function u32(v, o) { return v.getUint32(o, true); }

  function decodeUtf8(bytes) {
    return new TextDecoder('utf-8').decode(bytes);
  }

  function buscarEOCD(bytes) {
    const v = dv(bytes);
    const min = Math.max(0, bytes.length - 66000);
    for (let i = bytes.length - 22; i >= min; i--) {
      if (u32(v, i) === 0x06054b50) return i;
    }
    throw new Error('El archivo no parece un .xlsx válido (no se encontró el índice del ZIP).');
  }

  function leerDirectorio(bytes) {
    const v = dv(bytes);
    const eocd = buscarEOCD(bytes);
    const total = u16(v, eocd + 10);
    let offset = u32(v, eocd + 16);
    const entradas = [];
    for (let i = 0; i < total; i++) {
      if (u32(v, offset) !== 0x02014b50) break;
      const metodo = u16(v, offset + 10);
      const compTam = u32(v, offset + 20);
      const nombreLargo = u16(v, offset + 28);
      const extraLargo = u16(v, offset + 30);
      const comentarioLargo = u16(v, offset + 32);
      const localOffset = u32(v, offset + 42);
      const nombre = decodeUtf8(bytes.subarray(offset + 46, offset + 46 + nombreLargo));
      entradas.push({ nombre, metodo, compTam, localOffset });
      offset += 46 + nombreLargo + extraLargo + comentarioLargo;
    }
    return entradas;
  }

  async function inflar(bytes) {
    const ds = new DecompressionStream('deflate-raw');
    const flujo = new Blob([bytes]).stream().pipeThrough(ds);
    const buf = await new Response(flujo).arrayBuffer();
    return new Uint8Array(buf);
  }

  async function leerEntrada(bytes, entrada) {
    const v = dv(bytes);
    const o = entrada.localOffset;
    if (u32(v, o) !== 0x04034b50) throw new Error('ZIP corrupto en ' + entrada.nombre);
    const nombreLargo = u16(v, o + 26);
    const extraLargo = u16(v, o + 28);
    const inicio = o + 30 + nombreLargo + extraLargo;
    const datos = bytes.subarray(inicio, inicio + entrada.compTam);
    if (entrada.metodo === 0) return datos;
    if (entrada.metodo === 8) return inflar(datos);
    throw new Error('Compresión no soportada en ' + entrada.nombre);
  }

  function desescapar(t) {
    return t.replace(/&(amp|lt|gt|quot|apos|#\d+|#x[0-9a-fA-F]+);/g, function (m, e) {
      switch (e) {
        case 'amp': return '&';
        case 'lt': return '<';
        case 'gt': return '>';
        case 'quot': return '"';
        case 'apos': return "'";
        default:
          if (e[0] === '#') {
            const n = e[1] === 'x' || e[1] === 'X' ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10);
            return String.fromCodePoint(n);
          }
          return m;
      }
    });
  }

  function leerSharedStrings(xml) {
    const out = [];
    if (!xml) return out;
    const si = /<si\b[^>]*>([\s\S]*?)<\/si>/g;
    let m;
    while ((m = si.exec(xml))) {
      const partes = [];
      const t = /<t\b[^>]*>([\s\S]*?)<\/t>/g;
      let n;
      while ((n = t.exec(m[1]))) partes.push(desescapar(n[1]));
      out.push(partes.join(''));
    }
    return out;
  }

  function formatoFecha(codigo) {
    if (!codigo) return false;
    const limpio = codigo.replace(/\[[^\]]*\]/g, '').replace(/"[^"]*"/g, '');
    return /[dmyhs]/i.test(limpio) && /[dy]/i.test(limpio);
  }

  function leerEstilos(xml) {
    const estilos = { xf: [], formatos: {} };
    if (!xml) return estilos;
    const nf = /<numFmt\b[^>]*numFmtId="(\d+)"[^>]*formatCode="([^"]*)"/g;
    let m;
    while ((m = nf.exec(xml))) estilos.formatos[m[1]] = desescapar(m[2]);
    const bloque = /<cellXfs\b[^>]*>([\s\S]*?)<\/cellXfs>/.exec(xml);
    if (bloque) {
      const xf = /<xf\b([^>]*)\/?>/g;
      let n;
      while ((n = xf.exec(bloque[1]))) {
        const id = /numFmtId="(\d+)"/.exec(n[1]);
        estilos.xf.push(id ? id[1] : '0');
      }
    }
    return estilos;
  }

  const FECHAS_NATIVAS = new Set(['14', '15', '16', '17', '18', '19', '20', '21', '22', '45', '46', '47']);

  function esFecha(estilos, estilo) {
    if (estilo == null) return false;
    const id = estilos.xf[estilo];
    if (id == null) return false;
    if (FECHAS_NATIVAS.has(id)) return true;
    return formatoFecha(estilos.formatos[id]);
  }

  function serialAFecha(n) {
    const ms = Math.round((n - 25569) * 86400 * 1000);
    const d = new Date(ms);
    if (isNaN(d.getTime())) return String(n);
    const p = function (x) { return String(x).padStart(2, '0'); };
    const base = d.getUTCFullYear() + '-' + p(d.getUTCMonth() + 1) + '-' + p(d.getUTCDate());
    if (n % 1 === 0) return base;
    return base + 'T' + p(d.getUTCHours()) + ':' + p(d.getUTCMinutes()) + ':' + p(d.getUTCSeconds());
  }

  function letraACol(ref) {
    let n = 0;
    for (let i = 0; i < ref.length; i++) {
      const c = ref.charCodeAt(i);
      if (c < 65 || c > 90) break;
      n = n * 26 + (c - 64);
    }
    return n - 1;
  }

  function leerHoja(xml, shared, estilos) {
    const filas = [];
    const filaRe = /<row\b[^>]*>([\s\S]*?)<\/row>/g;
    let f;
    while ((f = filaRe.exec(xml))) {
      const celdas = [];
      const celdaRe = /<c\b([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g;
      let c;
      while ((c = celdaRe.exec(f[1]))) {
        const attrs = c[1] || '';
        const cuerpo = c[2] || '';
        const ref = /r="([A-Z]+)\d+"/.exec(attrs);
        if (!ref) continue;
        const tipo = /t="([^"]+)"/.exec(attrs);
        const estilo = /s="(\d+)"/.exec(attrs);
        let valor = '';
        if (tipo && tipo[1] === 'inlineStr') {
          const partes = [];
          const t = /<t\b[^>]*>([\s\S]*?)<\/t>/g;
          let n;
          while ((n = t.exec(cuerpo))) partes.push(desescapar(n[1]));
          valor = partes.join('');
        } else {
          const v = /<v\b[^>]*>([\s\S]*?)<\/v>/.exec(cuerpo);
          if (v) {
            valor = desescapar(v[1]);
            if (tipo && tipo[1] === 's') {
              valor = shared[parseInt(valor, 10)] || '';
            } else if (tipo && (tipo[1] === 'str' || tipo[1] === 'e')) {
              // texto tal cual
            } else if (tipo && tipo[1] === 'b') {
              valor = valor === '1' ? 'SI' : 'NO';
            } else {
              const num = Number(valor);
              if (!isNaN(num) && esFecha(estilos, estilo ? Number(estilo[1]) : null)) {
                valor = serialAFecha(num);
              }
            }
          }
        }
        celdas[letraACol(ref[1])] = valor;
      }
      // rellenar huecos
      const fila = [];
      for (let i = 0; i < celdas.length; i++) fila.push(celdas[i] === undefined ? '' : celdas[i]);
      filas.push(fila);
    }
    return filas;
  }

  function filasAObjetos(filas) {
    if (!filas.length) return [];
    const enc = filas[0].map(function (h) { return String(h || '').trim(); });
    const out = [];
    for (let i = 1; i < filas.length; i++) {
      const f = filas[i];
      if (!f || !f.length) continue;
      const obj = {};
      let vacio = true;
      for (let j = 0; j < enc.length; j++) {
        if (!enc[j]) continue;
        const v = f[j] === undefined ? '' : f[j];
        if (v !== '') vacio = false;
        obj[enc[j]] = v;
      }
      if (!vacio) out.push(obj);
    }
    return out;
  }

  async function leerXlsx(buffer) {
    const bytes = buffer instanceof Uint8Array ? buffer : new Uint8Array(buffer);
    const entradas = leerDirectorio(bytes);
    const porNombre = {};
    entradas.forEach(function (e) { porNombre[e.nombre] = e; });

    async function texto(nombre) {
      const e = porNombre[nombre];
      if (!e) return null;
      return decodeUtf8(await leerEntrada(bytes, e));
    }

    const sharedXml = await texto('xl/sharedStrings.xml');
    const estilosXml = await texto('xl/styles.xml');
    const shared = leerSharedStrings(sharedXml);
    const estilos = leerEstilos(estilosXml);

    const hojas = entradas
      .filter(function (e) { return /^xl\/worksheets\/sheet\d+\.xml$/.test(e.nombre); })
      .sort(function (a, b) {
        return parseInt(a.nombre.replace(/\D/g, ''), 10) - parseInt(b.nombre.replace(/\D/g, ''), 10);
      });

    const librosXml = await texto('xl/workbook.xml');
    const nombres = [];
    if (librosXml) {
      const re = /<sheet\b[^>]*name="([^"]*)"/g;
      let m;
      while ((m = re.exec(librosXml))) nombres.push(desescapar(m[1]));
    }

    const salida = [];
    for (let i = 0; i < hojas.length; i++) {
      const xml = decodeUtf8(await leerEntrada(bytes, hojas[i]));
      const filas = leerHoja(xml, shared, estilos);
      salida.push({ nombre: nombres[i] || hojas[i].nombre, filas: filas, objetos: filasAObjetos(filas) });
    }
    return { sheets: salida };
  }

  global.XlsxLite = { leerXlsx: leerXlsx, filasAObjetos: filasAObjetos };

  if (typeof module !== 'undefined' && module.exports) module.exports = global.XlsxLite;
})(typeof globalThis !== 'undefined' ? globalThis : this);
