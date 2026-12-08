import { sanitizeText, sanitizePhone } from "./security";

const env = typeof import.meta !== "undefined" && import.meta.env ? import.meta.env : {};

const readPublicLegalField = (key, fallback = "", maxLength = 240) => {
  const raw = typeof env[key] === "string" ? env[key] : "";
  return sanitizeText(raw, { maxLength }) || fallback;
};

export const LEGAL_CONFIG = {
  entityName: readPublicLegalField("VITE_LEGAL_ENTITY_NAME", "PARKIT Technologies India Pvt. Ltd.", 120),
  physicalAddress: readPublicLegalField("VITE_LEGAL_PHYSICAL_ADDRESS", "", 240),
  privacyEmail: readPublicLegalField("VITE_LEGAL_PRIVACY_EMAIL", "", 160),
  dmcaAgentName: readPublicLegalField("VITE_DMCA_AGENT_NAME", "", 120),
  dmcaAgentEmail: readPublicLegalField("VITE_DMCA_AGENT_EMAIL", "", 160),
  dmcaAgentPhone: sanitizePhone(typeof env.VITE_DMCA_AGENT_PHONE === "string" ? env.VITE_DMCA_AGENT_PHONE : ""),
  dmcaRegistrationNumber: readPublicLegalField("VITE_DMCA_REGISTRATION_NUMBER", "", 80),
  minimumSignupAge: 13
};

export function hasConfiguredDmcaAgent() {
  return Boolean(
    LEGAL_CONFIG.dmcaAgentName &&
      LEGAL_CONFIG.dmcaAgentEmail &&
      LEGAL_CONFIG.physicalAddress
  );
}
