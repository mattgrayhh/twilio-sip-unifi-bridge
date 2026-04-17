# Twilio SIP → UniFi G3 Desk Phone Bridge

Connect UniFi G3 desk phones to any softphone service (OpenPhone, Dialpad, RingCentral, etc.) using Twilio as a SIP bridge. Gives your team physical desk phones while keeping their existing softphone numbers as the customer-facing identity.

## How It Works

```
Inbound:
  Customer calls softphone# → softphone forwards → Twilio DID
    → inbound-bridge function → <Dial><Sip> → G3 rings

Outbound:
  Rep picks up G3, dials → SIP INVITE → Twilio SIP Domain
    → outbound-callerid function (rewrites caller ID) → PSTN
    → recipient sees the softphone number
```

The G3 registers directly to a Twilio SIP Domain in **third-party SIP mode** (Zero-Touch Provisioning → External SIP). No UniFi Talk involved.

## Why This Approach

- **No PBX in the middle** — the G3 is a standalone SIP endpoint, not a Talk extension
- **NAT-friendly** — the phone initiates registration outbound, no firewall holes needed
- **Cheap** — ~$1/mo per DID + ~$0.01/min, no per-seat licensing
- **Simple** — two functions + one SIP domain + N credentials. Scales per-rep by adding credentials

## Prerequisites

- [Twilio CLI](https://www.twilio.com/docs/twilio-cli/quickstart) with an authenticated profile
- Twilio Serverless plugin: `twilio plugins:install @twilio-labs/plugin-serverless`
- UniFi G3 phone (not adopted into UniFi Talk)

## Quick Start

### 1. Clone and configure

```bash
git clone https://github.com/mattgrayhh/twilio-sip-unifi-bridge.git
cd twilio-sip-unifi-bridge
cp .env.example .env
```

Edit `.env` with your SIP domain name.

### 2. Edit the function mappings

**`functions/inbound-bridge.js`** — map your Twilio DIDs to SIP usernames:
```js
const SIP_DOMAIN = 'yourcompany.sip.us1.twilio.com';
const DID_TO_REP = {
  '+17061234567': 'jane',
  '+17069876543': 'bob',
};
```

**`functions/outbound-callerid.js`** — map SIP usernames to outbound caller IDs:
```js
const USER_TO_CALLER_ID = {
  jane: '+18281234567',  // Jane's softphone number (must be verified in Twilio)
  bob:  '+18439876543',  // Bob's softphone number
};
```

### 3. Deploy

```bash
npm install
twilio serverless:deploy --production
```

Note the deployed domain (e.g., `your-project-1234.twil.io`).

### 4. Create Twilio SIP resources

```bash
# Create SIP Domain
twilio api:core:sip:domains:create \
  --domain-name "yourcompany.sip.twilio.com" \
  --friendly-name "Your Company SIP" \
  --voice-url "https://your-project-1234.twil.io/outbound-callerid" \
  --voice-method POST

# CRITICAL: Enable SIP registration (off by default)
twilio api:core:sip:domains:update --sid SDXXX --sip-registration

# Create credential list
twilio api:core:sip:credential-lists:create --friendly-name "Your Company Reps"

# Add a credential per rep
twilio api:core:sip:credential-lists:credentials:create \
  --credential-list-sid CLXXX \
  --username jane \
  --password "$(openssl rand -base64 18)"

# Bind credentials for registration AND calls
twilio api:core:sip:domains:auth:registrations:credential-list-mappings:create \
  --domain-sid SDXXX --credential-list-sid CLXXX
twilio api:core:sip:domains:auth:calls:credential-list-mappings:create \
  --domain-sid SDXXX --credential-list-sid CLXXX
```

### 5. Buy a DID and point it at the function

```bash
twilio api:core:available-phone-numbers:local:list \
  --country-code US --area-code 706 --voice-enabled --limit 5

twilio api:core:incoming-phone-numbers:create \
  --phone-number "+17061234567" \
  --friendly-name "Your Company - Jane"

twilio api:core:incoming-phone-numbers:update \
  --sid PNXXX \
  --voice-url "https://your-project-1234.twil.io/inbound-bridge?rep=jane" \
  --voice-method POST
```

### 6. Verify outbound caller ID

```bash
twilio api:core:validation-requests:create \
  --phone-number "+18281234567" \
  --friendly-name "Jane Smith"
```

Twilio calls the softphone number and speaks a 6-digit code. Rep enters the code to verify. After verification, outbound calls from the G3 will show the softphone number.

### 7. Provision the G3

On the G3's manual SIP config screen:

| Field | Value |
|---|---|
| **Username** | `jane` |
| **Password** | (from credential creation) |
| **Domain** | `yourcompany.sip.us1.twilio.com` |
| **Port** | `5060` |
| **Display name** | `Jane Smith` |
| **Register name** | `jane` |
| **Proxy** | `yourcompany.sip.us1.twilio.com` |
| **Proxy port** | `5060` |
| **Transport** | `TCP` |
| **Expiry** | `120` |

> **CRITICAL:** Domain and Proxy must use the **localized** hostname with `.us1.` — not the base `.sip.twilio.com`. Registration will silently fail without this.

### 8. Set up forwarding

In your softphone provider's admin, forward the rep's number to the Twilio DID. This completes the inbound chain.

## Gotchas

| Issue | Detail |
|---|---|
| **Localized SIP domain** | Registration requires `yourcompany.sip.us1.twilio.com`, not `yourcompany.sip.twilio.com`. This is the #1 setup blocker. |
| **SIP Registration disabled by default** | Creating a SIP Domain does NOT enable registration. You must explicitly enable it via CLI or console toggle. |
| **SIP ALG on the gateway** | Office routers with SIP ALG enabled will silently block inbound calls. The phone will register and make outbound calls fine, but inbound INVITEs get intercepted. Disable SIP ALG on the gateway. Test on a mobile hotspot first to isolate. |
| **Caller ID verification** | Twilio requires outbound caller IDs to be either owned by Twilio or verified. Use `validation-requests:create` — the CLI swallows the code, use `curl` directly to capture the `validation_code` from the JSON response. |
| **Twilio env vars are sticky** | Deployed environment variables persist in Twilio's cloud. Commenting out `.env` locally doesn't remove them. Hardcode in functions or delete via API. |
| **Voicemail after answered calls** | TwiML verbs after `<Dial>` always execute. Use the `action` attribute to route to a handler that checks `DialCallStatus`. |
| **G3 config on reboot** | The G3 in external SIP mode may lose its manual config on reboot. Re-enter if needed. |

## Functions

| Function | Purpose |
|---|---|
| `inbound-bridge.js` | Routes PSTN calls from the Twilio DID to the registered SIP endpoint |
| `outbound-callerid.js` | Rewrites the caller ID on outbound calls from the G3 to the rep's softphone number |
| `dial-status.js` | Clean hangup handler — prevents TwiML after `<Dial>` from executing on answered calls |

## Adding More Reps

1. Add a credential to the existing list
2. Buy another DID
3. Add entries to `DID_TO_REP` and `USER_TO_CALLER_ID` in the functions
4. Redeploy
5. Point the new DID at the inbound function with `?rep=newusername`
6. Verify their softphone number
7. Provision their G3
8. Set up forwarding

## E911

Don't forget to configure an emergency address before go-live:

```bash
twilio api:core:addresses:create \
  --customer-name "Your Company" \
  --street "123 Main St" --city "City" --region "ST" \
  --postal-code "12345" --iso-country US --emergency-enabled

twilio api:core:incoming-phone-numbers:update \
  --sid PNXXX --emergency-address-sid ADXXX
```

Enable Emergency Calling on the SIP Domain in the Twilio console.

## Cost

| Resource | Cost |
|---|---|
| Twilio DID | ~$1/mo |
| Inbound PSTN → SIP | ~$0.0085/min |
| Outbound SIP → PSTN | ~$0.014/min |
| SIP Domain / registration | Free |
| **Per rep at modest volume** | **~$15–40/mo** |

## License

MIT
