import test from "node:test"
import assert from "node:assert/strict"
import { normalizeEmail } from "../lib/registration"

test("normalizeEmail trims and lower-cases", () => {
  assert.equal(normalizeEmail("  John.Doe@LaserPowerInfra.COM "), "john.doe@laserpowerinfra.com")
})