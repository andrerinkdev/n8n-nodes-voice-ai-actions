import type { IAuthenticateGeneric, ICredentialType, Icon, INodeProperties } from 'n8n-workflow';

// LiveHub only accepts HTTP Basic auth on the dialout endpoint and offers no read-only
// endpoint for it. The credential is therefore tested by the Dialout node (testedBy).
export class CompanyFlexLiveHubApi implements ICredentialType {
	name = 'companyFlexLiveHubApi';

	displayName = 'CompanyFlex LiveHub API';

	icon: Icon = { light: 'file:companyflex.svg', dark: 'file:companyflex.svg' };

	documentationUrl = 'https://techdocs.audiocodes.com/livehub/Content/LiveHub/Dialout%20API.htm';

	properties: INodeProperties[] = [
		{
			displayName: 'LiveHub API URL',
			name: 'apiUrl',
			type: 'string',
			default: 'https://livehub.audiocodes.io',
			required: true,
			description: 'Base URL of the LiveHub REST API',
		},
		{
			displayName: 'Client ID',
			name: 'clientId',
			type: 'string',
			default: '',
			required: true,
			description: 'API client ID from LiveHub Portal > Manage Account > API Clients',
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
