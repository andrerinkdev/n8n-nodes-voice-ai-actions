# n8n-nodes-companyflex-voiceai

This is an n8n community node package. It lets you build voice bots for phone calls in n8n with CompanyFlex VoiceAI, which runs on AudioCodes LiveHub.

Calls reach your workflow through the LiveHub Bridge. Your workflow answers with speech, transfers or hangs up, and can start outbound calls. n8n needs no SIP setup and no open inbound port besides its normal webhook URL.

[n8n](https://n8n.io/) is a [fair-code licensed](https://docs.n8n.io/sustainable-use-license/) workflow automation platform.

- [Installation](#installation)
- [Nodes and operations](#nodes-and-operations)
- [Credentials](#credentials)
- [Compatibility](#compatibility)
- [Usage](#usage)
- [Resources](#resources)
- [Version history](#version-history)

## Installation

Follow the [installation guide](https://docs.n8n.io/integrations/community-nodes/installation/) in the n8n community nodes documentation. The package name is `n8n-nodes-companyflex-voiceai`.

## Nodes and operations

### CompanyFlex VoiceAI Trigger

Starts a workflow for every call event that the LiveHub Bridge sends. Each event type has its own output, so you do not need a Switch node.

| Output | Event | When it fires |
|---|---|---|
| 1 | `call.start` | A call was connected to the bot, inbound or outbound |
| 2 | `message` | Speech recognition returned text from the caller |
| 3 | `dtmf` | The caller pressed a key |
| 4 | `call.end` | The call ended |
| 5 | `other` | Any other event |

By default the trigger registers its own route in the Bridge when you activate the workflow and removes it when you deactivate it. Set **Bot ID** to route a single bot, or keep `*` to receive every bot without its own route. Turn off **Register Route Automatically** to manage routes in the Bridge admin dashboard yourself.

### CompanyFlex VoiceAI Respond

Acts on an active call. It needs the conversation ID from the trigger.

- **Send Text (TTS)** speaks text to the caller. In Agent Assist setups you can target only the customer or only the agent.
- **Transfer Call** transfers the call to a phone number, optionally after an announcement.
- **Hang Up** ends the call.
- **Start Recognition** and **Stop Recognition** control speech recognition for one participant.
- **Send Custom Activity** sends raw Bot Framework activities for advanced cases.

### CompanyFlex VoiceAI Dialout

Starts an outbound call through LiveHub. When the called person answers, the call connects to your bot and the trigger receives `call.start` with `mode: "dialout"`. The node returns the `conversationId` right away. Store it if a later workflow step needs to match the call.

Options include caller ID and display name, answer timeout, answering machine detection, metadata for the bot, and a status notification URL.

## Credentials

### CompanyFlex Bridge API

Used by the Trigger and Respond nodes.

1. Get the base URL of your LiveHub Bridge, for example `https://bridge.example.com`.
2. Create an API token in the Bridge admin dashboard. Use a random value of at least 32 bytes.
3. In n8n, create **CompanyFlex Bridge API** credentials with both values and click **Test**.

The trigger uses the same token to check every incoming webhook request. Requests without the correct `Authorization: Bearer <token>` header are rejected with HTTP 401.

### CompanyFlex LiveHub API

Used by the Dialout node.

1. In the LiveHub portal, open **Manage Account > API Clients** and create an API client.
2. Copy the client ID and the client secret. LiveHub shows the secret only once.
3. In n8n, create **CompanyFlex LiveHub API** credentials. Keep the default API URL unless AudioCodes gave you a different one.

The credential test sends an empty dialout request. It cannot place a call. Only HTTP 401 or 403 counts as invalid credentials.

## Compatibility

- Requires n8n 1.0 or later with community nodes enabled.
- Requires a LiveHub Bridge that serves the versioned `/api/v1` API.

## Usage

A minimal inbound voice bot looks like this:

1. **Trigger** output `call.start` goes to **Respond** with **Send Text (TTS)** and a greeting.
2. **Trigger** output `message` goes to your logic, for example an AI Agent node, and then to **Respond** with **Send Text (TTS)** and the answer.
3. **Trigger** output `call.end` goes to whatever should happen after the call, for example a CRM update.

Each Respond node reads `{{ $json.conversationId }}` from the trigger item by default.

For outbound calls, start the workflow with any trigger, for example a schedule or a CRM event, and add the **Dialout** node. The conversation then continues in the workflow that holds the CompanyFlex VoiceAI Trigger.

## Resources

- [n8n community nodes documentation](https://docs.n8n.io/integrations/#community-nodes)
- [AudioCodes LiveHub documentation](https://techdocs.audiocodes.com/livehub/)
- [LiveHub Dialout API](https://techdocs.audiocodes.com/livehub/Content/LiveHub/Dialout%20API.htm)

## Version history

See [CHANGELOG.md](CHANGELOG.md).
