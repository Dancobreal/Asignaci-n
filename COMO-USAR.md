# Cruce Cobreal → GoHighLevel (aplicación)

Herramienta para cruzar el export de Cobreal con lo que ya hay en GHL, revisar fila por fila,
asignar ejecutivos y descargar los CSV listos para importar.

Funciona **sin instalación y sin internet**: son archivos que se abren con doble clic.

---

## Cómo abrirla

1. Abre la carpeta `app`.
2. Doble clic en **`index.html`** (se abre en tu navegador: Chrome o Edge).
3. Arrastra los archivos.

> Si tu navegador abre una ventana de "descargar", haz clic derecho sobre `index.html` →
> *Abrir con* → Chrome / Edge.

Todo el procesamiento ocurre **en tu computadora**. Ningún dato de clientes se sube a ningún servidor.

---

## Los tres pasos

### 1 · Cargar

| Archivo | ¿Obligatorio? | Qué es |
|---|---|---|
| Datos de Cobreal **o Base CRM** | **Sí** | El export de contratos **o** una base de 9 columnas (`CUENTA`, `EJECUTIVO`, `NOMBRE DEL CLIENTE`, `TOTAL_BALANCE`, `PRINCIPAL CAPITAL`, `REFERENCIA`, `DPD`, `MAIL`, `PU`). La reconoce sola. |
| Contactos de GHL | Recomendado | El CSV "Todos los contactos" |
| Oportunidades de GHL | Recomendado | El CSV "Contactos que están en oportunidades" |

- Acepta `.xlsx` directamente: no hay que convertir nada.
- También puedes **pegar desde Excel** (Ctrl+C / Ctrl+V), útil cuando son pocas filas.
- La herramienta reconoce sola qué archivo es cada uno.

**Sobre el formato Base CRM (9 columnas).** Es la base "sucia" de cobranza: cuenta, ejecutivo, nombre,
saldo, capital, referencia, DPD, correo y `PU`. La app la convierte sola:

- `PU` (pago único) se manda como **Descuento Estrategia CR** y el **Ahorro** se calcula como `saldo − PU`.
  En la base de prueba `PU` es siempre el 42 % del capital.
- El **código OXXO** se genera con `55 + REFERENCIA + dígito verificador`.
- El **dueño** se resuelve al **correo del usuario** de GHL (`ALEJANDRO` → `alejandrohighlevel@corporativocobreal.com`),
  porque GHL identifica al *Opportunity Owner* por correo, no por nombre. La tabla de los 26 usuarios está en `map.js`.
- No trae teléfono, CURP ni dirección: el contacto se crea con **nombre, correo y cuenta**, y la app
  no lo marca como error.

El mapeo completo está en `../BaseCRM/Mapeo_Base_CRM.md`.

### 2 · Cruzar y asignar

- Cada fila es una cuenta de Cobreal, con su estado: **Nuevo**, **Ya existe** o **Completar** (existe pero le faltan datos).
- El semáforo de la derecha marca: rojo = error que impide la carga, ámbar = advertencia.
- Clic en una fila → se abre el panel con **todos** los campos, comparando lo que hay hoy en GHL con lo que se va a escribir.
- Ahí puedes cambiar **dueño, etapa, etiqueta de lote y pagos acordados**.
- Para asignar en masa: marca las filas (o usa el buscador y los filtros), elige el ejecutivo en **"Asignar a…"** y pulsa **Aplicar a selección**. Si no marcas nada, se aplica a todo lo que esté filtrado.

Atajos:
- **Esc** cierra el panel.
- El buscador filtra por nombre, cuenta, teléfono, correo o contrato.
- El filtro de ejecutivo sirve, por ejemplo, para ver solo el lote "PCAZ VALE" y asignarlo de una vez.

### 3 · Exportar

Cuatro archivos, en este orden de carga a GHL:

1. **Contactos nuevos** → se crean
2. **Contactos a completar** → se actualizan (llevan su `Contact Id`)
3. **Oportunidades nuevas**
4. **Oportunidades a actualizar** (llevan su `ID de oportunidad`)

Los archivos salen en UTF-8 y con los encabezados exactos que espera GHL.
Las filas con error (teléfono inválido, sin cuenta, sin correo) se excluyen de los archivos de creación
y se listan al final de la pantalla.

---

## Lo que valida la herramienta

| Revisión | Qué hace |
|---|---|
| Cuenta repetida | Detecta la misma cuenta dos veces en el archivo de Cobreal |
| Teléfono | Debe tener 10 dígitos; si no, la fila no se exporta |
| Correo | Formato válido; sin correo no se puede ligar la oportunidad |
| Ejecutivo | Avisa si el dueño asignado no existe como usuario en GHL |
| Ya existe | Compara por `CuentaCR` contra el archivo de contactos de GHL |
| Diferencias | Muestra campo por campo lo que hoy está en GHL y lo que se va a enviar |

---

## Detalles que conviene saber

- **El orden importa:** primero contactos, después oportunidades. La oportunidad se liga por el correo.
- **Los ajustes se guardan** en el navegador (localStorage), así que si cierras la pestaña sin exportar
  y vuelves a abrir, conservas las asignaciones de esa sesión. "Limpiar todo" borra esos ajustes.
- **Nada se escribe en GHL:** la herramienta solo prepara los archivos. La carga la haces tú en el importador.
- Si cambias las reglas de conversión, están todas en `map.js` (un solo lugar).
- Probada con el export real de 883 cuentas: los archivos que genera son idénticos a los del proceso de
  referencia (`Carga_1` … `Carga_4`).
