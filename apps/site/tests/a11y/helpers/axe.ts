import AxeBuilder from '@axe-core/playwright';
import { expect, type Page } from '@playwright/test';

const WCAG_TAGS = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'];

type Violation = Awaited<
    ReturnType<AxeBuilder['analyze']>
>['violations'][number];

function contrast(node: Violation['nodes'][number]): string {
    const data = node.any.find((check) => check.id === 'color-contrast')?.data;
    if (!data) return '';
    return ` — fg ${data.fgColor} on bg ${data.bgColor}, ratio ${data.contrastRatio}, required ${data.expectedContrastRatio} (${data.fontSize}, ${data.fontWeight})`;
}

function describe(violation: Violation): string {
    const nodes = violation.nodes.map(
        (node) =>
            `    ${node.target.flat().join(' ')}${contrast(node)}\n      ${node.html.slice(0, 160)}`,
    );
    return `  ${violation.id} (${violation.impact}): ${violation.help}\n${nodes.join('\n')}`;
}

/** Soft, so a test walking several states reports every one that fails. */
export async function expectAxeClean(
    page: Page,
    state: string,
    scope?: string,
): Promise<void> {
    const builder = new AxeBuilder({ page }).withTags(WCAG_TAGS);
    if (scope) builder.include(scope);
    const { violations } = await builder.analyze();
    expect
        .soft(
            violations.length,
            `${state}: axe violations\n${violations.map(describe).join('\n')}`,
        )
        .toBe(0);
}
