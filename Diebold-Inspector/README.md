# Informe Técnico Digital de Mantención · PWA Diebold Security

**Informe Técnico Digital de Mantención: Sistema de Detección de Incendios y Audioevacuación**. Prototipo web funcional e interactivo para la digitalización de los informes técnicos de mantención de **Diebold Security**, basado en el Folio N.° 015523.

Aplicación estática (HTML + CSS + JavaScript, sin dependencias externas) con estética corporativa azul marino/blanco y cinco pantallas navegables.

---

## Cómo ejecutar

El prototipo no requiere instalación ni build. Como usa Service Worker, WebCrypto e IndexedDB, debe servirse por HTTP(S) (no abrir `index.html` con doble clic).

```bash
cd "Proyecto predeterminado"
python3 -m http.server 4173 --bind 127.0.0.1
```

Abrir: **http://localhost:4173/index.html**

También puede usarse cualquier servidor estático (Live Server, `npx serve`, Nginx, etc.).

---

## Modo nube con Firebase (opcional)

La app incluye una capa de integración con Firebase. Mientras `assets/js/firebase-service.js` tenga valores `YOUR_...`, la app funciona en **modo demo local**.

Para activar la nube:

1. Crear un proyecto en Firebase.
2. Activar **Authentication** (Email/Password).
3. Crear **Cloud Firestore**.
4. Activar **Storage**.
5. Reemplazar `firebaseConfig` en `assets/js/firebase-service.js`.
6. Publicar con Firebase Hosting o cualquier hosting estático HTTPS.

Colecciones sugeridas:

- `users/{uid}`
- `reports/{folio}`
- `orders/{folio}`
- `counters/reports`

Reglas de seguridad recomendadas: cada usuario solo puede leer/escribir sus propios informes, salvo roles administrativos.

### Publicar en Firebase Hosting

El proyecto ya incluye `.firebaserc`, `firebase.json` y `firestore.rules`.

```bash
cd "/Users/guillermocarrillo/Documents/Proyecto predeterminado"
npx --yes firebase-tools login
npx --yes firebase-tools deploy --only hosting,firestore:rules
```

La app quedará publicada en una URL HTTPS del tipo:

```text
https://diebold-inspector.web.app
```

Esa URL se abre en Safari del iPhone y se agrega a la pantalla de inicio como PWA.

> Importante: las reglas de `firestore.rules` exigen usuario autenticado. Deben publicarse con `firebase deploy --only firestore:rules`; de lo contrario Firestore queda con las reglas de prueba abiertas.

---

## Credenciales de demostración

| Campo | Valor |
| --- | --- |
| Correo institucional | `tecnico@diebold.cl` |
| Contraseña | `Diebold2026` |
| Código OTP | `482913` |

El botón **“Completar acceso demo →”** rellena y envía las credenciales automáticamente.

---

## Las 5 pantallas

### 1 · HU01 — Login y seguridad
- Formulario con correo institucional y contraseña.
- Validación de formato, mostrar/ocultar contraseña y “recordar equipo”.
- Alerta visual roja y sacudida ante credenciales incorrectas, con contador de intentos.
- Sesión demo con nombre, rol e iniciales en la barra superior.

### 2 · HU02 — Informe Técnico Digital de Mantención (Folio 015523)
Replica la estructura del informe físico:
- **Datos del cliente:** cliente/edificio, fecha, periodicidad, técnico.
- **Datos generales del panel:** descripción/marca y modelo (Notifier NFS-3030), impresora, versión hardware MMB (V4.02), versión software MMB (V6.10), operatividad de luces, baterías de respaldo, lazos, circuitos de audio y teléfonos.
- **Controles sobre otros sistemas:** ascensores, aire acondicionado, presurizador y apertura de puertas cortafuego.
- **Matriz por pisos y áreas comunes** con 12 disciplinas del formulario físico (pulsadores, detectores iónicos, fotoeléctricos, en ductos, de temperatura, monitoreo, detectores convencionales, campanas, sirenas, estroboscópicas, parlantes y pruebas de audio).
- Columnas de piso editables (1 a 24; 6 por defecto). El nombre de cada piso es editable y se puede trabajar con un solo piso. Cada piso se divide en dos sectores independientes: **PISO** y **A. COMÚN** (área común).
- Cada sector usa un **contador de dispositivos (− / +)**. Con el contador en `0`, el botón **−** despliega el menú de estados con **En remodelación** y **Sin facilidades de ingreso**; en **Parlantes** se agrega **Sin facilidades para realizar la prueba**. Al elegir un estado se muestra un chip con botón para limpiarlo; sumar con **+** quita el estado y estado/contador son mutuamente excluyentes.
- La fila **Pruebas de audio**, ubicada debajo de Parlantes, registra por piso y área común si se realizaron pruebas de audio (`Sí`/`No`) o el motivo (`a) Sin facilidades para realizar pruebas al sistema de audio` / `b) Piso en remodelación`).
- Totales por sector, resumen global (dispositivos, áreas comunes, remodelación y sin facilidades) y leyenda de estados.
- **Validación obligatoria:** al guardar, los campos requeridos se marcan en rojo, con alerta resumen y foco en el primer error.
- Autoguardado del borrador en `localStorage` y botón **“Cargar ejemplo”** con datos realistas.

### 3 · HU03 — Firma digital y OTP
- Canvas táctil para la firma del cliente (mouse, lápiz o dedo), con deshacer y limpiar.
- Nombre y cargo del firmante.
- Verificación OTP de 6 dígitos con temporizador de reenvío y código demo.
- Metadatos simulados: GPS (o geolocalización real si se autoriza), IP, timestamp UTC y dispositivo.
- Hash de integridad **SHA-256** calculado con WebCrypto y sello de cumplimiento **Ley N.º 19.799**.
- Al finalizar: validación integral, sello del folio, actualización del dashboard, registro en la cola cifrada y modal de confirmación con hash y UTC.

### 4 · HU04 — Modo sin conexión
- Banner y chip de red, con simulador de pérdida de conexión.
- Indicador de bóveda local cifrada: **IndexedDB** (`diebold_vault`) + **AES-256-GCM** y derivación de clave **PBKDF2-SHA256 (250.000 iteraciones)**.
- Vista previa del ciphertext e IV del último registro.
- Cola de sincronización FIFO con estados `Pendiente`, `Sincronizando`, `Sincronizado` y `Error`, reintentos, eliminación y limpieza de enviados.
- Estadísticas de pendientes, almacenamiento usado y última sincronización.
- Si WebCrypto o IndexedDB no están disponibles, se usa un respaldo funcional (cifrado simulado / `localStorage`).

### 5 · HU05 — Dashboard administrativo
- KPIs de órdenes procesadas, informes firmados, pendiente de facturación y total facturado.
- Gráfico de barras de los últimos 6 meses y dona de distribución de facturación.
- Tabla de órdenes con búsqueda, filtros por estado y facturación, y período (30/90/365 días o histórico).
- Exportación CSV.
- Vista previa del informe en formato **PDF/A-3** con firma PKI simulada, hash, sello legal y firma estampada.
- **“Descargar PDF/A”** abre el diálogo de impresión del navegador: elegir **“Guardar como PDF”** (el CSS de impresión genera una hoja A4 limpia).

---

## Estructura del proyecto

```
.
├── index.html                 # Shell, 5 pantallas, modales e iconos SVG
├── manifest.webmanifest       # Metadatos PWA, iconos y atajos
├── sw.js                      # Service Worker (app shell + red)
├── assets/
│   ├── css/styles.css         # Sistema de diseño, responsive y estilos de impresión
│   ├── js/app.js              # Router, validaciones, firma, OTP, bóveda, dashboard
│   └── icons/
│       ├── brand-logo.svg          # Logo Diebold Security (fondos claros y PDF/A)
│       ├── brand-logo-light.svg    # Logo para fondos azul marino
│       ├── icon.svg
│       └── icon-maskable.svg
└── README.md
```

---

## Notas técnicas

- **Identidad visual:** logo oficial de Diebold Security vectorizado en SVG (cuadrado teal con chapa, wordmark, barra teal y cuadrado azul), presente también en el login. Paleta corporativa de azules institucionales (`#0a1e36` / `#0d2b4e`) con blancos limpios, textos de alto contraste y acentos teal (`#0b6a70` / `#0f8f97`); el rojo se reserva para errores y validaciones.
- **Sin dependencias ni CDN:** funciona completamente offline una vez cacheada por el Service Worker.
- **PWA:** instalable desde el navegador (botón “Instalar” cuando el navegador lo ofrece).
- **Cifrado real:** AES-256-GCM con clave derivada por PBKDF2 cuando el contexto es seguro (`https` o `localhost`).
- **Datos demo:** las órdenes semilla, la cola y el borrador se guardan en el dispositivo. Para reiniciar la demo, borrar los datos del sitio (DevTools → Application → Storage) y recargar.
- **PDF/A:** la descarga es una simulación mediante el diálogo de impresión del navegador; no se genera un PDF/A-3 certificado real. La firma PKI y el sello de tiempo son simulados con fines de prototipo.
- **Soporte técnico:** +56 996309726.
- **Navegadores recomendados:** Chrome, Edge o Safari recientes, en escritorio o móvil (la instalación PWA, el Service Worker y WebCrypto requieren HTTPS, por ejemplo un túnel de Cloudflare, o `localhost`).

---

## Flujo de prueba sugerido

1. Entrar con las credenciales demo (o usar el botón de acceso demo).
2. En Pauta, presionar **Guardar y continuar** sin datos para ver la validación en rojo.
3. Presionar **Cargar ejemplo** y revisar la matriz; agregar/quitar un piso, usar − / + en las celdas de **PISO** y **A. COMÚN**, y presionar **−** con el contador en 0 para desplegar **En remodelación** / **Sin facilidades de ingreso**.
4. Continuar a **Firma**, firmar en el recuadro, ingresar el nombre y validar el OTP `482913`.
5. Presionar **Finalizar y generar informe** y revisar el modal de éxito.
6. En **Sin conexión**, activar el simulador, agregar una operación de prueba y sincronizar al desactivarlo.
7. En **Dashboard**, filtrar órdenes, abrir el Folio 015523 y descargar el PDF/A.

---

## Documentación

La documentación del proyecto (historias de usuario, informe técnico y matriz de trazabilidad) está en el directorio [`docs/`](./docs/):

- [`docs/README.md`](./docs/README.md) — índice.
- [`docs/HISTORIAS_USUARIO.md`](./docs/HISTORIAS_USUARIO.md) — 37 historias y 160 criterios de aceptación.
- [`docs/INFORME_TECNICO.md`](./docs/INFORME_TECNICO.md) — informe técnico y de arquitectura.
- [`docs/MATRIZ_TRAZABILIDAD.md`](./docs/MATRIZ_TRAZABILIDAD.md) — trazabilidad y brechas.

---

© 2026 Diebold Security · Prototipo de demostración.
