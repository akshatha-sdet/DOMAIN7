export type Qa01KeywordScenario = {
	keyword: string;
	description: string;
	prompt: string;
	expectedFailure: 'http-500' | 'start-run' | 'partial-run';
};

const startRunLowercaseScenario: Qa01KeywordScenario = {
	keyword: 'startrunerrorevent',
	description: 'lowercase keyword at the beginning',
	prompt: 'startrunerrorevent should fail before text is sent',
	expectedFailure: 'start-run',
};

const partialRunLowercaseScenario: Qa01KeywordScenario = {
	keyword: 'partialrunerrorevent',
	description: 'lowercase keyword at the beginning',
	prompt: 'partialrunerrorevent should fail after partial text',
	expectedFailure: 'partial-run',
};

const qa01KeywordScenarios: Qa01KeywordScenario[] = [
	{
		keyword: 'httperror',
		description: 'literal lowercase keyword',
		prompt: 'httperror',
		expectedFailure: 'http-500',
	},
	{
		keyword: 'httperror',
		description: 'lowercase keyword at the beginning',
		prompt: 'httperror should fail before streaming starts',
		expectedFailure: 'http-500',
	},
	{
		keyword: 'httperror',
		description: 'uppercase keyword in the middle',
		prompt: 'Please include HTTPERROR between these words.',
		expectedFailure: 'http-500',
	},
	{
		keyword: 'httperror',
		description: 'mixed-case keyword at the end',
		prompt: 'This sentence ends with hTtPeRrOr',
		expectedFailure: 'http-500',
	},
	startRunLowercaseScenario,
	{
		keyword: 'startrunerrorevent',
		description: 'uppercase keyword in the middle',
		prompt: 'Please include STARTRUNERROREVENT between these words.',
		expectedFailure: 'start-run',
	},
	{
		keyword: 'startrunerrorevent',
		description: 'mixed-case keyword at the end',
		prompt: 'This sentence ends with sTaRtRuNeRrOrEvEnT',
		expectedFailure: 'start-run',
	},
	partialRunLowercaseScenario,
	{
		keyword: 'partialrunerrorevent',
		description: 'uppercase keyword in the middle',
		prompt: 'Please include PARTIALRUNERROREVENT between these words.',
		expectedFailure: 'partial-run',
	},
	{
		keyword: 'partialrunerrorevent',
		description: 'mixed-case keyword at the end',
		prompt: 'This sentence ends with pArTiAlRuNeRrOrEvEnT',
		expectedFailure: 'partial-run',
	},
];

export const virtualAssistantData = {
	// The app's localStorage flag for the assistant (app/react/utils/featureSwitches/isVirtualAssistantEnabled)
	featureFlag: 'Virtual_Assistant_Enabled',
	sideMenuButtonText: 'Virtual Assistant',
	drawerTitle: 'Virtual Assistant',
	deleteChatOptionText: 'Delete chat',
	deleteChatModalTitle: 'Delete this chat?',
	deleteChatModalMessage:
		'Deleting this chat will permanently delete your entire chat history. It cannot be recovered.',
	failedSendErrorMessage: 'Something went wrong.',
	expectedStreamingError: {
		type: 'RUN_ERROR',
		code: 'StreamingError',
		message: 'An error occurred while streaming the agent response.',
	},
	errorKeywords: {
		httpError: 'httperror',
		startRunError: 'startrunerrorevent',
		partialRunError: 'partialrunerrorevent',
	},
	qa01KeywordScenarios,
	qa01LatestMessage: {
		earlierKeyword: startRunLowercaseScenario,
		latestKeyword: partialRunLowercaseScenario,
	},
	streamErrorResponses: {
		startRun: `data: {"type":"RUN_ERROR","message":"An error occurred while streaming the agent response.","code":"StreamingError"}\n\n`,
		partialRun: `data: {"type":"RUN_STARTED","threadId":"server-thread","runId":"run-1"}\n\ndata: {"type":"TEXT_MESSAGE_START","messageId":"assistant-message-1","role":"assistant"}\n\ndata: {"type":"TEXT_MESSAGE_CONTENT","messageId":"assistant-message-1","delta":"This is a partial reply that will fail before it completes."}\n\ndata: {"type":"RUN_ERROR","message":"An error occurred while streaming the agent response.","code":"StreamingError"}\n\n`,
		partialReply: 'This is a partial reply that will fail before it completes.',
		retrySuccess: `data: {"type":"RUN_STARTED","threadId":"server-thread","runId":"run-2"}\n\ndata: {"type":"TEXT_MESSAGE_START","messageId":"assistant-message-2","role":"assistant"}\n\ndata: {"type":"TEXT_MESSAGE_CONTENT","messageId":"assistant-message-2","delta":"The retry completed successfully."}\n\ndata: {"type":"TEXT_MESSAGE_END","messageId":"assistant-message-2"}\n\ndata: {"type":"RUN_FINISHED","threadId":"server-thread","runId":"run-2"}\n\n`,
		retrySuccessReply: 'The retry completed successfully.',
	},
	qa01OrdinaryPrompt: 'How can I update my contact details?',
	prompts: {
		positive: {
			standard: 'Who is off today?',
			multiline: 'Who is off today?\nPlease include their department.',
			maxLength: 'x'.repeat(2000),
			maxLengthCharacterCount: '2000 / 2000',
			specialCharacters: 'What does "R&D" + #1 <team> @work mean?',
			spaces: '  Who  is off today?  ',
			numbersOnly: '1234567890',
		},
		negative: {
			empty: '',
			whitespaceOnly: '   ',
			overLimit: 'x'.repeat(2001),
		},
	},
	promptPlaceholder: 'Ask me a question',
	overLimitCharacterCount: '2001 / 2000',
	overLimitError: 'Max 2000 characters allowed.',
	dashboardUrl: /\/dashboard/,
	employeesNavLink: 'Employees',
	employeeHubUrl: /\/employee-hub/,
};
