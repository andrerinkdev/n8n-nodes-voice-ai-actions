import type {
	IDataObject,
	IHookFunctions,
	IHttpRequestMethods,
	INodeExecutionData,
	INodeType,
	INodeTypeDescription,
	IWebhookFunctions,
	IWebhookResponseData,
	JsonObject,
} from 'n8n-workflow';
import { NodeApiError, NodeConnectionTypes, NodeOperationError } from 'n8n-workflow';

interface BridgeEvent {
	event: string;
	conversationId: string;
	callerNumber: string;
	botId: string;
	mode: string;
	text: string;
	digit: string;
	participant: string;
	participantNumber: string;
	participants: Array<{ participant: string; uriUser?: string; uriHost?: string }>;
	timestamp: string;
}

interface BridgeRoute {
	botId: string;
	webhookUrl: string;
}

// Maps event name to output index (0-3). Unknown events fall to index 4 ("other").
const EVENT_OUTPUT: Record<string, number> = {
	'call.start': 0,
	message: 1,
	dtmf: 2,
	'call.end': 3,
};

const OUTPUT_COUNT = 5;

/** Constant-time string comparison, so the token cannot be guessed via response timing. */
function safeEqual(a: string, b: string): boolean {
	if (!a || !b) return false;
	let diff = a.length ^ b.length;
	for (let i = 0; i < Math.max(a.length, b.length); i++) {
		diff |= (a.charCodeAt(i % a.length) || 0) ^ (b.charCodeAt(i % b.length) || 0);
	}
	return diff === 0;
}

async function bridgeRequest(
	ctx: IHookFunctions,
	method: IHttpRequestMethods,
	path: string,
	body?: IDataObject,
): Promise<IDataObject> {
	const credentials = await ctx.getCredentials('companyFlexBridgeApi');
	const bridgeUrl = String(credentials.bridgeUrl ?? '').replace(/\/+$/, '');
	try {
		return (await ctx.helpers.httpRequestWithAuthentication.call(ctx, 'companyFlexBridgeApi', {
			method,
			url: `${bridgeUrl}/api/v1${path}`,
			body,
			json: true,
		})) as IDataObject;
	} catch (error) {
		throw new NodeApiError(ctx.getNode(), error as JsonObject);
	}
}

async function findRoute(ctx: IHookFunctions, botId: string): Promise<BridgeRoute | undefined> {
	const response = await bridgeRequest(ctx, 'GET', '/routes?limit=500');
	const routes = (response.routes as BridgeRoute[] | undefined) ?? [];
	return routes.find((route) => route.botId === botId);
}

export class CompanyFlexTrigger implements INodeType {
	description: INodeTypeDescription = {
		displayName: 'CompanyFlex VoiceAI Trigger',
		name: 'companyFlexTrigger',
		icon: { light: 'file:companyflex.svg', dark: 'file:companyflex.svg' },
		group: ['trigger'],
		version: 1,
		subtitle: '={{ $parameter["botId"] === "*" ? "All bots" : "Bot " + $parameter["botId"] }}',
		description:
			'Receives voice call events from CompanyFlex VoiceAI via the CompanyFlex Bridge. Each event type routes to a dedicated output.',
		defaults: {
			name: 'CompanyFlex VoiceAI Trigger',
		},
		inputs: [],
		outputs: [
			NodeConnectionTypes.Main,
			NodeConnectionTypes.Main,
			NodeConnectionTypes.Main,
			NodeConnectionTypes.Main,
			NodeConnectionTypes.Main,
		],
		outputNames: ['call.start', 'message', 'dtmf', 'call.end', 'other'],
		credentials: [
			{
				name: 'companyFlexBridgeApi',
				required: true,
			},
		],
		webhooks: [
			{
				name: 'default',
				httpMethod: 'POST',
				responseMode: 'onReceived',
				responseData: 'noData',
				path: 'webhook',
			},
		],
		properties: [
			{
				displayName: 'Bot ID',
				name: 'botId',
				type: 'string',
				default: '*',
				required: true,
				placeholder: 'ab4d6b13-1ecf-4bdf-86da-ac5eb7e23922',
				description:
					'Bot whose calls this trigger receives. Use * for the default route that covers all bots without their own route.',
			},
			{
				displayName: 'Register Route Automatically',
				name: 'autoRegister',
				type: 'boolean',
				default: true,
				required: true,
				description:
					'Whether to create the route in the CompanyFlex Bridge on activation and remove it on deactivation. Turn off to manage routes manually in the Bridge admin dashboard.',
			},
			{
				displayName:
					'Copy the webhook URL and add it as a route in your CompanyFlex Bridge admin dashboard. Set the same API token on the route as in the Bridge API credentials.',
				name: 'manualNotice',
				type: 'notice',
				default: '',
				displayOptions: { show: { autoRegister: [false] } },
			},
		],
	};

	webhookMethods = {
		default: {
			async checkExists(this: IHookFunctions): Promise<boolean> {
				if (!this.getNodeParameter('autoRegister', true)) return true;
				const botId = this.getNodeParameter('botId') as string;
				const webhookUrl = this.getNodeWebhookUrl('default') as string;
				const route = await findRoute(this, botId);
				return route?.webhookUrl === webhookUrl;
			},

			async create(this: IHookFunctions): Promise<boolean> {
				if (!this.getNodeParameter('autoRegister', true)) return true;
				const botId = this.getNodeParameter('botId') as string;
				const webhookUrl = this.getNodeWebhookUrl('default') as string;

				// Never silently take over a route that points to another workflow or URL.
				const existing = await findRoute(this, botId);
				if (existing && existing.webhookUrl !== webhookUrl) {
					throw new NodeOperationError(
						this.getNode(),
						`The Bridge already has a route for bot "${botId}" pointing to ${existing.webhookUrl}`,
						{
							description:
								'Deactivate the other workflow or delete the route in the Bridge admin dashboard first. This also happens when you test a trigger whose production workflow is active.',
						},
					);
				}

				const credentials = await this.getCredentials('companyFlexBridgeApi');
				await bridgeRequest(this, 'POST', '/routes', {
					botId,
					webhookUrl,
					token: credentials.apiToken as string,
					label: `n8n: ${this.getWorkflow().name ?? this.getWorkflow().id}`,
				});

				const staticData = this.getWorkflowStaticData('node');
				staticData.registeredBotId = botId;
				return true;
			},

			async delete(this: IHookFunctions): Promise<boolean> {
				const staticData = this.getWorkflowStaticData('node');
				const botId = staticData.registeredBotId as string | undefined;
				if (!botId) return true;

				// Only remove the route if it still points to this webhook.
				const webhookUrl = this.getNodeWebhookUrl('default') as string;
				const route = await findRoute(this, botId);
				if (route?.webhookUrl === webhookUrl) {
					await bridgeRequest(this, 'DELETE', `/routes/${encodeURIComponent(botId)}`);
				}
				delete staticData.registeredBotId;
				return true;
			},
		},
	};

	async webhook(this: IWebhookFunctions): Promise<IWebhookResponseData> {
		const req = this.getRequestObject();
		const res = this.getResponseObject();

		const credentials = await this.getCredentials('companyFlexBridgeApi');
		const expectedToken = String(credentials.apiToken ?? '');

		const authHeader = String(req.headers.authorization ?? '');
		const receivedToken = authHeader.startsWith('Bearer ') ? authHeader.substring(7) : '';

		if (!safeEqual(receivedToken, expectedToken)) {
			res.status(401).json({ error: 'Unauthorized' });
			return { noWebhookResponse: true };
		}

		const body = (req.body ?? {}) as Partial<BridgeEvent>;

		const eventData: INodeExecutionData = {
			json: {
				event: body.event ?? '',
				conversationId: body.conversationId ?? '',
				callerNumber: body.callerNumber ?? '',
				botId: body.botId ?? '',
				mode: body.mode ?? 'bot',
				text: body.text ?? '',
				digit: body.digit ?? '',
				participant: body.participant ?? '',
				participantNumber: body.participantNumber ?? '',
				participants: body.participants ?? [],
				timestamp: body.timestamp ?? new Date().toISOString(),
			},
		};

		const outputIndex = EVENT_OUTPUT[body.event ?? ''] ?? OUTPUT_COUNT - 1;
		const workflowData: INodeExecutionData[][] = Array.from({ length: OUTPUT_COUNT }, () => []);
		workflowData[outputIndex] = [eventData];

		return { workflowData };
	}
}
