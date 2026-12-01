import { getShelfInfo } from "../core/index.js";

export function webInfo() {
  return { ...getShelfInfo(), kind: "web" as const };
}
