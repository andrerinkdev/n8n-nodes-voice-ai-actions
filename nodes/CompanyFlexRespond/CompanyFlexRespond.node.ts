import type {
	IExecuteFunctions,
	INodeType,
	INodeTypeDescription,
	INodeExecutionData,
	JsonObject,
} from 'n8n-workflow';
import { NodeApiError, NodeConnectionTypes, NodeOperationError } from 'n8n-workflow';

const ACTION_LABELS: Record<string, string> = {
	text: 'Send Text (TTS)',
	hangup: 'Hang Up',
	transfer: 'Transfer Call',
	startRecognition: 'Start Recognition',
	stopRecognition: 'Stop Recognition',
	custom: 'Send Custom Activity',
};

export class CompanyFlexRespond implements INodeType {
	description: INodeTypeDescription = {
		displayName: 'CompanyFlex VoiceAI Respond',
		name: 'companyFlexRespond',
		icon: { light: 'file:companyflex.svg', dark: 'file:companyflex.svg' },
		group: ['output'],
		version: 1,
		usableAsTool: true,
		subtitle:
			"={{ ({text:'Send Text (TTS)',hangup:'Hang Up',transfer:'Transfer Call',startRecognition:'Start Recognition',stopRecognition:'Stop Recognition',custom:'Send Custom Activity'})[$parameter['operation']] }}",
		description:
			'Send a response back to an active call via the CompanyFlex Bridge. Supports TTS, transfer, hangup, and recognition control.',
		defaults: {
			name: 'CompanyFlex VoiceAI Respond',
		},
		inputs: [NodeConnectionTypes.Main],
		outputs: [NodeConnectionTypes.Main],
		credentials: [
			{
				name: 'companyFlexBridgeApi',
				required: true,
			},
		],
		properties: [
			{
				displayName: 'Conversation ID',
				name: 'conversationId',
				type: 'string',
				default: '={{ $json.conversationId }}',
				required: true,
				description: 'The conversation ID from the Trigger node',
			},
			{
				displayName: 'Resource',
				name: 'resource',
				type: 'options',
				noDataExpression: true,
				options: [
					{ name: 'Call', value: 'call' },
					{ name: 'Speech Recognition', value: 'recognition' },
				],
				default: 'call',
			},
			{
				displayName: 'Operation',
				name: 'operation',
				type: 'options',
				noDataExpression: true,
				displayOptions: { show: { resource: ['call'] } },
				options: [
					{
						name: 'Hang Up',
						value: 'hangup',
						description: 'Disconnect the call',
						action: 'Hang up the call',
					},
					{
						name: 'Send Custom Activity',
						value: 'custom',
						description: 'Send a custom activity JSON array',
						action: 'Send a custom activity',
					},
					{
						name: 'Send Text (TTS)',
						value: 'text',
						description: 'Speak text to caller via TTS',
						action: 'Speak text to the caller',
					},
					{
						name: 'Transfer',
						value: 'transfer',
						description: 'Transfer call to another number',
						action: 'Transfer the call',
					},
				],
				default: 'text',
			},
			{
				displayName: 'Operation',
				name: 'operation',
				type: 'options',
				noDataExpression: true,
				displayOptions: { show: { resource: ['recognition'] } },
				options: [
					{
						name: 'Start',
						value: 'startRecognition',
						description: 'Start speech recognition for a participant',
						action: 'Start speech recognition',
					},
					{
						name: 'Stop',
						value: 'stopRecognition',
						description: 'Stop speech recognition for a participant',
						action: 'Stop speech recognition',
					},
				],
				default: 'startRecognition',
			},

			// --- Text (TTS) ---
			{
				displayName: 'Text',
				name: 'text',
				type: 'string',
				typeOptions: { rows: 3 },
				default: '',
				required: true,
				displayOptions: { show: { operation: ['text'] } },
				description: 'Text to speak via TTS',
			},
			{
				displayName: 'Options',
				name: 'textOptions',
				type: 'collection',
				placeholder: 'Add Option',
				default: {},
				displayOptions: { show: { operation: ['text'] } },
				options: [
					{
						displayName: 'Target Participant',
						name: 'targetParticipant',
						type: 'string',
						default: '',
						placeholder: 'customer, agent',
						description:
							'Which participant should hear the TTS. Leave empty for standard bot mode. Use "customer" or "agent" for Agent Assist.',
					},
				],
			},

			// --- Transfer ---
			{
				displayName: 'Transfer Target',
				name: 'transferTarget',
				type: 'string',
				default: '',
				required: true,
				placeholder: '+4912345678',
				displayOptions: { show: { operation: ['transfer'] } },
				description: 'Phone number in E.164 format. The tel: prefix is added automatically.',
			},
			{
				displayName: 'Options',
				name: 'transferOptions',
				type: 'collection',
				placeholder: 'Add Option',
				default: {},
				displayOptions: { show: { operation: ['transfer'] } },
				options: [
					{
						displayName: 'Announcement',
						name: 'announcement',
						type: 'string',
						default: '',
						placeholder: 'Connecting you now...',
						description: 'Text to speak before transferring',
					},
					{
						displayName: 'Announcement Delay (Milliseconds)',
						name: 'delayMs',
						type: 'number',
						typeOptions: { minValue: 0, maxValue: 60000 },
						default: 4000,
						description:
							'Milliseconds to wait after the announcement before executing the transfer. Only used when an announcement is set.',
					},
				],
			},

			// --- Hangup ---
			{
				displayName: 'Options',
				name: 'hangupOptions',
				type: 'collection',
				placeholder: 'Add Option',
				default: {},
				displayOptions: { show: { operation: ['hangup'] } },
				options: [
					{
						displayName: 'Hangup Reason',
						name: 'reason',
						type: 'string',
						default: '',
						description: 'Reason for the hangup, used for logging and reporting',
					},
				],
			},

			// --- Recognition ---
			{
				displayName: 'Target Participant',
				name: 'targetParticipant',
				type: 'string',
				default: 'customer',
				required: true,
				placeholder: 'customer, agent',
				displayOptions: { show: { operation: ['startRecognition', 'stopRecognition'] } },
				description: 'The participant to start or stop speech recognition for',
			},

			// --- Custom Activity ---
			{
				displayName: 'Activities JSON',
				name: 'customActivities',
				type: 'json',
				default: '[]',
				required: true,
				displayOptions: { show: { operation: ['custom'] } },
				description: 'JSON array of Bot Framework activities to send',
			},
		],
	};

	async execute(this: IExecuteFunctions): Promise<INodeExecutionData[][]> {
		const items = this.getInputData();
		const returnData: INodeExecutionData[] = [];
		const credentials = await this.getCredentials('companyFlexBridgeApi');

		const bridgeUrl = String(credentials.bridgeUrl ?? '').replace(/\/+$/, '');

		if (!bridgeUrl) {
			throw new NodeOperationError(this.getNode(), 'Bridge API URL is required in credentials');
		}

		for (let i = 0; i < items.length; i++) {
			try {
				const conversationId = String(this.getNodeParameter('conversationId', i) ?? '').trim();
				const action = this.getNodeParameter('operation', i) as string;

				if (!conversationId) {
					throw new NodeOperationError(this.getNode(), 'Conversation ID is required', {
						itemIndex: i,
					});
				}

				// Canonical versioned Bridge API. The unversioned /api paths are deprecated.
				const basePath = `/api/v1/conversations/${encodeURIComponent(conversationId)}`;
				let endpoint = '';
				let body: Record<string, unknown> = {};

				switch (action) {
					case 'text': {
						const text = this.getNodeParameter('text', i) as string;
						const { targetParticipant: participant = '' } = this.getNodeParameter(
							'textOptions',
							i,
							{},
						) as {
							targetParticipant?: string;
						};
						if (!text) {
							throw new NodeOperationError(this.getNode(), 'Text is required for TTS action', {
								itemIndex: i,
							});
						}
						endpoint = `${basePath}/text`;
						body = { text };
						if (participant) body.targetParticipant = participant;
						break;
					}

					case 'transfer': {
						const target = this.getNodeParameter('transferTarget', i) as string;
						const { announcement = '', delayMs = 4000 } = this.getNodeParameter(
							'transferOptions',
							i,
							{},
						) as { announcement?: string; delayMs?: number };
						if (!target) {
							throw new NodeOperationError(this.getNode(), 'Transfer target is required', {
								itemIndex: i,
							});
						}
						endpoint = `${basePath}/transfer`;
						body = { target };
						if (announcement) {
							body.announcement = announcement;
							body.delayMs = delayMs;
						}
						break;
					}

					case 'hangup': {
						const { reason = '' } = this.getNodeParameter('hangupOptions', i, {}) as {
							reason?: string;
						};
						endpoint = `${basePath}/hangup`;
						if (reason) body.reason = reason;
						break;
					}

					case 'startRecognition':
					case 'stopRecognition': {
						const participant = this.getNodeParameter('targetParticipant', i) as string;
						endpoint = `${basePath}/recognition`;
						body = {
							action: action === 'startRecognition' ? 'start' : 'stop',
							targetParticipant: participant,
						};
						break;
					}

					case 'custom': {
						const activitiesJson = this.getNodeParameter('customActivities', i) as
							| string
							| unknown[];
						let activities: unknown[];
						try {
							const parsed =
								typeof activitiesJson === 'string' ? JSON.parse(activitiesJson) : activitiesJson;
							if (!Array.isArray(parsed)) {
								throw new NodeOperationError(this.getNode(), 'Activities must be a JSON array', {
									itemIndex: i,
								});
							}
							activities = parsed;
						} catch (parseError) {
							throw new NodeOperationError(
								this.getNode(),
								`Invalid activities JSON: ${(parseError as Error).message}`,
								{ itemIndex: i },
							);
						}
						endpoint = `${basePath}/activity`;
						body = { activities };
						break;
					}

					default:
						throw new NodeOperationError(this.getNode(), `Unknown action: ${action}`, {
							itemIndex: i,
						});
				}

				let response: { success?: boolean };
				try {
					response = (await this.helpers.httpRequestWithAuthentication.call(
						this,
						'companyFlexBridgeApi',
						{
							method: 'POST',
							url: `${bridgeUrl}${endpoint}`,
							body,
							json: true,
						},
					)) as { success?: boolean };
				} catch (requestError) {
					throw new NodeApiError(this.getNode(), requestError as JsonObject, { itemIndex: i });
				}

				returnData.push({
					json: {
						...items[i].json,
						voiceAiResponse: {
							action,
							actionLabel: ACTION_LABELS[action] ?? action,
							conversationId,
							success: response?.success ?? true,
						},
					},
					pairedItem: { item: i },
				});
			} catch (error) {
				if (this.continueOnFail()) {
					returnData.push({
						json: {
							...items[i].json,
							voiceAiResponse: {
								success: false,
								error: (error as Error).message ?? 'Unknown error',
							},
						},
						pairedItem: { item: i },
					});
					continue;
				}
				throw error instanceof NodeApiError
					? error
					: new NodeOperationError(this.getNode(), error as Error, { itemIndex: i });
			}
		}

		return [returnData];
	}
}
