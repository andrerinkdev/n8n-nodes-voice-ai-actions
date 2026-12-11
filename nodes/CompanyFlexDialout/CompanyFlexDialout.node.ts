import type {
	IExecuteFunctions,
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
			'Initiate an outbound call via CompanyFlex VoiceAI. The call is connected to your Voice Bot after the target answers.',
		defaults: {
			name: 'CompanyFlex VoiceAI Dialout',
		},
		inputs: [NodeConnectionTypes.Main],
		outputs: [NodeConnectionTypes.Main],
		credentials: [
			{
				name: 'companyFlexCalloutApi',
				required: true,
			},
		],
		properties: [
			{
				displayName: 'Operation',
				name: 'operation',
				type: 'options',
				noDataExpression: true,
				options: [
					{
						name: 'Start Call',
						value: 'startCall',
						description: 'Call a phone number and connect it to a bot',
						action: 'Start an outbound call',
					},
				],
				default: 'startCall',
			},
			{
				displayName: 'Bot ID',
				name: 'botId',
				type: 'string',
				default: '',
				required: true,
				placeholder: 'ab4d6b13-1ecf-4bdf-86da-ac5eb7e23922',
				description: 'UUID of the bot that handles the call after the target answers',
			},
			{
				displayName: 'Target Number',
				name: 'target',
				type: 'string',
				default: '',
				required: true,
				placeholder: '+4912345678',
				description:
					'Phone number to call in E.164 format (e.g. +4912345678). The tel: prefix is added automatically.',
			},
			{
				displayName: 'Caller Number',
				name: 'caller',
				type: 'string',
				default: '',
				required: true,
				placeholder: '+4930123456',
				description:
					'Caller ID in E.164 format shown to the called party. Must be a number that is allowed for your account.',
			},
			{
				displayName: 'Options',
				name: 'options',
				type: 'collection',
				placeholder: 'Add Option',
				default: {},
				options: [
					{
						displayName: 'Answer Timeout (Seconds)',
						name: 'answerTimeoutSec',
						type: 'number',
						typeOptions: { minValue: 1, maxValue: 300 },
						default: 20,
						description: 'Seconds to wait for the target to answer before giving up (1-300)',
					},
					{
						displayName: 'Caller Display Name',
						name: 'callerDisplayName',
						type: 'string',
						default: '',
						placeholder: 'My Company',
						description: 'Display name shown alongside the caller ID',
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
						displayName: 'Metadata',
						name: 'metadata',
						type: 'fixedCollection',
						typeOptions: { multipleValues: true },
						placeholder: 'Add Metadata Field',
						default: {},
						description:
							'Key-value pairs sent to the bot as dialoutMetadata in the call.start event',
						options: [
							{
								displayName: 'Field',
								name: 'fields',
								values: [
									{
										displayName: 'Key',
										name: 'key',
										type: 'string',
										default: '',
										required: true,
										placeholder: 'customerId',
										description: 'Name of the metadata field',
									},
									{
										displayName: 'Value',
										name: 'value',
										type: 'string',
										default: '',
										required: true,
										placeholder: '12345',
										description: 'Value of the metadata field',
									},
								],
							},
						],
					},
					{
						displayName: 'Notify URL',
						name: 'notifyUrl',
						type: 'string',
						default: '',
						placeholder: 'https://my-app.example.com/call-status',
						description: 'URL that receives call-status update notifications',
					},
				],
			},
		],
	};

	async execute(this: IExecuteFunctions): Promise<INodeExecutionData[][]> {
		const items = this.getInputData();
		const returnData: INodeExecutionData[] = [];
		const credentials = await this.getCredentials('companyFlexCalloutApi');

		const apiUrl = String(credentials.apiUrl ?? '').replace(/\/+$/, '');
		const clientId = credentials.clientId as string;
		const clientSecret = credentials.clientSecret as string;

		if (!apiUrl) {
			throw new NodeOperationError(this.getNode(), 'Callout API URL is required in credentials');
		}
		if (!clientId || !clientSecret) {
			throw new NodeOperationError(
				this.getNode(),
				'Callout API credentials (Client ID and Secret) are required',
			);
		}

		for (let i = 0; i < items.length; i++) {
			try {
				const botId = this.getNodeParameter('botId', i) as string;
				let target = (this.getNodeParameter('target', i) as string).trim();
				let caller = (this.getNodeParameter('caller', i) as string).trim();
				const options = this.getNodeParameter('options', i, {}) as {
					answerTimeoutSec?: number;
					callerDisplayName?: string;
					machineDetection?: string;
					metadata?: { fields?: Array<{ key: string; value: string }> };
					notifyUrl?: string;
				};
				const callerDisplayName = options.callerDisplayName ?? '';
				const answerTimeoutSec = options.answerTimeoutSec ?? 20;
				const machineDetection = options.machineDetection ?? 'disabled';
				const notifyUrl = options.notifyUrl ?? '';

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
				if (
					!target.startsWith('tel:') &&
					!target.startsWith('sip:') &&
					!target.startsWith('sips:')
				) {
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

				// Build metadata from the key-value pairs
				let metadata: Record<string, string> | undefined;
				for (const field of options.metadata?.fields ?? []) {
					const key = String(field.key ?? '').trim();
					if (!key) continue;
					metadata = metadata ?? {};
					metadata[key] = String(field.value ?? '');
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
						'companyFlexCalloutApi',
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
