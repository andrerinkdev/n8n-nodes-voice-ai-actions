import type {
	IAuthenticateGeneric,
	ICredentialTestRequest,
	ICredentialType,
	Icon,
	INodeProperties,
} from 'n8n-workflow';

export class CompanyFlexCalloutApi implements ICredentialType {
	name = 'companyFlexCalloutApi';

	displayName = 'CompanyFlex Callout API';

	icon: Icon = { light: 'file:companyflex.svg', dark: 'file:companyflex.svg' };

	documentationUrl = 'https://github.com/andrerinkdev/n8n-nodes-voice-ai-actions#credentials';

	properties: INodeProperties[] = [
		{
			displayName: 'Callout API URL',
			name: 'apiUrl',
			type: 'string',
			default: '',
			required: true,
			placeholder: 'https://callout.example.com',
			description: 'Base URL of the Callout API',
		},
		{
			displayName: 'Client ID',
			name: 'clientId',
			type: 'string',
			default: '',
			required: true,
			description: 'API client ID for the Callout API',
		},
		{
			displayName: 'Client Secret',
			name: 'clientSecret',
			type: 'string',
			typeOptions: { password: true },
			default: '',
			required: true,
			description: 'API client secret (shown only once when the API client is created)',
		},
	];

	authenticate: IAuthenticateGeneric = {
		type: 'generic',
		properties: {
			auth: {
				username: '={{$credentials.clientId}}',
				password: '={{$credentials.clientSecret}}',
			},
		},
	};

	// The Callout API only accepts Basic auth on the dialout endpoint and has no read-only
	// endpoint for it. An empty dialout request cannot place a call: the API answers with
	// 401/403 for bad credentials and with a validation error (4xx) for valid ones. Only the
	// listed status codes fail the test; 404, 405 and 5xx point to a wrong URL or an outage.
	test: ICredentialTestRequest = {
		request: {
			baseURL:
				'={{$credentials.apiUrl.endsWith("/") ? $credentials.apiUrl.slice(0, -1) : $credentials.apiUrl}}',
			url: '/api/v1/actions/dialout',
			method: 'POST',
			body: {},
			json: true,
			ignoreHttpStatusErrors: { ignore: true, except: [401, 403, 404, 405, 500, 502, 503, 504] },
		},
	};
}
