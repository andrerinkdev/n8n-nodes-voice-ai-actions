<img src=".github/assets/logo.svg" alt="Voice AI logo" width="96" height="96">

# n8n-nodes-voice-ai-actions

This is an n8n community node package. It lets you build voice bots for phone calls in n8n with CompanyFlex VoiceAI.

Calls reach your workflow through the CompanyFlex Bridge. Your workflow answers with speech, transfers or hangs up, and can start outbound calls. n8n needs no SIP setup and no open inbound port besides its normal webhook URL.

[n8n](https://n8n.io/) is a [fair-code licensed](https://docs.n8n.io/sustainable-use-license/) workflow automation platform.

- [Installation](#installation)
- [Nodes and operations](#nodes-and-operations)
- [Credentials](#credentials)
- [Compatibility](#compatibility)
- [Usage](#usage)
- [Resources](#resources)
- [Version history](#version-history)

## Installation

Follow the [installation guide](https://docs.n8n.io/integrations/community-nodes/installation/) in the n8n community nodes documentation. The package name is `n8n-nodes-voice-ai-actions`.

## Nodes and operations

### CompanyFlex VoiceAI Trigger

Starts a workflow for every call event that the CompanyFlex Bridge sends. Each event type has its own output, so you do not need a Switch node.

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

Resource **Call**:

- **Send Text (TTS)** speaks text to the caller. In Agent Assist setups you can target only the customer or only the agent.
- **Transfer** transfers the call to a phone number, optionally after an announcement.
- **Hang Up** ends the call.
- **Send Custom Activity** sends raw Bot Framework activities for advanced cases.

Resource **Speech Recognition**:

- **Start** and **Stop** control speech recognition for one participant.

### CompanyFlex VoiceAI Dialout

Its operation **Start Call** starts an outbound call through the CompanyFlex Callout API. When the called person answers, the call connects to your bot and the trigger receives `call.start` with `mode: "dialout"`. The node returns the `conversationId` right away. Store it if a later workflow step needs to match the call.

Options include caller ID and display name, answer timeout, answering machine detection, metadata for the bot, and a status notification URL.

## Credentials

### CompanyFlex Bridge API

Used by the Trigger and Respond nodes.

1. Get the base URL of your CompanyFlex Bridge, for example `https://bridge.example.com`.
2. Create an API token in the Bridge admin dashboard. Use a random value of at least 32 bytes.
3. In n8n, create **CompanyFlex Bridge API** credentials with both values and click **Test**.

The trigger uses the same token to check every incoming webhook request. Requests without the correct `Authorization: Bearer <token>` header are rejected with HTTP 401.

### CompanyFlex Callout API

Used by the Dialout node.

1. Get the base URL of the Callout API and an API client with client ID and client secret. The secret is shown only once when the client is created.
2. In n8n, create **CompanyFlex Callout API** credentials with these values and click **Test**.

The credential test sends an empty dialout request. It cannot place a call. HTTP 401 or 403 means invalid credentials. HTTP 404, 405 or 5xx means a wrong API URL or an unavailable service.

## Compatibility

- Requires n8n 1.0 or later with community nodes enabled.
- Requires a CompanyFlex Bridge that serves the versioned `/api/v1` API.

## Usage

A minimal inbound voice bot looks like this:

1. **Trigger** output `call.start` goes to **Respond** with **Send Text (TTS)** and a greeting.
2. **Trigger** output `message` goes to your logic, for example an AI Agent node, and then to **Respond** with **Send Text (TTS)** and the answer.
3. **Trigger** output `call.end` goes to whatever should happen after the call, for example a CRM update.

Each Respond node reads `{{ $json.conversationId }}` from the trigger item by default.

For outbound calls, start the workflow with any trigger, for example a schedule or a CRM event, and add the **Dialout** node. The conversation then continues in the workflow that holds the CompanyFlex VoiceAI Trigger.

## Resources

- [n8n community nodes documentation](https://docs.n8n.io/integrations/#community-nodes)
## Version history

See [CHANGELOG.md](CHANGELOG.md).
