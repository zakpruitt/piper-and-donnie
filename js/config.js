/* ------------------------------------------------------------------
   Everything you're likely to want to change lives in this file.
------------------------------------------------------------------- */
window.SITE = {
  // Wedding date + start time, e.g. "2027-10-09T17:00:00-05:00".
  // Leave "" until it's set: the site shows "Date to be announced"
  // and hides the countdown.
  date: "",

  // Optional line under the RSVP heading, e.g. "Kindly reply by August 1".
  rsvpBy: "",

  // Guests type this to open the RSVP form (not case sensitive).
  // Leave "" for no password. This is a friendly gate, not real security.
  passcode: "lafayette",

  // Where RSVPs get sent. Paste the Web App URL from google-apps-script.gs
  // (a Formspree-style JSON endpoint works too).
  // While this is "", the form runs in preview mode and saves nothing.
  endpoint: "",

  // Largest party one RSVP can claim.
  maxParty: 8,
};
