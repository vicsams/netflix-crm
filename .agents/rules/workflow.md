---
trigger: always_on
---

# Reglas de Flujo de Trabajo (Migraciones y Git)

- **Migraciones de base de datos**: Siempre que se cree o modifique una migración de Prisma, aplicarla automáticamente con `bunx prisma migrate deploy` en **local**, **staging** y **producción** (ramas `staging` y `production` del proyecto Neon `netflix-crm`, usando Neon MCP para resolver las cadenas de conexión cuando sea necesario).
- **Commits y ramas**:
  - Realizar los commits y pushes siempre en la rama **`staging`** para poder probar los cambios en el entorno de pruebas.
  - **Nunca** hacer commit, merge ni push a **`main`** (producción) salvo que el usuario lo solicite explícitamente.
