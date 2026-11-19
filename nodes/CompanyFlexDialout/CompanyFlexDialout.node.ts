import type {
	ICredentialTestFunctions,
	ICredentialsDecrypted,
	IExecuteFunctions,
	INodeCredentialTestResult,
	INodeType,
	INodeTypeDescription,
	INodeExecutionData,
	JsonObject,
} from 'n8n-workflow';
import { NodeApiError, NodeConnectionTypes, NodeOperationError } from 'n8n-workflow';

const E164_REGEX = /^\+[1-9]\d{1,14}$/;

export class CompanyFlexDialout implements INodeType {
	description: INodeTypeDescription = {
		displayName: 'CompanyFlex VoiceAI Dialout',
		name: 'companyFlexDialout',
		icon: { light: 'file:companyflex.svg', dark: 'file:companyflex.svg' },
		group: ['output'],
		version: 1,
		usableAsTool: true,
		subtitle: '={{ $parameter["target"] ? "Call " + $parameter["target"] : "" }}',
		description:
			'Initiate an outbound call via CompanyFlex VoiceAI (AudioCodes LiveHub). The call is connected to your Voice Bot after the target answers.',
		defaults: {
			name: 'CompanyFlex VoiceAI Dialout',
		},
		inputs: [NodeConnectionTypes.Main],
		outputs: [NodeConnectionTypes.Main],
		credentials: [
			{
				name: 'companyFlexLiveHubApi',
				required: true,
				testedBy: 'liveHubApiTest',
			},
		],
		properties: [
			{
				displayName: 'Bot ID',
				name: 'botId',
				type: 'string',
				default: '',
				required: true,
				placeholder: 'ab4d6b13-1ecf-4bdf-86da-ac5eb7e23922',
				description:
					'UUID of the bot in LiveHub (Portal > Bot Connections > select the bot > copy ID)',
			},
			{
				displayName: 'Target Number',
				name: 'target',
				type: 'string',
				default: '',
				required: true,
				placeholder: '+4912345678',
				description: 'Phone number to call in E.164 format (e.g. +4912345678). The tel: prefix is added automatically.',
			},
			{
				displayName: 'Caller Number',
				name: 'caller',
				type: 'string',
				default: '',
				required: true,
				placeholder: '+4930123456',
				description:
					'Caller ID in E.164 format shown to the called party. Must be an allowed number configured in LiveHub.',
			},
			{
				displayName: 'Caller Display Name',
				name: 'callerDisplayName',
				type: 'string',
				default: '',
				placeholder: 'My Company',
				description: 'Optional display name shown alongside the caller ID',
			},
			{
				displayName: 'Metadata',
				name: 'metadata',
				type: 'json',
				default: '{}',
				description:
					'Optional JSON object sent to the bot as dialoutMetadata in the call.start event',
			},
			{
				displayName: 'Answer Timeout (Seconds)',
				name: 'answerTimeoutSec',
				type: 'number',
				typeOptions: { minValue: 1, maxValue: 300 },
				default: 20,
				description: 'Seconds to wait for the target to answer before giving up (1-300)',
			},
			{
				displayName: 'Machine Detection',
				name: 'machineDetection',
				type: 'options',
				options: [
					{
						name: 'Detect',
						value: 'detect',
						description: 'Detect answering machines and allow the bot to leave a voicemail',
					},
					{ name: 'Disabled', value: 'disabled', description: 'No machine detection' },
					{
						name: 'Disconnect',
						value: 'disconnect',
						description: 'Hang up immediately if an answering machine is detected',
					},
				],
				default: 'disabled',
				description: 'How to handle answering machines or fax tones',
			},
			{
				displayName: 'Notify URL',
				name: 'notifyUrl',
				type: 'string',
				default: '',
				placeholder: 'https://my-app.example.com/call-status',
				description: 'Optional URL to receive call-status update notifications',
			},
		],
	};

	methods = {
		credentialTest: {
			// LiveHub has no read-only endpoint that accepts Basic auth. An empty dialout request
			// cannot place a call: LiveHub rejects it with 401/403 for bad credentials and with
			// a validation error (4xx) when the credentials are valid.
			async liveHubApiTest(
				this: ICredentialTestFunctions,
				credential: ICredentialsDecrypted,
			): Promise<INodeCredentialTestResult> {
				const data = credential.data ?? {};
				const apiUrl = String(data.apiUrl ?? '').replace(/\/+$/, '');
				const auth = Buffer.from(`${data.clientId ?? ''}:${data.clientSecret ?? ''}`).toString('base64');
				try {
					// ICredentialTestFunctions only exposes helpers.request; httpRequest is not available here.
					// eslint-disable-next-line @n8n/community-nodes/no-deprecated-workflow-functions
					const response = (await this.helpers.request({
						method: 'POST',
						uri: `${apiUrl}/api/v1/actions/dialout`,
						headers: { Authorization: `Basic ${auth}` },
						body: {},
						json: true,
						simple: false,
						resolveWithFullResponse: true,
					})) as { statusCode: number };
					if (response.statusCode === 401 || response.statusCode === 403) {
						return { status: 'Error', message: 'Invalid Client ID or Client Secret' };
					}
					if (response.statusCode >= 500) {
						return { status: 'Error', message: `LiveHub returned HTTP ${response.statusCode}` };
					}
					return { status: 'OK', message: 'Connection successful' };
				} catch (error) {
					return { status: 'Error', message: `Could not reach LiveHub: ${(error as Error).message}` };
				}
			},
		},
	};

	async execute(this: IExecuteFunctions): Promise<INodeExecutionData[][]> {
		const items = this.getInputData();
		const returnData: INodeExecutionData[] = [];
		const credentials = await this.getCredentials('companyFlexLiveHubApi');

		const apiUrl = String(credentials.apiUrl ?? '').replace(/\/+$/, '');
		const clientId = credentials.clientId as string;
		const clientSecret = credentials.clientSecret as string;

		if (!apiUrl) {
			throw new NodeOperationError(
				this.getNode(),
				'LiveHub API URL is required in credentials',
			);
		}
		if (!clientId || !clientSecret) {
			throw new NodeOperationError(
				this.getNode(),
				'LiveHub API credentials (Client ID and Secret) are required',
			);
		}

		for (let i = 0; i < items.length; i++) {
			try {
				const botId = this.getNodeParameter('botId', i) as string;
				let target = (this.getNodeParameter('target', i) as string).trim();
				let caller = (this.getNodeParameter('caller', i) as string).trim();
				const callerDisplayName = this.getNodeParameter('callerDisplayName', i, '') as string;
				const metadataJson = this.getNodeParameter('metadata', i, '{}') as string | object;
				const answerTimeoutSec = this.getNodeParameter('answerTimeoutSec', i, 20) as number;
				const machineDetection = this.getNodeParameter('machineDetection', i, 'disabled') as string;
				const notifyUrl = this.getNodeParameter('notifyUrl', i, '') as string;

				if (!botId) {
					throw new NodeOperationError(this.getNode(), 'Bot ID is required', { itemIndex: i });
				}
				if (!target) {
					throw new NodeOperationError(this.getNode(), 'Target number is required', {
						itemIndex: i,
					});
				}
				if (!caller) {
					throw new NodeOperationError(this.getNode(), 'Caller number is required', {
						itemIndex: i,
					});
				}

				// Normalize target: strip @domain, add tel: prefix
				target = target.split('@')[0];
				if (!target.startsWith('tel:') && !target.startsWith('sip:') && !target.startsWith('sips:')) {
					target = `tel:${target}`;
				}

				// Normalize caller: strip prefixes and @domain, keep raw number
				caller = caller.replace(/^(tel:|sip:|sips:)/i, '').split('@')[0];

				// Validate E.164 format
				const targetNumber = target.startsWith('tel:') ? target.substring(4) : null;
				if (targetNumber !== null && !E164_REGEX.test(targetNumber)) {
					throw new NodeOperationError(
						this.getNode(),
						`Target number "${targetNumber}" is not in E.164 format (e.g. +4912345678)`,
						{ itemIndex: i },
					);
				}
				if (!E164_REGEX.test(caller)) {
					throw new NodeOperationError(
						this.getNode(),
						`Caller number "${caller}" is not in E.164 format (e.g. +4930123456)`,
						{ itemIndex: i },
					);
				}

				// Parse metadata
				let metadata: Record<string, unknown> | undefined;
				try {
					const parsed =
						typeof metadataJson === 'string' ? JSON.parse(metadataJson) : metadataJson;
					if (parsed && typeof parsed === 'object' && Object.keys(parsed as object).length > 0) {
						metadata = parsed as Record<string, unknown>;
					}
				} catch {
					throw new NodeOperationError(this.getNode(), 'Invalid metadata JSON', { itemIndex: i });
				}

				const body: Record<string, unknown> = {
					bot: botId,
					target,
					caller,
					answerTimeoutSec,
					machineDetection,
				};

				if (callerDisplayName) body.callerDisplayName = callerDisplayName;
				if (metadata) body.metadata = metadata;
				if (notifyUrl) body.notifyUrl = notifyUrl;

				let responseBody: { conversationId?: string };
				try {
					responseBody = (await this.helpers.httpRequestWithAuthentication.call(
						this,
						'companyFlexLiveHubApi',
						{
							method: 'POST',
							url: `${apiUrl}/api/v1/actions/dialout`,
							body,
							json: true,
						},
					)) as { conversationId?: string };
				} catch (requestError) {
					throw new NodeApiError(this.getNode(), requestError as JsonObject, { itemIndex: i });
				}

				returnData.push({
					json: {
						...items[i].json,
						dialout: {
							success: true,
							conversationId: responseBody?.conversationId ?? '',
							botId,
							target,
							caller,
						},
					},
					pairedItem: { item: i },
				});
			} catch (error) {
				if (this.continueOnFail()) {
					returnData.push({
						json: {
							...items[i].json,
							dialout: {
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
