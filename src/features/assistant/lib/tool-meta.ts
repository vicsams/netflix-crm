import type { ChangedRecord } from "@/shared/lib/refresh";

// Client-safe metadata for assistant tools (labels while running, approval
// card titles, and which React Query caches to refresh when a tool mutates DB)
export const TOOL_LABELS: Record<string, string> = {
  // Read tools
  buscarSuscripciones: "Consultando suscripciones…",
  listarClientes: "Consultando clientes…",
  listarCuentas: "Consultando cuentas…",
  listarServicios: "Consultando servicios…",
  resumenGanancias: "Calculando finanzas…",
  listarCostos: "Consultando costos…",
  listarVentas: "Consultando ventas…",
  // Phase 1: Clients & Services
  crearCliente: "Creando cliente…",
  editarCliente: "Actualizando cliente…",
  eliminarCliente: "Eliminando cliente…",
  crearServicio: "Creando servicio…",
  editarServicio: "Actualizando servicio…",
  eliminarServicio: "Eliminando servicio…",
  // Phase 2: Subscriptions
  crearSuscripcion: "Creando suscripción…",
  renovarSuscripcion: "Renovando suscripción…",
  editarSuscripcion: "Actualizando suscripción…",
  marcarRecordatorioSuscripcion: "Actualizando recordatorio…",
  eliminarSuscripcion: "Eliminando suscripción…",
  // Phase 3: Finances, Accounts & Screens
  registrarCosto: "Registrando costo…",
  anularVenta: "Anulando venta…",
  anularCosto: "Anulando costo…",
  renovarCuenta: "Renovando cuenta…",
  crearPantalla: "Creando perfil…",
  editarPantalla: "Actualizando perfil…",
  eliminarPantalla: "Eliminando perfil…",
  // Phase 4: Batch operations
  migrarClientesDeCuenta: "Migrando suscripciones…",
  marcarRecordatoriosEnLote: "Actualizando recordatorios…",
};

export const TOOL_APPROVAL_TITLES: Record<string, string> = {
  eliminarCliente: "Confirmar eliminación de cliente",
  eliminarServicio: "Confirmar eliminación de servicio",
  crearSuscripcion: "Confirmar nueva suscripción y cobro",
  renovarSuscripcion: "Confirmar renovación y cobro",
  eliminarSuscripcion: "Confirmar eliminación de suscripción",
  registrarCosto: "Confirmar registro de costo",
  anularVenta: "Confirmar anulación de venta",
  anularCosto: "Confirmar anulación de costo",
  renovarCuenta: "Confirmar renovación de cuenta y costo",
  eliminarPantalla: "Confirmar eliminación de perfil",
  migrarClientesDeCuenta: "Confirmar migración de suscripciones",
};

export const TOOL_CHANGED_RECORDS: Record<string, ChangedRecord[]> = {
  crearCliente: ["client"],
  editarCliente: ["client"],
  eliminarCliente: ["client", "subscription"],
  crearServicio: ["service"],
  editarServicio: ["service"],
  eliminarServicio: ["service"],
  crearSuscripcion: ["subscription", "client", "account", "sale"],
  renovarSuscripcion: ["subscription", "sale"],
  editarSuscripcion: ["subscription", "account"],
  marcarRecordatorioSuscripcion: ["subscription"],
  eliminarSuscripcion: ["subscription", "account"],
  registrarCosto: ["cost"],
  anularVenta: ["sale"],
  anularCosto: ["cost"],
  renovarCuenta: ["account", "cost"],
  crearPantalla: ["screen", "account"],
  editarPantalla: ["screen", "account"],
  eliminarPantalla: ["screen", "account", "subscription"],
  migrarClientesDeCuenta: ["subscription", "account", "screen"],
  marcarRecordatoriosEnLote: ["subscription"],
};
