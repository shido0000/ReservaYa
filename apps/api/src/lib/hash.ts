import bcrypt from 'bcryptjs'

const PASSWORD_COST = 10
const TOKEN_COST = 10

export function hashPassword(password: string): Promise<string> {
  return bcrypt.hash(password, PASSWORD_COST)
}

export function verifyPassword(password: string, passwordHash: string): Promise<boolean> {
  return bcrypt.compare(password, passwordHash)
}

export function hashToken(token: string): Promise<string> {
  return bcrypt.hash(token, TOKEN_COST)
}

export function verifyTokenHash(token: string, tokenHash: string): Promise<boolean> {
  return bcrypt.compare(token, tokenHash)
}
