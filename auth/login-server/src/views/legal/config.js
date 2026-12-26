"use strict";

/**
 * Centralized Legal Configuration for FreeFireServer / KYZE
 * ==============================================================================
 * Central source of truth for all legal metadata, URLs, contacts, and route paths.
 * Review and update values here as legal entities or dates evolve.
 */

const BASE_DOMAIN = (process.env.BASE_DOMAIN || "zyron.site").trim();
const HUB_DOMAIN = (process.env.HUB_DOMAIN || `hub.${BASE_DOMAIN}`).trim();
const DOWNLOAD_DOMAIN = (process.env.DOWNLOAD_DOMAIN || `download.${BASE_DOMAIN}`).trim();
const AUTH_DOMAIN = (process.env.AUTH_DOMAIN || `auth.${BASE_DOMAIN}`).trim();
const CDN_DOMAIN = (process.env.CDN_DOMAIN || `cdn.${BASE_DOMAIN}`).trim();
const CDN_BASE = (process.env.PUBLIC_CDN_URL || `https://${CDN_DOMAIN}`).replace(/\/+$/, "");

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

  // Contact Information (Configurable via env)
  supportEmail: process.env.SUPPORT_EMAIL || `support@${BASE_DOMAIN}`,
  legalEmail: process.env.LEGAL_EMAIL || `legal@${BASE_DOMAIN}`,
  privacyEmail: process.env.PRIVACY_EMAIL || `privacy@${BASE_DOMAIN}`,
  discordUrl: "https://discord.gg/sxV9EzhMse",
  twitterUrl: "https://x.com/kyzedevs",

  // Domains & URLs
  downloadDomain: DOWNLOAD_DOMAIN,
  homeUrl: `https://${HUB_DOMAIN}`,
  downloadUrl: `https://${DOWNLOAD_DOMAIN}`,
  keysUrl: `https://${AUTH_DOMAIN}/keys`,
  loginUrl: `https://${AUTH_DOMAIN}/login`,
  registerUrl: `https://${AUTH_DOMAIN}/register`,
  logoUrl: `${CDN_BASE}/assets/branding/logo.png`,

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
