# Contexto del Proyecto: Omega Libera (Web Pública / Cliente Final)

## Arquitectura del Workspace
Este workspace multi-root conecta tres repositorios independientes:
- **Web Cliente Final (esta carpeta):** `web-barberia/` — Web pública en Angular para clientes finales (reservas, catálogo de servicios, información del negocio).
- **Backend (carpeta hermana):** `../api-barberia/` — API REST en Python (FastAPI).
- **Panel Admin (carpeta hermana):** `../barberia-admin/` — Panel de administración en Angular para el negocio.
- **Documentación y Web Oficial:** `../omega-libera/` — Fuente de verdad funcional y comercial de toda la plataforma.

## Reglas de Integración y Contratos
- Esta aplicación consume los endpoints públicos de `../api-barberia/` (disponibilidad, reservas de clientes, servicios y barberos).
- Antes de crear o modificar servicios HTTP o modelos en `web-barberia/`, inspecciona las rutas y esquemas Pydantic correspondientes en `../api-barberia/app/`.
- No edites archivos dentro de `../api-barberia/` ni `../barberia-admin/` desde una tarea asignada exclusivamente a la web pública, salvo que se te pida explícitamente.
- Consulta `../omega-libera/` si necesitas confirmar reglas de negocio, nombres de módulos o el alcance funcional oficial antes de diseñar nuevas pantallas o endpoints.
