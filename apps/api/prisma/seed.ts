import { PrismaClient, AppointmentStatus } from '@prisma/client'
import bcrypt from 'bcryptjs'

const prisma = new PrismaClient()

const APPOINTMENT_TARGET = 30
const PRO_CODE_COUNT = 100
const CODE_ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789'

const CLIENT_NAMES = [
  'Yanet Pérez',
  'Dayana Rodríguez',
  'Yusimí González',
  'Alejandro Fernández',
  'Maikel Díaz',
  'Yaima Hernández',
  'Osmany Álvarez',
  'Camila Torres',
  'Reinier Sánchez',
  'Lisandra Cruz',
]

const STATUS_ROTATION: AppointmentStatus[] = [
  AppointmentStatus.CONFIRMED,
  AppointmentStatus.PENDING,
  AppointmentStatus.CONFIRMED,
  AppointmentStatus.PENDING,
  AppointmentStatus.CANCELLED,
  AppointmentStatus.CONFIRMED,
  AppointmentStatus.PENDING,
  AppointmentStatus.CONFLICTED,
  AppointmentStatus.PENDING,
  AppointmentStatus.CONFIRMED,
]

function randomCode(length: number) {
  let out = ''
  for (let i = 0; i < length; i += 1) {
    out += CODE_ALPHABET[Math.floor(Math.random() * CODE_ALPHABET.length)]
  }
  return out
}

function uniqueCode(prefix: string, used: Set<string>) {
  let code = ''
  do {
    code = `${prefix}-${randomCode(4)}-2026`
  } while (used.has(code))
  used.add(code)
  return code
}

function randomPhone(used: Set<string>) {
  let phone = ''
  do {
    phone = `+53 5${String(Math.floor(Math.random() * 10_000_000)).padStart(7, '0')}`
  } while (used.has(phone))
  used.add(phone)
  return phone
}

function dayAt(base: Date, dayOffset: number, minutes: number) {
  const date = new Date(base)
  date.setDate(date.getDate() + dayOffset)
  date.setHours(Math.floor(minutes / 60), minutes % 60, 0, 0)
  return date
}

function dayOfWeek(base: Date, dayOffset: number) {
  const date = new Date(base)
  date.setDate(date.getDate() + dayOffset)
  return date.getDay()
}

function slotMinutesForDay(dayOfWeekValue: number) {
  if (dayOfWeekValue === 0) return []
  if (dayOfWeekValue === 6) return [9 * 60 + 30, 11 * 60, 12 * 60 + 30]
  return [10 * 60, 13 * 60, 16 * 60]
}

function overlaps(startA: Date, endA: Date, startB: Date, endB: Date) {
  return startA < endB && startB < endA
}

async function main() {
  console.log('🧹 Limpiando datos previos...')
  await prisma.appointment.deleteMany()
  await prisma.block.deleteMany()
  await prisma.schedule.deleteMany()
  await prisma.client.deleteMany()
  await prisma.service.deleteMany()
  await prisma.employee.deleteMany()
  await prisma.membership.deleteMany()
  await prisma.syncQueue.deleteMany()
  await prisma.auditLog.deleteMany()
  await prisma.subscription.deleteMany()
  await prisma.activationCode.deleteMany()
  await prisma.publicBookingToken.deleteMany()
  await prisma.refreshToken.deleteMany()
  await prisma.business.deleteMany()
  await prisma.user.deleteMany()

  console.log('👤 Creando usuario owner...')
  const passwordHash = await bcrypt.hash('Demo123!', 10)
  const owner = await prisma.user.create({
    data: {
      email: 'owner@demo.cu',
      passwordHash,
      name: 'Dueño Demo',
    },
  })

  console.log('🏢 Creando business...')
  const business = await prisma.business.create({
    data: {
      name: 'Barbería Demo',
      slug: 'barberia-demo',
      plan: 'PRO',
      ownerId: owner.id,
      currency: 'CUP',
      timezone: 'America/Havana',
      onboardedAt: new Date(), // el negocio demo ya pasó el onboarding
    },
  })

  await prisma.membership.create({
    data: {
      userId: owner.id,
      businessId: business.id,
      role: 'OWNER',
    },
  })

  console.log('💇 Creando employees...')
  const [carlos, ana, luis] = await Promise.all([
    prisma.employee.create({
      data: { businessId: business.id, name: 'Carlos', color: '#3B82F6' },
    }),
    prisma.employee.create({
      data: { businessId: business.id, name: 'Ana', color: '#10B981' },
    }),
    prisma.employee.create({
      data: { businessId: business.id, name: 'Luis', color: '#F59E0B' },
    }),
  ])
  const employees = [carlos, ana, luis]

  console.log('✂️ Creando services...')
  const serviceData = [
    { name: 'Corte', durationMin: 30, priceCUP: 500, priceUSD: 4 },
    { name: 'Barba', durationMin: 20, priceCUP: 300, priceUSD: 2.5 },
    { name: 'Corte+Barba', durationMin: 50, priceCUP: 700, priceUSD: 6 },
    { name: 'Tinte', durationMin: 60, priceCUP: 900, priceUSD: 7.5 },
    { name: 'Peinado', durationMin: 30, priceCUP: 400, priceUSD: 3 },
  ]
  const services = await Promise.all(
    serviceData.map((service) =>
      prisma.service.create({
        data: { businessId: business.id, ...service },
      }),
    ),
  )

  console.log('📅 Creando schedules (lun-vie 09:00-18:00, sáb 09:00-14:00)...')
  await prisma.schedule.createMany({
    data: [
      ...[1, 2, 3, 4, 5].map((dayOfWeekValue) => ({
        businessId: business.id,
        employeeId: null,
        dayOfWeek: dayOfWeekValue,
        openTime: '09:00',
        closeTime: '18:00',
      })),
      {
        businessId: business.id,
        employeeId: null,
        dayOfWeek: 6,
        openTime: '09:00',
        closeTime: '14:00',
      },
    ],
  })

  console.log('🚫 Creando blocks...')
  const now = new Date()
  const blocks = [
    {
      businessId: business.id,
      employeeId: carlos.id,
      startAt: dayAt(now, 1, 14 * 60),
      endAt: dayAt(now, 1, 16 * 60),
      reason: 'Capacitación interna',
    },
    {
      businessId: business.id,
      employeeId: ana.id,
      startAt: dayAt(now, 7, 9 * 60),
      endAt: dayAt(now, 7, 13 * 60),
      reason: 'Cita médica',
    },
  ]
  await prisma.block.createMany({ data: blocks })

  console.log('🧑‍🤝‍🧑 Creando clients...')
  const usedPhones = new Set<string>()
  const clients = await Promise.all(
    CLIENT_NAMES.map((name) =>
      prisma.client.create({
        data: {
          businessId: business.id,
          name,
          phone: randomPhone(usedPhones),
          notes: null,
          tags: [],
        },
      }),
    ),
  )

  console.log('🗓️ Creando appointments (distribuidos en los próximos 14 días)...')
  const appointmentsData: {
    businessId: string
    clientId: string
    employeeId: string
    serviceId: string
    startAt: Date
    durationMin: number
    status: AppointmentStatus
    priceCUP: number
    priceUSD: number
    clientMutationId: string
  }[] = []

  let rotation = 0

  for (let dayOffset = 1; dayOffset <= 14 && appointmentsData.length < APPOINTMENT_TARGET; dayOffset += 1) {
    const dayIndex = dayOffset - 1
    const slotMinutes = slotMinutesForDay(dayOfWeek(now, dayOffset))

    for (let slot = 0; slot < slotMinutes.length && appointmentsData.length < APPOINTMENT_TARGET; slot += 1) {
      const employee = employees[(dayIndex + slot) % employees.length]
      const service = services[(dayIndex * slotMinutes.length + slot) % services.length]
      const client = clients[(dayIndex * slotMinutes.length + slot) % clients.length]
      const status = STATUS_ROTATION[rotation % STATUS_ROTATION.length]
      rotation += 1

      const startAt = dayAt(now, dayOffset, slotMinutes[slot])
      const endAt = dayAt(now, dayOffset, slotMinutes[slot] + service.durationMin)

      const collidesWithBlock = blocks.some(
        (block) =>
          block.employeeId === employee.id &&
          overlaps(startAt, endAt, block.startAt, block.endAt),
      )
      if (collidesWithBlock) continue

      appointmentsData.push({
        businessId: business.id,
        clientId: client.id,
        employeeId: employee.id,
        serviceId: service.id,
        startAt,
        durationMin: service.durationMin,
        status,
        priceCUP: service.priceCUP,
        priceUSD: service.priceUSD,
        clientMutationId: `seed-appointment-${appointmentsData.length + 1}`,
      })
    }
  }

  await prisma.appointment.createMany({ data: appointmentsData })

  console.log('🔗 Creando PublicBookingToken...')
  await prisma.publicBookingToken.create({
    data: {
      businessId: business.id,
      slug: 'barberia-demo',
    },
  })

  console.log('🎫 Creando activation codes...')
  const usedCodes = new Set<string>()
  const proCodes = Array.from({ length: PRO_CODE_COUNT }, () => ({
    code: uniqueCode('PRO', usedCodes),
    plan: 'PRO' as const,
    durationDays: 30,
  }))
  const enterpriseCode = {
    code: uniqueCode('ENTERPRISE', usedCodes),
    plan: 'ENTERPRISE' as const,
    durationDays: 365,
  }
  await prisma.activationCode.createMany({ data: [...proCodes, enterpriseCode] })

  console.log('✅ Seed completado:')
  console.log('   - 1 usuario (owner@demo.cu / Demo123!)')
  console.log('   - 1 business (Barbería Demo, slug: barberia-demo, plan PRO)')
  console.log('   - 1 membership OWNER')
  console.log(`   - ${employees.length} employees`)
  console.log(`   - ${services.length} services`)
  console.log('   - 6 schedules (5 días semanales + sábado)')
  console.log(`   - ${blocks.length} blocks`)
  console.log(`   - ${clients.length} clients`)
  console.log(`   - ${appointmentsData.length} appointments en los próximos 14 días`)
  console.log('   - 1 public booking token (barberia-demo)')
  console.log(`   - ${PRO_CODE_COUNT + 1} activation codes (100 PRO + 1 ENTERPRISE)`)
}

main()
  .catch((error) => {
    console.error('❌ Seed falló:', error)
    process.exit(1)
  })
  .finally(async () => {
    await prisma.$disconnect()
  })
