/**
 * Inbound Bridge Function
 *
 * Triggered when someone calls a rep's Twilio DID.
 * Bridges the PSTN call to the rep's registered SIP endpoint (UniFi G3).
 *
 * Voice URL on each DID:
 *   https://your-domain.twil.io/inbound-bridge?rep=jane
 */

exports.handler = function (context, event, callback) {
  const twiml = new Twilio.twiml.VoiceResponse();

  // --- Option A: rep passed as query param on Voice URL (simplest) ---
  const repFromQuery = event.rep;

  // --- Option B: map by dialed DID ---
  const DID_TO_REP = {
    // '+17061234567': 'jane',
    // '+17069876543': 'bob',
  };
  const repFromDid = DID_TO_REP[event.To];

  const rep = repFromQuery || repFromDid;

  if (!rep) {
    twiml.say(
      { voice: 'Polly.Joanna' },
      'We were unable to route your call. Please try again later.'
    );
    return callback(null, twiml);
  }

  // IMPORTANT: Use the localized (.us1.) domain, not the base domain
  const SIP_DOMAIN = context.SIP_DOMAIN || 'yourcompany.sip.us1.twilio.com';

  // Get the deployed functions domain for the action URL
  const FUNCTIONS_DOMAIN = context.DOMAIN_NAME || 'your-domain.twil.io';

  const dial = twiml.dial({
    timeout: 25,
    answerOnBridge: true,
    callerId: event.From,
    action: `https://${FUNCTIONS_DOMAIN}/dial-status`,
    method: 'POST',
  });

  dial.sip(`sip:${rep}@${SIP_DOMAIN}`);

  return callback(null, twiml);
};
