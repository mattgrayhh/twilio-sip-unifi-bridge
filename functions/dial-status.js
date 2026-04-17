/**
 * Dial Status Handler
 *
 * Called after the <Dial> in inbound-bridge completes. Hangs up cleanly.
 * Voicemail is handled by the softphone provider (e.g., OpenPhone).
 *
 * If you want Twilio-side voicemail for missed calls, check DialCallStatus:
 *   'completed' = answered, 'no-answer' = rang out, 'busy', 'failed'
 */

exports.handler = function (context, event, callback) {
  const twiml = new Twilio.twiml.VoiceResponse();
  twiml.hangup();
  return callback(null, twiml);
};
