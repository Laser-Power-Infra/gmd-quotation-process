// Any email may self sign-up; new accounts wait for an admin.
// Stored in the existing User.role column; an admin approves by setting role to "user".
export const PENDING_ROLE = "pending"

export function normalizeEmail(email: string) {
  return email.trim().toLowerCase()
}