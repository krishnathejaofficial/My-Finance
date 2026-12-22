/*
 * FinTrack website configuration
 * ------------------------------------------------------------
 * Paste your Google Apps Script Web App URL below (it ends with /exec).
 * Deploy > Manage deployments > copy "Web app URL".
 *
 * The admin app can also store the URL on the device from the
 * connection screen, but the customer payment page (pay.html)
 * ONLY reads it from here - so set it before publishing to Vercel.
 */
window.APP_CONFIG = {
  API_URL: 'https://script.google.com/macros/s/AKfycbwvcWoOVZH36MeHim6IJ4pc_mXu1u1K3_j-2zoLeFfUM0HMyxzl1an3J6_LjQeyTPI/exec',
  APP_NAME: 'FinTrack'
};
