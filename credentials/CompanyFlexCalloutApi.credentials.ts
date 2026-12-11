import type { IAuthenticateGeneric, ICredentialType, Icon, INodeProperties } from 'n8n-workflow';

// The Callout API only accepts HTTP Basic auth on the dialout endpoint and offers no read-only
// endpoint for it. The credential is therefore tested by the Dialout node (testedBy).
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
}
