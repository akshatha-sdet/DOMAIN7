import type { Locator, Page, Request, Response } from '@playwright/test';

export class VirtualAssistant {
	readonly page: Page;
	readonly sideMenuButton: Locator;
	readonly drawer: Locator;
	readonly minimiseButton: Locator;
	readonly optionsMenuButton: Locator;
	readonly deleteChatOption: Locator;
	readonly outsideDrawer: Locator;
	readonly welcomeHeading: Locator;
	readonly welcomeIntroduction: Locator;
	readonly disclaimer: Locator;
	readonly deleteChatModalTitle: Locator;
	readonly deleteChatModalMessage: Locator;
	readonly deleteChatModalCancelButton: Locator;
	readonly deleteChatModalConfirmButton: Locator;
	readonly promptInput: Locator;
	readonly submitPromptButton: Locator;
	readonly characterCount: Locator;
	readonly characterLimitError: Locator;
	readonly disclaimerInfoButton: Locator;
	readonly errorCardMessage: Locator;
	readonly errorCardRetryButton: Locator;

	constructor(page: Page) {
		this.page = page;
		this.sideMenuButton = page.getByTestId('virtual-assistant-toggle');
		this.drawer = page.getByTestId('virtual-assistant-drawer');
		this.minimiseButton = page.getByTestId('virtual-assistant-back-button');
		this.optionsMenuButton = page
			.getByTestId('virtual-assistant-kebab')
			.getByRole('button', { name: /^(Open|Close) Virtual assistant options menu$/ });
		this.deleteChatOption = page.getByTestId('virtual-assistant-close-chat-button');
		this.outsideDrawer = page.getByTestId('virtual-assistant-dismiss');
		this.welcomeHeading = page.getByTestId('virtual-assistant-welcome-heading');
		this.welcomeIntroduction = page.getByTestId('virtual-assistant-welcome-introduction');
		this.disclaimer = page.getByTestId('virtual-assistant-disclaimer');
		this.deleteChatModalTitle = page.getByTestId('delete-chat-dialog-title');
		this.deleteChatModalMessage = page.getByTestId('delete-chat-dialog-content');
		this.deleteChatModalCancelButton = page.getByTestId('delete-chat-dialog-cancel');
		this.deleteChatModalConfirmButton = page.getByTestId('delete-chat-dialog-confirm');
		this.promptInput = page.getByTestId('virtual-assistant-textarea');
		this.submitPromptButton = page.getByTestId('virtual-assistant-submit-button-action-button');
		this.characterCount = page.getByTestId('virtual-assistant-textarea-character-count');
		this.characterLimitError = page.getByTestId('virtual-assistant-textarea-character-limit-error');
		this.disclaimerInfoButton = page.getByTestId('virtual-assistant-disclaimer-info-button');
		this.errorCardMessage = page.getByTestId('virtual-assistant-error-card-message');
		this.errorCardRetryButton = page.getByTestId('virtual-assistant-error-card-retry');
	}

	async openFromSideMenu(): Promise<void> {
		await this.sideMenuButton.click();
	}

	async closeFromSideMenu(): Promise<void> {
		await this.sideMenuButton.click();
	}

	async minimise(): Promise<void> {
		await this.minimiseButton.click();
	}

	async closeByClickingOutside(): Promise<void> {
		await this.outsideDrawer.click();
	}

	async closeWithEscape(): Promise<void> {
		await this.page.keyboard.press('Escape');
	}

	async openOptionsMenu(): Promise<void> {
		await this.optionsMenuButton.click();
	}

	async chooseDeleteChat(): Promise<void> {
		await this.openOptionsMenu();
		await this.deleteChatOption.click();
	}

	async confirmDeleteChat(): Promise<void> {
		await this.deleteChatModalConfirmButton.click();
	}

	async cancelDeleteChat(): Promise<void> {
		await this.deleteChatModalCancelButton.click();
	}

	async clickOutsideDeleteChatModal(): Promise<void> {
		// The top-left corner is on the Lumen dialog backdrop, away from the centred dialog
		await this.page.mouse.click(5, 5);
	}

	async enterPrompt(prompt: string): Promise<void> {
		await this.promptInput.fill(prompt);
	}

	userMessage(message: string): Locator {
		return this.page.getByRole('log', { name: 'Virtual Assistant Messages' }).getByText(message, { exact: true });
	}

	assistantMessage(message: string): Locator {
		return this.page.getByRole('log', { name: 'Virtual Assistant Messages' }).getByText(message, { exact: true });
	}

	async clearPrompt(): Promise<void> {
		await this.promptInput.clear();
	}

	async submitPrompt(): Promise<void> {
		await this.submitPromptButton.click();
	}

	async retryPrompt(): Promise<void> {
		await this.errorCardRetryButton.click();
	}

	async pressEnterInPrompt(): Promise<void> {
		await this.promptInput.press('Enter');
	}

	waitForAgentRequest(timeout?: number): Promise<Request> {
		return this.page.waitForRequest(
			(request) =>
				request.method() === 'POST' && new URL(request.url()).pathname === '/v1/agent/main',
			{ timeout }
		);
	}

	waitForAgentResponse(timeout?: number): Promise<Response> {
		return this.page.waitForResponse(
			(response) =>
				response.request().method() === 'POST' &&
				new URL(response.url()).pathname === '/v1/agent/main',
			{ timeout }
		);
	}
}
