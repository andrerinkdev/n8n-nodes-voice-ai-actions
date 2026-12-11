import type {
	IAuthenticateGeneric,
	ICredentialTestRequest,
	ICredentialType,
	Icon,
	INodeProperties,
} from 'n8n-workflow';

export class CompanyFlexBridgeApi implements ICredentialType {
	name = 'companyFlexBridgeApi';

	displayName = 'CompanyFlex Bridge API';

	icon: Icon = { light: 'file:companyflex.svg', dark: 'file:companyflex.svg' };

	documentationUrl = 'https://github.com/andrerinkdev/n8n-nodes-voice-ai-actions#credentials';

	properties: INodeProperties[] = [
		{
			displayName: 'Bridge API URL',
			name: 'bridgeUrl',
			type: 'string',
			default: '',
			placeholder: 'https://bridge.example.com',
			required: true,
			description: 'Base URL of the CompanyFlex Bridge API',
		},
		{
			displayName: 'API Token',
			name: 'apiToken',
			type: 'string',
			typeOptions: { password: true },
			default: '',
			required: true,
			description:
				'Bearer token for the Bridge API. The trigger also expects the Bridge to send this token when it calls the n8n webhook.',
		},
	];

	authenticate: IAuthenticateGeneric = {
		type: 'generic',
		properties: {
			headers: {
				Authorization: '=Bearer {{$credentials.apiToken}}',
			},
		},
	};

	test: ICredentialTestRequest = {
		request: {
			baseURL: '={{$credentials.bridgeUrl.endsWith("/") ? $credentials.bridgeUrl.slice(0, -1) : $credentials.bridgeUrl}}',
			url: '/api/v1/conversations',
			method: 'GET',
			qs: { limit: 1 },
		},
	};
}
