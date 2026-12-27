---
trigger: always_on
---

# Reglas de Flujo de Trabajo (Migraciones y Git)

- **Migraciones de base de datos**:
  - Aplicar migraciones automáticamente (`bunx prisma migrate deploy`) en **staging** (rama `staging` de Neon: `br-billowing-hat-adhhr8oz`) y en base de datos **local** (verificando antes que `.env.local` no apunte al endpoint de producción).
  - **Nunca** aplicar migraciones en la base de datos de **producción** (rama `production` de Neon: `br-blue-forest-adbjp6vb`) salvo que el usuario lo solicite explícitamente.
- **Commits y ramas**:
  - Realizar los commits y pushes por defecto siempre en la rama **`staging`** para probar los cambios primero.
  - **Nunca** hacer commit, merge ni push a **`main`** (producción) salvo que el usuario lo solicite explícitamente.
  - Después de llevar cambios a `main` bajo petición del usuario, dejar el repositorio posicionado nuevamente en la rama `staging`.
