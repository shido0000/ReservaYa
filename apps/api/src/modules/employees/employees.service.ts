import { Prisma } from '@prisma/client'
import { AppError } from '../../lib/errors'
import type { Paginated } from '../../lib/pagination'
import { paginated } from '../../lib/pagination'
import { prisma } from '../../lib/prisma'
import type { CreateEmployeeInput, UpdateEmployeeInput } from './employees.schemas'

export async function list(
  businessId: string,
  options: { isActive?: boolean; skip: number; take: number; page: number; pageSize: number },
): Promise<Paginated<unknown>> {
  const where: Prisma.EmployeeWhereInput = {
    businessId,
    ...(options.isActive !== undefined ? { isActive: options.isActive } : {}),
  }

  const [items, total] = await Promise.all([
    prisma.employee.findMany({
      where,
      skip: options.skip,
      take: options.take,
      orderBy: { name: 'asc' },
    }),
    prisma.employee.count({ where }),
  ])

  return paginated(items, total, options.page, options.pageSize)
}

export async function get(businessId: string, id: string) {
  const employee = await prisma.employee.findFirst({ where: { id, businessId } })
  if (!employee) throw AppError.notFound('Empleado no encontrado')
  return employee
}

export async function create(businessId: string, input: CreateEmployeeInput) {
  return prisma.employee.create({ data: { ...input, businessId } })
}

export async function update(businessId: string, id: string, input: UpdateEmployeeInput) {
  await get(businessId, id)
  return prisma.employee.update({ where: { id }, data: input })
}

export async function remove(businessId: string, id: string) {
  const employee = await get(businessId, id)

  const [appointments, membership] = await Promise.all([
    prisma.appointment.count({ where: { employeeId: id } }),
    prisma.membership.findFirst({ where: { employeeId: id } }),
  ])

  if (appointments > 0 || membership) {
    return prisma.employee.update({
      where: { id },
      data: { isActive: false },
    })
  }

  await prisma.employee.delete({ where: { id } })
  return { ...employee, isActive: false, deleted: true }
}
