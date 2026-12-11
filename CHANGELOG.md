# Changelog

All notable changes to this project are documented in this file.

## 1.0.0

First public release.

- **Trigger** routes call events to five outputs and checks the Bearer token in constant time.
- **Trigger** registers and removes its CompanyFlex Bridge route automatically. Manual route management stays available.
- **Respond** supports text to speech, transfer, hang up, speech recognition control and custom activities.
- **Dialout** starts outbound calls through the CompanyFlex Callout API with E.164 validation and answering machine detection.
- Both credentials have a built-in connection test.
- Uses the versioned Bridge API under `/api/v1`.
