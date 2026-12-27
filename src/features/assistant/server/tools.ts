import { tool, type ToolApprovalConfiguration } from "ai";
import * as z from "zod";
import {
  addDays,
  format,
  isValid,
  parse,
  startOfDay,
  startOfMonth,
} from "date-fns";
import prisma from "@/shared/lib/db";
import { isUniqueViolation } from "@/shared/lib/db-errors";
import { getDerivedStatus } from "@/features/subscriptions/lib/status";
import { currentMonth, dayOf, dayStart } from "@/features/sales/lib/month";
import {
  defaultServiceColors,
  formatBsCents,
  formatUsdtCents,
  resolveActiveAccount,
  resolveClient,
  resolveService,
  resolveSubscription,
} from "@/features/assistant/server/resolvers";
import {
  executeCreateSubscription,
  executeRenewSubscription,
  parseIsoDay,
  planCreateSubscription,
  planRenewSubscription,
} from "@/features/assistant/server/subscriptions-agent";
import {
  executeRenewAccount,
  generateRandomPin,
  planRecordCost,
  planRenewAccount,
} from "@/features/assistant/server/finances-and-accounts-agent";
import {
  executeAccountMigration,
  planAccountMigration,
} from "@/features/assistant/server/batch-operations";
import { formatDate } from "@/shared/lib/date";

export type AgentActionResult = {
  ok: boolean;
  action: string;
  summary: string;
  details?: string[];
  candidates?: string[];
  recordId?: string;
  subscriptionId?: string;
};

// Read-only CRM queries the assistant can call. Every query is scoped to the
// signed-in user (userId comes from the request, never from the model) and
// selects only the fields it needs: account passwords and screen PINs are
// never read.
//
// Each tool returns full rows for the chat's tables, and a smaller
// `toModelOutput` summary for Gemini, without phone numbers or emails.
//
// Server only (it queries the database): client code may only `import type`.

type DerivedStatus = ReturnType<typeof getDerivedStatus>;

const STATUS_LABEL: Record<DerivedStatus, string> = {
  ACTIVE: "Activo",
  NEAR_EXPIRATION: "Cerca de expirar",
  EXPIRED: "Expirado",
};

const STATUS_FILTER = {
  ACTIVA: "ACTIVE",
  POR_VENCER: "NEAR_EXPIRATION",
  VENCIDA: "EXPIRED",
} as const satisfies Record<string, DerivedStatus>;

// The model only needs a sample to summarize; the table shows every row
const MODEL_ROW_LIMIT = 50;

const contains = (value: string) => ({
  contains: value.trim(),
  mode: "insensitive" as const,
});

const toDay = (date: Date | null) => (date ? format(date, "yyyy-MM-dd") : null);

const fromCents = (cents: number | null) =>
  cents === null ? null : cents / 100;

// Dates come from the model as "AAAA-MM-DD"; reject anything else so it can
// retry with a valid one instead of silently querying the wrong range
function parseDay(value: string | undefined, field: string) {
  if (!value) return undefined;
  const date = parse(value, "yyyy-MM-dd", new Date());
  if (!isValid(date)) {
    throw new Error(`"${field}" debe tener el formato AAAA-MM-DD`);
  }
  return startOfDay(date);
}

// Inclusive day range, defaulting to the current month so far. Uses the
// server's timezone (UTC on Vercel), so day edges can be off by a few hours
function dayRange(desde?: string, hasta?: string) {
  const from = parseDay(desde, "desde") ?? startOfMonth(new Date());
  const to = parseDay(hasta, "hasta") ?? startOfDay(new Date());
  return { from, to, toExclusive: addDays(to, 1) };
}

const dateRangeInput = {
  desde: z
    .string()
    .optional()
    .describe(
      "Fecha inicial AAAA-MM-DD, inclusiva. Por defecto: inicio del mes actual.",
    ),
  hasta: z
    .string()
    .optional()
    .describe("Fecha final AAAA-MM-DD, inclusiva. Por defecto: hoy."),
};

const limitInput = (max: number) =>
  z
    .number()
    .int()
    .min(1)
    .max(max)
    .optional()
    .describe(`Máximo de filas a devolver (1-${max}).`);

async function availableServiceNames(userId: string) {
  const services = await prisma.service.findMany({
    where: { createdById: userId },
    select: { serviceName: true },
    orderBy: { serviceName: "asc" },
  });
  return services.map((service) => service.serviceName);
}

export function createAssistantTools(userId: string) {
  return {
    buscarSuscripciones: tool({
      description:
        "Busca suscripciones de clientes. Úsala para preguntas sobre quién tiene un servicio, qué vence pronto, suscripciones activas o vencidas, o las de un cliente o cuenta.",
      inputSchema: z.object({
        servicio: z
          .string()
          .optional()
          .describe('Nombre del servicio, búsqueda parcial (ej. "netflix").'),
        cliente: z
          .string()
          .optional()
          .describe("Nombre del cliente, búsqueda parcial."),
        correoCuenta: z
          .string()
          .optional()
          .describe("Correo de la cuenta de streaming, búsqueda parcial."),
        estado: z
          .enum(["ACTIVA", "POR_VENCER", "VENCIDA", "TODAS"])
          .optional()
          .describe(
            "ACTIVA, POR_VENCER (vence en 3 días o menos) o VENCIDA. Por defecto TODAS.",
          ),
        venceEnDias: z
          .number()
          .int()
          .min(0)
          .max(365)
          .optional()
          .describe("Solo las que vencen desde hoy hasta dentro de N días."),
        limite: limitInput(200),
      }),
      execute: async ({
        servicio,
        cliente,
        correoCuenta,
        estado,
        venceEnDias,
        limite,
      }) => {
        const subscriptions = await prisma.subscription.findMany({
          where: {
            userId,
            ...(servicio && { service: { serviceName: contains(servicio) } }),
            ...(cliente && { client: { clientName: contains(cliente) } }),
            ...(correoCuenta && {
              activeAccount: { email: contains(correoCuenta) },
            }),
          },
          select: {
            id: true,
            status: true,
            expirationDate: true,
            purchaseDate: true,
            amount: true,
            client: { select: { clientName: true, phoneNumber: true } },
            service: { select: { serviceName: true } },
            activeAccount: { select: { email: true } },
            screen: { select: { profileName: true } },
          },
          orderBy: { expirationDate: { sort: "asc", nulls: "last" } },
        });

        const today = startOfDay(new Date());
        const horizon =
          venceEnDias === undefined ? null : addDays(today, venceEnDias + 1);

        const matching = subscriptions
          .map((subscription) => ({
            ...subscription,
            derived: getDerivedStatus(subscription),
          }))
          .filter(
            (subscription) =>
              !estado ||
              estado === "TODAS" ||
              subscription.derived === STATUS_FILTER[estado],
          )
          .filter(
            (subscription) =>
              !horizon ||
              (subscription.expirationDate !== null &&
                subscription.expirationDate >= today &&
                subscription.expirationDate < horizon),
          );

        const rows = matching.slice(0, limite ?? 100).map((subscription) => ({
          id: subscription.id,
          clientName: subscription.client.clientName,
          phoneNumber: subscription.client.phoneNumber,
          serviceName: subscription.service.serviceName,
          accountEmail: subscription.activeAccount.email,
          profileName: subscription.screen.profileName,
          purchaseDate: subscription.purchaseDate.toISOString(),
          expirationDate: subscription.expirationDate?.toISOString() ?? null,
          amountBs: fromCents(subscription.amount),
          status: subscription.derived,
        }));

        // An unknown service name usually means a typo: offer the real ones
        const availableServices =
          servicio && subscriptions.length === 0
            ? await availableServiceNames(userId)
            : undefined;

        return { total: matching.length, rows, availableServices };
      },
      toModelOutput: ({ output }) => ({
        type: "json",
        value: {
          total: output.total,
          mostradasEnTabla: output.rows.length,
          serviciosDisponibles: output.availableServices ?? null,
          filas: output.rows.slice(0, MODEL_ROW_LIMIT).map((row) => ({
            id: row.id,
            cliente: row.clientName,
            servicio: row.serviceName,
            perfil: row.profileName,
            estado: STATUS_LABEL[row.status],
            vence: row.expirationDate?.slice(0, 10) ?? null,
            compra: row.purchaseDate.slice(0, 10),
            montoBs: row.amountBs,
          })),
        },
      }),
    }),

    listarClientes: tool({
      description:
        "Lista clientes con su cantidad de suscripciones y los servicios que tienen. Úsala para preguntas sobre clientes (quiénes son, cuántas suscripciones tienen, quién no tiene ninguna activa).",
      inputSchema: z.object({
        nombre: z
          .string()
          .optional()
          .describe("Nombre del cliente, búsqueda parcial."),
        servicio: z
          .string()
          .optional()
          .describe("Solo clientes con alguna suscripción de este servicio."),
        conSuscripcionActiva: z
          .boolean()
          .optional()
          .describe(
            "true: solo clientes con alguna suscripción vigente; false: solo los que no tienen ninguna vigente.",
          ),
        limite: limitInput(200),
      }),
      execute: async ({ nombre, servicio, conSuscripcionActiva, limite }) => {
        const clients = await prisma.client.findMany({
          where: {
            userId,
            ...(nombre && { clientName: contains(nombre) }),
            ...(servicio && {
              subscriptions: {
                some: { service: { serviceName: contains(servicio) } },
              },
            }),
          },
          select: {
            id: true,
            clientName: true,
            phoneNumber: true,
            subscriptions: {
              select: {
                status: true,
                expirationDate: true,
                service: { select: { serviceName: true } },
              },
            },
          },
          orderBy: { clientName: "asc" },
        });

        const matching = clients
          .map((client) => {
            const activeCount = client.subscriptions.filter(
              (subscription) => getDerivedStatus(subscription) !== "EXPIRED",
            ).length;
            return {
              id: client.id,
              clientName: client.clientName,
              phoneNumber: client.phoneNumber,
              subscriptionCount: client.subscriptions.length,
              activeCount,
              services: [
                ...new Set(
                  client.subscriptions.map(
                    (subscription) => subscription.service.serviceName,
                  ),
                ),
              ],
            };
          })
          .filter(
            (client) =>
              conSuscripcionActiva === undefined ||
              client.activeCount > 0 === conSuscripcionActiva,
          );

        return {
          total: matching.length,
          rows: matching.slice(0, limite ?? 100),
        };
      },
      toModelOutput: ({ output }) => ({
        type: "json",
        value: {
          total: output.total,
          mostradosEnTabla: output.rows.length,
          filas: output.rows.slice(0, MODEL_ROW_LIMIT).map((row) => ({
            id: row.id,
            cliente: row.clientName,
            suscripciones: row.subscriptionCount,
            vigentes: row.activeCount,
            servicios: row.services,
          })),
        },
      }),
    }),

    listarCuentas: tool({
      description:
        "Lista las cuentas de streaming (correos) con su servicio, vencimiento y pantallas libres u ocupadas. Nunca devuelve contraseñas ni PINs.",
      inputSchema: z.object({
        servicio: z
          .string()
          .optional()
          .describe("Nombre del servicio, búsqueda parcial."),
        venceEnDias: z
          .number()
          .int()
          .min(0)
          .max(365)
          .optional()
          .describe(
            "Solo cuentas que vencen desde hoy hasta dentro de N días.",
          ),
        soloConPantallasLibres: z
          .boolean()
          .optional()
          .describe("true: solo cuentas con al menos una pantalla libre."),
      }),
      execute: async ({ servicio, venceEnDias, soloConPantallasLibres }) => {
        const accounts = await prisma.activeAccount.findMany({
          where: {
            userId,
            ...(servicio && { service: { serviceName: contains(servicio) } }),
          },
          select: {
            id: true,
            email: true,
            expirationDate: true,
            costAmount: true,
            costCurrency: true,
            service: { select: { serviceName: true } },
            screens: {
              orderBy: { profileName: "asc" },
              select: {
                id: true,
                profileName: true,
                subscriptions: {
                  select: { status: true, expirationDate: true },
                },
              },
            },
          },
          orderBy: { expirationDate: "asc" },
        });

        const today = startOfDay(new Date());
        const horizon =
          venceEnDias === undefined ? null : addDays(today, venceEnDias + 1);

        const rows = accounts
          .map((account) => {
            const screensSummary = account.screens.map((screen) => ({
              id: screen.id,
              profileName: screen.profileName,
              free: !screen.subscriptions.some(
                (subscription) => getDerivedStatus(subscription) !== "EXPIRED",
              ),
            }));
            // A screen is taken while any of its subscriptions is still running
            const freeProfiles = screensSummary
              .filter((screen) => screen.free)
              .map((screen) => screen.profileName);
            return {
              id: account.id,
              email: account.email,
              serviceName: account.service?.serviceName ?? null,
              expirationDate: account.expirationDate.toISOString(),
              costAmount: fromCents(account.costAmount),
              costCurrency: account.costCurrency,
              screensTotal: account.screens.length,
              screensUsed: account.screens.length - freeProfiles.length,
              screensFree: freeProfiles.length,
              freeProfiles,
              screensSummary,
            };
          })
          .filter(
            (account) => !soloConPantallasLibres || account.screensFree > 0,
          )
          .filter((account) => {
            if (!horizon) return true;
            const expiration = new Date(account.expirationDate);
            return expiration >= today && expiration < horizon;
          });

        const availableServices =
          servicio && accounts.length === 0
            ? await availableServiceNames(userId)
            : undefined;

        return { total: rows.length, rows, availableServices };
      },
      toModelOutput: ({ output }) => ({
        type: "json",
        value: {
          total: output.total,
          serviciosDisponibles: output.availableServices ?? null,
          filas: output.rows.slice(0, MODEL_ROW_LIMIT).map((row) => ({
            id: row.id,
            servicio: row.serviceName,
            vence: row.expirationDate.slice(0, 10),
            costo: row.costAmount,
            monedaCosto: row.costCurrency,
            pantallas: row.screensTotal,
            ocupadas: row.screensUsed,
            libres: row.screensFree,
            perfiles: row.screensSummary.map((s) => ({
              id: s.id,
              nombre: s.profileName,
              libre: s.free,
            })),
          })),
        },
      }),
    }),

    listarServicios: tool({
      description:
        "Lista los servicios de streaming con su precio, cantidad de cuentas y suscripciones vigentes.",
      inputSchema: z.object({}),
      execute: async () => {
        const services = await prisma.service.findMany({
          where: { createdById: userId },
          select: {
            id: true,
            serviceName: true,
            price: true,
            currency: true,
            _count: { select: { activeAccounts: true } },
            subscriptions: {
              where: { userId },
              select: { status: true, expirationDate: true },
            },
          },
          orderBy: { serviceName: "asc" },
        });

        const rows = services.map((service) => ({
          id: service.id,
          serviceName: service.serviceName,
          price: service.price / 100,
          currency: service.currency,
          accounts: service._count.activeAccounts,
          activeSubscriptions: service.subscriptions.filter(
            (subscription) => getDerivedStatus(subscription) !== "EXPIRED",
          ).length,
        }));

        return { total: rows.length, rows };
      },
      toModelOutput: ({ output }) => ({
        type: "json",
        value: output.rows.map((row) => ({
          id: row.id,
          servicio: row.serviceName,
          precio: row.price,
          moneda: row.currency,
          cuentas: row.accounts,
          suscripcionesVigentes: row.activeSubscriptions,
        })),
      }),
    }),

    resumenGanancias: tool({
      description:
        "Resumen financiero en un rango de fechas: ventas totales (suscripciones nuevas y renovaciones vigentes), costos registrados (compras/renovaciones de cuentas vigentes) y ganancia neta (ventas menos costos, puede ser negativa si los costos superan las ventas), en Bs y en USDT a la tasa de cada operación, además del desglose por servicio.",
      inputSchema: z.object(dateRangeInput),
      execute: async ({ desde, hasta }) => {
        // Days in Venezuela time, like the Finanzas tab, so "este mes" matches
        // its totals whatever the server's timezone
        const { from, to, toExclusive } = dayRange(
          desde ?? `${currentMonth()}-01`,
          hasta ?? dayOf(new Date()),
        );

        const range = {
          gte: dayStart(toDay(from)!),
          lt: dayStart(toDay(toExclusive)!),
        };

        const [sales, costs] = await Promise.all([
          prisma.sale.groupBy({
            by: ["serviceName"],
            where: {
              userId,
              voidedAt: null,
              soldAt: range,
            },
            _sum: {
              grossBs: true,
              grossUsdt: true,
            },
            _count: { _all: true },
          }),
          prisma.cost.groupBy({
            by: ["serviceName"],
            where: {
              userId,
              voidedAt: null,
              incurredAt: range,
            },
            _sum: {
              amountBs: true,
              amountUsdt: true,
            },
            _count: { _all: true },
          }),
        ]);

        const salesBsCents = sales.reduce(
          (total, group) => total + (group._sum.grossBs ?? 0),
          0,
        );
        const salesUsdtCents = sales.reduce(
          (total, group) => total + (group._sum.grossUsdt ?? 0),
          0,
        );
        const salesCount = sales.reduce(
          (total, group) => total + group._count._all,
          0,
        );

        const costsBsCents = costs.reduce(
          (total, group) => total + (group._sum.amountBs ?? 0),
          0,
        );
        const costsUsdtCents = costs.reduce(
          (total, group) => total + (group._sum.amountUsdt ?? 0),
          0,
        );
        const costsCount = costs.reduce(
          (total, group) => total + group._count._all,
          0,
        );

        const serviceMap = new Map<
          string,
          {
            serviceName: string;
            salesCount: number;
            salesBsCents: number;
            salesUsdtCents: number;
            costsCount: number;
            costsBsCents: number;
            costsUsdtCents: number;
          }
        >();

        for (const group of sales) {
          const name = group.serviceName;
          serviceMap.set(name, {
            serviceName: name,
            salesCount: group._count._all,
            salesBsCents: group._sum.grossBs ?? 0,
            salesUsdtCents: group._sum.grossUsdt ?? 0,
            costsCount: 0,
            costsBsCents: 0,
            costsUsdtCents: 0,
          });
        }

        for (const group of costs) {
          const name = group.serviceName ?? "Sin servicio";
          const existing = serviceMap.get(name) ?? {
            serviceName: name,
            salesCount: 0,
            salesBsCents: 0,
            salesUsdtCents: 0,
            costsCount: 0,
            costsBsCents: 0,
            costsUsdtCents: 0,
          };
          existing.costsCount += group._count._all;
          existing.costsBsCents += group._sum.amountBs ?? 0;
          existing.costsUsdtCents += group._sum.amountUsdt ?? 0;
          serviceMap.set(name, existing);
        }

        const byService = [...serviceMap.values()]
          .map((item) => ({
            serviceName: item.serviceName,
            count: item.salesCount,
            costsCount: item.costsCount,
            totalBs: item.salesBsCents / 100,
            totalUsdt: item.salesUsdtCents / 100,
            costBs: item.costsBsCents / 100,
            costUsdt: item.costsUsdtCents / 100,
            profitBs: (item.salesBsCents - item.costsBsCents) / 100,
            profitUsdt: (item.salesUsdtCents - item.costsUsdtCents) / 100,
          }))
          .sort((a, b) => b.totalBs - a.totalBs || b.costBs - a.costBs);

        return {
          desde: toDay(from)!,
          hasta: toDay(to)!,
          salesCount,
          salesBs: salesBsCents / 100,
          salesUsdt: salesUsdtCents / 100,
          costsCount,
          costsBs: costsBsCents / 100,
          costsUsdt: costsUsdtCents / 100,
          profitBs: (salesBsCents - costsBsCents) / 100,
          profitUsdt: (salesUsdtCents - costsUsdtCents) / 100,
          byService,
        };
      },
    }),

    listarCostos: tool({
      description:
        "Lista los costos registrados (compras o renovaciones de cuentas y otros gastos vigentes) en un rango de fechas, con sus equivalentes en Bs y USDT.",
      inputSchema: z.object({
        servicio: z
          .string()
          .optional()
          .describe("Filtrar por nombre del servicio, búsqueda parcial."),
        moneda: z
          .enum(["BS", "USDT"])
          .optional()
          .describe("Filtrar por la moneda original en que se pagó."),
        ...dateRangeInput,
        limite: limitInput(200),
      }),
      execute: async ({ servicio, moneda, desde, hasta, limite }) => {
        const { from, to, toExclusive } = dayRange(
          desde ?? `${currentMonth()}-01`,
          hasta ?? dayOf(new Date()),
        );
        const where = {
          userId,
          voidedAt: null,
          ...(servicio && { serviceName: contains(servicio) }),
          ...(moneda && { currency: moneda }),
          incurredAt: {
            gte: dayStart(toDay(from)!),
            lt: dayStart(toDay(toExclusive)!),
          },
        };

        const [costs, aggregate] = await Promise.all([
          prisma.cost.findMany({
            where,
            select: {
              id: true,
              serviceName: true,
              accountEmail: true,
              note: true,
              currency: true,
              amountBs: true,
              amountUsdt: true,
              rate: true,
              incurredAt: true,
            },
            orderBy: { incurredAt: "desc" },
            take: limite ?? 50,
          }),
          prisma.cost.aggregate({
            where,
            _sum: { amountBs: true, amountUsdt: true },
            _count: { _all: true },
          }),
        ]);

        return {
          desde: toDay(from)!,
          hasta: toDay(to)!,
          total: aggregate._count._all,
          totalBs: (aggregate._sum.amountBs ?? 0) / 100,
          totalUsdt: (aggregate._sum.amountUsdt ?? 0) / 100,
          rows: costs.map((cost) => ({
            id: cost.id,
            serviceName: cost.serviceName,
            accountEmail: cost.accountEmail,
            note: cost.note,
            currency: cost.currency,
            amountBs: cost.amountBs / 100,
            amountUsdt: cost.amountUsdt / 100,
            rate: Number(cost.rate),
            incurredAt: cost.incurredAt.toISOString(),
          })),
        };
      },
      // Strips accountEmail so PII never reaches Gemini
      toModelOutput: ({ output }) => ({
        type: "json",
        value: {
          desde: output.desde,
          hasta: output.hasta,
          total: output.total,
          totalBs: output.totalBs,
          totalUsdt: output.totalUsdt,
          filas: output.rows.slice(0, MODEL_ROW_LIMIT).map((row) => ({
            id: row.id,
            fecha: row.incurredAt.slice(0, 10),
            concepto: row.note ?? "Costo",
            servicio: row.serviceName,
            monedaOriginal: row.currency,
            costoBs: row.amountBs,
            costoUsdt: row.amountUsdt,
          })),
        },
      }),
    }),

    // =========================================================================
    // FASE 1: CLIENTES Y SERVICIOS
    // =========================================================================

    crearCliente: tool({
      description:
        "Crea un nuevo cliente en el CRM con su nombre y número de teléfono.",
      inputSchema: z.object({
        nombre: z
          .string()
          .trim()
          .min(1, "El nombre es obligatorio")
          .max(40, "Máximo 40 caracteres")
          .describe("Nombre del cliente."),
        telefono: z
          .string()
          .trim()
          .min(4, "El teléfono es obligatorio")
          .describe("Teléfono del cliente (idealmente con código de país, ej. +58 414 1234567)."),
      }),
      execute: async ({ nombre, telefono }): Promise<AgentActionResult> => {
        try {
          const created = await prisma.client.create({
            data: {
              clientName: nombre.trim(),
              phoneNumber: telefono.trim(),
              userId,
            },
            select: { id: true, clientName: true, phoneNumber: true },
          });
          return {
            ok: true,
            action: "Cliente creado",
            summary: `Se registró el cliente ${created.clientName}.`,
            details: [`Teléfono: ${created.phoneNumber}`],
            recordId: created.id,
          };
        } catch (error) {
          if (isUniqueViolation(error)) {
            return {
              ok: false,
              action: "No se pudo crear el cliente",
              summary: "Ya existe un cliente registrado con ese número de teléfono.",
            };
          }
          throw error;
        }
      },
      toModelOutput: ({ output }) => ({
        type: "json",
        value: {
          ok: output.ok,
          resumen: output.summary,
          clienteId: output.recordId ?? null,
        },
      }),
    }),

    editarCliente: tool({
      description:
        "Edita el nombre y/o teléfono de un cliente existente. Identifícalo por clienteId o nombreActual.",
      inputSchema: z.object({
        clienteId: z.string().optional().describe("ID interno del cliente."),
        nombreActual: z
          .string()
          .optional()
          .describe("Nombre actual del cliente si no tienes su ID."),
        nuevoNombre: z
          .string()
          .trim()
          .min(1)
          .max(40)
          .optional()
          .describe("Nuevo nombre para el cliente."),
        nuevoTelefono: z
          .string()
          .trim()
          .min(4)
          .optional()
          .describe("Nuevo número de teléfono para el cliente."),
      }),
      execute: async ({
        clienteId,
        nombreActual,
        nuevoNombre,
        nuevoTelefono,
      }): Promise<AgentActionResult> => {
        if (!nuevoNombre && !nuevoTelefono) {
          return {
            ok: false,
            action: "Sin cambios",
            summary: "Debes indicar al menos un nuevo nombre o un nuevo teléfono.",
          };
        }

        const resolved = await resolveClient(userId, {
          clientId: clienteId,
          clientName: nombreActual,
        });
        if (!resolved.ok) {
          return {
            ok: false,
            action: "No se pudo editar el cliente",
            summary: resolved.error,
            candidates: resolved.candidates,
          };
        }

        try {
          const updated = await prisma.client.update({
            where: { id: resolved.record.id },
            data: {
              ...(nuevoNombre && { clientName: nuevoNombre.trim() }),
              ...(nuevoTelefono && { phoneNumber: nuevoTelefono.trim() }),
            },
            select: { id: true, clientName: true, phoneNumber: true },
          });

          const details: string[] = [];
          if (nuevoNombre && nuevoNombre.trim() !== resolved.record.clientName) {
            details.push(
              `Nombre: ${resolved.record.clientName} → ${updated.clientName}`,
            );
          }
          if (nuevoTelefono) {
            details.push(`Teléfono actualizado: ${updated.phoneNumber}`);
          }

          return {
            ok: true,
            action: "Cliente actualizado",
            summary: `Se actualizó el cliente ${updated.clientName}.`,
            details,
            recordId: updated.id,
          };
        } catch (error) {
          if (isUniqueViolation(error)) {
            return {
              ok: false,
              action: "No se pudo editar el cliente",
              summary: "Ya existe otro cliente con ese número de teléfono.",
            };
          }
          throw error;
        }
      },
      toModelOutput: ({ output }) => ({
        type: "json",
        value: {
          ok: output.ok,
          resumen: output.summary,
          candidatos: output.candidates ?? null,
          clienteId: output.recordId ?? null,
        },
      }),
    }),

    eliminarCliente: tool({
      description:
        "Elimina permanentemente un cliente y sus suscripciones asociadas. Requiere confirmación del usuario.",
      inputSchema: z.object({
        clienteId: z.string().optional().describe("ID interno del cliente."),
        nombre: z
          .string()
          .optional()
          .describe("Nombre del cliente si no tienes su ID."),
      }),
      execute: async ({ clienteId, nombre }): Promise<AgentActionResult> => {
        const resolved = await resolveClient(userId, {
          clientId: clienteId,
          clientName: nombre,
        });
        if (!resolved.ok) {
          return {
            ok: false,
            action: "No se pudo eliminar el cliente",
            summary: resolved.error,
            candidates: resolved.candidates,
          };
        }

        await prisma.client.delete({ where: { id: resolved.record.id } });
        return {
          ok: true,
          action: "Cliente eliminado",
          summary: `Se eliminó a ${resolved.record.clientName} (${resolved.record._count.subscriptions} suscripción(es) asociada(s)).`,
          recordId: resolved.record.id,
        };
      },
      toModelOutput: ({ output }) => ({
        type: "json",
        value: {
          ok: output.ok,
          resumen: output.summary,
          candidatos: output.candidates ?? null,
        },
      }),
    }),

    crearServicio: tool({
      description:
        "Crea un nuevo servicio de streaming en el catálogo con su precio mensual en USD.",
      inputSchema: z.object({
        nombre: z
          .string()
          .trim()
          .min(1, "El nombre es obligatorio")
          .describe("Nombre del servicio (ej. Netflix, Disney+, Max)."),
        precioUsd: z
          .number()
          .nonnegative("El precio no puede ser negativo")
          .describe("Precio mensual del servicio en USD (ej. 3.5)."),
        descripcion: z.string().trim().optional(),
        colorFondo: z
          .string()
          .regex(/^#[0-9a-fA-F]{6}$/)
          .optional()
          .describe("Color HEX de fondo opcional (ej. #e50914)."),
        colorTexto: z
          .string()
          .regex(/^#[0-9a-fA-F]{6}$/)
          .optional()
          .describe("Color HEX de texto opcional (ej. #ffffff)."),
      }),
      execute: async ({
        nombre,
        precioUsd,
        descripcion,
        colorFondo,
        colorTexto,
      }): Promise<AgentActionResult> => {
        const defaults = defaultServiceColors(nombre);
        const created = await prisma.service.create({
          data: {
            serviceName: nombre.trim(),
            price: Math.round(precioUsd * 100),
            currency: "USD",
            description: descripcion?.trim() || null,
            backgroundColor: colorFondo ?? defaults.backgroundColor,
            textColor: colorTexto ?? defaults.textColor,
            createdById: userId,
          },
          select: { id: true, serviceName: true, price: true, currency: true },
        });
        return {
          ok: true,
          action: "Servicio creado",
          summary: `Se creó el servicio ${created.serviceName} a ${(created.price / 100).toFixed(2)} ${created.currency}.`,
          recordId: created.id,
        };
      },
      toModelOutput: ({ output }) => ({
        type: "json",
        value: {
          ok: output.ok,
          resumen: output.summary,
          servicioId: output.recordId ?? null,
        },
      }),
    }),

    editarServicio: tool({
      description:
        "Edita el nombre, precio en USD o colores de un servicio del catálogo.",
      inputSchema: z.object({
        servicioId: z.string().optional().describe("ID interno del servicio."),
        nombreActual: z
          .string()
          .optional()
          .describe("Nombre actual del servicio si no tienes su ID."),
        nuevoNombre: z.string().trim().min(1).optional(),
        nuevoPrecioUsd: z.number().nonnegative().optional(),
        descripcion: z.string().trim().optional(),
        colorFondo: z
          .string()
          .regex(/^#[0-9a-fA-F]{6}$/)
          .optional(),
        colorTexto: z
          .string()
          .regex(/^#[0-9a-fA-F]{6}$/)
          .optional(),
      }),
      execute: async ({
        servicioId,
        nombreActual,
        nuevoNombre,
        nuevoPrecioUsd,
        descripcion,
        colorFondo,
        colorTexto,
      }): Promise<AgentActionResult> => {
        const resolved = await resolveService(userId, {
          serviceId: servicioId,
          serviceName: nombreActual,
        });
        if (!resolved.ok) {
          return {
            ok: false,
            action: "No se pudo editar el servicio",
            summary: resolved.error,
            candidates: resolved.candidates,
          };
        }

        const updated = await prisma.service.update({
          where: { id: resolved.record.id },
          data: {
            ...(nuevoNombre && { serviceName: nuevoNombre.trim() }),
            ...(nuevoPrecioUsd !== undefined && {
              price: Math.round(nuevoPrecioUsd * 100),
            }),
            ...(descripcion !== undefined && {
              description: descripcion.trim() || null,
            }),
            ...(colorFondo && { backgroundColor: colorFondo }),
            ...(colorTexto && { textColor: colorTexto }),
          },
          select: { id: true, serviceName: true, price: true, currency: true },
        });

        return {
          ok: true,
          action: "Servicio actualizado",
          summary: `Se actualizó ${updated.serviceName} (${(updated.price / 100).toFixed(2)} ${updated.currency}).`,
          recordId: updated.id,
        };
      },
      toModelOutput: ({ output }) => ({
        type: "json",
        value: {
          ok: output.ok,
          resumen: output.summary,
          candidatos: output.candidates ?? null,
          servicioId: output.recordId ?? null,
        },
      }),
    }),

    eliminarServicio: tool({
      description:
        "Elimina un servicio del catálogo. Requiere confirmación del usuario.",
      inputSchema: z.object({
        servicioId: z.string().optional().describe("ID interno del servicio."),
        nombre: z
          .string()
          .optional()
          .describe("Nombre del servicio si no tienes su ID."),
      }),
      execute: async ({ servicioId, nombre }): Promise<AgentActionResult> => {
        const resolved = await resolveService(userId, {
          serviceId: servicioId,
          serviceName: nombre,
        });
        if (!resolved.ok) {
          return {
            ok: false,
            action: "No se pudo eliminar el servicio",
            summary: resolved.error,
            candidates: resolved.candidates,
          };
        }

        await prisma.service.delete({ where: { id: resolved.record.id } });
        return {
          ok: true,
          action: "Servicio eliminado",
          summary: `Se eliminó el servicio ${resolved.record.serviceName}.`,
          recordId: resolved.record.id,
        };
      },
      toModelOutput: ({ output }) => ({
        type: "json",
        value: {
          ok: output.ok,
          resumen: output.summary,
          candidatos: output.candidates ?? null,
        },
      }),
    }),

    // =========================================================================
    // FASE 2: SUSCRIPCIONES, RENOVACIONES Y RECORDATORIOS
    // =========================================================================

    crearSuscripcion: tool({
      description:
        "Crea una nueva suscripción para un cliente (existente o nuevo si se pasa telefonoNuevoCliente) y registra la venta correspondiente. Si no se indica cuenta ni perfil, selecciona automáticamente una pantalla libre del servicio. Requiere confirmación del usuario.",
      inputSchema: z.object({
        clienteId: z.string().optional().describe("ID interno del cliente."),
        clienteNombre: z
          .string()
          .optional()
          .describe("Nombre del cliente (existente o nuevo)."),
        telefonoNuevoCliente: z
          .string()
          .optional()
          .describe(
            "Solo si el cliente aún no existe: teléfono con código de país para crearlo al vuelo.",
          ),
        servicioId: z.string().optional().describe("ID interno del servicio."),
        servicioNombre: z
          .string()
          .optional()
          .describe('Nombre del servicio (ej. "Netflix", "Disney+").'),
        cuentaId: z
          .string()
          .optional()
          .describe("ID interno de la cuenta activa (opcional; si se omite se elige una libre)."),
        correoCuenta: z
          .string()
          .optional()
          .describe("Correo de la cuenta activa si el usuario lo mencionó explícitamente."),
        pantallaId: z
          .string()
          .optional()
          .describe("ID interno de la pantalla/perfil (opcional)."),
        nombrePerfil: z
          .string()
          .optional()
          .describe("Nombre del perfil dentro de la cuenta (opcional)."),
        dias: z
          .number()
          .int()
          .min(1)
          .max(365)
          .optional()
          .describe("Duración en días (por defecto 30)."),
        fechaVencimiento: z
          .string()
          .optional()
          .describe("Fecha exacta de vencimiento AAAA-MM-DD (anula 'dias')."),
        tasaUsdt: z
          .number()
          .positive()
          .optional()
          .describe("Tasa manual en Bs/USDT. Si se omite se usa Binance P2P."),
        montoBsManual: z
          .number()
          .nonnegative()
          .optional()
          .describe("Monto manual a cobrar en Bs si difiere del precio calculado."),
        registrarVenta: z
          .boolean()
          .optional()
          .describe("Por defecto true. Usa false solo si es cortesía sin ingreso."),
      }),
      execute: async (input): Promise<AgentActionResult> => {
        const plan = await planCreateSubscription(userId, input);
        if (!plan.ok) {
          return {
            ok: false,
            action: "No se pudo crear la suscripción",
            summary: plan.error,
            candidates: plan.candidates,
          };
        }

        const created = await executeCreateSubscription(userId, plan);
        return {
          ok: true,
          action: "Suscripción creada",
          summary: `Se creó la suscripción de ${plan.service.serviceName} para ${plan.clientDisplayName}.`,
          details: [
            `Cuenta: ${plan.accountEmail} · Perfil: ${plan.profileName}`,
            `Vencimiento: ${formatDate(plan.expirationDate.toISOString())}`,
            plan.saleData
              ? `Venta registrada: ${formatBsCents(plan.saleData.grossBs)} (${formatUsdtCents(plan.saleData.grossUsdt)})`
              : "Sin venta registrada",
          ],
          recordId: created.id,
          subscriptionId: created.id,
        };
      },
      toModelOutput: ({ output }) => ({
        type: "json",
        value: {
          ok: output.ok,
          resumen: output.summary,
          candidatos: output.candidates ?? null,
          suscripcionId: output.subscriptionId ?? null,
        },
      }),
    }),

    renovarSuscripcion: tool({
      description:
        "Renueva una suscripción existente extendiendo su fecha de vencimiento, limpiando la marca de recordatorio y registrando la venta de renovación. Requiere confirmación del usuario.",
      inputSchema: z.object({
        suscripcionId: z
          .string()
          .optional()
          .describe("ID interno de la suscripción."),
        clienteNombre: z
          .string()
          .optional()
          .describe("Nombre del cliente si no tienes el ID."),
        servicioNombre: z
          .string()
          .optional()
          .describe("Nombre del servicio para desambiguar si el cliente tiene varios."),
        dias: z
          .number()
          .int()
          .min(1)
          .max(365)
          .optional()
          .describe("Días a sumar (por defecto 30)."),
        meses: z
          .number()
          .int()
          .min(1)
          .max(12)
          .optional()
          .describe("Meses de 30 días a sumar (ej. 1, 3)."),
        fechaVencimiento: z
          .string()
          .optional()
          .describe("Nueva fecha exacta de vencimiento AAAA-MM-DD."),
        tasaUsdt: z
          .number()
          .positive()
          .optional()
          .describe("Tasa manual Bs/USDT (por defecto Binance P2P)."),
        montoBsManual: z
          .number()
          .nonnegative()
          .optional()
          .describe("Monto manual en Bs si difiere del calculado."),
      }),
      execute: async (input): Promise<AgentActionResult> => {
        const plan = await planRenewSubscription(userId, input);
        if (!plan.ok) {
          return {
            ok: false,
            action: "No se pudo renovar la suscripción",
            summary: plan.error,
            candidates: plan.candidates,
          };
        }

        const updated = await executeRenewSubscription(userId, plan);
        return {
          ok: true,
          action: "Suscripción renovada",
          summary: `Se renovó ${plan.subscription.service.serviceName} para ${plan.subscription.client.clientName}.`,
          details: [
            `Nuevo vencimiento: ${formatDate(plan.nextExpiration.toISOString())}`,
            `Venta registrada: ${formatBsCents(plan.saleData.grossBs)} (${formatUsdtCents(plan.saleData.grossUsdt)})`,
          ],
          recordId: updated.id,
          subscriptionId: updated.id,
        };
      },
      toModelOutput: ({ output }) => ({
        type: "json",
        value: {
          ok: output.ok,
          resumen: output.summary,
          candidatos: output.candidates ?? null,
          suscripcionId: output.subscriptionId ?? null,
        },
      }),
    }),

    editarSuscripcion: tool({
      description:
        "Modifica la cuenta/perfil o corrige la fecha de vencimiento de una suscripción existente SIN registrar un pago ni venta.",
      inputSchema: z.object({
        suscripcionId: z.string().optional(),
        clienteNombre: z.string().optional(),
        servicioNombre: z.string().optional(),
        nuevaCuentaId: z.string().optional(),
        nuevoCorreoCuenta: z.string().optional(),
        nuevaPantallaId: z.string().optional(),
        nuevoNombrePerfil: z.string().optional(),
        nuevaFechaVencimiento: z
          .string()
          .optional()
          .describe("Nueva fecha AAAA-MM-DD (corrige fecha sin registrar venta)."),
      }),
      execute: async ({
        suscripcionId,
        clienteNombre,
        servicioNombre,
        nuevaCuentaId,
        nuevoCorreoCuenta,
        nuevaPantallaId,
        nuevoNombrePerfil,
        nuevaFechaVencimiento,
      }): Promise<AgentActionResult> => {
        const resolved = await resolveSubscription(userId, {
          subscriptionId: suscripcionId,
          clientName: clienteNombre,
          serviceName: servicioNombre,
        });
        if (!resolved.ok) {
          return {
            ok: false,
            action: "No se pudo editar la suscripción",
            summary: resolved.error,
            candidates: resolved.candidates,
          };
        }

        const sub = resolved.record;
        const data: Record<string, unknown> = {};
        const details: string[] = [];

        if (nuevaCuentaId || nuevoCorreoCuenta || nuevaPantallaId || nuevoNombrePerfil) {
          const targetAccountRes =
            nuevaCuentaId || nuevoCorreoCuenta
              ? await resolveActiveAccount(userId, {
                  activeAccountId: nuevaCuentaId,
                  accountEmail: nuevoCorreoCuenta,
                })
              : await resolveActiveAccount(userId, {
                  activeAccountId: sub.activeAccountId,
                });

          if (!targetAccountRes.ok) {
            return {
              ok: false,
              action: "No se pudo editar la suscripción",
              summary: targetAccountRes.error,
              candidates: targetAccountRes.candidates,
            };
          }

          const targetAccount = targetAccountRes.record;
          const targetScreen = nuevaPantallaId
            ? targetAccount.screens.find((s) => s.id === nuevaPantallaId)
            : nuevoNombrePerfil
              ? targetAccount.screens.find(
                  (s) =>
                    s.profileName.toLowerCase() ===
                    nuevoNombrePerfil.trim().toLowerCase(),
                )
              : targetAccount.screens[0];

          if (!targetScreen) {
            return {
              ok: false,
              action: "No se pudo editar la suscripción",
              summary: "No se encontró el perfil indicado en la cuenta destino.",
            };
          }

          data.activeAccountId = targetAccount.id;
          data.screenId = targetScreen.id;
          if (targetAccount.serviceId) {
            data.serviceId = targetAccount.serviceId;
          }
          details.push(
            `Asignación: ${targetAccount.email} · ${targetScreen.profileName}`,
          );
        }

        if (nuevaFechaVencimiento) {
          const parsedDate = parseIsoDay(nuevaFechaVencimiento);
          if (!parsedDate) {
            return {
              ok: false,
              action: "No se pudo editar la suscripción",
              summary: "nuevaFechaVencimiento debe tener formato AAAA-MM-DD.",
            };
          }
          data.expirationDate = parsedDate;
          data.status = parsedDate < startOfDay(new Date()) ? "EXPIRED" : "ACTIVE";
          details.push(
            `Vencimiento corregido: ${formatDate(parsedDate.toISOString())}`,
          );
        }

        if (Object.keys(data).length === 0) {
          return {
            ok: false,
            action: "Sin cambios",
            summary: "Indica qué campo deseas cambiar (cuenta, perfil o fecha de vencimiento).",
          };
        }

        await prisma.subscription.update({
          where: { id: sub.id },
          data,
        });

        return {
          ok: true,
          action: "Suscripción actualizada",
          summary: `Se actualizó la suscripción de ${sub.service.serviceName} de ${sub.client.clientName}.`,
          details,
          recordId: sub.id,
          subscriptionId: sub.id,
        };
      },
      toModelOutput: ({ output }) => ({
        type: "json",
        value: {
          ok: output.ok,
          resumen: output.summary,
          candidatos: output.candidates ?? null,
          suscripcionId: output.subscriptionId ?? null,
        },
      }),
    }),

    marcarRecordatorioSuscripcion: tool({
      description:
        "Marca o desmarca una suscripción como 'Recordatorio enviado' en la cola Por cobrar.",
      inputSchema: z.object({
        suscripcionId: z.string().optional(),
        clienteNombre: z.string().optional(),
        servicioNombre: z.string().optional(),
        recordado: z
          .boolean()
          .default(true)
          .describe("true para marcar como recordado, false para quitar la marca."),
      }),
      execute: async ({
        suscripcionId,
        clienteNombre,
        servicioNombre,
        recordado,
      }): Promise<AgentActionResult> => {
        const resolved = await resolveSubscription(userId, {
          subscriptionId: suscripcionId,
          clientName: clienteNombre,
          serviceName: servicioNombre,
        });
        if (!resolved.ok) {
          return {
            ok: false,
            action: "No se pudo actualizar el recordatorio",
            summary: resolved.error,
            candidates: resolved.candidates,
          };
        }

        await prisma.subscription.update({
          where: { id: resolved.record.id },
          data: { reminderSentAt: recordado ? new Date() : null },
        });

        return {
          ok: true,
          action: recordado ? "Recordatorio marcado" : "Recordatorio desmarcado",
          summary: `${resolved.record.client.clientName} (${resolved.record.service.serviceName}) ${
            recordado
              ? "fue marcado como recordatorio enviado."
              : "volvió a quedar pendiente de recordar."
          }`,
          recordId: resolved.record.id,
          subscriptionId: resolved.record.id,
        };
      },
      toModelOutput: ({ output }) => ({
        type: "json",
        value: {
          ok: output.ok,
          resumen: output.summary,
          candidatos: output.candidates ?? null,
        },
      }),
    }),

    eliminarSuscripcion: tool({
      description:
        "Elimina permanentemente una suscripción (las ventas históricas se conservan). Requiere confirmación del usuario.",
      inputSchema: z.object({
        suscripcionId: z.string().optional(),
        clienteNombre: z.string().optional(),
        servicioNombre: z.string().optional(),
      }),
      execute: async ({
        suscripcionId,
        clienteNombre,
        servicioNombre,
      }): Promise<AgentActionResult> => {
        const resolved = await resolveSubscription(userId, {
          subscriptionId: suscripcionId,
          clientName: clienteNombre,
          serviceName: servicioNombre,
        });
        if (!resolved.ok) {
          return {
            ok: false,
            action: "No se pudo eliminar la suscripción",
            summary: resolved.error,
            candidates: resolved.candidates,
          };
        }

        await prisma.subscription.delete({ where: { id: resolved.record.id } });
        return {
          ok: true,
          action: "Suscripción eliminada",
          summary: `Se eliminó la suscripción de ${resolved.record.service.serviceName} de ${resolved.record.client.clientName}.`,
          recordId: resolved.record.id,
        };
      },
      toModelOutput: ({ output }) => ({
        type: "json",
        value: {
          ok: output.ok,
          resumen: output.summary,
          candidatos: output.candidates ?? null,
        },
      }),
    }),

    // =========================================================================
    // FASE 3: FINANZAS (VENTAS Y COSTOS), CUENTAS EXISTENTES Y PANTALLAS
    // =========================================================================

    listarVentas: tool({
      description:
        "Lista las ventas registradas (nuevas suscripciones y renovaciones) en un rango de fechas, filtrables por cliente o servicio.",
      inputSchema: z.object({
        cliente: z.string().optional().describe("Nombre del cliente, búsqueda parcial."),
        servicio: z.string().optional().describe("Nombre del servicio, búsqueda parcial."),
        incluirAnuladas: z.boolean().optional().describe("Por defecto false (solo vigentes)."),
        ...dateRangeInput,
        limite: limitInput(200),
      }),
      execute: async ({
        cliente,
        servicio,
        incluirAnuladas,
        desde,
        hasta,
        limite,
      }) => {
        const { from, to, toExclusive } = dayRange(
          desde ?? `${currentMonth()}-01`,
          hasta ?? dayOf(new Date()),
        );
        const where = {
          userId,
          ...(!incluirAnuladas && { voidedAt: null }),
          ...(cliente && { clientName: contains(cliente) }),
          ...(servicio && { serviceName: contains(servicio) }),
          soldAt: {
            gte: dayStart(toDay(from)!),
            lt: dayStart(toDay(toExclusive)!),
          },
        };

        const [sales, aggregate] = await Promise.all([
          prisma.sale.findMany({
            where,
            select: {
              id: true,
              clientName: true,
              serviceName: true,
              kind: true,
              grossBs: true,
              grossUsdt: true,
              rate: true,
              soldAt: true,
              voidedAt: true,
            },
            orderBy: { soldAt: "desc" },
            take: limite ?? 50,
          }),
          prisma.sale.aggregate({
            where: { ...where, voidedAt: null },
            _sum: { grossBs: true, grossUsdt: true },
            _count: { _all: true },
          }),
        ]);

        return {
          desde: toDay(from)!,
          hasta: toDay(to)!,
          total: aggregate._count._all,
          totalBs: (aggregate._sum.grossBs ?? 0) / 100,
          totalUsdt: (aggregate._sum.grossUsdt ?? 0) / 100,
          rows: sales.map((sale) => ({
            id: sale.id,
            clientName: sale.clientName,
            serviceName: sale.serviceName,
            kind: sale.kind,
            grossBs: sale.grossBs / 100,
            grossUsdt: sale.grossUsdt / 100,
            rate: Number(sale.rate),
            soldAt: sale.soldAt.toISOString(),
            voidedAt: sale.voidedAt?.toISOString() ?? null,
          })),
        };
      },
      toModelOutput: ({ output }) => ({
        type: "json",
        value: {
          desde: output.desde,
          hasta: output.hasta,
          totalVigentes: output.total,
          totalBs: output.totalBs,
          totalUsdt: output.totalUsdt,
          filas: output.rows.slice(0, MODEL_ROW_LIMIT).map((row) => ({
            id: row.id,
            fecha: row.soldAt.slice(0, 10),
            cliente: row.clientName,
            servicio: row.serviceName,
            tipo: row.kind === "RENEWAL" ? "Renovación" : "Nueva",
            montoBs: row.grossBs,
            montoUsdt: row.grossUsdt,
            anulada: Boolean(row.voidedAt),
          })),
        },
      }),
    }),

    registrarCosto: tool({
      description:
        "Registra un nuevo costo o gasto operativo en Finanzas (en Bs o USDT, convertido a tasa Binance o manual). Requiere confirmación del usuario.",
      inputSchema: z.object({
        monto: z.number().positive().describe("Monto pagado (ej. 8.5)."),
        moneda: z.enum(["BS", "USDT"]).describe("Moneda original del pago."),
        concepto: z
          .string()
          .trim()
          .optional()
          .describe("Descripción breve (ej. 'Compra cuenta Netflix', 'Renovación proveedor')."),
        servicioNombre: z.string().optional().describe("Servicio asociado (opcional)."),
        cuentaId: z.string().optional().describe("ID de cuenta asociada (opcional)."),
        correoCuenta: z.string().optional().describe("Correo de cuenta asociada (opcional)."),
        tasaUsdt: z.number().positive().optional().describe("Tasa manual Bs/USDT (opcional)."),
      }),
      execute: async (input): Promise<AgentActionResult> => {
        const plan = await planRecordCost(userId, input);
        if (!plan.ok) {
          return {
            ok: false,
            action: "No se pudo registrar el costo",
            summary: plan.error,
            candidates: plan.candidates,
          };
        }

        const created = await prisma.cost.create({
          data: plan.costPayload,
          select: { id: true, note: true, amountBs: true, amountUsdt: true },
        });

        return {
          ok: true,
          action: "Costo registrado",
          summary: `Se registró el costo "${created.note ?? "Costo"}" por ${formatBsCents(created.amountBs)} (${formatUsdtCents(created.amountUsdt)}).`,
          recordId: created.id,
        };
      },
      toModelOutput: ({ output }) => ({
        type: "json",
        value: {
          ok: output.ok,
          resumen: output.summary,
          candidatos: output.candidates ?? null,
          costoId: output.recordId ?? null,
        },
      }),
    }),

    anularVenta: tool({
      description:
        "Anula lógicamente una venta registrada en Finanzas (marca voidedAt sin borrar el historial). Requiere confirmación del usuario.",
      inputSchema: z.object({
        ventaId: z.string().min(1).describe("ID interno de la venta (obtenido con listarVentas)."),
      }),
      execute: async ({ ventaId }): Promise<AgentActionResult> => {
        const sale = await prisma.sale.findFirst({
          where: { id: ventaId, userId },
          select: {
            id: true,
            clientName: true,
            serviceName: true,
            grossBs: true,
            voidedAt: true,
          },
        });
        if (!sale) {
          return {
            ok: false,
            action: "Venta no encontrada",
            summary: "No se encontró esa venta.",
          };
        }
        if (sale.voidedAt) {
          return {
            ok: false,
            action: "Venta ya anulada",
            summary: "Esa venta ya se encontraba anulada.",
          };
        }

        await prisma.sale.update({
          where: { id: sale.id },
          data: { voidedAt: new Date() },
        });
        return {
          ok: true,
          action: "Venta anulada",
          summary: `Se anuló la venta de ${sale.serviceName} para ${sale.clientName} (${formatBsCents(sale.grossBs)}).`,
          recordId: sale.id,
        };
      },
      toModelOutput: ({ output }) => ({
        type: "json",
        value: { ok: output.ok, resumen: output.summary },
      }),
    }),

    anularCosto: tool({
      description:
        "Anula lógicamente un costo registrado en Finanzas (marca voidedAt sin borrar el historial). Requiere confirmación del usuario.",
      inputSchema: z.object({
        costoId: z.string().min(1).describe("ID interno del costo (obtenido con listarCostos)."),
      }),
      execute: async ({ costoId }): Promise<AgentActionResult> => {
        const cost = await prisma.cost.findFirst({
          where: { id: costoId, userId },
          select: {
            id: true,
            note: true,
            serviceName: true,
            amountBs: true,
            voidedAt: true,
          },
        });
        if (!cost) {
          return {
            ok: false,
            action: "Costo no encontrado",
            summary: "No se encontró ese costo.",
          };
        }
        if (cost.voidedAt) {
          return {
            ok: false,
            action: "Costo ya anulado",
            summary: "Ese costo ya se encontraba anulado.",
          };
        }

        await prisma.cost.update({
          where: { id: cost.id },
          data: { voidedAt: new Date() },
        });
        return {
          ok: true,
          action: "Costo anulado",
          summary: `Se anuló el costo "${cost.note ?? "Costo"}" (${formatBsCents(cost.amountBs)}).`,
          recordId: cost.id,
        };
      },
      toModelOutput: ({ output }) => ({
        type: "json",
        value: { ok: output.ok, resumen: output.summary },
      }),
    }),

    renovarCuenta: tool({
      description:
        "Extiende la fecha de vencimiento de una cuenta matriz existente (sin tocar su contraseña) y opcionalmente registra el costo de renovación en Finanzas. Si registra costo requiere confirmación del usuario.",
      inputSchema: z.object({
        cuentaId: z.string().optional(),
        correoCuenta: z.string().optional(),
        servicioNombre: z.string().optional(),
        dias: z.number().int().min(1).max(365).optional(),
        meses: z.number().int().min(1).max(12).optional(),
        fechaVencimiento: z.string().optional().describe("Fecha exacta AAAA-MM-DD."),
        registrarCosto: z
          .boolean()
          .optional()
          .describe("true para registrar también el costo de la renovación."),
        montoCosto: z.number().positive().optional(),
        monedaCosto: z.enum(["BS", "USDT"]).optional(),
        tasaUsdt: z.number().positive().optional(),
      }),
      execute: async (input): Promise<AgentActionResult> => {
        const plan = await planRenewAccount(userId, input);
        if (!plan.ok) {
          return {
            ok: false,
            action: "No se pudo renovar la cuenta",
            summary: plan.error,
            candidates: plan.candidates,
          };
        }

        const updated = await executeRenewAccount(plan);
        return {
          ok: true,
          action: "Cuenta renovada",
          summary: `Se extendió el vencimiento de la cuenta de ${plan.account.service?.serviceName ?? "streaming"} hasta el ${formatDate(updated.expirationDate.toISOString())}.`,
          details: [
            `Cuenta: ${updated.email}`,
            ...(plan.costPayload
              ? [
                  `Costo registrado: ${formatBsCents(plan.costPayload.amountBs)} (${formatUsdtCents(plan.costPayload.amountUsdt)})`,
                ]
              : []),
          ],
          recordId: updated.id,
        };
      },
      toModelOutput: ({ output }) => ({
        type: "json",
        value: {
          ok: output.ok,
          resumen: output.summary,
          candidatos: output.candidates ?? null,
          cuentaId: output.recordId ?? null,
        },
      }),
    }),

    crearPantalla: tool({
      description:
        "Crea una nueva pantalla/perfil en una cuenta activa existente (máximo 5 por cuenta). Si no se indica PIN, se genera uno aleatorio de 4 dígitos.",
      inputSchema: z.object({
        cuentaId: z.string().optional(),
        correoCuenta: z.string().optional(),
        nombrePerfil: z.string().trim().min(1).describe("Nombre del perfil (ej. 'Perfil 5', 'Kids')."),
        pin: z
          .string()
          .regex(/^\d{4}$/, "El PIN debe tener exactamente 4 dígitos")
          .optional()
          .describe("PIN opcional de 4 dígitos; si se omite se genera uno automáticamente."),
      }),
      execute: async ({
        cuentaId,
        correoCuenta,
        nombrePerfil,
        pin,
      }): Promise<AgentActionResult> => {
        const accRes = await resolveActiveAccount(userId, {
          activeAccountId: cuentaId,
          accountEmail: correoCuenta,
        });
        if (!accRes.ok) {
          return {
            ok: false,
            action: "No se pudo crear el perfil",
            summary: accRes.error,
            candidates: accRes.candidates,
          };
        }
        if (accRes.record.screens.length >= 5) {
          return {
            ok: false,
            action: "Límite alcanzado",
            summary: "Esta cuenta ya tiene el máximo de 5 pantallas.",
          };
        }

        const pinNumber = pin ? Number(pin) : generateRandomPin();
        const created = await prisma.screen.create({
          data: {
            profileName: nombrePerfil.trim(),
            profilePIN: pinNumber,
            activeAccountId: accRes.record.id,
          },
          select: { id: true, profileName: true },
        });

        return {
          ok: true,
          action: "Perfil creado",
          summary: `Se creó el perfil "${created.profileName}" en la cuenta de ${accRes.record.service?.serviceName ?? "streaming"}.`,
          details: [
            `Cuenta: ${accRes.record.email}`,
            pin ? "PIN personalizado guardado." : "Se generó un PIN de 4 dígitos automáticamente (visible en Correos Activos).",
          ],
          recordId: created.id,
        };
      },
      toModelOutput: ({ output }) => ({
        type: "json",
        value: {
          ok: output.ok,
          resumen: output.summary,
          candidatos: output.candidates ?? null,
          pantallaId: output.recordId ?? null,
        },
      }),
    }),

    editarPantalla: tool({
      description:
        "Renombra un perfil/pantalla existente y/o actualiza su PIN de 4 dígitos.",
      inputSchema: z.object({
        pantallaId: z.string().optional(),
        cuentaId: z.string().optional(),
        correoCuenta: z.string().optional(),
        nombreActual: z.string().optional(),
        nuevoNombre: z.string().trim().min(1).optional(),
        nuevoPin: z
          .string()
          .regex(/^\d{4}$/, "El PIN debe tener exactamente 4 dígitos")
          .optional(),
      }),
      execute: async ({
        pantallaId,
        cuentaId,
        correoCuenta,
        nombreActual,
        nuevoNombre,
        nuevoPin,
      }): Promise<AgentActionResult> => {
        if (!nuevoNombre && !nuevoPin) {
          return {
            ok: false,
            action: "Sin cambios",
            summary: "Indica un nuevo nombre o un nuevo PIN de 4 dígitos.",
          };
        }

        let targetId = pantallaId?.trim();
        let targetName = nombreActual?.trim() ?? "";

        if (targetId) {
          const found = await prisma.screen.findFirst({
            where: { id: targetId, activeAccount: { userId } },
            select: { id: true, profileName: true },
          });
          if (!found) {
            return {
              ok: false,
              action: "Perfil no encontrado",
              summary: "No se encontró el perfil especificado.",
            };
          }
          targetName = found.profileName;
        } else {
          const accRes = await resolveActiveAccount(userId, {
            activeAccountId: cuentaId,
            accountEmail: correoCuenta,
          });
          if (!accRes.ok) {
            return {
              ok: false,
              action: "No se pudo editar el perfil",
              summary: accRes.error,
              candidates: accRes.candidates,
            };
          }
          const found = accRes.record.screens.find(
            (s) =>
              nombreActual &&
              s.profileName.toLowerCase() === nombreActual.trim().toLowerCase(),
          );
          if (!found) {
            return {
              ok: false,
              action: "Perfil no encontrado",
              summary: "No encontré ese perfil en la cuenta indicada.",
            };
          }
          targetId = found.id;
          targetName = found.profileName;
        }

        const updated = await prisma.screen.update({
          where: { id: targetId },
          data: {
            ...(nuevoNombre && { profileName: nuevoNombre.trim() }),
            ...(nuevoPin && { profilePIN: Number(nuevoPin) }),
          },
          select: { id: true, profileName: true },
        });

        return {
          ok: true,
          action: "Perfil actualizado",
          summary: `Se actualizó el perfil "${targetName}" → "${updated.profileName}".`,
          recordId: updated.id,
        };
      },
      toModelOutput: ({ output }) => ({
        type: "json",
        value: {
          ok: output.ok,
          resumen: output.summary,
          candidatos: output.candidates ?? null,
          pantallaId: output.recordId ?? null,
        },
      }),
    }),

    eliminarPantalla: tool({
      description:
        "Elimina un perfil/pantalla de una cuenta activa. Requiere confirmación del usuario.",
      inputSchema: z.object({
        pantallaId: z.string().min(1).describe("ID interno de la pantalla (obtenido con listarCuentas)."),
      }),
      execute: async ({ pantallaId }): Promise<AgentActionResult> => {
        const screen = await prisma.screen.findFirst({
          where: { id: pantallaId, activeAccount: { userId } },
          select: {
            id: true,
            profileName: true,
            _count: { select: { subscriptions: true } },
          },
        });
        if (!screen) {
          return {
            ok: false,
            action: "Perfil no encontrado",
            summary: "No se encontró el perfil especificado.",
          };
        }

        await prisma.screen.delete({ where: { id: screen.id } });
        return {
          ok: true,
          action: "Perfil eliminado",
          summary: `Se eliminó el perfil "${screen.profileName}" (${screen._count.subscriptions} suscripción(es) asociada(s)).`,
          recordId: screen.id,
        };
      },
      toModelOutput: ({ output }) => ({
        type: "json",
        value: { ok: output.ok, resumen: output.summary },
      }),
    }),

    // =========================================================================
    // FASE 4: OPERACIONES AVANZADAS EN LOTE
    // =========================================================================

    migrarClientesDeCuenta: tool({
      description:
        "Migra en lote las suscripciones vigentes de una cuenta matriz (por ejemplo, caída o vencida) hacia pantallas libres de otras cuentas activas del mismo servicio. Requiere confirmación del usuario.",
      inputSchema: z.object({
        cuentaOrigenId: z.string().optional().describe("ID interno de la cuenta origen."),
        correoCuentaOrigen: z
          .string()
          .optional()
          .describe("Correo de la cuenta origen si el usuario lo indicó."),
        incluirExpiradas: z
          .boolean()
          .optional()
          .describe("Por defecto false (solo migra suscripciones vigentes/por vencer)."),
      }),
      execute: async (input): Promise<AgentActionResult> => {
        const plan = await planAccountMigration(userId, input);
        if (!plan.ok) {
          return {
            ok: false,
            action: "No se pudo migrar la cuenta",
            summary: plan.error,
            candidates: plan.candidates,
          };
        }

        const movedCount = await executeAccountMigration(plan);
        return {
          ok: true,
          action: "Migración completada",
          summary: `Se migraron ${movedCount} suscripción(es) de ${plan.source.service?.serviceName ?? "streaming"} a pantallas libres.`,
          details: [
            ...plan.moves.map(
              (m) => `${m.clientName} → ${m.toAccountEmail} (${m.toProfileName})`,
            ),
            ...(plan.unplaced.length > 0
              ? [`Sin cupo libre: ${plan.unplaced.join(", ")}`]
              : []),
          ],
        };
      },
      toModelOutput: ({ output }) => ({
        type: "json",
        value: {
          ok: output.ok,
          resumen: output.summary,
          candidatos: output.candidates ?? null,
        },
      }),
    }),

    marcarRecordatoriosEnLote: tool({
      description:
        "Marca o desmarca como 'Recordatorio enviado' en lote a las suscripciones por vencer y/o vencidas (opcionalmente filtradas por servicio).",
      inputSchema: z.object({
        estado: z
          .enum(["POR_VENCER", "VENCIDA", "AMBOS"])
          .default("AMBOS")
          .describe("Qué suscripciones incluir."),
        servicio: z
          .string()
          .optional()
          .describe("Filtrar por nombre del servicio (opcional)."),
        recordado: z
          .boolean()
          .default(true)
          .describe("true para marcar como recordadas, false para limpiar la marca."),
      }),
      execute: async ({
        estado,
        servicio,
        recordado,
      }): Promise<AgentActionResult> => {
        const candidates = await prisma.subscription.findMany({
          where: {
            userId,
            ...(servicio && { service: { serviceName: contains(servicio) } }),
          },
          select: {
            id: true,
            status: true,
            expirationDate: true,
            reminderSentAt: true,
          },
        });

        const targetIds = candidates
          .filter((sub) => {
            const derived = getDerivedStatus(sub);
            if (estado === "POR_VENCER") return derived === "NEAR_EXPIRATION";
            if (estado === "VENCIDA") return derived === "EXPIRED";
            return derived === "NEAR_EXPIRATION" || derived === "EXPIRED";
          })
          .filter((sub) => (recordado ? !sub.reminderSentAt : !!sub.reminderSentAt))
          .map((sub) => sub.id);

        if (targetIds.length === 0) {
          return {
            ok: true,
            action: "Sin suscripciones por actualizar",
            summary: recordado
              ? "Todas las suscripciones en ese filtro ya estaban marcadas como recordadas (o no hay pendientes)."
              : "No había marcas de recordatorio activas en ese filtro.",
          };
        }

        await prisma.subscription.updateMany({
          where: { id: { in: targetIds }, userId },
          data: { reminderSentAt: recordado ? new Date() : null },
        });

        return {
          ok: true,
          action: recordado
            ? "Recordatorios marcados en lote"
            : "Recordatorios desmarcados en lote",
          summary: `Se actualizaron ${targetIds.length} suscripción(es)${servicio ? ` de ${servicio}` : ""}.`,
        };
      },
      toModelOutput: ({ output }) => ({
        type: "json",
        value: { ok: output.ok, resumen: output.summary },
      }),
    }),
  };
}

export type AssistantTools = ReturnType<typeof createAssistantTools>;

export function createAssistantToolApprovals(
  userId: string,
): ToolApprovalConfiguration<AssistantTools, unknown> {
  return {
    eliminarCliente: async ({ clienteId, nombre }) => {
      const resolved = await resolveClient(userId, {
        clientId: clienteId,
        clientName: nombre,
      });
      if (!resolved.ok) {
        return { type: "denied", reason: resolved.error };
      }
      const subs = resolved.record._count.subscriptions;
      return {
        type: "user-approval",
        reason: `Eliminar al cliente "${resolved.record.clientName}"${
          subs > 0
            ? ` junto con ${subs} suscripción(es) asociada(s). Esta acción no se puede deshacer.`
            : ". Esta acción no se puede deshacer."
        }`,
      };
    },

    eliminarServicio: async ({ servicioId, nombre }) => {
      const resolved = await resolveService(userId, {
        serviceId: servicioId,
        serviceName: nombre,
      });
      if (!resolved.ok) {
        return { type: "denied", reason: resolved.error };
      }
      const { activeAccounts, subscriptions } = resolved.record._count;
      return {
        type: "user-approval",
        reason: `Eliminar el servicio "${resolved.record.serviceName}" (${activeAccounts} cuenta(s) vinculada(s) quedarán sin servicio y ${subscriptions} suscripción(es) asociada(s) se eliminarán en cascada).`,
      };
    },

    crearSuscripcion: async (input) => {
      const plan = await planCreateSubscription(userId, input);
      if (!plan.ok) {
        return { type: "denied", reason: plan.error };
      }
      return { type: "user-approval", reason: plan.previewText };
    },

    renovarSuscripcion: async (input) => {
      const plan = await planRenewSubscription(userId, input);
      if (!plan.ok) {
        return { type: "denied", reason: plan.error };
      }
      return { type: "user-approval", reason: plan.previewText };
    },

    eliminarSuscripcion: async ({
      suscripcionId,
      clienteNombre,
      servicioNombre,
    }) => {
      const resolved = await resolveSubscription(userId, {
        subscriptionId: suscripcionId,
        clientName: clienteNombre,
        serviceName: servicioNombre,
      });
      if (!resolved.ok) {
        return { type: "denied", reason: resolved.error };
      }
      const sub = resolved.record;
      return {
        type: "user-approval",
        reason: `Eliminar la suscripción de ${sub.service.serviceName} de ${sub.client.clientName} (${sub.activeAccount.email} · ${sub.screen.profileName}). Las ventas ya registradas en Finanzas se conservarán.`,
      };
    },

    registrarCosto: async (input) => {
      const plan = await planRecordCost(userId, input);
      if (!plan.ok) {
        return { type: "denied", reason: plan.error };
      }
      return { type: "user-approval", reason: plan.previewText };
    },

    anularVenta: async ({ ventaId }) => {
      const sale = await prisma.sale.findFirst({
        where: { id: ventaId, userId },
        select: {
          clientName: true,
          serviceName: true,
          grossBs: true,
          grossUsdt: true,
          soldAt: true,
          voidedAt: true,
        },
      });
      if (!sale) {
        return { type: "denied", reason: "No se encontró esa venta." };
      }
      if (sale.voidedAt) {
        return { type: "denied", reason: "Esa venta ya estaba anulada." };
      }
      return {
        type: "user-approval",
        reason: `Anular la venta de ${sale.serviceName} para ${sale.clientName} del ${formatDate(sale.soldAt.toISOString())} por ${formatBsCents(sale.grossBs)} (${formatUsdtCents(sale.grossUsdt)}). Se excluirá de las ganancias del mes.`,
      };
    },

    anularCosto: async ({ costoId }) => {
      const cost = await prisma.cost.findFirst({
        where: { id: costoId, userId },
        select: {
          note: true,
          serviceName: true,
          amountBs: true,
          amountUsdt: true,
          incurredAt: true,
          voidedAt: true,
        },
      });
      if (!cost) {
        return { type: "denied", reason: "No se encontró ese costo." };
      }
      if (cost.voidedAt) {
        return { type: "denied", reason: "Ese costo ya estaba anulado." };
      }
      return {
        type: "user-approval",
        reason: `Anular el costo "${cost.note ?? "Costo"}"${cost.serviceName ? ` (${cost.serviceName})` : ""} del ${formatDate(cost.incurredAt.toISOString())} por ${formatBsCents(cost.amountBs)} (${formatUsdtCents(cost.amountUsdt)}).`,
      };
    },

    renovarCuenta: async (input) => {
      const plan = await planRenewAccount(userId, input);
      if (!plan.ok) {
        return { type: "denied", reason: plan.error };
      }
      // Require confirmation when recording a financial cost; allow date-only updates directly
      if (plan.costPayload) {
        return { type: "user-approval", reason: plan.previewText };
      }
      return "not-applicable";
    },

    eliminarPantalla: async ({ pantallaId }) => {
      const screen = await prisma.screen.findFirst({
        where: { id: pantallaId, activeAccount: { userId } },
        select: {
          profileName: true,
          activeAccount: { select: { email: true } },
          _count: { select: { subscriptions: true } },
        },
      });
      if (!screen) {
        return { type: "denied", reason: "No se encontró ese perfil." };
      }
      return {
        type: "user-approval",
        reason: `Eliminar el perfil "${screen.profileName}" de ${screen.activeAccount.email}${
          screen._count.subscriptions > 0
            ? ` (también eliminará ${screen._count.subscriptions} suscripción(es) asociada(s)).`
            : "."
        }`,
      };
    },

    migrarClientesDeCuenta: async (input) => {
      const plan = await planAccountMigration(userId, input);
      if (!plan.ok) {
        return { type: "denied", reason: plan.error };
      }
      return { type: "user-approval", reason: plan.previewText };
    },
  };
}
