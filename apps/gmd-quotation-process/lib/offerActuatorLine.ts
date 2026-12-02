// The actuator line and functionalities printed under an actuated item's description in the offer. Pure (no DB); the facts are in actuatorDisplay.ts.
import { ACT_FUNCTIONS, ACT_PRICE, actuatorFacts, type ActuatorItem } from "./actuatorDisplay";

export { ACT_FUNCTIONS };

/**
 * Everything printed under an actuated item's name in the offer (PDF and Excel), one entry per line: the actuator line, the
 * actuator price (selling portion, when known), then the functionalities. Null when the item is not actuated.
 */
export function offerActuatorLine(it: ActuatorItem): string | null {
  const f = actuatorFacts(it);
  if (!f) return null;
  return [f.line, ACT_PRICE.show && f.priceText && `${ACT_PRICE.label}: ${f.priceText} ${ACT_PRICE.suffix}`, ...f.functions].filter(Boolean).join("\n");
}

/** "Actuator: Rotork K150 @24 rpm | Gearbox: Viral VWESGA-80 (220:1) | Top flange: F25 | Operating time: 1.72 min", missing parts dropped; null when the item is not actuated. */
export const actuatorLine = (it: ActuatorItem): string | null => actuatorFacts(it)?.line ?? null;
