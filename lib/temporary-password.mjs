import crypto from "node:crypto";

export function generateTemporaryPassword() {
  return crypto.randomBytes(24).toString("base64url");
}
