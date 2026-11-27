/* app.js — lógica de la aplicación de cruce Cobreal ↔ GoHighLevel */
(function () {
  'use strict';

  var M = window.Mapa;
  var $ = function (s, r) { return (r || document).querySelector(s); };
  var $$ = function (s, r) { return Array.prototype.slice.call((r || document).querySelectorAll(s)); };

  var USUARIOS_BASE = ['ALDO c', 'ALEJANDRO C', 'BRANDON C', 'CALEB c', 'COBREAL C', 'DAN Cruz', 'DANIEL C',
    'DAYAN C', 'DIEGO C', 'EMILIANO c', 'ERIKA FLORES', 'ERIKA FRAGA', 'FERNANDA ALVAREZ',
    'FERNANDA GISELLE', 'GRISELDA C', 'JAIR c', 'MAYRA C', 'MICH c', 'NICK C', 'PCAZ c', 'SONNY C',
    'REBECA C', 'VALERIA C', 'SARAH c'];

  var ETAPAS = ['Nueva Asignación', 'En negociación Promesa de Pago'];

  var LS = 'cobreal.cruce.v1';

  var state = {
    datos: { cobreal: null, ghl_contactos: null, ghl_oportunidades: null },
    meta: { cobreal: null, ghl_contactos: null, ghl_oportunidades: null },
    formatos: { cobreal: 'cobreal' },
    filas: [],
    filtro: 'todos',
    busqueda: '',
    ejecutivo: '',
    seleccion: new Set(),
    abierta: null,
    verTodas: false,
    usuarios: USUARIOS_BASE.slice(),
    overrides: {},
    pegarTipo: null
  };

  /* ---------------------------------------------------------------- utilidades */
  function esc(v) {
    return String(v === null || v === undefined ? '' : v)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  function fmtNum(v) {
    var n = Number(v);
    if (!isFinite(n) || v === '' || v === null) return '—';
    return n.toLocaleString('es-MX', { maximumFractionDigits: 2 });
  }

  var toastTimer = null;
  function toast(msg) {
    var t = $('#toast');
    t.textContent = msg;
    t.classList.add('ver');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { t.classList.remove('ver'); }, 3200);
  }

  function guardarOverrides() {
    try { localStorage.setItem(LS, JSON.stringify(state.overrides)); } catch (e) { /* sin espacio */ }
  }

  function cargarOverrides() {
    try {
      var raw = localStorage.getItem(LS);
      if (raw) state.overrides = JSON.parse(raw) || {};
    } catch (e) { state.overrides = {}; }
  }

  /* ---------------------------------------------------------------- carga de archivos */
  function detectarSeparador(texto) {
    var linea = texto.split(/\r?\n/)[0] || '';
    var tabs = (linea.match(/\t/g) || []).length;
    var comas = (linea.match(/,/g) || []).length;
    return tabs > comas ? '\t' : ',';
  }

  async function leerArchivo(file) {
    var buf = await file.arrayBuffer();
    var nombre = file.name.toLowerCase();
    if (/\.xlsx$/.test(nombre)) {
      var wb = await window.XlsxLite.leerXlsx(buf);
      var mejor = null;
      wb.sheets.forEach(function (s) {
        if (s.objetos.length && (!mejor || s.objetos.length > mejor.objetos.length)) mejor = s;
      });
      if (!mejor) throw new Error('El archivo no tiene datos en ninguna hoja.');
      return { filas: mejor.objetos, detalle: 'hoja "' + mejor.nombre + '"' };
    }
    var texto = new TextDecoder('utf-8').decode(buf);
    if (texto.charCodeAt(0) === 0xFEFF) texto = texto.slice(1);
    var sep = detectarSeparador(texto);
    var tabla = sep === '\t' ? M.parsearTSV(texto) : M.parsearCSV(texto);
    return { filas: M.objetosDesdeTabla(tabla), detalle: sep === '\t' ? 'separado por tabulaciones' : 'CSV' };
  }

  function slotDe(detectado) {
    return detectado === 'base_crm' ? 'cobreal' : detectado;
  }

  function columnasDe(formato) {
    if (formato === 'cobreal') return ['account_number', 'name', 'phone', 'email'];
    if (formato === 'base_crm') return ['CUENTA', 'NOMBRE DEL CLIENTE', 'REFERENCIA', 'MAIL'];
    if (formato === 'ghl_contactos') return ['Contact Id', 'CuentaCR'];
    return ['Nombre de la oportunidad', 'ID de contacto'];
  }

  function faltantesDe(formato, filas) {
    var claves = Object.keys(filas[0] || {}).map(function (k) { return k.toUpperCase().trim(); });
    return columnasDe(formato).filter(function (c) { return claves.indexOf(c.toUpperCase()) === -1; });
  }

  function asignarDatos(tipo, filas, detalle) {
    var detectado = M.detectar(filas);
    var slot = tipo;
    var formato = (tipo === 'cobreal') ? 'cobreal' : tipo;

    if (detectado) {
      var slotDetectado = slotDe(detectado);
      if (slotDetectado === tipo) {
        formato = detectado;
      } else if (faltantesDe(tipo, filas).length) {
        slot = slotDetectado;
        formato = detectado;
        toast('Detecté que era el archivo de ' + etiquetaTipo(slot) + ' y lo cargué ahí.');
      }
    }

    var faltan = faltantesDe(formato, filas);
    if (faltan.length) {
      aviso('bad', 'El archivo no tiene las columnas esperadas (' + faltan.join(', ') + '). Revisa que sea el export correcto.');
      return;
    }

    var normalizadas = M.normalizarFilas(formato, filas);
    state.datos[slot] = normalizadas;
    state.formatos[slot] = formato;

    var n = normalizadas.length;
    $('#num-' + slot).textContent = n + ' filas';
    $('#num-' + slot).className = 'num ok';
    $('#estado-' + slot).innerHTML = '<span class="ok">✓</span> ' + n + ' registros · ' + esc(detalle) +
      (formato === 'base_crm' ? ' · <b>Base CRM</b>' : '');
    $('#drop-' + slot).style.display = 'none';

    if (slot === 'ghl_oportunidades') {
      normalizadas.forEach(function (f) {
        var u = M.norm(f.asignado);
        if (u && state.usuarios.indexOf(u) === -1) state.usuarios.push(u);
      });
      llenarUsuarios();
    }

    if (slot === 'cobreal') {
      $('#btnIrCruce').disabled = false;
      reconstruir();
      aviso('ok', 'Listo: ' + n + ' cuentas cargadas' +
        (formato === 'base_crm' ? ' (formato Base CRM: sin teléfono, CURP ni dirección; los contactos se crean con correo y cuenta)' : '') +
        (state.datos.ghl_contactos ? ' y ' + state.datos.ghl_contactos.length + ' contactos de GHL para comparar.' : '. Carga los archivos de GHL para ver qué ya existe.'));
    } else {
      if (state.datos.cobreal) reconstruir();
      aviso('ok', 'Archivo de ' + etiquetaTipo(slot) + ' cargado: ' + n + ' registros.');
    }
  }

  function etiquetaTipo(t) {
    return { cobreal: 'Cobreal', ghl_contactos: 'contactos de GHL', ghl_oportunidades: 'oportunidades de GHL' }[t] || t;
  }
  function aviso(clase, texto) {
    var el = $('#avisoDeteccion');
    el.className = 'aviso ' + clase;
    el.innerHTML = '<span>' + (clase === 'ok' ? '✓' : clase === 'bad' ? '✕' : clase === 'warn' ? '!' : 'ⓘ') + '</span><div>' + texto + '</div>';
  }

  function conectarDrop(tipo) {
    var drop = $('#drop-' + tipo);
    var input = $('#file-' + tipo);

    drop.addEventListener('click', function () { input.click(); });
    input.addEventListener('change', function () {
      if (input.files && input.files[0]) procesarArchivo(tipo, input.files[0]);
      input.value = '';
    });

    ['dragenter', 'dragover'].forEach(function (ev) {
      drop.addEventListener(ev, function (e) { e.preventDefault(); drop.classList.add('sobre'); });
    });
    ['dragleave', 'drop'].forEach(function (ev) {
      drop.addEventListener(ev, function (e) { e.preventDefault(); drop.classList.remove('sobre'); });
    });
    drop.addEventListener('drop', function (e) {
      var f = e.dataTransfer.files && e.dataTransfer.files[0];
      if (f) procesarArchivo(tipo, f);
    });
  }

  async function procesarArchivo(tipo, file) {
    $('#estado-' + tipo).textContent = 'Leyendo ' + file.name + '…';
    try {
      var r = await leerArchivo(file);
      if (!r.filas.length) throw new Error('El archivo no tiene filas de datos.');
      asignarDatos(tipo, r.filas, r.detalle + ' · ' + file.name);
    } catch (err) {
      console.error(err);
      aviso('bad', 'No pude leer el archivo: ' + esc(err.message));
      $('#estado-' + tipo).textContent = 'Error al leer el archivo.';
    }
  }

  /* ---------------------------------------------------------------- pegar datos */
  function abrirPegar(tipo) {
    state.pegarTipo = tipo;
    $('#pegarTitulo').textContent = 'Pegar datos de ' + etiquetaTipo(tipo);
    $('#textoPegar').value = '';
    $('#modalPegar').classList.add('abierto');
    setTimeout(function () { $('#textoPegar').focus(); }, 60);
  }

  function cerrarPegar() { $('#modalPegar').classList.remove('abierto'); }

  function confirmarPegar() {
    var texto = $('#textoPegar').value;
    if (!texto.trim()) { toast('No hay nada pegado.'); return; }
    var sep = detectarSeparador(texto);
    var tabla = sep === '\t' ? M.parsearTSV(texto) : M.parsearCSV(texto);
    var filas = M.objetosDesdeTabla(tabla);
    if (!filas.length) { toast('No pude interpretar los datos. Revisa que la primera fila sean los encabezados.'); return; }
    cerrarPegar();
    asignarDatos(state.pegarTipo, filas, 'pegado desde Excel · ' + filas.length + ' filas');
  }

  /* ---------------------------------------------------------------- cruce */
  function indiceGHL() {
    var contactosPorCuenta = new Map();
    var oppsPorCuenta = new Map();
    var oppsPorContacto = new Map();
    var duplicados = new Set();

    (state.datos.ghl_contactos || []).forEach(function (c) {
      var cuenta = M.norm(c.CuentaCR);
      if (!cuenta) return;
      if (contactosPorCuenta.has(cuenta)) duplicados.add(cuenta);
      else contactosPorCuenta.set(cuenta, c);
    });

    (state.datos.ghl_oportunidades || []).forEach(function (o) {
      var idc = M.norm(o['ID de contacto']);
      if (idc && !oppsPorContacto.has(idc)) oppsPorContacto.set(idc, o);
    });

    contactosPorCuenta.forEach(function (c, cuenta) {
      var o = oppsPorContacto.get(M.norm(c['Contact Id']));
      if (o) oppsPorCuenta.set(cuenta, o);
    });

    return { contactosPorCuenta: contactosPorCuenta, oppsPorCuenta: oppsPorCuenta, duplicados: duplicados };
  }

  function construirFilas() {
    var cob = state.datos.cobreal || [];
    var idx = indiceGHL();
    var vistos = new Map();
    state.filas = [];

    cob.forEach(function (c, i) {
      var cuenta = M.norm(c.account_number);
      var repeticiones = vistos.get(cuenta) || 0;
      vistos.set(cuenta, repeticiones + 1);

      var contacto = idx.contactosPorCuenta.get(cuenta) || null;
      var opp = idx.oppsPorCuenta.get(cuenta) || null;

      var estado = 'nuevo';
      if (contacto) {
        var faltantes = ['CURP', 'Dirección Completa', 'Numero de Contrato'].filter(function (k) {
          return !M.norm(contacto[k]);
        });
        estado = faltantes.length ? 'completar' : 'actualizar';
      }

      var f = {
        id: i,
        c: c,
        cuenta: cuenta,
        nombre: M.norm(c.name),
        telefono: M.tel(c.phone),
        email: M.norm(c.email),
        contacto: contacto,
        opp: opp,
        estado: estado,
        repeticiones: repeticiones,
        alertas: [],
        incluir: true,
        dueño: contacto ? M.norm(contacto['Assigned To']) || M.resolverUsuario(c.EJECUTIVO, state.usuarios)
          : M.resolverUsuario(c.EJECUTIVO, state.usuarios),
        etapa: opp ? M.norm(opp.fase) || M.ETAPA : M.ETAPA,
        tags: M.tagLote(c.EJECUTIVO),
        pagos: opp ? M.num(opp['Pagos Acordados CR']) || 1 : 1
      };

      var ov = state.overrides[cuenta + '|' + M.norm(c.contract_number)];
      if (ov) {
        if (ov.dueño != null) f.dueño = ov.dueño;
        if (ov.etapa != null) f.etapa = ov.etapa;
        if (ov.tags != null) f.tags = ov.tags;
        if (ov.pagos != null) f.pagos = ov.pagos;
        if (ov.incluir != null) f.incluir = ov.incluir;
      }

      f.alertas = evaluar(f, idx);
      state.filas.push(f);
    });

    llenarEjecutivos();
    renderTarjeta();
  }

  function evaluar(f, idx) {
    var a = [];
    var c = f.c;
    var esBase = c._origen === 'base_crm';

    if (!f.cuenta) a.push({ n: 'error', t: 'Sin número de cuenta: no se puede cruzar ni actualizar.' });
    if (!f.telefono && !esBase) a.push({ n: 'error', t: 'Teléfono inválido o vacío (deben ser 10 dígitos).' });
    if (!f.email) a.push({ n: 'error', t: 'Sin correo: la oportunidad no se podrá ligar al contacto.' });
    else if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(f.email)) a.push({ n: 'error', t: 'El correo no tiene formato válido.' });
    if (f.repeticiones > 0) a.push({ n: 'error', t: 'La cuenta aparece más de una vez en el archivo de Cobreal.' });
    if (idx.duplicados.has(f.cuenta)) a.push({ n: 'aviso', t: 'La cuenta está repetida en el archivo de contactos de GHL.' });
    if (!f.dueño) a.push({ n: 'aviso', t: 'Sin ejecutivo asignado: la oportunidad quedará sin dueño.' });
    else if (state.usuarios.indexOf(f.dueño) === -1) a.push({ n: 'aviso', t: 'El ejecutivo "' + f.dueño + '" no está en la lista de usuarios de GHL.' });
    if (f.contacto && M.norm(f.contacto.Email) && M.norm(f.contacto.Email).toLowerCase() !== f.email.toLowerCase()) {
      a.push({ n: 'aviso', t: 'GHL tiene otro correo (' + M.norm(f.contacto.Email) + ').' });
    }
    if (!esBase && !M.norm(c.CURP) && !M.norm(c.id_code)) a.push({ n: 'aviso', t: 'Sin CURP.' });

    return a;
  }

  function errores(f) { return f.alertas.filter(function (x) { return x.n === 'error'; }); }

  /* ---------------------------------------------------------------- filtros */
  function filasVisibles() {
    var q = state.busqueda.trim().toLowerCase();
    return state.filas.filter(function (f) {
      if (state.filtro === 'nuevo' && f.estado !== 'nuevo') return false;
      if (state.filtro === 'actualizar' && f.estado === 'nuevo') return false;
      if (state.filtro === 'alerta' && !f.alertas.length) return false;
      if (state.ejecutivo && M.norm(f.c.EJECUTIVO) !== state.ejecutivo) return false;
      if (q) {
        var blob = (f.nombre + ' ' + f.cuenta + ' ' + f.telefono + ' ' + f.email + ' ' + M.norm(f.c.contract_number)).toLowerCase();
        if (blob.indexOf(q) === -1) return false;
      }
      return true;
    });
  }

  /* ---------------------------------------------------------------- render tabla */
  var opcionesUsuarioHTML = '';

  function llenarUsuarios() {
    var lista = state.usuarios.slice().sort(function (a, b) { return a.localeCompare(b, 'es'); });
    opcionesUsuarioHTML = lista.map(function (u) {
      return '<option value="' + esc(u) + '">' + esc(u) + '</option>';
    }).join('');

    var sel = $('#selUsuario');
    sel.innerHTML = '<option value="">Asignar a…</option>' + lista.map(function (u) {
      return '<option value="' + esc(u) + '">' + esc(u) + '</option>';
    }).join('');
  }

  function opcionesUsuario(seleccionado) {
    var lista = state.usuarios.slice().sort(function (a, b) { return a.localeCompare(b, 'es'); });
    var existe = seleccionado && lista.indexOf(seleccionado) !== -1;
    var html = existe ? '' : '<option value="' + esc(seleccionado || '') + '" selected>' +
      esc(seleccionado || '— sin dueño —') + '</option>';
    return html + lista.map(function (u) {
      return '<option value="' + esc(u) + '"' + (u === seleccionado ? ' selected' : '') + '>' + esc(u) + '</option>';
    }).join('');
  }

  function llenarEjecutivos() {
    var set = new Set();
    state.filas.forEach(function (f) { if (M.norm(f.c.EJECUTIVO)) set.add(M.norm(f.c.EJECUTIVO)); });
    var sel = $('#filtroEjecutivo');
    var actual = state.ejecutivo;
    sel.innerHTML = '<option value="">Todos los ejecutivos</option>' +
      Array.from(set).sort().map(function (e) {
        return '<option value="' + esc(e) + '">' + esc(e) + '</option>';
      }).join('');
    sel.value = actual;
  }

  function renderTarjeta() {
    var t = state.filas.length;
    var nuevo = 0, act = 0, alerta = 0;
    state.filas.forEach(function (f) {
      if (f.estado === 'nuevo') nuevo++; else act++;
      if (f.alertas.length) alerta++;
    });
    $('#cnt-todos').textContent = t;
    $('#cnt-nuevo').textContent = nuevo;
    $('#cnt-actualizar').textContent = act;
    $('#cnt-alerta').textContent = alerta;

    var banner = $('#avisoCruce');
    var sinGHL = !state.datos.ghl_contactos;
    var sinOpps = !state.datos.ghl_oportunidades;
    if (sinGHL) {
      banner.style.display = '';
      banner.className = 'aviso warn';
      banner.innerHTML = '<span>!</span><div>No cargaste el archivo de <b>contactos de GHL</b>. Sin él, todas las cuentas se ven como nuevas y no se puede comparar qué cambió. ' +
        'Puedes continuar, pero conviene cargarlo.</div>';
    } else if (sinOpps) {
      banner.style.display = '';
      banner.className = 'aviso info';
      banner.innerHTML = '<span>ⓘ</span><div>No cargaste el archivo de <b>oportunidades de GHL</b>: se exportarán todas como nuevas. ' +
        'Si ya existen, cárgalo para actualizarlas en vez de duplicarlas.</div>';
    } else {
      banner.style.display = 'none';
    }

    renderTabla();
  }

  function estadoBadge(f) {
    if (f.estado === 'nuevo') return '<span class="badge nuevo">Nuevo</span>';
    if (f.estado === 'completar') return '<span class="badge completar">Completar</span>';
    return '<span class="badge actualizar">Ya existe</span>';
  }

  function filasMostradas() {
    var v = filasVisibles();
    return (!state.verTodas && v.length > 400) ? v.slice(0, 400) : v;
  }

  function renderTabla() {
    var visibles = filasVisibles();
    var LIMITE = 400;
    var recortado = !state.verTodas && visibles.length > LIMITE;
    var mostradas = recortado ? visibles.slice(0, LIMITE) : visibles;
    var html = [];

    mostradas.forEach(function (f) {
      var cls = [];
      if (state.seleccion.has(f.id)) cls.push('sel');
      if (state.abierta === f.id) cls.push('abierta');
      if (!f.incluir) cls.push('excluida');

      var marca = '';
      if (errores(f).length) marca = '<span class="punto r" title="Error"></span>';
      else if (f.alertas.length) marca = '<span class="punto a" title="Advertencia"></span>';

      var opts = opcionesUsuario(f.dueño);
      var dpd = M.num(f.c.dpd);

      html.push(
        '<tr data-id="' + f.id + '" class="' + cls.join(' ') + '">' +
        '<td class="centro"><input type="checkbox" data-check="' + f.id + '"' + (state.seleccion.has(f.id) ? ' checked' : '') + '></td>' +
        '<td>' + estadoBadge(f) + '</td>' +
        '<td class="mono">' + esc(f.cuenta) + '</td>' +
        '<td class="nombre" title="' + esc(f.nombre) + '">' + esc(f.nombre) +
        '<span class="sub">' + esc(M.norm(f.c.contract_number)) + '</span></td>' +
        '<td class="mono">' + esc(f.telefono || '—') + '</td>' +
        '<td title="' + esc(f.email) + '">' + esc(f.email || '—') + '</td>' +
        '<td><select class="mini-select" data-usuario="' + f.id + '">' + opts + '</select></td>' +
        '<td class="num mono">' + fmtNum(f.c.total_balance) + '</td>' +
        '<td class="num mono">' + (dpd === '' ? '—' : esc(dpd)) + '</td>' +
        '<td class="centro">' + marca + '</td>' +
        '</tr>');
    });

    if (recortado) {
      html.push('<tr><td colspan="10" style="padding:14px;text-align:center;color:#64748b;font-size:12.5px">' +
        'Mostrando <b>' + LIMITE + '</b> de <b>' + visibles.length + '</b> filas para que la tabla siga rápida. ' +
        '<button class="btn sm" data-vertodas="1" style="margin-left:8px">Ver todas</button></td></tr>');
    }

    $('#cuerpo').innerHTML = html.join('') ||
      '<tr><td colspan="10" style="padding:40px;text-align:center;color:#94a3b8">No hay filas con este filtro.</td></tr>';

    actualizarBarra();
  }

  function actualizarBarra() {
    var incl = state.filas.filter(function (f) { return f.incluir; });
    var conError = incl.filter(function (f) { return errores(f).length; }).length;
    $('#contSeleccion').textContent = state.seleccion.size;
    $('#contIncluidos').textContent = incl.length;
    var el = $('#contAlertas');
    if (conError) {
      el.innerHTML = '<b style="color:#b91c1c">' + conError + '</b> con error que bloquea la carga';
    } else {
      var avisos = incl.filter(function (f) { return f.alertas.length; }).length;
      el.textContent = avisos ? avisos + ' con advertencia' : 'Sin alertas';
    }
    $('#btnExportar').disabled = incl.length === 0;
  }

  /* ---------------------------------------------------------------- drawer */
  function mismoValor(a, b) {
    var na = M.norm(a).replace(/,/g, '');
    var nb = M.norm(b).replace(/,/g, '');
    if (na === '' && nb === '') return true;
    if (na !== '' && nb !== '' && !isNaN(Number(na)) && !isNaN(Number(nb))) return Number(na) === Number(nb);
    return na === nb;
  }

  function campo(k, v, antes) {
    var valor = (v === '' || v === null || v === undefined)
      ? '<span class="vacio">—</span>' : esc(v);
    var prev = antes && M.norm(antes) && !mismoValor(antes, v)
      ? '<span class="antes">ahora en GHL: <i>' + esc(antes) + '</i></span>' : '';
    return '<div class="campo"><div class="k">' + esc(k) + '</div><div class="v">' + valor + prev + '</div></div>';
  }

  function campoEditable(k, id, valor, tipo, extra) {
    var control;
    if (tipo === 'usuarios') {
      var opts = '<option value="">— sin dueño —</option>';
      state.usuarios.slice().sort(function (a, b) { return a.localeCompare(b, 'es'); }).forEach(function (u) {
        opts += '<option value="' + esc(u) + '"' + (u === valor ? ' selected' : '') + '>' + esc(u) + '</option>';
      });
      if (valor && state.usuarios.indexOf(valor) === -1) {
        opts = '<option value="' + esc(valor) + '" selected>' + esc(valor) + '</option>' + opts;
      }
      control = '<select data-editar="' + id + '" data-campo="dueño">' + opts + '</select>';
    } else if (tipo === 'etapas') {
      control = '<select data-editar="' + id + '" data-campo="etapa">' + ETAPAS.map(function (e) {
        return '<option value="' + esc(e) + '"' + (e === valor ? ' selected' : '') + '>' + esc(e) + '</option>';
      }).join('') + '</select>';
    } else if (tipo === 'numero') {
      control = '<input type="number" min="0" step="1" data-editar="' + id + '" data-campo="' + extra + '" value="' + esc(valor) + '">';
    } else {
      control = '<input type="text" data-editar="' + id + '" data-campo="' + extra + '" value="' + esc(valor) + '">';
    }
    return '<div class="campo"><div class="k">' + esc(k) + '</div><div class="v">' + control + '</div></div>';
  }

  function renderDrawer(id) {
    var f = state.filas.filter(function (x) { return x.id === id; })[0];
    if (!f) return;
    var c = f.c;
    var opp = f.opp;
    var con = f.contacto;

    $('#drawerTitulo').textContent = f.nombre || '(sin nombre)';
    $('#drawerSub').innerHTML = 'Cuenta ' + esc(f.cuenta) + ' · contrato ' + esc(M.norm(c.contract_number)) +
      ' · ' + (con ? 'ya existe en GHL' : 'no existe en GHL');

    var h = [];

    if (f.alertas.length) {
      h.push('<div class="aviso ' + (errores(f).length ? 'bad' : 'warn') + '" style="margin-top:14px">' +
        '<span>' + (errores(f).length ? '✕' : '!') + '</span><div><ul style="margin:0;padding-left:16px">' +
        f.alertas.map(function (a) { return '<li>' + esc(a.t) + '</li>'; }).join('') +
        '</ul></div></div>');
    }

    h.push('<div class="grupo"><h4>Contacto</h4>');
    h.push(campo('Cuenta (CuentaCR)', f.cuenta, con && con.CuentaCR));
    h.push(campo('Nombre', M.txt(c.name), con && con['First Name']));
    h.push(campo('Teléfono', f.telefono, con && con.Phone));
    h.push(campo('Correo', f.email, con && con.Email));
    h.push(campo('CURP', M.txt(c.id_code), con && con.CURP));
    h.push(campo('Contrato', M.txt(c.contract_number), con && con['Numero de Contrato']));
    h.push(campo('Dirección', M.txt(c['Direccion completa']), con && con['Dirección Completa']));
    h.push(campo('Lugar de trabajo', M.txt(c.employer), con && con['Lugar de Trabajo']));
    h.push(campo('Referencia', M.txt(c.personal_reference_name), con && con['Nombre de Referencia']));
    h.push(campo('Teléfono de referencia', M.tel(c.personal_reference_phone), con && con['Teléfono de Referencia']));
    h.push(campo('Parentesco', M.parentesco(M.txt(c.personal_reference_relationship)), con && con['Parentesco de Referencia']));
    h.push(campo('Dispositivo', M.norm(c['MENSAJE 1']), con && con['Nombre del Teléfono asignado']));
    h.push(campo('Número del dispositivo', M.DISPOSITIVO_TEL[M.norm(c['MENSAJE 1'])] || '', con && con['Numero de Teléfono asignado de Cobreal']));
    h.push(campo('Teléfono alterno', M.tel(c.alternative_phone), con && con['Teléfono Alterno']));
    h.push(campoEditable('Etiqueta de lote', id, f.tags, 'texto', 'tags'));
    h.push(campoEditable('Dueño en GHL', id, f.dueño, 'usuarios'));
    h.push('</div>');

    h.push('<div class="grupo"><h4>Oportunidad</h4>');
    h.push(campo('Referencia (ContratoCR)', M.norm(c.reference_number), opp && opp.ContratoCR));
    h.push(campo('Valor / saldo', fmtNum(c.total_balance), opp && opp['Valor del cliente potencial']));
    h.push(campo('Capital inicial', fmtNum(c.tb_principal), opp && opp['Capital Inicial CR (monto original prestado)']));
    h.push(campo('DPD', M.num(c.dpd), opp && opp['DPD CR']));
    h.push(campo('Descuento estrategia', fmtNum(c.ESTRATEGIA), opp && opp['Descuento Estrategia CR']));
    h.push(campo('Ahorro', fmtNum(Number(c.total_balance || 0) - Number(c.ESTRATEGIA || 0)), opp && opp['Ahorro por Estrategia CR']));
    h.push(campo('Código OXXO', M.codigoOXXO(M.norm(c.reference_number)), opp && opp['Codigo de barras de oxxo']));
    h.push(campo('Estatus WhatsApp', M.norm(c.WHT), opp && opp['Estatus WhatsApp CR']));
    h.push(campo('Estatus cobranza', M.norm(c.ESTATUS), opp && opp['Estatus Cobranza CR']));
    h.push(campo('Sub estatus', M.norm(c['SUB ESTATUS']), opp && opp['Sub Estatus CR']));
    h.push(campo('Importe por pago', fmtNum(c.minimum_monthly_payment), opp && opp['Importe por Pago CR']));
    h.push(campo('Última fecha de pago', M.fechaISO(c.last_payment_date), opp && opp['ultima Fecha de Pago CR']));
    h.push(campoEditable('Pagos acordados', id, f.pagos, 'numero', 'pagos'));
    h.push(campoEditable('Etapa', id, f.etapa, 'etapas'));
    h.push('</div>');

    h.push('<div class="campo" style="border:0;margin-top:12px"><div class="k">Incluir</div><div class="v">' +
      '<label style="display:flex;gap:8px;align-items:center;cursor:pointer">' +
      '<input type="checkbox" data-incluir="' + id + '"' + (f.incluir ? ' checked' : '') + '> ' +
      'se exportará a GHL</label></div></div>');

    $('#drawerBody').innerHTML = h.join('');
    $('#drawer').classList.add('abierto');
  }

  function cerrarDrawer() {
    $('#drawer').classList.remove('abierto');
    state.abierta = null;
    renderTabla();
  }

  /* ---------------------------------------------------------------- edición */
  function aplicarCambio(id, campoNombre, valor) {
    var f = state.filas.filter(function (x) { return x.id === id; })[0];
    if (!f) return;
    f[campoNombre] = valor;
    var clave = f.cuenta + '|' + M.norm(f.c.contract_number);
    state.overrides[clave] = state.overrides[clave] || {};
    state.overrides[clave][campoNombre] = valor;
    guardarOverrides();
    actualizarFila(id);
    actualizarBarra();
  }

  function actualizarFila(id) {
    var f = state.filas.filter(function (x) { return x.id === id; })[0];
    if (!f) return;
    var tr = $('#cuerpo tr[data-id="' + id + '"]');
    if (tr) {
      var sel = tr.querySelector('select[data-usuario]');
      if (sel) sel.value = f.dueño;
      tr.classList.toggle('excluida', !f.incluir);
      var marca = tr.querySelector('td.centro:last-child');
      if (marca) {
        marca.innerHTML = errores(f).length ? '<span class="punto r"></span>'
          : (f.alertas.length ? '<span class="punto a"></span>' : '');
      }
    }
  }

  /* ---------------------------------------------------------------- exportación */
  function filasIncluidas() {
    return state.filas.filter(function (f) { return f.incluir; });
  }

  function contactoCSV(f) {
    return M.construirContacto(f.c, f.contacto ? M.norm(f.contacto['Contact Id']) : '', {
      dueño: f.dueño, tags: f.tags
    });
  }

  function oppCSV(f) {
    var o = M.construirOportunidad(f.c, f.contacto ? M.norm(f.contacto['Contact Id']) : '', {
      dueño: f.dueño, tags: f.tags, etapa: f.etapa, pagos: f.pagos, ejecutivo: M.norm(f.c.EJECUTIVO)
    });
    if (f.opp && M.norm(f.opp['ID de oportunidad'])) o['ID de oportunidad'] = M.norm(f.opp['ID de oportunidad']);
    return o;
  }

  function descargar(nombre, texto) {
    var blob = new Blob([texto], { type: 'text/csv;charset=utf-8' });
    var url = URL.createObjectURL(blob);
    var a = document.createElement('a');
    a.href = url;
    a.download = nombre;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    setTimeout(function () { URL.revokeObjectURL(url); }, 1500);
  }

  function sello() {
    var d = new Date();
    var p = function (n) { return String(n).padStart(2, '0'); };
    return d.getFullYear() + p(d.getMonth() + 1) + p(d.getDate());
  }

  function soloConIDValido(filas) {
    return filas.filter(function (f) { return !errores(f).length; });
  }

  function exportar(tipo) {
    var incl = filasIncluidas();
    var nuevos = incl.filter(function (f) { return !f.contacto; });
    var act = incl.filter(function (f) { return !!f.contacto; });

    if (tipo === 'con_nuevos') {
      if (!nuevos.length) { toast('No hay contactos nuevos que exportar.'); return; }
      var ok = soloConIDValido(nuevos);
      if (ok.length < nuevos.length) toast((nuevos.length - ok.length) + ' filas con error se omitieron.');
      descargar('GHL_contactos_nuevos_' + sello() + '.csv', M.aCSV(ok.map(contactoCSV), M.H_CONTACTO));
    } else if (tipo === 'con_act') {
      if (!act.length) { toast('No hay contactos existentes que actualizar.'); return; }
      descargar('GHL_contactos_actualizar_' + sello() + '.csv', M.aCSV(act.map(contactoCSV), M.H_CONTACTO));
    } else if (tipo === 'opp_nuevas') {
      if (!nuevos.length) { toast('No hay oportunidades nuevas.'); return; }
      var ok2 = soloConIDValido(nuevos);
      descargar('GHL_oportunidades_nuevas_' + sello() + '.csv',
        M.aCSV(ok2.map(oppCSV), M.H_OPORTUNIDAD));
    } else if (tipo === 'opp_act') {
      if (!act.length) { toast('No hay oportunidades que actualizar.'); return; }
      descargar('GHL_oportunidades_actualizar_' + sello() + '.csv',
        M.aCSV(act.map(oppCSV), ['ID de oportunidad'].concat(M.H_OPORTUNIDAD)));
    }
  }

  function renderExport() {
    var incl = filasIncluidas();
    var nuevos = incl.filter(function (f) { return !f.contacto; });
    var act = incl.filter(function (f) { return !!f.contacto; });
    var alerta = incl.filter(function (f) { return f.alertas.length; });

    $('#kpiConNuevos').textContent = nuevos.length;
    $('#kpiConAct').textContent = act.length;
    $('#kpiOppNuevas').textContent = nuevos.length;
    $('#kpiOppAct').textContent = act.length;
    $('#kpiAlertas').textContent = alerta.length;

    var sinDueno = incl.filter(function (f) { return !f.dueño || state.usuarios.indexOf(f.dueño) === -1; });
    var notaDueno = sinDueno.length
      ? '<div style="color:#b45309;margin-bottom:8px">⚠ ' + sinDueno.length +
        ' filas con un ejecutivo que no existe en GHL. Asígnalas antes de exportar o entrarán sin dueño.</div>'
      : '';

    $('#notaCon').innerHTML = notaDueno + nuevos.length + ' se crean · ' + act.length + ' se actualizan con su Contact Id.';
    $('#notaOpp').innerHTML = notaDueno + nuevos.length + ' nuevas · ' + act.length + ' actualizan con su ID de oportunidad.';

    var conError = incl.filter(function (f) { return errores(f).length; });
    var panel = $('#panelAlertas');
    if (!alerta.length) {
      panel.style.display = 'none';
      return;
    }
    panel.style.display = '';
    $('#panelAlertasTitulo').textContent = alerta.length + ' filas con alerta' +
      (conError.length ? ' · ' + conError.length + ' con error que impide la carga' : '');

    $('#listaAlertas').innerHTML = alerta.slice(0, 300).map(function (f) {
      var txt = f.alertas.map(function (a) { return a.t; }).join(' · ');
      return '<li data-ir="' + f.id + '"><span class="cuenta">' + esc(f.cuenta) + '</span>' +
        '<span><b>' + esc(f.nombre) + '</b> — ' + esc(txt) + '</span></li>';
    }).join('');
  }

  /* ---------------------------------------------------------------- navegación */
  function irAPaso(n) {
    $$('.paso').forEach(function (p) { p.classList.remove('activo'); });
    $('#paso' + n).classList.add('activo');
    $$('.step').forEach(function (s) {
      var k = Number(s.dataset.step);
      s.classList.toggle('activo', k === n);
      s.classList.toggle('listo', k < n);
    });
    window.scrollTo({ top: 0, behavior: 'smooth' });

    if (n === 2) { reconstruir(); }
    if (n === 3) { renderExport(); }
  }

  function reconstruir() {
    if (!state.datos.cobreal) return;
    construirFilas();
  }

  /* ---------------------------------------------------------------- eventos */
  function conectar() {
    ['cobreal', 'ghl_contactos', 'ghl_oportunidades'].forEach(conectarDrop);

    $$('[data-pegar]').forEach(function (b) {
      b.addEventListener('click', function () { abrirPegar(b.dataset.pegar); });
    });

    $('#btnPegarOk').addEventListener('click', confirmarPegar);
    $('#btnPegarCancelar').addEventListener('click', cerrarPegar);
    $('#modalPegar').addEventListener('click', function (e) {
      if (e.target === $('#modalPegar')) cerrarPegar();
    });

    $('#btnIrCruce').addEventListener('click', function () { irAPaso(2); });
    $('#btnVolver1').addEventListener('click', function () { irAPaso(1); });
    $('#btnVolver2').addEventListener('click', function () { irAPaso(2); });
    $('#btnExportar').addEventListener('click', function () { irAPaso(3); });

    $$('.step').forEach(function (s) {
      s.addEventListener('click', function () {
        var n = Number(s.dataset.step);
        if (n > 1 && !state.datos.cobreal) { toast('Primero carga el archivo de Cobreal.'); return; }
        irAPaso(n);
      });
    });

    $('#btnLimpiar').addEventListener('click', function () {
      try { localStorage.removeItem(LS); } catch (e) { }
      location.reload();
    });

    var busquedaTimer = null;
    $('#buscar').addEventListener('input', function (e) {
      state.busqueda = e.target.value;
      state.verTodas = false;
      clearTimeout(busquedaTimer);
      busquedaTimer = setTimeout(renderTabla, 180);
    });

    $('#chips').addEventListener('click', function (e) {
      var b = e.target.closest('.chip');
      if (!b) return;
      state.filtro = b.dataset.filtro;
      state.verTodas = false;
      $$('.chip').forEach(function (c) { c.classList.toggle('on', c === b); });
      renderTabla();
    });

    $('#filtroEjecutivo').addEventListener('change', function (e) {
      state.ejecutivo = e.target.value;
      state.verTodas = false;
      renderTabla();
    });

    $('#checkTodos').addEventListener('change', function (e) {
      var visibles = filasMostradas();
      if (e.target.checked) visibles.forEach(function (f) { state.seleccion.add(f.id); });
      else visibles.forEach(function (f) { state.seleccion.delete(f.id); });
      renderTabla();
    });

    $('#btnAsignar').addEventListener('click', function () {
      var u = $('#selUsuario').value;
      if (!u) { toast('Elige primero un ejecutivo en la lista.'); return; }
      var objetivo = state.seleccion.size
        ? state.filas.filter(function (f) { return state.seleccion.has(f.id); })
        : filasVisibles();
      if (!objetivo.length) { toast('No hay filas para asignar.'); return; }
      objetivo.forEach(function (f) { aplicarCambio(f.id, 'dueño', u); });
      toast(objetivo.length + ' filas asignadas a ' + u + '.');
      renderTabla();
      if (state.abierta !== null) renderDrawer(state.abierta);
    });

    $('#cuerpo').addEventListener('click', function (e) {
      if (e.target.closest('[data-vertodas]')) {
        state.verTodas = true;
        renderTabla();
        return;
      }
      var chk = e.target.closest('input[data-check]');
      if (chk) {
        var idc = Number(chk.dataset.check);
        if (chk.checked) state.seleccion.add(idc); else state.seleccion.delete(idc);
        actualizarBarra();
        $('#cuerpo tr[data-id="' + idc + '"]').classList.toggle('sel', chk.checked);
        e.stopPropagation();
        return;
      }
      if (e.target.closest('select')) { e.stopPropagation(); return; }
      var tr = e.target.closest('tr[data-id]');
      if (!tr) return;
      var id = Number(tr.dataset.id);
      state.abierta = id;
      renderDrawer(id);
      $$('#cuerpo tr').forEach(function (x) { x.classList.remove('abierta'); });
      tr.classList.add('abierta');
    });

    $('#cuerpo').addEventListener('change', function (e) {
      var sel = e.target.closest('select[data-usuario]');
      if (!sel) return;
      aplicarCambio(Number(sel.dataset.usuario), 'dueño', sel.value);
      if (state.abierta === Number(sel.dataset.usuario)) renderDrawer(state.abierta);
    });

    $('#drawerBody').addEventListener('change', function (e) {
      var t = e.target.closest('[data-editar]');
      if (t) {
        var id = Number(t.dataset.editar);
        var campoNombre = t.dataset.campo;
        var valor = t.value;
        if (campoNombre === 'pagos') valor = M.num(valor);
        aplicarCambio(id, campoNombre, valor);
        return;
      }
      var inc = e.target.closest('[data-incluir]');
      if (inc) {
        var idx = Number(inc.dataset.incluir);
        aplicarCambio(idx, 'incluir', inc.checked);
        renderTabla();
      }
    });

    $('#btnCerrarDrawer').addEventListener('click', cerrarDrawer);

    document.addEventListener('keydown', function (e) {
      if (e.key === 'Escape') {
        if ($('#modalPegar').classList.contains('abierto')) cerrarPegar();
        else cerrarDrawer();
      }
    });

    $('#btnDescConNuevos').addEventListener('click', function () { exportar('con_nuevos'); });
    $('#btnDescConAct').addEventListener('click', function () { exportar('con_act'); });
    $('#btnDescOppNuevas').addEventListener('click', function () { exportar('opp_nuevas'); });
    $('#btnDescOppAct').addEventListener('click', function () { exportar('opp_act'); });

    $('#listaAlertas').addEventListener('click', function (e) {
      var li = e.target.closest('li[data-ir]');
      if (!li) return;
      var id = Number(li.dataset.ir);
      irAPaso(2);
      var tr = $('#cuerpo tr[data-id="' + id + '"]');
      if (tr) {
        tr.scrollIntoView({ block: 'center', behavior: 'smooth' });
        state.abierta = id;
        renderDrawer(id);
      }
    });
  }

  /* ---------------------------------------------------------------- inicio */
  function iniciar() {
    cargarOverrides();
    llenarUsuarios();
    conectar();
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', iniciar);
  else iniciar();

  // gancho de depuración / pruebas automatizadas
  window.__app = {
    state: state, construirFilas: construirFilas, filasVisibles: filasVisibles,
    evaluar: evaluar, errores: errores, contactoCSV: contactoCSV, oppCSV: oppCSV,
    indiceGHL: indiceGHL, aplicarCambio: aplicarCambio, renderTabla: renderTabla, irAPaso: irAPaso, renderExport: renderExport, renderDrawer: renderDrawer
  };
})();
