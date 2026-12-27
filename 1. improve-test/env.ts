import * as dotenv from 'dotenv';
import * as path from 'path';

// The only reader of process.env, apart from playwright.config.ts. Loading .env here also fills in the secrets that
// @bright/bright-playwright-common reads from process.env itself.
dotenv.config({ path: path.join(__dirname, '..', '.env') });

// The error names the variable, never a value
const required = (name: string): string => {
	const value = process.env[name]?.trim();
	if (!value) {
		throw new Error(`${name} is not set. Add it to playwright/.env, or to the pipeline's variables in CI.`);
	}
	return value;
};

// Reads a timeout in whole seconds from the environment, so slower runs (e.g. AU from a UK agent) can raise it without
// a code change
export const timeoutFromEnv = (name: string, defaultSeconds: number): number => {
	const value = process.env[name]?.trim();
	if (!value) return defaultSeconds;
	const seconds = Number(value);
	if (!Number.isInteger(seconds) || seconds <= 0) {
		throw new Error(`${name} must be a positive whole number of seconds, got "${value}"`);
	}
	return seconds;
};

// Optional setting. An unresolved Azure $(variable) is left as literal text, so it counts as not set.
const optional = (name: string): string | undefined => {
	const value = process.env[name]?.trim();
	return value && !value.startsWith('$(') ? value : undefined;
};

// Minimum accessibility score, 0 to 100. 0 (default) means no gate.
const minScoreFromEnv = (name: string): number => {
	const value = optional(name);
	if (!value) return 0;
	const score = Number(value);
	if (!Number.isInteger(score) || score < 0 || score > 100) {
		throw new Error(`${name} must be a whole number from 0 to 100, got "${value}"`);
	}
	return score;
};

export const env = {
	BASE_URL: required('BASE_URL'),
	ENVIRONMENT: process.env.ENVIRONMENT ?? 'e2e',
	PASSWORD: required('PASSWORD'),
	// With CACHE_COMPANY=true, a company already in the cache is reused by later runs instead of creating a new one
	CACHE_COMPANY: process.env.CACHE_COMPANY === 'true',
	TEST_TIMEOUT_SECONDS: timeoutFromEnv('TEST_TIMEOUT_SECONDS', 120),
	EXPECT_TIMEOUT_SECONDS: timeoutFromEnv('EXPECT_TIMEOUT_SECONDS', 30),
	// Azure Pipelines sets TF_BUILD rather than CI
	isCI: !!process.env.CI || !!process.env.TF_BUILD,
	// Accessibility audit (@a11y): reporting needs both of these
	LIGHTHOUSE_API_URL: optional('LIGHTHOUSE_API_URL'),
	LIGHTHOUSE_DASHBOARD_API_KEY: optional('LIGHTHOUSE_DASHBOARD_API_KEY'),
	// Reporting is master-only unless this is true
	A11Y_REPORT_FORCE: process.env.A11Y_REPORT_FORCE === 'true',
	QA01_ERROR_SIMULATION: process.env.QA01_ERROR_SIMULATION === 'true',
	// Each audited page must score at least this, so a pipeline can gate on accessibility
	A11Y_MIN_SCORE: minScoreFromEnv('A11Y_MIN_SCORE'),
	// Azure DevOps predefined variables
	BUILD_SOURCEBRANCHNAME: optional('BUILD_SOURCEBRANCHNAME'),
	BUILD_SOURCEVERSION: optional('BUILD_SOURCEVERSION'),
	BUILD_BUILDID: optional('BUILD_BUILDID'),
};
