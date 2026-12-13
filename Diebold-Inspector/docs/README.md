# Índice de la documentación

Este directorio contiene los artefactos de análisis, diseño y trazabilidad del proyecto **Diebold Inspector**, preparados para la entrega universitaria.

## Documentos disponibles

| Archivo | Descripción | Cuándo usarlo |
|---|---|---|
| [`HISTORIAS_USUARIO.md`](./HISTORIAS_USUARIO.md) | 37 historias de usuario con 160 criterios de aceptación en formato Gherkin (Dado / Cuando / Entonces), épicas, prioridades MoSCoW y requerimientos no funcionales. | Backlog, planificación de sprints, defensa de requisitos. |
| [`INFORME_TECNICO.md`](./INFORME_TECNICO.md) | Informe técnico completo: contexto, objetivos, arquitectura, modelo de datos, flujos, seguridad, despliegue, pruebas, limitaciones y guion de demostración. | Memoria técnica, arquitectura, pruebas. |
| [`MATRIZ_TRAZABILIDAD.md`](./MATRIZ_TRAZABILIDAD.md) | Trazabilidad HU → implementación → prueba, resumen de estados, brechas y declaración de honestidad académica. | Verificación de cobertura y defensa. |
| [`README.md`](./README.md) | Este índice. | Punto de entrada a la documentación. |

## Resumen del proyecto

- **Producto:** PWA para la digitalización del informe técnico de mantención de sistemas de detección de incendios y audioevacuación.
- **Organización de referencia:** Diebold Security.
- **Versión:** 1.6.1.
- **URL publicada:** https://diebold-inspector.web.app
- **Credenciales demo:** `tecnico@diebold.cl` / `Diebold2026` · OTP `482913` · PIN `1234`.

## Cómo leer la documentación

1. Comienza por `HISTORIAS_USUARIO.md` para entender qué hace el sistema.
2. Continúa con `INFORME_TECNICO.md` para la arquitectura y las decisiones.
3. Usa `MATRIZ_TRAZABILIDAD.md` para verificar que cada requisito está implementado y probado.

## Convención de honestidad académica

Los documentos distinguen entre funciones reales, simuladas y parciales. No se atribuyen al prototipo certificaciones ni integraciones que no posee (ver la sección 14 del informe técnico y la sección 7 de la matriz).
