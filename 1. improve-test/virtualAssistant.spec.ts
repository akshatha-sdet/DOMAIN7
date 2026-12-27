import type { Response, TestInfo } from '@playwright/test';
import { test, expect } from 'fixtures';
import { Tags } from 'tests/tags';
import { DashboardPage, DASHBOARD_LOAD_TIMEOUT } from 'pages/dashboard.page';
import { VirtualAssistant } from 'pages/components/virtualAssistant';
import { EmployeeHelper } from 'helpers/employeeHelper';
import { env } from 'config/env';
import { virtualAssistantData, type Qa01KeywordScenario } from './data/virtualAssistant.data';

const isRecord = (value: unknown): value is Record<string, unknown> =>
	typeof value === 'object' && value !== null && !Array.isArray(value);

const parseEventStream = (body: string): unknown[] =>
	body
		.split(/\r?\n/)
		.filter((line) => line.startsWith('data:'))
		.map((line) => line.slice(5).trim())
		.filter((data) => data !== '[DONE]')
		.map((data) => {
			const event: unknown = JSON.parse(data);
			return event;
		});

const getEventTypes = (events: unknown[]): string[] =>
	events
		.map((event) => (isRecord(event) ? event.type : undefined))
		.filter((type): type is string => typeof type === 'string');

const getTextContent = (events: unknown[]): string =>
	events
		.filter(isRecord)
		.filter((event) => event.type === 'TEXT_MESSAGE_CONTENT')
		.map((event) => event.delta)
		.filter((delta): delta is string => typeof delta === 'string')
		.join('');

const validateQa01KeywordOutcome = async (
	response: Response,
	scenario: Qa01KeywordScenario,
	virtualAssistant: VirtualAssistant,
	testInfo: TestInfo
): Promise<void> => {
	const responseBody = await response.text();
	const events = parseEventStream(responseBody);
	const eventTypes = getEventTypes(events);
	const message = virtualAssistant.userMessage(scenario.prompt);

	expect(response.request().postData() ?? '').toContain(scenario.prompt);
	await expect(message).toBeVisible();
	await expect(message).toHaveCount(1);
	await expect(message).toHaveText(scenario.prompt);

	if (scenario.expectedFailure === 'http-500') {
		expect(response.status()).toBe(500);
		expect(response.headers()['content-type']).toContain('application/json');
		expect(response.headers()['content-type']).not.toContain('text/event-stream');
		expect(events).toHaveLength(0);
		expect(responseBody).not.toContain('data:');
		const errorBody: unknown = JSON.parse(responseBody);
		expect(errorBody).toEqual(
			expect.objectContaining({
				statusCode: 500,
				message: expect.any(String),
			})
		);
		await expect(virtualAssistant.errorCardMessage).toBeVisible();
		await expect(virtualAssistant.errorCardMessage).toHaveText(virtualAssistantData.failedSendErrorMessage);
		await expect(virtualAssistant.errorCardRetryButton).toBeVisible();
		await expect(virtualAssistant.errorCardRetryButton).toBeEnabled();
		testInfo.annotations.push({
			type: 'QA01 simulation',
			description: `Simulated error path validated for ${scenario.keyword}.`,
		});
		return;
	}

	expect(response.status()).toBe(200);
	expect(response.headers()['content-type']).toContain('text/event-stream');
	expect(eventTypes[eventTypes.length - 1]).toBe('RUN_ERROR');
	expect(eventTypes).not.toContain('TEXT_MESSAGE_END');
	expect(eventTypes).not.toContain('RUN_FINISHED');
	const runErrors = events.filter(
		(event): event is Record<string, unknown> => isRecord(event) && event.type === 'RUN_ERROR'
	);
	expect(runErrors[runErrors.length - 1]).toMatchObject(virtualAssistantData.expectedStreamingError);

	if (scenario.expectedFailure === 'start-run') {
		expect(eventTypes).toEqual(['RUN_ERROR']);
		expect(eventTypes).toHaveLength(1);
	} else {
		expect(eventTypes).toContain('RUN_STARTED');
		expect(eventTypes).toContain('TEXT_MESSAGE_CONTENT');
		const partialText = getTextContent(events);
		expect(partialText).not.toBe('');
		await expect(virtualAssistant.assistantMessage(partialText)).toBeVisible();
	}

	await expect(virtualAssistant.errorCardMessage).toBeVisible();
	await expect(virtualAssistant.errorCardMessage).toHaveText(virtualAssistantData.failedSendErrorMessage);
	await expect(virtualAssistant.errorCardRetryButton).toBeVisible();
	await expect(virtualAssistant.errorCardRetryButton).toBeEnabled();
	testInfo.annotations.push({
		type: 'QA01 simulation',
		description: `Simulated error path validated for ${scenario.keyword}.`,
	});
};

test.describe('Virtual Assistant', { tag: Tags.VirtualAssistant }, () => {
	test.use({ featureFlags: [virtualAssistantData.featureFlag] });

	test('An admin opens the Virtual Assistant drawer from the side menu', async ({ page, loginAsAdmin }) => {
		const virtualAssistant = new VirtualAssistant(page);

		await test.step('the side menu shows Virtual Assistant', async () => {
			await expect(virtualAssistant.sideMenuButton).toHaveText(virtualAssistantData.sideMenuButtonText);
			await expect(virtualAssistant.sideMenuButton).toHaveAttribute('aria-expanded', 'false');
		});

		await test.step('the drawer opens over the dashboard with its title, minimise button and options menu', async () => {
			await virtualAssistant.openFromSideMenu();

			await expect(virtualAssistant.drawer).toBeVisible();
			await expect(virtualAssistant.drawer).toHaveAccessibleName(virtualAssistantData.drawerTitle);
			await expect(virtualAssistant.minimiseButton).toBeVisible();
			await expect(virtualAssistant.optionsMenuButton).toBeVisible();
			await expect(virtualAssistant.sideMenuButton).toHaveAttribute('aria-expanded', 'true');
			await expect(page).toHaveURL(virtualAssistantData.dashboardUrl);
			await expect(loginAsAdmin.companyNameHeading).toBeVisible();
			await expect(virtualAssistant.disclaimer).toBeVisible();
		});

		await test.step('the options menu offers Delete chat', async () => {
			await virtualAssistant.openOptionsMenu();

			await expect(virtualAssistant.deleteChatOption).toHaveText(virtualAssistantData.deleteChatOptionText);
		});
	});

	test('An admin sees the welcome message in a new chat', async ({ page, loginAsAdmin }) => {
		const virtualAssistant = new VirtualAssistant(page);
		await expect(loginAsAdmin.companyNameHeading).toBeVisible();

		await virtualAssistant.openFromSideMenu();

		await expect(virtualAssistant.welcomeHeading).toBeVisible();
		await expect(virtualAssistant.welcomeIntroduction).not.toBeEmpty();
	});

	test('An admin sees and can edit the prompt input', async ({ page, loginAsAdmin }) => {
		const virtualAssistant = new VirtualAssistant(page);
		await expect(loginAsAdmin.companyNameHeading).toBeVisible();
		await virtualAssistant.openFromSideMenu();

		await test.step('the empty input and AI disclaimer are shown', async () => {
			await expect(virtualAssistant.promptInput).toBeVisible();
			await expect(virtualAssistant.promptInput).toHaveAttribute(
				'placeholder',
				virtualAssistantData.promptPlaceholder
			);
			await expect(virtualAssistant.submitPromptButton).toBeHidden();
			await expect(virtualAssistant.disclaimer).toBeVisible();
			await expect(virtualAssistant.disclaimer).toHaveText(/\S/);
			await expect(virtualAssistant.disclaimerInfoButton).toBeVisible();
		});

		await test.step('entering a prompt shows the text and Send button', async () => {
			await virtualAssistant.enterPrompt(virtualAssistantData.prompts.positive.standard);

			await expect(virtualAssistant.promptInput).toHaveValue(virtualAssistantData.prompts.positive.standard);
			await expect(virtualAssistant.submitPromptButton).toBeVisible();
			await expect(virtualAssistant.disclaimer).toBeVisible();
			await expect(virtualAssistant.disclaimerInfoButton).toBeVisible();
		});

		await test.step('clearing the prompt hides Send and restores the placeholder', async () => {
			await virtualAssistant.clearPrompt();

			await expect(virtualAssistant.promptInput).toHaveValue('');
			await expect(virtualAssistant.promptInput).toHaveAttribute(
				'placeholder',
				virtualAssistantData.promptPlaceholder
			);
			await expect(virtualAssistant.submitPromptButton).toBeHidden();
		});
	});

	test('An admin sees valid prompt variations and cannot submit invalid prompts', async ({ page, loginAsAdmin }) => {
		test.setTimeout(90000);

		const virtualAssistant = new VirtualAssistant(page);
		await expect.soft(loginAsAdmin.companyNameHeading).toBeVisible();
		await virtualAssistant.openFromSideMenu();

		await test.step('Prompt: empty string | Expected: Send is disabled', async () => {
			await virtualAssistant.enterPrompt(virtualAssistantData.prompts.negative.empty);
			await expect.soft(virtualAssistant.promptInput).toHaveValue('');
			await expect.soft(virtualAssistant.submitPromptButton).toBeHidden();
		});

		await test.step('Prompt: three spaces | Expected: Send is disabled', async () => {
			await virtualAssistant.enterPrompt(virtualAssistantData.prompts.negative.whitespaceOnly);
			await expect
				.soft(virtualAssistant.promptInput)
				.toHaveValue(virtualAssistantData.prompts.negative.whitespaceOnly);
			await expect.soft(virtualAssistant.submitPromptButton).toBeHidden();
			await virtualAssistant.clearPrompt();
		});

		await test.step(
			'Prompt: "x" repeated 2,001 times | Expected: 2001 / 2000, "Max 2000 characters allowed.", no request',
			async () => {
				await virtualAssistant.enterPrompt(virtualAssistantData.prompts.negative.overLimit);

				await expect
					.soft(virtualAssistant.characterCount)
					.toHaveText(virtualAssistantData.overLimitCharacterCount);
				await expect.soft(virtualAssistant.characterLimitError).toHaveText(virtualAssistantData.overLimitError);
				await expect.soft(virtualAssistant.submitPromptButton).toBeHidden();

				const agentRequestPromise = virtualAssistant.waitForAgentRequest(1000);
				await virtualAssistant.pressEnterInPrompt();

				await expect
					.soft(virtualAssistant.promptInput)
					.toHaveValue(virtualAssistantData.prompts.negative.overLimit);
				await expect.soft(virtualAssistant.submitPromptButton).toBeHidden();
				await expect.soft(agentRequestPromise).rejects.toThrow(/Timeout/);
				await virtualAssistant.clearPrompt();
			}
		);

		await test.step('Prompt: multiline | Expected: user message preserves the line break', async () => {
			const prompt = virtualAssistantData.prompts.positive.multiline;
			await virtualAssistant.enterPrompt(prompt);
			await expect.soft(virtualAssistant.submitPromptButton).toBeVisible();

			const agentRequestPromise = virtualAssistant.waitForAgentRequest(5000);
			await virtualAssistant.submitPrompt();
			await agentRequestPromise;

			const message = virtualAssistant.userMessage(prompt);
			await expect.soft(message).toBeVisible({ timeout: 3000 });
			await expect.soft(message).toHaveCount(1);
			expect.soft(await message.allInnerTexts()).toContain(prompt);
		});

		await test.step('Prompt: "Who is off today?" | Expected: request contains prompt and message matches exactly', async () => {
			const prompt = virtualAssistantData.prompts.positive.standard;
			await virtualAssistant.enterPrompt(prompt);
			await expect.soft(virtualAssistant.submitPromptButton).toBeVisible();

			const agentRequestPromise = virtualAssistant.waitForAgentRequest(5000);
			await virtualAssistant.submitPrompt();
			await expect
				.soft(agentRequestPromise.then((agentRequest) => agentRequest.postData() ?? ''))
				.resolves.toContain(prompt);
			const message = virtualAssistant.userMessage(prompt);
			await expect.soft(message).toBeVisible({ timeout: 3000 });
			await expect.soft(message).toHaveCount(1);
			await expect.soft(message).toHaveText(prompt);
			await expect.soft(virtualAssistant.promptInput).toHaveValue('');
			await expect.soft(virtualAssistant.promptInput).toHaveAttribute(
				'placeholder',
				virtualAssistantData.promptPlaceholder
			);
			await expect.soft(virtualAssistant.submitPromptButton).toBeHidden();
		});

		await test.step(
			'Prompt: What does "R&D" + #1 <team> @work mean? | Expected: request contains prompt and exact prompt is shown',
			async () => {
				const prompt = virtualAssistantData.prompts.positive.specialCharacters;
				await virtualAssistant.enterPrompt(prompt);
				await expect.soft(virtualAssistant.submitPromptButton).toBeVisible();

				const agentRequestPromise = virtualAssistant.waitForAgentRequest(5000);
				await virtualAssistant.submitPrompt();
				await expect
					.soft(agentRequestPromise.then((agentRequest) => agentRequest.postData() ?? ''))
					.resolves.toContain(prompt);
				const message = virtualAssistant.userMessage(prompt);
				await expect.soft(message).toBeVisible({ timeout: 3000 });
				expect.soft(await message.allTextContents()).toContain(prompt);
			}
		);

		await test.step(
			'Prompt: two leading/trailing spaces and two after "Who" | Expected: request contains prompt; spaces preserved',
			async () => {
				const prompt = virtualAssistantData.prompts.positive.spaces;
				await virtualAssistant.enterPrompt(prompt);
				await expect.soft(virtualAssistant.submitPromptButton).toBeVisible();

				const agentRequestPromise = virtualAssistant.waitForAgentRequest(5000);
				await virtualAssistant.submitPrompt();
				await expect
					.soft(agentRequestPromise.then((agentRequest) => agentRequest.postData() ?? ''))
					.resolves.toContain(prompt);
				const message = virtualAssistant.userMessage(prompt);
				await expect.soft(message).toBeVisible({ timeout: 3000 });
				expect.soft(await message.allTextContents()).toContain(prompt);
			}
		);

		await test.step(
			'Prompt: "1234567890" | Expected: request contains prompt and exact prompt is shown',
			async () => {
				const prompt = virtualAssistantData.prompts.positive.numbersOnly;
				await virtualAssistant.enterPrompt(prompt);
				await expect.soft(virtualAssistant.submitPromptButton).toBeVisible();

				const agentRequestPromise = virtualAssistant.waitForAgentRequest(5000);
				await virtualAssistant.submitPrompt();
				await expect
					.soft(agentRequestPromise.then((agentRequest) => agentRequest.postData() ?? ''))
					.resolves.toContain(prompt);
				const message = virtualAssistant.userMessage(prompt);
				await expect.soft(message).toBeVisible({ timeout: 3000 });
				expect.soft(await message.allTextContents()).toContain(prompt);
			}
		);

		await test.step(
			'Prompt: "x" repeated 2,000 times | Expected: 2000 / 2000; request contains prompt; exact prompt shown',
			async () => {
				const prompt = virtualAssistantData.prompts.positive.maxLength;
				await virtualAssistant.enterPrompt(prompt);
				await expect.soft(virtualAssistant.characterCount).toHaveText(
					virtualAssistantData.prompts.positive.maxLengthCharacterCount
				);
				await expect.soft(virtualAssistant.characterLimitError).toBeHidden();
				await expect.soft(virtualAssistant.submitPromptButton).toBeVisible();

				const agentRequestPromise = virtualAssistant.waitForAgentRequest(5000);
				await virtualAssistant.submitPrompt();
				await expect
					.soft(agentRequestPromise.then((agentRequest) => agentRequest.postData() ?? ''))
					.resolves.toContain(prompt);
				const message = virtualAssistant.userMessage(prompt);
				await expect.soft(message).toBeVisible({ timeout: 3000 });
				expect.soft(await message.allTextContents()).toContain(prompt);
			}
		);
	});

	test('An admin can retry a prompt after an HTTP 500', async ({ page, loginAsAdmin }) => {
		const virtualAssistant = new VirtualAssistant(page);
		const prompt = virtualAssistantData.prompts.positive.standard;

		await expect(loginAsAdmin.companyNameHeading).toBeVisible();
		await virtualAssistant.openFromSideMenu();

		await page.route('**/v1/agent/main', async (route) => {
			if (route.request().method() !== 'POST') {
				await route.continue();
				return;
			}

			await route.fulfill({
				status: 500,
				contentType: 'application/json',
				body: JSON.stringify({
					statusCode: 500,
					message: 'Internal server error',
				}),
			});
		});

		await virtualAssistant.enterPrompt(prompt);
		const failedRequestResponsePromise = virtualAssistant.waitForAgentResponse();
		await virtualAssistant.submitPrompt();
		const failedRequestResponse = await failedRequestResponsePromise;

		expect(failedRequestResponse.status()).toBe(500);
		expect(failedRequestResponse.request().postData() ?? '').toContain(prompt);
		const message = virtualAssistant.userMessage(prompt);
		await expect(message).toBeVisible();
		await expect(message).toHaveCount(1);
		await expect(message).toHaveText(prompt);
		await expect(virtualAssistant.errorCardMessage).toBeVisible();
		await expect
			.soft(virtualAssistant.errorCardMessage)
			.toHaveText(virtualAssistantData.failedSendErrorMessage);
		await expect(virtualAssistant.errorCardRetryButton).toBeVisible();

		const drawerText = await virtualAssistant.drawer.innerText();
		const promptPosition = drawerText.indexOf(prompt);
		const errorCardPosition = drawerText.indexOf(await virtualAssistant.errorCardMessage.innerText());
		expect(promptPosition).toBeGreaterThanOrEqual(0);
		expect(errorCardPosition).toBeGreaterThan(promptPosition);

		const retryResponsePromise = virtualAssistant.waitForAgentResponse();
		await virtualAssistant.retryPrompt();
		const retryResponse = await retryResponsePromise;

		expect(retryResponse.status()).toBe(500);
		expect(retryResponse.request().postData() ?? '').toContain(prompt);
		await expect(message).toHaveCount(1);
	});

	test('An admin can recover from an HTTP 500 by retrying the same prompt', async ({ page, loginAsAdmin }) => {
		const virtualAssistant = new VirtualAssistant(page);
		const prompt = virtualAssistantData.prompts.positive.standard;
		let agentPostCount = 0;

		await expect(loginAsAdmin.companyNameHeading).toBeVisible();
		await virtualAssistant.openFromSideMenu();

		await page.route('**/v1/agent/main', async (route) => {
			if (route.request().method() !== 'POST') {
				await route.continue();
				return;
			}

			agentPostCount += 1;
			if (agentPostCount === 1) {
				await route.fulfill({
					status: 500,
					contentType: 'application/json',
					body: JSON.stringify({
						statusCode: 500,
						message: 'Internal server error',
					}),
				});
				return;
			}

			await route.fulfill({
				status: 200,
				contentType: 'text/event-stream',
				body: virtualAssistantData.streamErrorResponses.retrySuccess,
			});
		});

		await virtualAssistant.enterPrompt(prompt);
		const failedResponsePromise = virtualAssistant.waitForAgentResponse();
		await virtualAssistant.submitPrompt();
		const failedResponse = await failedResponsePromise;

		expect(failedResponse.status()).toBe(500);
		await expect(virtualAssistant.userMessage(prompt)).toHaveCount(1);
		await expect(virtualAssistant.userMessage(prompt)).toHaveText(prompt);
		await expect(virtualAssistant.errorCardMessage).toHaveText(
			virtualAssistantData.failedSendErrorMessage
		);
		await expect(virtualAssistant.errorCardRetryButton).toBeEnabled();

		const retryResponsePromise = virtualAssistant.waitForAgentResponse();
		await virtualAssistant.retryPrompt();
		const retryResponse = await retryResponsePromise;
		const retryEvents = parseEventStream(await retryResponse.text());
		const retryEventTypes = getEventTypes(retryEvents);
		const retryText = getTextContent(retryEvents);

		expect(retryResponse.status()).toBe(200);
		expect(retryResponse.headers()['content-type']).toContain('text/event-stream');
		expect(retryResponse.request().postData() ?? '').toContain(prompt);
		expect(retryEventTypes).toEqual([
			'RUN_STARTED',
			'TEXT_MESSAGE_START',
			'TEXT_MESSAGE_CONTENT',
			'TEXT_MESSAGE_END',
			'RUN_FINISHED',
		]);
		expect(retryEventTypes).not.toContain('RUN_ERROR');
		expect(retryText).toBe(virtualAssistantData.streamErrorResponses.retrySuccessReply);
		expect(agentPostCount).toBe(2);
		await expect(virtualAssistant.userMessage(prompt)).toHaveCount(1);
		await expect(virtualAssistant.userMessage(prompt)).toHaveText(prompt);
		await expect(virtualAssistant.assistantMessage(retryText)).toBeVisible();
		await expect(virtualAssistant.errorCardMessage).toBeHidden();
		await expect(virtualAssistant.errorCardRetryButton).toBeHidden();
	});

	test.describe('QA01 keyword simulations', () => {
		// These live-backend simulations must be explicitly enabled; normal QA01 responses are not valid substitutes.
		// eslint-disable-next-line playwright/no-skipped-test -- The requested QA01 simulation suite is opt-in.
		test.skip(
			!env.QA01_ERROR_SIMULATION,
			'Set QA01_ERROR_SIMULATION=true to run strict QA01 keyword simulation tests.'
		);

		virtualAssistantData.qa01KeywordScenarios.forEach((scenario) => {
			test(`${scenario.keyword}: ${scenario.description}`, async ({ page, loginAsAdmin }, testInfo) => {
				const virtualAssistant = new VirtualAssistant(page);

				await expect(loginAsAdmin.companyNameHeading).toBeVisible();
				await virtualAssistant.openFromSideMenu();
				await virtualAssistant.enterPrompt(scenario.prompt);

				const responsePromise = virtualAssistant.waitForAgentResponse();
				await virtualAssistant.submitPrompt();
				const response = await responsePromise;

				await validateQa01KeywordOutcome(response, scenario, virtualAssistant, testInfo);
			});
		});

		test('only the latest user message controls keyword simulation', async ({
			page,
			loginAsAdmin,
		}, testInfo) => {
			const virtualAssistant = new VirtualAssistant(page);
			const earlierScenario = virtualAssistantData.qa01LatestMessage.earlierKeyword;
			const ordinaryPrompt = virtualAssistantData.qa01OrdinaryPrompt;
			const latestScenario = virtualAssistantData.qa01LatestMessage.latestKeyword;

			await expect(loginAsAdmin.companyNameHeading).toBeVisible();
			await virtualAssistant.openFromSideMenu();

			await virtualAssistant.enterPrompt(earlierScenario.prompt);
			const earlierResponsePromise = virtualAssistant.waitForAgentResponse();
			await virtualAssistant.submitPrompt();
			await validateQa01KeywordOutcome(
				await earlierResponsePromise,
				earlierScenario,
				virtualAssistant,
				testInfo
			);

			await virtualAssistant.enterPrompt(ordinaryPrompt);
			const ordinaryResponsePromise = virtualAssistant.waitForAgentResponse();
			await virtualAssistant.submitPrompt();
			const ordinaryResponse = await ordinaryResponsePromise;
			const ordinaryEvents = parseEventStream(await ordinaryResponse.text());
			const ordinaryEventTypes = getEventTypes(ordinaryEvents);

			expect(ordinaryResponse.status()).toBe(200);
			expect(ordinaryResponse.request().postData() ?? '').toContain(ordinaryPrompt);
			expect(ordinaryResponse.request().postData() ?? '').not.toContain(earlierScenario.keyword);
			expect(ordinaryResponse.headers()['content-type']).toContain('text/event-stream');
			expect(ordinaryEventTypes).toContain('RUN_FINISHED');
			expect(ordinaryEventTypes).not.toContain('RUN_ERROR');
			await expect(virtualAssistant.userMessage(ordinaryPrompt)).toHaveText(ordinaryPrompt);

			await virtualAssistant.enterPrompt(latestScenario.prompt);
			const latestResponsePromise = virtualAssistant.waitForAgentResponse();
			await virtualAssistant.submitPrompt();
			await validateQa01KeywordOutcome(
				await latestResponsePromise,
				latestScenario,
				virtualAssistant,
				testInfo
			);
		});
	});

	test('QA01 normal prompt completes without an error card or RUN_ERROR', async ({ page, loginAsAdmin }) => {
		const virtualAssistant = new VirtualAssistant(page);
		const prompt = virtualAssistantData.qa01OrdinaryPrompt;
		const uncaughtPageErrors: string[] = [];
		const onPageError = (error: Error) => uncaughtPageErrors.push(error.message);

		await expect(loginAsAdmin.companyNameHeading).toBeVisible();
		page.on('pageerror', onPageError);
		await virtualAssistant.openFromSideMenu();
		await virtualAssistant.enterPrompt(prompt);

		const responsePromise = virtualAssistant.waitForAgentResponse();
		await virtualAssistant.submitPrompt();
		const response = await responsePromise;
		const eventStream = await response.text();
		const events = parseEventStream(eventStream);
		const eventTypes = getEventTypes(events);
		const assistantReply = getTextContent(events);

		expect(response.status()).toBe(200);
		expect(response.headers()['content-type']).toContain('text/event-stream');
		expect(eventTypes).toContain('RUN_STARTED');
		expect(eventTypes).toContain('TEXT_MESSAGE_CONTENT');
		expect(eventTypes).toContain('RUN_FINISHED');
		expect(eventTypes).not.toContain('RUN_ERROR');
		expect(assistantReply.trim()).not.toBe('');
		await expect(virtualAssistant.userMessage(prompt)).toHaveText(prompt);
		await expect(virtualAssistant.drawer).toContainText(assistantReply);
		await expect(virtualAssistant.errorCardMessage).toBeHidden();
		await expect(virtualAssistant.errorCardRetryButton).toBeHidden();
		expect(uncaughtPageErrors).toEqual([]);
		page.off('pageerror', onPageError);
	});

	test('Route-simulated frontend handles a start-run RUN_ERROR before text', async ({
		page,
		loginAsAdmin,
	}) => {
		const virtualAssistant = new VirtualAssistant(page);
		const prompt = virtualAssistantData.prompts.positive.standard;

		await expect(loginAsAdmin.companyNameHeading).toBeVisible();
		await virtualAssistant.openFromSideMenu();

		await page.route('**/v1/agent/main', async (route) => {
			if (route.request().method() !== 'POST') {
				await route.continue();
				return;
			}

			await route.fulfill({
				status: 200,
				contentType: 'text/event-stream',
				body: virtualAssistantData.streamErrorResponses.startRun,
			});
		});

		await virtualAssistant.enterPrompt(prompt);
		const responsePromise = virtualAssistant.waitForAgentResponse();
		await virtualAssistant.submitPrompt();
		const response = await responsePromise;

		expect(response.status()).toBe(200);
		expect(response.request().postData() ?? '').toContain(prompt);
		const eventStream = await response.text();
		const eventTypes = Array.from(eventStream.matchAll(/"type"\s*:\s*"([^"]+)"/g), (match) => match[1]);
		expect(eventTypes).toEqual(['RUN_ERROR']);
		expect(eventTypes).toHaveLength(1);
		expect(eventTypes[eventTypes.length - 1]).toBe('RUN_ERROR');
		const events = parseEventStream(eventStream);
		expect(events[0]).toMatchObject(virtualAssistantData.expectedStreamingError);
		await expect(virtualAssistant.userMessage(prompt)).toBeVisible();
		await expect(virtualAssistant.errorCardRetryButton).toBeVisible();
		await expect(virtualAssistant.errorCardRetryButton).toBeEnabled();
		await expect(virtualAssistant.errorCardMessage).toHaveText(
			virtualAssistantData.failedSendErrorMessage
		);
	});

	test('Route-simulated frontend handles RUN_ERROR after partial text', async ({
		page,
		loginAsAdmin,
	}) => {
		const virtualAssistant = new VirtualAssistant(page);
		const prompt = virtualAssistantData.prompts.positive.standard;

		await expect(loginAsAdmin.companyNameHeading).toBeVisible();
		await virtualAssistant.openFromSideMenu();

		await page.route('**/v1/agent/main', async (route) => {
			if (route.request().method() !== 'POST') {
				await route.continue();
				return;
			}

			await route.fulfill({
				status: 200,
				contentType: 'text/event-stream',
				body: virtualAssistantData.streamErrorResponses.partialRun,
			});
		});

		await virtualAssistant.enterPrompt(prompt);
		const responsePromise = virtualAssistant.waitForAgentResponse();
		await virtualAssistant.submitPrompt();
		const response = await responsePromise;

		expect(response.status()).toBe(200);
		expect(response.request().postData() ?? '').toContain(prompt);
		const eventStream = await response.text();
		const eventTypes = Array.from(eventStream.matchAll(/"type"\s*:\s*"([^"]+)"/g), (match) => match[1]);
		expect(eventTypes).toEqual([
			'RUN_STARTED',
			'TEXT_MESSAGE_START',
			'TEXT_MESSAGE_CONTENT',
			'RUN_ERROR',
		]);
		expect(eventTypes).toContain('RUN_STARTED');
		expect(eventTypes).toContain('TEXT_MESSAGE_CONTENT');
		expect(eventTypes[eventTypes.length - 1]).toBe('RUN_ERROR');
		expect(eventTypes).not.toContain('TEXT_MESSAGE_END');
		expect(eventTypes).not.toContain('RUN_FINISHED');
		const events = parseEventStream(eventStream);
		const runErrors = events.filter(
			(event): event is Record<string, unknown> => isRecord(event) && event.type === 'RUN_ERROR'
		);
		expect(runErrors[runErrors.length - 1]).toMatchObject(virtualAssistantData.expectedStreamingError);
		await expect(virtualAssistant.userMessage(prompt)).toBeVisible();
		await expect(
			virtualAssistant.assistantMessage(virtualAssistantData.streamErrorResponses.partialReply)
		).toBeVisible();
		await expect(virtualAssistant.errorCardRetryButton).toBeVisible();
		await expect(virtualAssistant.errorCardRetryButton).toBeEnabled();
		await expect(virtualAssistant.errorCardMessage).toHaveText(
			virtualAssistantData.failedSendErrorMessage
		);
	});

	// Each close is followed by opening it again, so this also checks reopening never adds a second drawer
	test('An admin closes the drawer in each way it can be closed', async ({ page, loginAsAdmin }) => {
		const virtualAssistant = new VirtualAssistant(page);
		await loginAsAdmin.navigateViaMainNav(virtualAssistantData.employeesNavLink);
		await expect(page).toHaveURL(virtualAssistantData.employeeHubUrl);

		await test.step('the minimise button', async () => {
			await virtualAssistant.openFromSideMenu();
			await expect(virtualAssistant.drawer).toBeVisible();

			await virtualAssistant.minimise();

			await expect(virtualAssistant.drawer).toBeHidden();
			await expect(virtualAssistant.sideMenuButton).toHaveAttribute('aria-expanded', 'false');
		});

		await test.step('clicking outside the drawer', async () => {
			await virtualAssistant.openFromSideMenu();
			await expect(virtualAssistant.drawer).toBeVisible();
			await expect(virtualAssistant.drawer).toHaveCount(1);
			await expect(virtualAssistant.welcomeHeading).toBeVisible();

			await virtualAssistant.closeByClickingOutside();

			await expect(virtualAssistant.drawer).toBeHidden();
			await expect(virtualAssistant.sideMenuButton).toHaveAttribute('aria-expanded', 'false');
		});

		await test.step('clicking Virtual Assistant in the side menu again', async () => {
			await virtualAssistant.openFromSideMenu();
			await expect(virtualAssistant.drawer).toBeVisible();
			await expect(virtualAssistant.drawer).toHaveCount(1);
			await expect(virtualAssistant.welcomeHeading).toBeVisible();

			await virtualAssistant.closeFromSideMenu();

			await expect(virtualAssistant.drawer).toBeHidden();
			await expect(virtualAssistant.sideMenuButton).toHaveAttribute('aria-expanded', 'false');
		});

		await test.step('pressing Escape', async () => {
			await virtualAssistant.openFromSideMenu();
			await expect(virtualAssistant.drawer).toBeVisible();
			await expect(virtualAssistant.drawer).toHaveCount(1);

			await virtualAssistant.closeWithEscape();

			await expect(virtualAssistant.drawer).toBeHidden();
			await expect(virtualAssistant.sideMenuButton).toHaveAttribute('aria-expanded', 'false');
		});

		await test.step('the user is still on the Employee Hub', async () => {
			await expect(page).toHaveURL(virtualAssistantData.employeeHubUrl);
		});
	});

	test('An admin deletes the chat, which closes the modal and the drawer', async ({ page, loginAsAdmin }) => {
		const virtualAssistant = new VirtualAssistant(page);
		await loginAsAdmin.navigateViaMainNav(virtualAssistantData.employeesNavLink);
		await virtualAssistant.openFromSideMenu();

		await test.step('Delete chat opens the confirmation modal over the open drawer', async () => {
			await virtualAssistant.chooseDeleteChat();

			await expect(virtualAssistant.deleteChatModalTitle).toHaveText(virtualAssistantData.deleteChatModalTitle);
			await expect(virtualAssistant.deleteChatModalMessage).toHaveText(
				virtualAssistantData.deleteChatModalMessage
			);
			await expect(virtualAssistant.drawer).toBeVisible();
		});

		await test.step('confirming closes the modal and the drawer, and stays on the Employee Hub', async () => {
			await virtualAssistant.confirmDeleteChat();

			await expect(virtualAssistant.deleteChatModalTitle).toBeHidden();
			await expect(virtualAssistant.drawer).toBeHidden();
			await expect(virtualAssistant.sideMenuButton).toHaveAttribute('aria-expanded', 'false');
			await expect(page).toHaveURL(virtualAssistantData.employeeHubUrl);
		});

		await test.step('reopening shows a new chat with the welcome message', async () => {
			await virtualAssistant.openFromSideMenu();

			await expect(virtualAssistant.welcomeHeading).toBeVisible();
			await expect(virtualAssistant.welcomeIntroduction).toBeVisible();
		});
	});

	test('An admin dismisses the delete chat modal, which keeps the drawer open', async ({ page, loginAsAdmin }) => {
		const virtualAssistant = new VirtualAssistant(page);
		await expect(loginAsAdmin.companyNameHeading).toBeVisible();
		await virtualAssistant.openFromSideMenu();

		await test.step('the Cancel button', async () => {
			await virtualAssistant.chooseDeleteChat();
			await expect(virtualAssistant.deleteChatModalTitle).toBeVisible();

			await virtualAssistant.cancelDeleteChat();

			await expect(virtualAssistant.deleteChatModalTitle).toBeHidden();
			await expect(virtualAssistant.drawer).toBeVisible();
			await expect(virtualAssistant.sideMenuButton).toHaveAttribute('aria-expanded', 'true');
		});

		await test.step('the Escape key', async () => {
			await virtualAssistant.chooseDeleteChat();
			await expect(virtualAssistant.deleteChatModalTitle).toBeVisible();

			await virtualAssistant.closeWithEscape();

			await expect(virtualAssistant.deleteChatModalTitle).toBeHidden();
			await expect(virtualAssistant.drawer).toBeVisible();
			await expect(virtualAssistant.sideMenuButton).toHaveAttribute('aria-expanded', 'true');
		});

		await test.step('clicking outside the modal', async () => {
			await virtualAssistant.chooseDeleteChat();
			await expect(virtualAssistant.deleteChatModalTitle).toBeVisible();

			await virtualAssistant.clickOutsideDeleteChatModal();

			await expect(virtualAssistant.deleteChatModalTitle).toBeHidden();
			await expect(virtualAssistant.drawer).toBeVisible();
			await expect(virtualAssistant.sideMenuButton).toHaveAttribute('aria-expanded', 'true');
		});
	});

	// The manager role reaches the login token about 30 s after it's granted; createManagerOf waits for it
	test('A manager can open the Virtual Assistant', { tag: Tags.Slow }, async ({ page, company, hoursEmployee }) => {
		const dashboardPage = new DashboardPage(page);
		const virtualAssistant = new VirtualAssistant(page);
		const manager = await new EmployeeHelper(company).createManagerOf(hoursEmployee);

		await dashboardPage.login(manager.email, company.password);
		await expect(dashboardPage.getManagerGreeting(manager.firstName)).toBeVisible({
			timeout: DASHBOARD_LOAD_TIMEOUT,
		});
		await virtualAssistant.openFromSideMenu();

		await expect(virtualAssistant.drawer).toBeVisible();
	});

	test('An employee who is not a manager does not see the Virtual Assistant', async ({
		page,
		loginAsHoursEmployee,
	}) => {
		const virtualAssistant = new VirtualAssistant(page);

		// The profile button is in the same side menu, so once it shows, a missing Virtual Assistant isn't still loading
		await expect(loginAsHoursEmployee.profileButton).toBeVisible();
		await expect(virtualAssistant.sideMenuButton).toBeHidden();
	});
});
