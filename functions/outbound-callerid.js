/**
 * Outbound Caller ID Function
 *
 * Triggered when a registered SIP endpoint (G3 desk phone) places an outbound call.
 * Twilio hits the SIP Domain's Voice URL with this function. We extract the SIP
 * username, look up the corresponding softphone number, and dial PSTN with that
 * number as the outbound caller ID.
 *
 * SIP Domain Voice URL:
 *   https://your-domain.twil.io/outbound-callerid
 *
 * Incoming event fields:
 *   event.From  — e.g., 'sip:jane@yourcompany.sip.us1.twilio.com'
 *   event.To    — e.g., 'sip:+15551234567@yourcompany.sip.us1.twilio.com'
 */

exports.handler = function (context, event, callback) {
  const twiml = new Twilio.twiml.VoiceResponse();

  // Map SIP username → outbound caller ID (the rep's softphone number).
  // These numbers must be verified in Twilio (Verified Caller IDs) or owned by Twilio.
  const USER_TO_CALLER_ID = {
    // jane: '+18281234567',
    // bob:  '+18439876543',
  };

  // Extract SIP username from From header: 'sip:jane@domain' → 'jane'
  const fromMatch = /sip:([^@]+)@/i.exec(event.From || '');
  const sipUser = fromMatch ? fromMatch[1] : null;

  const callerId = sipUser ? USER_TO_CALLER_ID[sipUser] : null;
  if (!callerId) {
    twiml.say(
      { voice: 'Polly.Joanna' },
      'Outbound calling is not configured for this extension. Please contact your administrator.'
    );
    return callback(null, twiml);
  }

  // Extract dialed number from To: 'sip:+15551234567@domain' → '+15551234567'
  const toRaw = event.To || '';
  const toMatch = /sip:([^@;]+)@/i.exec(toRaw);
  let dialed = toMatch ? toMatch[1] : toRaw;

  // Normalize to E.164
  dialed = decodeURIComponent(dialed).replace(/[^\d+]/g, '');
  if (!dialed.startsWith('+')) {
    dialed = dialed.length === 10 ? `+1${dialed}` : `+${dialed}`;
  }

  const dial = twiml.dial({
    callerId,
    answerOnBridge: true,
    timeout: 30,
  });

  dial.number(dialed);

  return callback(null, twiml);
};
