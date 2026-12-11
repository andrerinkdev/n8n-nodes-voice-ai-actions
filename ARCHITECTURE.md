# Architekturbeschreibung: n8n-nodes-voice-ai-actions

**Version:** 1.0.0 · **Autor:** André Rink · **Stand:** 2026-11-19

---

## 1. Executive Summary

Dieses Paket integriert die **CompanyFlex VoiceAI**-Plattform als native n8n Community Nodes. Es ermöglicht das Erstellen vollständiger Sprachbot-Workflows in n8n — ohne eigene Serverinfrastruktur, ohne SIP-Know-how. Der n8n-Webhook fungiert als Bot-Logik-Endpunkt; alle Sprachkanäle (Inbound und Outbound) werden über die CompanyFlex-VoiceAI-Plattform und die CompanyFlex Bridge abgewickelt.

---

## 2. System-Kontext

Das Gesamtsystem besteht aus vier Schichten:

| Schicht | Komponente | Betrieb | Rolle |
|---|---|---|---|
| Telekommunikation | PSTN / SIP | Carrier | Träger des Sprachanrufs |
| Bot-Orchestrierung | CompanyFlex VoiceAI Plattform | Cloud (SaaS) | TTS, STT, SIP, Bot-Framework |
| Event-Bridge | CompanyFlex Bridge | Self-hosted / Cloud | Übersetzt Plattform-Events in HTTPS-Webhooks |
| Workflow-Engine | n8n | Cloud / Self-hosted | Bot-Logik, KI-Integration, CRM, etc. |

**Kernprinzip:** n8n stellt kein öffentliches SIP-Interface bereit. Die **CompanyFlex Bridge** übernimmt die Vermittlung: Sie empfängt Bot-Framework-Events von der Plattform und sendet sie als HTTPS-Webhooks an n8n. Antworten gehen denselben Weg zurück. n8n benötigt dafür nur ausgehenden HTTPS-Traffic — kein offener Port, keine SIP-Konfiguration.

```mermaid
graph TB
    subgraph pstn["PSTN / SIP-Netz"]
        Caller["📞 Anrufer / Teilnehmer"]
    end

    subgraph lh_cloud["CompanyFlex VoiceAI Plattform  ☁  Cloud"]
        LH_Engine["Voice Engine\nBot-Orchestrierung + TTS/STT"]
        SIP_GW["SIP Gateway\nMedia Handling"]
    end

    subgraph bridge_host["CompanyFlex Bridge  🖥  (Self-hosted / Cloud)"]
        Bridge["Bridge REST API\nHTTPS :443\n/api/v1/conversations/..."]
    end

    subgraph n8n_host["n8n  🔄  (Cloud / Self-hosted)"]
        TrigNode["CompanyFlex Trigger\nWebhook  •  5 Outputs"]
        Logic["Workflow Logic\nAI · Switch · Set · HTTP · ..."]
        RespNode["CompanyFlex Respond\nAction Node  •  6 Actions"]
        DialNode["CompanyFlex Dialout\nAction Node  •  Outbound"]
    end

    Caller <-->|"SIP / RTP"| SIP_GW
    SIP_GW <-->|"Media + Signaling"| LH_Engine
    LH_Engine <-->|"Bridge-Events\n(Bot Framework)"| Bridge
    Bridge -->|"POST /webhook\nBearer Token Auth"| TrigNode
    TrigNode --> Logic
    Logic --> RespNode
    Logic --> DialNode
    RespNode -->|"POST /api/v1/conversations/id/action\nBearer Token Auth"| Bridge
    Bridge -->|"Instruktion an Bot"| LH_Engine
    DialNode -->|"POST /api/v1/actions/dialout\nBasic Auth"| LH_Engine
    LH_Engine -->|"Ausgehender Anruf"| SIP_GW

    style pstn fill:#f0f4ff,stroke:#aab
    style lh_cloud fill:#e8f5e9,stroke:#4caf50
    style bridge_host fill:#fff8e1,stroke:#ff9800
    style n8n_host fill:#fce4ec,stroke:#e91e63
```

---

## 3. Paketstruktur

```mermaid
graph LR
    subgraph pkg["n8n-nodes-voice-ai-actions  (npm package)"]
        subgraph creds["Credentials"]
            BC["CompanyFlexBridgeApi\n─────────────────\nbridgeUrl  required\napiToken   required 🔒"]
            LH["CompanyFlexCalloutApi\n─────────────────\napiUrl     required\nclientId   required\nclientSecret required 🔒"]
        end

        subgraph nodes["Nodes"]
            TRG["CompanyFlexTrigger\n─────────────────\nTyp: Webhook Trigger\nWebhook responseMode: onReceived\nOutputs: 5 x main"]
            RSP["CompanyFlexRespond\n─────────────────\nTyp: Action  •  group: output\nInput: 1 x main\nOutput: 1 x main\nActions: 6"]
            DLT["CompanyFlexDialout\n─────────────────\nTyp: Action  •  group: output\nInput: 1 x main\nOutput: 1 x main"]
        end
    end

    BC -->|"verwendet von"| TRG
    BC -->|"verwendet von"| RSP
    LH -->|"verwendet von"| DLT

    TRG -->|"liefert conversationId"| RSP

    style BC fill:#fff3e0,stroke:#ff9800
    style LH fill:#fff3e0,stroke:#ff9800
    style TRG fill:#e3f2fd,stroke:#2196f3
    style RSP fill:#e8f5e9,stroke:#4caf50
    style DLT fill:#fce4ec,stroke:#e91e63
```

### 3.1 Verzeichnisstruktur

```
credentials/
├── CompanyFlexBridgeApi.credentials.ts    ← Bridge API Auth + Credential-Test
├── CompanyFlexCalloutApi.credentials.ts   ← Callout API Auth + Credential-Test
└── companyflex.svg
nodes/
├── CompanyFlexTrigger/
│   ├── CompanyFlexTrigger.node.ts         ← Webhook Trigger + Routen-Registrierung
│   ├── CompanyFlexTrigger.node.json       ← Codex / Kategorisierung
│   └── companyflex.svg
├── CompanyFlexRespond/
│   ├── CompanyFlexRespond.node.ts         ← Response Action
│   ├── CompanyFlexRespond.node.json
│   └── companyflex.svg
└── CompanyFlexDialout/
    ├── CompanyFlexDialout.node.ts         ← Outbound Call Action
    ├── CompanyFlexDialout.node.json
    └── companyflex.svg
.github/workflows/
├── ci.yml                                 ← Lint + Build bei Push/PR
└── publish.yml                            ← npm publish mit Provenance bei Versions-Tag
```

Struktur, Build (`n8n-node build`) und Lint (`n8n-node lint`) folgen dem offiziellen Template von `@n8n/node-cli`.

### 3.2 Credential-Typen

Das Paket hat bewusst **zwei getrennte Credential-Sets**, weil zwei unterschiedliche Backend-APIs angesprochen werden:

**`CompanyFlexBridgeApi`** — für Trigger + Respond

| Feld | Typ | Zweck |
|---|---|---|
| `bridgeUrl` | string, required | Base-URL der selbst-gehosteten CompanyFlex Bridge |
| `apiToken` | string, required, secret | Bearer-Token zur Webhook-Authentifizierung |

**`CompanyFlexCalloutApi`** — ausschließlich für Dialout

| Feld | Typ | Zweck |
|---|---|---|
| `apiUrl` | string, required | Base-URL der Callout API (kein Standardwert) |
| `clientId` | string, required | Client ID des API-Clients |
| `clientSecret` | string, required, secret | OAuth2 Client Secret |

> **Design-Entscheidung:** Die `botId` wurde bewusst **nicht** in die Credentials aufgenommen. Sie ist ein Konfigurationswert (welcher Bot soll anrufen), kein Secret. Im `CompanyFlexDialout`-Node als Parameter konfiguriert, können verschiedene Bots mit demselben Credential-Set genutzt werden.

---

## 4. Node-Beschreibungen

### 4.1 CompanyFlexTrigger — Webhook Trigger

**Rolle:** Eintrittspunkt aller eingehenden Sprachanruf-Events. Ersetzt eine Webhook-Node + Switch-Node-Kombination.

**Technischer Steckbrief:**

| Eigenschaft | Wert |
|---|---|
| n8n-Typ | Webhook Trigger (`IWebhookFunctions`) |
| HTTP-Methode | POST |
| Pfad | `/webhook` (n8n-generierte URL) |
| `responseMode` | `onReceived` — sofortige 200-Antwort |
| `responseData` | `noData` — leerer Response-Body |
| Inputs | 0 (Trigger) |
| Outputs | 5 × `main` |

**Authentifizierung:** Zeitkonstanter Bearer-Token-Vergleich vor jeder Verarbeitung. Ein leerer Token wird immer abgelehnt. Bei Mismatch: `401 Unauthorized` — der Webhook-Response wird manuell gesendet, `noWebhookResponse: true` verhindert eine doppelte Antwort durch n8n.

**Routen-Registrierung (`webhookMethods`):**

| Parameter | Default | Wirkung |
|---|---|---|
| `botId` | `*` | Bot, dessen Anrufe der Trigger empfängt. `*` ist die Default-Route der Bridge für alle Bots ohne eigene Route. |
| `autoRegister` | `true` | Legt beim Aktivieren per `POST /api/v1/routes` die Route an und entfernt sie beim Deaktivieren per `DELETE /api/v1/routes/{botId}`. Bei `false` wird die Route wie bisher manuell im Bridge-Dashboard gepflegt. |

- `checkExists` sucht über `GET /api/v1/routes` eine Route für `botId`, die auf die eigene Webhook-URL zeigt.
- `create` bricht mit einer Fehlermeldung ab, wenn für `botId` bereits eine Route auf eine **andere** URL zeigt. So übernimmt ein Test-Webhook nie still die Route eines aktiven Produktiv-Workflows.
- `delete` löscht die Route nur, wenn sie noch auf die eigene Webhook-URL zeigt.
- Als Route-Token wird der `apiToken` der Bridge-Credentials gesetzt. Die Bridge sendet ihn als Bearer-Token an den Webhook.

**Event-Routing (5 Outputs):**

```mermaid
flowchart LR
    POST["Bridge API\nPOST /webhook"]

    POST --> AuthCheck{"Bearer Token\nvalid?"}
    AuthCheck -->|"❌ mismatch"| R401["res.status(401)\n{ error: Unauthorized }\nnoWebhookResponse: true"]
    AuthCheck -->|"✅ match"| Ack["200 OK sofort\nonReceived"]
    Ack --> Parse["BridgeEvent parsen\n{ event, conversationId,\ncallerNumber, botId,\nmode, text, digit, ... }"]
    Parse --> Router{"body.event"}

    Router -->|"call.start"| O0["Output 0\ncall.start\n📲 Neuer Anruf"]
    Router -->|"message"| O1["Output 1\nmessage\n🗣 Spracherkennung STT"]
    Router -->|"dtmf"| O2["Output 2\ndtmf\n🔢 Tonwahl"]
    Router -->|"call.end"| O3["Output 3\ncall.end\n📴 Anruf beendet"]
    Router -->|"unbekannt"| O4["Output 4\nother\n❓ Sonstige Events"]

    style R401 fill:#ffebee,stroke:#f44336
    style Ack fill:#e8f5e9,stroke:#4caf50
    style O0 fill:#e3f2fd,stroke:#2196f3
    style O1 fill:#e3f2fd,stroke:#2196f3
    style O2 fill:#e3f2fd,stroke:#2196f3
    style O3 fill:#e3f2fd,stroke:#2196f3
    style O4 fill:#f3e5f5,stroke:#9c27b0
```

| Output | Event | Beschreibung |
|---|---|---|
| 0 | `call.start` | Neuer eingehender Anruf |
| 1 | `message` | Spracherkennungsergebnis (STT) |
| 2 | `dtmf` | Tonwahleingabe (0–9, \*, #) |
| 3 | `call.end` | Anruf beendet |
| 4 | `other` | Alle sonstigen / unbekannten Events |

**Payload-Schema** (alle Outputs):

```json
{
  "event":             "message",
  "conversationId":    "a1b2c3d4-...",
  "callerNumber":      "+4912345678",
  "botId":             "ab4d6b13-...",
  "mode":              "bot",
  "text":              "Ich brauche Hilfe mit meiner Rechnung",
  "digit":             "",
  "participant":       "customer",
  "participantNumber": "",
  "participants":      [],
  "timestamp":         "2026-06-12T10:30:00.000Z"
}
```

> **Warum `onReceived` statt `lastNode`:** Die Bridge API erwartet eine zeitnahe HTTP-Antwort. Mit `lastNode` würde die Bridge auf die vollständige Workflow-Ausführung warten — bei komplexen KI-Workflows (mehrere Sekunden) droht ein Timeout und ein Verbindungsabbruch. Mit `onReceived` antwortet n8n sofort; die Bot-Antwort geht asynchron über den Respond-Node zurück.

---

### 4.2 CompanyFlexRespond — Response Action Node

**Rolle:** Sendet eine Reaktion auf einen aktiven Anruf zurück an die CompanyFlex Bridge. Jede Ausführung löst genau einen API-Call aus.

**Technischer Steckbrief:**

| Eigenschaft | Wert |
|---|---|
| n8n-Typ | Action Node (`IExecuteFunctions`) |
| HTTP-Methode | POST zu `bridgeUrl` |
| Auth | Bearer Token aus `CompanyFlexBridgeApi` |
| Inputs / Outputs | 1 × main / 1 × main |
| Item-Verarbeitung | Schleife über alle Input-Items |
| `continueOnFail` | Unterstützt |

**6 Operationen in 2 Resources mit API-Endpunkten:**

Die Struktur aus `resource` und `operation` verlangt der n8n-Scanner (Regel `resource-operation-pattern`): Ein Node ohne Trigger braucht einen `operation`-Parameter mit `action`-Labels, und ab 6 Operationen eine `resource`.

| Resource | Operation (UI) | value | API-Endpunkt | Pflichtfelder |
|---|---|---|---|---|
| Call | Send Text (TTS) | `text` | `POST /api/v1/conversations/{id}/text` | `text` |
| Call | Transfer | `transfer` | `POST /api/v1/conversations/{id}/transfer` | `transferTarget` |
| Call | Hang Up | `hangup` | `POST /api/v1/conversations/{id}/hangup` | — |
| Call | Send Custom Activity | `custom` | `POST /api/v1/conversations/{id}/activity` | `activities` (JSON Array) |
| Speech Recognition | Start | `startRecognition` | `POST /api/v1/conversations/{id}/recognition` | `targetParticipant` |
| Speech Recognition | Stop | `stopRecognition` | `POST /api/v1/conversations/{id}/recognition` | `targetParticipant` |

**Output-Schema** (wird auf Input-JSON gemergt):

```json
{
  "...": "(alle originalen Input-Felder)",
  "voiceAiResponse": {
    "action":         "text",
    "actionLabel":    "Send Text (TTS)",
    "conversationId": "a1b2c3d4-...",
    "success":        true
  }
}
```

Optionale Felder liegen je Action in einer Sammlung **Options**: `textOptions.targetParticipant`, `transferOptions.announcement` und `transferOptions.delayMs`, `hangupOptions.reason`.

> **Agent Assist Support:** Die TTS-Action unterstützt `targetParticipant` (`customer` / `agent`) für Agent-Assist-Szenarien — wo Bot und Agent gleichzeitig im Call sind und selektiv angesprochen werden können.

---

### 4.3 CompanyFlexDialout — Outbound Call Action Node

**Rolle:** Initiiert einen ausgehenden Anruf über die CompanyFlex Callout API. Nach dem Abnehmen übernimmt der Bot die Konversation — der Dialout-Node selbst ist dann fertig.

**Technischer Steckbrief:**

| Eigenschaft | Wert |
|---|---|
| n8n-Typ | Action Node (`IExecuteFunctions`) |
| API | Callout API: `POST /api/v1/actions/dialout` |
| Auth | HTTP Basic Auth (`clientId:clientSecret`, Base64) |
| Inputs / Outputs | 1 × main / 1 × main |
| `continueOnFail` | Unterstützt |

**Parameter:**

| Parameter | Typ | Pflicht | Beschreibung |
|---|---|---|---|
| `operation` | options | ✅ | Einzige Operation `startCall` (verlangt vom n8n-Scanner) |
| `botId` | string | ✅ | UUID des Bots |
| `target` | string (E.164) | ✅ | Zielrufnummer, wird zu `tel:+49...` normalisiert |
| `caller` | string (E.164) | ✅ | Anrufer-ID (muss für den Account freigegeben sein) |
| `options.answerTimeoutSec` | number | — | Wartezeit bis Abbruch (Standard: 20 s, immer gesendet) |
| `options.callerDisplayName` | string | — | Anzeigename für den Anrufer |
| `options.machineDetection` | options | — | `disabled` / `detect` / `disconnect` (Standard: `disabled`, immer gesendet) |
| `options.metadata` | Key-Value-Liste | — | Wird als Objekt gesendet und kommt als `dialoutMetadata` im call.start an |
| `options.notifyUrl` | string | — | Callback-URL für Anrufstatus-Events |

Optionale Felder liegen in der Sammlung **Options**. Das entspricht den n8n-Vorgaben für Community Nodes.

**Telefonnummer-Normalisierung:**

```
Input:   "+49 123 456 78"         →  tel:+4912345678
Input:   "sip:+49123@domain.com"  →  tel:+49123   (@domain wird entfernt)
Caller:  "tel:+4930123456"        →  +4930123456  (Prefix entfernt, E.164 validiert)
```

**Output-Schema:**

```json
{
  "...": "(alle originalen Input-Felder)",
  "dialout": {
    "success":        true,
    "conversationId": "a1b2c3d4-...",
    "botId":          "ab4d6b13-...",
    "target":         "tel:+4912345678",
    "caller":         "+4930123456"
  }
}
```

> **Wichtig:** Die `conversationId` aus dem Dialout-Response ist dieselbe, die später im `call.start`-Event des Triggers erscheint. Workflows können sie persistieren (z. B. in n8n Memory, Redis, Postgres), um den Anruf über den Respond-Node zu steuern.

---

## 5. Datenflüsse

### 5.1 Eingehender Anruf (Inbound Bot-Dialog)

```mermaid
sequenceDiagram
    autonumber
    participant C as Anrufer
    participant LH as Voice-Plattform
    participant B as CompanyFlex Bridge
    participant T as n8n Trigger
    participant W as Workflow Logic
    participant R as n8n Respond

    C->>LH: Eingehender Anruf (SIP INVITE)
    LH->>B: call.start Event
    B->>T: POST /webhook { event: call.start, conversationId, callerNumber }
    T-->>B: 200 OK (sofort, onReceived)
    T->>W: Output 0 — call.start
    W->>R: Begrüßungstext + conversationId
    R->>B: POST /conversations/id/text { text: "Hallo, wie kann ich helfen?" }
    B->>LH: TTS-Instruktion
    LH->>C: Sprachausgabe via TTS

    C->>LH: Spracheingabe "Ich brauche Hilfe mit..."
    LH->>B: message Event (STT-Ergebnis)
    B->>T: POST /webhook { event: message, text: "Ich brauche Hilfe mit..." }
    T-->>B: 200 OK (sofort)
    T->>W: Output 1 — message
    W->>R: KI-Antwort via TTS oder Transfer
    alt Transfer
        R->>B: POST /conversations/id/transfer { target: tel:+49... }
        B->>LH: Transfer-Instruktion
        LH->>C: Weiterleitung
    else Weiter-Dialog
        R->>B: POST /conversations/id/text { text: "Antwort..." }
    end

    C->>LH: Legt auf
    LH->>B: call.end Event
    B->>T: POST /webhook { event: call.end, conversationId }
    T-->>B: 200 OK (sofort)
    T->>W: Output 3 — call.end
```

**Ablauf in Schritten:**

```
1.  Anrufer wählt eine Nummer → SIP INVITE an die Voice-Plattform
2.  Voice-Plattform sendet call.start an Bridge
3.  Bridge → POST /webhook an n8n (Bearer Token)
4.  n8n antwortet sofort 200 OK
5.  Trigger routet zu Output 0 (call.start)
6.  Workflow-Logik generiert Begrüßungstext
7.  Respond-Node → POST /conversations/{id}/text an Bridge
8.  Bridge → TTS-Instruktion an die Voice-Plattform
9.  Voice-Plattform spricht Text zu Anrufer
10. Anrufer spricht → STT der Voice-Plattform → message Event → Output 1
11. Workflow verarbeitet (KI, Datenbank, etc.)
12. Respond-Node antwortet oder transferiert
13. Anruf endet → call.end → Output 3 → Cleanup-Logik
```

---

### 5.2 Ausgehender Anruf (Outbound / Dialout)

```mermaid
sequenceDiagram
    autonumber
    participant W as n8n Workflow
    participant D as CompanyFlex Dialout
    participant LH as Callout API
    participant Z as Zielrufnummer
    participant B as CompanyFlex Bridge
    participant T as n8n Trigger

    W->>D: Execute Item { botId, target, caller, metadata, ... }
    D->>D: E.164-Validierung\nNormalisierung (tel:+49...)
    D->>LH: POST /api/v1/actions/dialout\nBasic Auth (clientId:clientSecret)\n{ bot, target, caller, answerTimeoutSec, machineDetection }
    LH-->>D: 200 { conversationId: "abc-123" }
    D-->>W: { dialout: { success: true, conversationId, target, caller } }

    LH->>Z: Ausgehender Anruf (SIP INVITE)
    Z-->>LH: Nimmt an (200 OK)

    LH->>B: call.start Event (mode: dialout, dialoutMetadata)
    B->>T: POST /webhook { event: call.start, conversationId, mode: dialout }
    T-->>B: 200 OK (sofort)
    T->>W: Output 0 — call.start\n(Bot-Dialog startet)

    Note over W,T: Ab hier identisch mit Inbound-Dialog
```

**Ablauf in Schritten:**

```
1.  Workflow-Trigger (Schedule, CRM-Event, HTTP, ...)
2.  Dialout-Node → POST /api/v1/actions/dialout an die Callout API
3.  Callout API antwortet mit { conversationId }
4.  Voice-Plattform ruft Zielrufnummer an (SIP)
5.  Ziel nimmt ab → call.start Event mit mode: "dialout"
6.  Ab hier: identisch mit Inbound-Dialog
    (Trigger → Output 0 → Workflow → Respond)
```

> **Asynchrone Entkopplung:** Der Dialout-Node gibt die Kontrolle sofort zurück (nachdem `conversationId` empfangen wurde). Der eigentliche Dialog startet erst, wenn die Zielrufnummer abnimmt. Workflows, die auf den Dialout reagieren sollen, müssen die `conversationId` persistieren und im Trigger-Workflow abgleichen.

---

## 6. Sicherheitsarchitektur

| Ebene | Mechanismus | Implementierung |
|---|---|---|
| Webhook-Eingang | Bearer Token | `Authorization: Bearer <token>`, zeitkonstanter Vergleich bei jedem Request, leerer Token wird abgelehnt |
| Token-Fehler | 401 vor Verarbeitung | `res.status(401)` + `noWebhookResponse: true` verhindert doppelte Response |
| API-Ausgang (Bridge) | Bearer Token | `authenticate` der Credential, Requests über `httpRequestWithAuthentication` |
| API-Ausgang (Callout API) | HTTP Basic Auth | `authenticate` der Credential (`clientId:clientSecret`), Requests über `httpRequestWithAuthentication` |
| Pfad-Parameter | URL-Encoding | `conversationId` wird per `encodeURIComponent` in den Pfad eingesetzt |
| Credential-Test | n8n „Test“-Button | Bridge: `GET /api/v1/conversations?limit=1`. Callout API: leerer Dialout-Request, 401/403 = ungültig, 404/405/5xx = falsche URL oder Störung (löst keinen Anruf aus) |
| Credentials-Storage | n8n Credential-Vault | `typeOptions: { password: true }` für alle Secrets — AES-256 verschlüsselt |
| Token-Pflicht | `required: true` | `apiToken` und alle Credentials-Felder erzwingen Konfiguration |

> **Empfehlung:** Der Webhook-URL ist öffentlich erreichbar. Der einzige Schutz ist der Bearer Token — dieser sollte mindestens 32 Byte kryptographisch random sein und regelmäßig rotiert werden.

---

## 7. n8n-Konformität

Geprüft mit dem offiziellen Tooling `@n8n/node-cli` (`npm run lint` = `n8n-node lint`, Regeln aus `@n8n/eslint-plugin-community-nodes` und `eslint-plugin-n8n-nodes-base`).

| Anforderung | Status | Detail |
|---|---|---|
| `n8nNodesApiVersion: 1`, `strict: true` | ✅ | In `package.json` |
| Keine Runtime-Dependencies | ✅ | Nur `devDependencies` und `peerDependencies: n8n-workflow` |
| `httpRequestWithAuthentication` | ✅ | Kein manueller Auth-Header, kein raw-fetch/axios |
| Credential-Tests | ✅ | Bridge per `test`, Callout API per deklarativem `test` mit `ignoreHttpStatusErrors.except` |
| `pairedItem` | ✅ | Alle Action-Node-Ausgaben |
| `NodeApiError` / `NodeOperationError` | ✅ | Keine rohen Fehler |
| `usableAsTool` | ✅ | Respond und Dialout |
| `webhookMethods` | ✅ | Trigger registriert seine Bridge-Route selbst |
| SVG-Icons (light/dark) | ✅ | `companyflex.svg` |
| Codex-JSON-Dateien | ✅ | Werden beim Build nach `dist/` kopiert |
| Veröffentlichung mit npm-Provenance | ✅ | `.github/workflows/publish.yml` (Pflicht seit 1. Mai 2026) |
| Offizielle Projektstruktur | ✅ | `nodes/` und `credentials/` im Root, `n8n-node lint` mit 0 Fehlern |
| Node-Namen ohne Versions-Suffix | ✅ | `companyFlexTrigger`, `companyFlexRespond`, `companyFlexDialout` |

---

## 8. Bekannte Grenzen & Erweiterungspunkte

| Thema | Beschreibung |
|---|---|
| **Kein Dialout-Status-Polling** | Nach dem Dialout gibt es keine Callback-Mechanik über den Node — der Workflow muss `conversationId` speichern und im Trigger abgleichen |
| **Kein Token-Rotation-Support** | Ein abgelaufener/gewechselter Token erfordert manuelle Credential-Aktualisierung |
| **Kein Multi-Bot-Routing im Trigger** | Wenn mehrere Bots denselben Webhook nutzen, muss `botId` im Workflow per Switch gefiltert werden |
| **Basic Auth (kein OAuth2-Flow)** | Die Callout API nutzt Client Credentials — eine echte OAuth2-Token-Erneuerung wäre robuster bei langen Laufzeiten |
| **E.164 nur für `tel:`-Nummern** | SIP-URIs (`sip:user@domain`) werden nicht gegen E.164 validiert — Absicht, da SIP-URIs kein E.164-Format haben |
