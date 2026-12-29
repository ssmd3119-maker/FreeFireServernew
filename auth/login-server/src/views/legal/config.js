"use strict";

/**
 * Centralized Legal Configuration for FreeFireServer / KYZE
 * ==============================================================================
 * Central source of truth for all legal metadata, URLs, contacts, and route paths.
 * Review and update values here as legal entities or dates evolve.
 */

module.exports = {
  appName: "FreeFireServer",
  brandName: "KYZE FreeFireServer",
  portalName: "KYZE SERVER",
  legalEntity: "Project KYZE / FreeFireServer Community",

  // Dates
  effectiveDate: "August 26, 2026",
  lastUpdated: "August 26, 2026",
  termsVersion: "2.4",
  privacyVersion: "2.4",
  cookiePolicyVersion: "2.4",

  // Contact Information (Configurable placeholders / real channels)
  supportEmail: "support@zyron.site",
  legalEmail: "legal@zyron.site",
  privacyEmail: "privacy@zyron.site",
  discordUrl: "https://discord.gg/sxV9EzhMse",
  twitterUrl: "https://x.com/kyzedevs",

  // Domains & URLs
  homeUrl: "/",
  downloadUrl: "/download",
  keysUrl: "/keys",
  loginUrl: "/login",
  registerUrl: "/register",
  logoUrl: "/assets/branding/logo.png",

  // Canonical Legal Routes
  routes: {
    terms: "/legal/terms-of-service",
    privacy: "/legal/privacy-policy",
    cookies: "/legal/cookie-policy",
  },

  // Jurisdiction & Governance notice
  governingJurisdiction:
    "Independent Open-Source Protocol Community Standards / Neutral Global Jurisdiction",
};
