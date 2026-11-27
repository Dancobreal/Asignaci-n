/* map.js — reglas de conversión Cobreal → GoHighLevel.
   Espejo exacto de ghl_map.py. Sin dependencias: funciona en el navegador y en Node.
*/
(function (global) {
  'use strict';

  const PIPELINE = 'Carta de clientes (Por ejecutivo)';
  const ETAPA = 'Nueva Asignación';
  const ACREEDOR = 'Creditea';
  const TZ = 'GMT-6 America/Mexico_City (CST)';

  const DISPOSITIVO_TEL = {
    'POCO 1 - 1': '5572074086',
    'POCO 1 - 2': '5528601101',
    'POCO 2 - 1': '5565336198',
    'POCO 2 - 2': '5569062403'
  };

  function norm(v) {
    return v === null || v === undefined ? '' : String(v).trim();
  }

  // Cobreal usa 0 como "vacío" en los campos descriptivos
  function txt(v) {
    var s = norm(v);
    return (s === '0' || s === '0.0') ? '' : s;
  }

  function tel(v) {
    let d = norm(v).replace(/\D/g, '');
    if (!d) return '';
    if (d.length === 13 && d.slice(0, 3) === '521') d = d.slice(3);
    else if (d.length === 12 && d.slice(0, 2) === '52') d = d.slice(2);
    if (d.length === 10) return '+52' + d;
    if (d.length > 10) return '+52' + d.slice(-10);
    return '';
  }

  function num(v) {
    if (v === null || v === undefined || v === '') return '';
    const f = Number(String(v).replace(/,/g, ''));
    if (isNaN(f)) return norm(v);
    return Number.isInteger(f) ? f : Math.round(f * 100) / 100;
  }

  function fechaISO(v) {
    const s = norm(v);
    if (!s) return '';
    if (/^\d{4}-\d{2}-\d{2}/.test(s)) return s.slice(0, 10);
    return s;
  }

  function slug(t) {
    return norm(t).normalize('NFD').replace(/[\u0300-\u036f]/g, '')
      .toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');
  }

  function digitoLuhn(base) {
    let tot = 0;
    const rev = String(base).split('').reverse();
    for (let i = 0; i < rev.length; i++) {
      let d = Number(rev[i]);
      if (i % 2 === 0) { d *= 2; if (d > 9) d -= 9; }
      tot += d;
    }
    return String((10 - (tot % 10)) % 10);
  }

  function codigoOXXO(referencia) {
    const base = '55' + norm(referencia).replace(/\D/g, '');
    return '*' + base + digitoLuhn(base) + '*';
  }

  function parentesco(v) {
    return norm(v).toUpperCase().replace(/\s*\/\s*/g, '/');
  }

  function tagLote(ejecutivo) {
    return 'lote-' + slug(ejecutivo);
  }

  // GHL resuelve el dueño por el CORREO del usuario, no por el nombre.
  var USUARIOS = [
    { nombre: 'DAYAN', email: 'dayanhighlevel@corporativocobreal.com' },
    { nombre: 'ERIKA FRAGA', email: 'erikafragahighlevel@corporativocobreal.com' },
    { nombre: 'REBECA', email: 'rebecahighlevel@corporativocobreal.com' },
    { nombre: 'ERIKA FLORES', email: 'erikafloreshighlevel@corporativocobreal.com' },
    { nombre: 'ALEJANDRO', email: 'alejandrohighlevel@corporativocobreal.com' },
    { nombre: 'DANIEL', email: 'danielhighlevel@corporativocobreal.com' },
    { nombre: 'MAYRA', email: 'mayrahighlevel@corporativocobreal.com' },
    { nombre: 'DIEGO', email: 'diegohighlevel@corporativocobreal.com' },
    { nombre: 'VALERIA', email: 'valeriahighlevel@corporativocobreal.com' },
    { nombre: 'GRISELDA', email: 'griseldahighlevel@corporativocobreal.com' },
    { nombre: 'BRANDON', email: 'brandonhighlevel@corporativocobreal.com' },
    { nombre: 'NICK', email: 'nickhighlevel@corporativocobreal.com' },
    { nombre: 'SONNY', email: 'sonnyhighlevel@corporativocobreal.com' },
    { nombre: 'ALDO', email: 'aldohighlevel@corporativocobreal.com' },
    { nombre: 'JAIR', email: 'jairhighlevel@corporativocobreal.com' },
    { nombre: 'FERNANDA ALVAREZ', email: 'fernandaalvarezhighlevel@corporativocobreal.com' },
    { nombre: 'PCAZ', email: 'pcazhighlevel@corporativocobreal.com' },
    { nombre: 'EMILIANO', email: 'emilianohighlevel@corporativocobreal.com' },
    { nombre: 'CALEB', email: 'calebhighlevel@corporativocobreal.com' },
    { nombre: 'MICH', email: 'michhighlevel@corporativocobreal.com' },
    { nombre: 'COBREAL', email: 'cobrealhighlevel@corporativocobreal.com' },
    { nombre: 'FERNANDA GISELLE', email: 'fernandagisellehighlevel@corporativocobreal.com' },
    { nombre: 'SARAH', email: 'sarahighlevel@corporativocobreal.com' },
    { nombre: 'DAN', email: 'danhighlevel@corporativocobreal.com' },
    { nombre: 'VALERIA MAYA', email: 'valeriamayahighlevel@corporativocobreal.com' },
    { nombre: 'RAUL ALEJANDRO', email: 'raulalejandrohighlevel@corporativocobreal.com' }
  ];

  var USUARIOS_GHL = USUARIOS.map(function (u) { return u.email; });

  function usuarioPorNombre(nombre) {
    var e = slug(nombre);
    if (!e) return null;
    if (e.length > 2 && e.slice(-2) === '-c') e = e.slice(0, -2);
    return USUARIOS.filter(function (u) { return slug(u.nombre) === e; })[0] || null;
  }

  // acepta nombre ("ALDO c"), nombre suelto ("ALDO") o correo, y devuelve correo
  function emailUsuario(valor) {
    var v = norm(valor);
    if (!v) return '';
    if (v.indexOf('@') !== -1) {
      var exacto = USUARIOS.filter(function (u) { return u.email.toLowerCase() === v.toLowerCase(); })[0];
      return exacto ? exacto.email : v;
    }
    var u = usuarioPorNombre(v);
    return u ? u.email : v;
  }

  function nombreUsuario(valor) {
    var v = norm(valor);
    if (!v) return '';
    if (v.indexOf('@') === -1) return v;
    var m = USUARIOS.filter(function (u) { return u.email.toLowerCase() === v.toLowerCase(); })[0];
    return m ? m.nombre : v;
  }

  // "ALEJANDRO" -> "alejandrohighlevel@corporativocobreal.com"
  function resolverUsuario(ejecutivo) {
    var u = usuarioPorNombre(ejecutivo);
    return u ? u.email : norm(ejecutivo);
  }

  function asignadoA(ejecutivo) {
    return resolverUsuario(ejecutivo);
  }

  const H_CONTACTO = ['Contact Id', 'First Name', 'Last Name', 'Phone', 'Email', 'Tags', 'Contact Type',
    'Country', 'Timezone', 'CuentaCR', 'CURP', 'Numero de Contrato', 'Dirección Completa', 'Lugar de Trabajo',
    'Nombre de Referencia', 'Teléfono de Referencia', 'Parentesco de Referencia',
    'Nombre del Teléfono asignado', 'Numero de Teléfono asignado de Cobreal',
    'Teléfono Alterno', 'Teléfono de Casa', 'Assigned To'];

  // Encabezados con el nombre EXACTO que usa el importador de GHL, para que
  // las columnas se asignen solas al subir el archivo.
  const H_OPORTUNIDAD = ['Contact Id', 'Email', 'Phone', 'Opportunity Name',
    'Pipeline', 'Stage', 'Status', 'Opportunity Value', 'Opportunity Owner', 'Tags', 'ContratoCR',
    'AcreedorCR', 'Ejecutivo Asignado CR', 'Estatus WhatsApp CR', 'Tipo de Línea CR', 'Estatus Cobranza CR',
    'Sub Estatus CR', 'Estrategia CR', 'Descuento Estrategia CR', 'Ahorro por Estrategia CR',
    'Pagos Acordados CR', 'Importe por Pago CR', 'Codigo de barras de oxxo',
    'Capital Inicial CR (monto original prestado)',
    'Total Balance CR monto total con intereses (lo que debe)', 'DPD CR', 'Monto Pagado CR',
    'ultima Fecha de Pago CR', 'Tipo de Producto'];

  function construirContacto(c, contactId, over) {
    const o = over || {};
    const dev = norm(c['MENSAJE 1']);
    return {
      'Contact Id': contactId || '',
      'First Name': txt(c.name),
      'Last Name': '',
      'Phone': tel(c.phone),
      'Email': norm(c.email),
      'Tags': o.tags != null ? o.tags : tagLote(c.EJECUTIVO),
      'Contact Type': 'lead',
      'Country': 'Mexico',
      'Timezone': TZ,
      'CuentaCR': norm(c.account_number),
      'CURP': txt(c.id_code),
      'Numero de Contrato': txt(c.contract_number),
      'Dirección Completa': txt(c['Direccion completa']),
      'Lugar de Trabajo': txt(c.employer),
      'Nombre de Referencia': txt(c.personal_reference_name),
      'Teléfono de Referencia': tel(c.personal_reference_phone),
      'Parentesco de Referencia': parentesco(txt(c.personal_reference_relationship)),
      'Nombre del Teléfono asignado': dev,
      'Numero de Teléfono asignado de Cobreal': DISPOSITIVO_TEL[dev] || '',
      'Teléfono Alterno': tel(c.alternative_phone),
      'Teléfono de Casa': tel(c.old_phone),
      'Assigned To': o.dueño != null ? o.dueño : asignadoA(c.EJECUTIVO)
    };
  }

  function construirOportunidad(c, contactId, over) {
    const o = over || {};
    const ref = norm(c.reference_number);
    const bal = Number(c.total_balance || 0);
    const est = Number(c.ESTRATEGIA || 0);
    return {
      'Contact Id': contactId || '',
      'Email': norm(c.email),
      'Phone': tel(c.phone),
      'Opportunity Name': norm(c.name) + ' - Cuenta ' + norm(c.account_number),
      'Pipeline': PIPELINE,
      'Stage': o.fase || ETAPA,
      'Status': 'open',
      'Opportunity Value': num(bal),
      'Opportunity Owner': o.dueño != null ? o.dueño : asignadoA(c.EJECUTIVO),
      'Tags': o.tags != null ? o.tags : tagLote(c.EJECUTIVO),
      'ContratoCR': ref,
      'AcreedorCR': ACREEDOR,
      'Ejecutivo Asignado CR': o.ejecutivo || norm(c.EJECUTIVO),
      'Estatus WhatsApp CR': norm(c.WHT),
      'Tipo de Línea CR': c._origen === 'base_crm' ? '' : 'MOVIL',
      'Estatus Cobranza CR': norm(c.ESTATUS),
      'Sub Estatus CR': norm(c['SUB ESTATUS']),
      'Estrategia CR': c._origen === 'base_crm' ? '' : 'COBRAR ESTRATEGIA',
      'Descuento Estrategia CR': num(est),
      'Ahorro por Estrategia CR': num(bal - est),
      'Pagos Acordados CR': o.pagos != null ? o.pagos : 1,
      'Importe por Pago CR': num(c.minimum_monthly_payment),
      'Codigo de barras de oxxo': codigoOXXO(ref),
      'Capital Inicial CR (monto original prestado)': num(c.tb_principal),
      'Total Balance CR monto total con intereses (lo que debe)': num(bal),
      'DPD CR': num(c.dpd),
      'Monto Pagado CR': num(c.money_received_before_collection),
      'ultima Fecha de Pago CR': fechaISO(c.last_payment_date),
      'Tipo de Producto': norm(c.type)
    };
  }

  /* ---------- detección de archivos ---------- */
  function tiene(filas, nombres) {
    var h = Object.keys(filas[0] || {}).map(function (k) { return k.toUpperCase().trim(); });
    return nombres.some(function (n) { return h.indexOf(n.toUpperCase()) !== -1; });
  }

  function campo(f, nombres) {
    for (var i = 0; i < nombres.length; i++) {
      var k = Object.keys(f).filter(function (x) {
        return x.toUpperCase().replace(/\s+/g, ' ').trim() === nombres[i].toUpperCase();
      })[0];
      if (k !== undefined && norm(f[k]) !== '') return f[k];
    }
    return '';
  }

  function esBaseCRM(filas) {
    return tiene(filas, ['CUENTA']) && tiene(filas, ['REFERENCIA']) &&
      (tiene(filas, ['MAIL']) || tiene(filas, ['CORREO']) || tiene(filas, ['EMAIL']));
  }

  function esCobreal(filas) {
    var h = Object.keys(filas[0] || {});
    return h.includes('account_number') && h.includes('contract_number') && h.includes('name');
  }

  function esGHLContactos(filas) {
    var h = Object.keys(filas[0] || {});
    return h.includes('Contact Id') && h.includes('First Name') && h.includes('CuentaCR');
  }

  function esGHLOportunidades(filas) {
    var h = Object.keys(filas[0] || {});
    return h.includes('Nombre de la oportunidad') && (h.includes('ID de oportunidad') || h.includes('ContratoCR'));
  }

  function detectar(filas) {
    if (!filas || !filas.length) return null;
    if (esCobreal(filas)) return 'cobreal';
    if (esBaseCRM(filas)) return 'base_crm';
    if (esGHLOportunidades(filas)) return 'ghl_oportunidades';
    if (esGHLContactos(filas)) return 'ghl_contactos';
    return null;
  }

  /* ---------- normalización de la "BASE CRM" ----------
     Convierte el formato de 9 columnas (CUENTA, EJECUTIVO, NOMBRE DEL CLIENTE,
     TOTAL_BALANCE, PRINCIPAL CAPITAL, REFERENCIA, DPD, MAIL, PU) a la forma
     canónica que usa toda la aplicación.
     PU = pago único = 42% del capital (verificado en las 2.000 filas), equivalente
     al campo ESTRATEGIA del export de Cobreal. */
  function normalizarFilas(tipo, filas) {
    if (tipo !== 'base_crm') return filas;
    return filas.map(function (f) {
      var bal = campo(f, ['TOTAL_BALANCE', 'TOTAL BALANCE', 'SALDO']);
      var cap = campo(f, ['PRINCIPAL CAPITAL', 'PRINCIPAL', 'CAPITAL']);
      var pu = campo(f, ['PU', 'PAGO UNICO', 'PAGO ÚNICO']);
      return {
        account_number: campo(f, ['CUENTA', 'CUENTA CR']),
        name: txt(campo(f, ['NOMBRE DEL CLIENTE', 'NOMBRE', 'CLIENTE'])),
        phone: campo(f, ['TELEFONO', 'TELÉFONO', 'PHONE']),
        email: norm(campo(f, ['MAIL', 'CORREO', 'EMAIL'])),
        contract_number: '',
        id_code: '',
        'Direccion completa': '',
        employer: '',
        personal_reference_name: '',
        personal_reference_phone: '',
        personal_reference_relationship: '',
        'MENSAJE 1': '',
        alternative_phone: '',
        old_phone: '',
        EJECUTIVO: norm(campo(f, ['EJECUTIVO'])),
        WHT: '',
        ESTATUS: '',
        'SUB ESTATUS': '',
        total_balance: bal,
        tb_principal: cap,
        reference_number: norm(campo(f, ['REFERENCIA'])),
        dpd: campo(f, ['DPD']),
        ESTRATEGIA: pu,
        minimum_monthly_payment: '',
        money_received_before_collection: '',
        last_payment_date: '',
        type: '',
        _origen: 'base_crm',
        _sinTelefono: !norm(campo(f, ['TELEFONO', 'TELÉFONO', 'PHONE']))
      };
    });
  }

  /* ---------- CSV ---------- */
  function celdaCSV(v) {
    if (v === null || v === undefined) return '';
    const s = String(v);
    return /[",\r\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s;
  }

  function aCSV(filas, columnas) {
    const lineas = [columnas.map(celdaCSV).join(',')];
    filas.forEach(function (f) {
      lineas.push(columnas.map(function (c) { return celdaCSV(f[c]); }).join(','));
    });
    return '\ufeff' + lineas.join('\r\n') + '\r\n';
  }

  function parsearCSV(texto) {
    const filas = [];
    let fila = [], campo = '', entre = false;
    for (let i = 0; i < texto.length; i++) {
      const ch = texto[i];
      if (entre) {
        if (ch === '"') {
          if (texto[i + 1] === '"') { campo += '"'; i++; }
          else entre = false;
        } else campo += ch;
      } else if (ch === '"') entre = true;
      else if (ch === ',') { fila.push(campo); campo = ''; }
      else if (ch === '\n') { fila.push(campo); filas.push(fila); fila = []; campo = ''; }
      else if (ch === '\r') { /* ignorar */ }
      else campo += ch;
    }
    if (campo !== '' || fila.length) { fila.push(campo); filas.push(fila); }
    return filas.filter(function (f) { return f.some(function (c) { return c !== ''; }); });
  }

  function parsearTSV(texto) {
    const filas = texto.replace(/\r/g, '').split('\n')
      .filter(function (l) { return l.trim() !== ''; })
      .map(function (l) { return l.split('\t'); });
    return filas;
  }

  function objetosDesdeTabla(filas) {
    if (!filas.length) return [];
    const enc = filas[0].map(function (h) { return norm(h); });
    const out = [];
    for (let i = 1; i < filas.length; i++) {
      const o = {};
      let vacio = true;
      filas[i].forEach(function (v, j) {
        if (!enc[j]) return;
        o[enc[j]] = v === undefined ? '' : v;
        if (v !== '') vacio = false;
      });
      if (!vacio) out.push(o);
    }
    return out;
  }

  const API = {
    PIPELINE, ETAPA, ACREEDOR, TZ, DISPOSITIVO_TEL, USUARIOS, USUARIOS_GHL,
    H_CONTACTO, H_OPORTUNIDAD,
    norm, txt, tel, num, fechaISO, slug, digitoLuhn, codigoOXXO, parentesco, tagLote, asignadoA,
    resolverUsuario, usuarioPorNombre, emailUsuario, nombreUsuario, normalizarFilas, campo, tiene,
    construirContacto, construirOportunidad,
    detectar, esCobreal, esBaseCRM, esGHLContactos, esGHLOportunidades,
    aCSV, parsearCSV, parsearTSV, objetosDesdeTabla
  };

  global.Mapa = API;
  if (typeof module !== 'undefined' && module.exports) module.exports = API;
})(typeof globalThis !== 'undefined' ? globalThis : this);
