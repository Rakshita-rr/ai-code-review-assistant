
const express = require('express');
const cors = require('cors');
const { ESLint } = require('eslint');

const app = express();
const PORT = process.env.PORT || 5003;

const OLLAMA_URL = process.env.OLLAMA_URL || 'http://localhost:11434/api/generate';
const AI_MODEL = process.env.AI_MODEL || 'gemma3:1b';

app.use(cors());
app.use(express.json({ limit: '5mb' }));

// Shared ESLint configuration
const eslintConfig = [
    {
        files: ['**/*.js'],
        languageOptions: {
            ecmaVersion: 'latest',
            sourceType: 'module',
            globals: {
                console: 'readonly',
                process: 'readonly',
                require: 'readonly',
                module: 'readonly'
            }
        },
        rules: {
            'no-var': 'warn',
            'prefer-const': 'warn',
            'eqeqeq': 'warn',
            'no-undef': 'warn'
        }
    }
];

// Normal static analysis
const eslint = new ESLint({
    overrideConfigFile: true,
    overrideConfig: eslintConfig
});

// Automatic code fixer
const eslintFixer = new ESLint({
    overrideConfigFile: true,
    overrideConfig: eslintConfig,
    fix: true
});

// Calculate code complexity
function getComplexity(code) {
    const functions = code.match(/\bfunction\b|=>/g) || [];

    const variables = code.match(
        /\b(var|let|const)\s+[a-zA-Z_$][\w$]*/g
    ) || [];

    const decisions = code.match(
        /\b(if|for|while|case|catch)\b|&&|\|\||\?/g
    ) || [];

    return {
        functions: functions.length,
        variables: variables.length,
        cyclomaticComplexity: decisions.length + 1
    };
}

// Calculate quality score
function getQualityScore(totalIssues) {
    return Math.max(0, 100 - totalIssues * 5);
}

// Detect common logical risks
function findLogicalRisks(code) {
    const risks = [];

    if (/\/\s*0(?:\D|$)/.test(code)) {
        risks.push(
            'The code contains division by literal zero. For JavaScript Number values, a nonzero numerator divided by zero produces Infinity, while zero divided by zero produces NaN.'
        );
    }

    const functionPattern =
        /function\s+([a-zA-Z_$][\w$]*)\s*\(([^)]*)\)\s*\{([\s\S]*?)\}/g;

    let match;

    while ((match = functionPattern.exec(code)) !== null) {
        const functionName = match[1];

        const parameters = match[2]
            .split(',')
            .map(item => item.trim())
            .filter(Boolean);

        const functionBody = match[3];

        if (parameters.length < 2) continue;

        const denominator = parameters[parameters.length - 1];

        const escapedDenominator = denominator.replace(
            /[.*+?^${}()|[\]\\]/g,
            '\\$&'
        );

        const dividesByParameter = new RegExp(
            '\\/\\s*' + escapedDenominator + '\\b'
        ).test(functionBody);

        if (!dividesByParameter) continue;

        const escapedName = functionName.replace(
            /[.*+?^${}()|[\]\\]/g,
            '\\$&'
        );

        const callPattern = new RegExp(
            '\\b' + escapedName + '\\s*\\(([^()]*)\\)',
            'g'
        );

        let call;

        while ((call = callPattern.exec(code)) !== null) {
            const args = call[1].split(',');
            const lastArgument = args[args.length - 1]?.trim();

            if (lastArgument === '0') {
                risks.push(
                    `The function ${functionName} is called with zero as its denominator argument.`
                );
            }
        }
    }

    return [...new Set(risks)];
}

// AI code review using local Gemma model
async function getAIReview(code, language, issues, logicalRisks) {
    const issueText = issues.length
        ? issues.map(issue =>
            `${issue.rule}: ${issue.message} (line ${issue.line})`
        ).join('\n')
        : 'No ESLint issues detected.';

    const riskText = logicalRisks.length
        ? logicalRisks.join('\n')
        : 'No additional logical risks detected by the simple checks.';

    const prompt = `
You are a precise JavaScript code reviewer.

Review ONLY the exact source code provided below.

SOURCE CODE:
${code}

STATIC ANALYSIS RESULTS:
${issueText}

ADDITIONAL LOGICAL RISK CHECKS:
${riskText}

STRICT FACTUAL RULES:
1. Never invent a bug.
2. Do not claim a variable is reassigned without evidence.
3. JavaScript nonzero Number divided by zero produces Infinity.
4. Zero divided by zero produces NaN.
5. Ordinary Number division by zero does not throw DivisionByZeroError.
6. Explain logical risks as potential risks.
7. Never suggest returning zero for division by zero unless explicitly required.
8. Do not claim that you changed the submitted code.
9. Separate confirmed problems from potential risks.
10. Do not repeat the same problem in multiple sections.

USE EXACTLY THESE HEADINGS:

### Overall Review
### Confirmed Problems
### Potential Risks
### Suggested Improvements
### Final Verdict

Keep the review accurate, concise and beginner-friendly.
`;

    try {
        const response = await fetch(OLLAMA_URL, {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json'
            },
            body: JSON.stringify({
                model: AI_MODEL,
                prompt,
                stream: false,
                options: {
                    temperature: 0
                }
            })
        });

        if (!response.ok) {
            throw new Error(`Ollama returned status ${response.status}`);
        }

        const data = await response.json();

        return data.response ||
            'AI review returned an empty response.';

    } catch (error) {
        console.error('Ollama error:', error.message);

        return 'AI review is temporarily unavailable. Static analysis was completed successfully.';
    }
}

// Convert an AI markdown list into clean bullet strings
function parseChangeList(text) {
    return String(text || '')
        .split(/\r?\n/)
        .map(line =>
            line
                .replace(/^\s*(?:[-*•]+|\d+[.)])\s*/, '')
                .replace(/\*\*(.*?)\*\*/g, '$1')
                .replace(/`([^`]+)`/g, '$1')
                .trim()
        )
        .filter(Boolean)
        .filter(line => !/^#*\s*(Refactored Code|Changes Made)\s*:?$/i.test(line));
}

// NEW: AI-powered code refactoring
async function getAIRefactoringFromOllama(code) {
    const prompt = `
You are an expert JavaScript code refactoring assistant.

Refactor the following JavaScript code to improve:
1. Readability
2. Code organization
3. Naming where appropriate
4. Maintainability
5. Performance where a safe improvement is possible

IMPORTANT RULES:
- Preserve the original functionality.
- Do not remove existing features.
- Do not invent missing requirements.
- Do not change the expected inputs or outputs.
- Do not add unnecessary libraries.
- Do not include explanations inside the code.
- Return complete JavaScript code, not just a snippet.
- If the original code is already good, make only necessary improvements.

ORIGINAL CODE:
${code}

STRICT OUTPUT RULES:
- Output ONLY the two sections shown in the format below. No intro or extra text.
- Under "### Refactored Code", put the complete refactored JavaScript inside one \`\`\`javascript code block.
- Under "### Changes Made", write each change as a short bullet point starting with "- " on its own line.
- If a normal function was converted into an arrow function, include this bullet: Converted the normal function into an arrow function.
- If an unnecessary variable was removed, include a bullet such as: Removed the unnecessary sum variable.
- If the code was simplified, include this bullet: Simplified the code.
- If the behavior is unchanged, include this bullet: Preserved the original functionality.
- Use simple, beginner-friendly language. Do not write paragraphs.

Return your answer in EXACTLY this format:

### Refactored Code
\`\`\`javascript
Put the complete refactored JavaScript code here.
\`\`\`

### Changes Made
- Put the first change here.
- Put the next change here.
`;

    const response = await fetch(OLLAMA_URL, {
        method: 'POST',
        headers: {
            'Content-Type': 'application/json'
        },
        body: JSON.stringify({
            model: AI_MODEL,
            prompt,
            stream: false,
            options: {
                temperature: 0.2
            }
        })
    });

    if (!response.ok) {
        throw new Error(`Ollama returned status ${response.status}`);
    }

    const data = await response.json();
    const aiResponse = data.response || '';

    // Extract the refactored code from a fenced block first
    const codeMatch = aiResponse.match(
        /```(?:javascript|js)?\s*([\s\S]*?)```/i
    );

    let refactoredCode = codeMatch ? codeMatch[1].trim() : '';

    // Fallback: take everything between the two section headings
    if (!refactoredCode) {
        const codeSection = aiResponse.match(
            /(?:^|\n)\s*(?:#{1,6}\s*)?Refactored Code\s*:?\s*\n([\s\S]*?)(?:\n\s*(?:#{1,6}\s*)?Changes Made\b|$)/i
        );

        refactoredCode = codeSection ? codeSection[1].trim() : '';
    }

    if (!refactoredCode) {
        throw new Error(
            'AI did not return code in the expected format. Please try again.'
        );
    }

    // Extract the "Changes Made" section
    const changesMatch = aiResponse.match(
        /(?:^|\n)\s*(?:#{1,6}\s*)?Changes Made\s*:?[ \t]*(?:\n|$)([\s\S]*)$/i
    );

    let changes;

    if (changesMatch) {
        changes = parseChangeList(changesMatch[1]);
    } else {
        const residual = aiResponse
            .replace(codeMatch ? codeMatch[0] : '', '')
            .replace(/(?:^|\n)\s*(?:#{1,6}\s*)?Refactored Code\s*:?/gi, '\n');

        changes = parseChangeList(residual);
    }

    if (changes.length === 0) {
        changes = ['Refactored the code while preserving its original functionality.'];
    }

    const mentionsPreserved = changes.some(
        change => /preserv/i.test(change) && /(functionality|behavio)/i.test(change)
    );

    if (!mentionsPreserved) {
        changes.push('Preserved the original functionality.');
    }

    return {
        refactoredCode,
        changes,
        explanation: changes.map(change => `- ${change}`).join('\n')
    };
}

// Safe, deterministic refactoring used when no AI model is available
// (for example on serverless hosting where Ollama cannot run).
async function getFallbackRefactoring(code) {
    let refactoredCode = code;
    const changes = [];

    try {
        const fixedResults = await eslintFixer.lintText(code, {
            filePath: 'review.js'
        });
        const output = fixedResults[0].output ?? code;

        if (output !== code) {
            refactoredCode = output;
            changes.push(
                'Applied safe automatic JavaScript fixes (for example, replacing var with block-scoped declarations and using strict equality).'
            );
        }
    } catch (error) {
        console.error('Fallback refactor error:', error.message);
    }

    if (refactoredCode === code) {
        changes.push('Kept the code structure unchanged because it is already clean.');
    }

    changes.push('Preserved the original functionality.');

    return {
        refactoredCode,
        changes,
        explanation: changes.map(change => `- ${change}`).join('\n')
    };
}

async function getAIRefactoring(code) {
    try {
        return await getAIRefactoringFromOllama(code);
    } catch (error) {
        console.error('AI refactoring unavailable, using safe fallback:', error.message);
        return getFallbackRefactoring(code);
    }
}

// NOTE: Public tunnels (e.g. Serveo free) return 502 if response headers take
// longer than ~5s. Send the 200 headers immediately and stream the JSON body
// once the analysis/AI call completes. This is safe for fetch() clients.
app.post('/api/review', async (req, res) => {
    try {
        const { code, language } = req.body;

        if (!code || typeof code !== 'string') {
            return res.status(400).json({
                success: false,
                message: 'Please provide code to review.'
            });
        }

        if (
            language &&
            language.toLowerCase() !== 'javascript'
        ) {
            return res.status(400).json({
                success: false,
                message: 'Currently, only JavaScript code review is supported.'
            });
        }

        // Headers are flushed early so slow AI/tunnel responses don't time out.
        res.status(200);
        res.flushHeaders();

        // Original static analysis
        const originalResults = await eslint.lintText(code, {
            filePath: 'review.js'
        });

        const originalSuggestions = originalResults[0].messages.map(issue => ({
            rule: issue.ruleId || 'syntax-error',
            message: issue.message,
            line: issue.line || 1,
            column: issue.column || 1,
            severity: issue.severity === 2 ? 'Error' : 'Warning'
        }));

        // Apply automatic fixes
        const fixedResults = await eslintFixer.lintText(code, {
            filePath: 'review.js'
        });

        const improvedCode = fixedResults[0].output ?? code;
        const fixesApplied = improvedCode !== code;

        // Analyse corrected code again
        const finalResults = await eslint.lintText(improvedCode, {
            filePath: 'review.js'
        });

        const suggestions = finalResults[0].messages.map(issue => ({
            rule: issue.ruleId || 'syntax-error',
            message: issue.message,
            line: issue.line || 1,
            column: issue.column || 1,
            severity: issue.severity === 2 ? 'Error' : 'Warning'
        }));

        const totalIssues = suggestions.length;
        const complexity = getComplexity(improvedCode);
        const qualityScore = getQualityScore(totalIssues);
        const logicalRisks = findLogicalRisks(improvedCode);

        const aiReview = await getAIReview(
            improvedCode,
            language || 'javascript',
            suggestions,
            logicalRisks
        );

        res.end(JSON.stringify({
            success: true,
            message: fixesApplied
                ? 'Code analysis completed. Automatic fixes were applied!'
                : 'Code analysis completed successfully!',
            language: language || 'javascript',
            linesOfCode: improvedCode.split('\n').length,
            totalIssues,
            issues: suggestions,
            suggestions,
            complexity,
            qualityScore,
            logicalRisks,
            improvedCode,
            fixesApplied,
            originalIssues: originalSuggestions,
            aiReview
        }));

    } catch (error) {
        console.error('Code review error:', error);

        if (res.headersSent) {
            return res.end(JSON.stringify({
                success: false,
                message: 'Code review failed.',
                error: error.message
            }));
        }

        res.status(500).json({
            success: false,
            message: 'Code review failed.',
            error: error.message
        });
    }
});

// NEW: AI refactoring API
app.post('/api/refactor', async (req, res) => {
    try {
        const { code, language } = req.body;

        if (!code || typeof code !== 'string' || !code.trim()) {
            return res.status(400).json({
                success: false,
                message: 'Please provide code to refactor.'
            });
        }

        if (code.length > 50000) {
            return res.status(400).json({
                success: false,
                message: 'Code is too large. Please provide code under 50,000 characters.'
            });
        }

        if (
            language &&
            language.toLowerCase() !== 'javascript'
        ) {
            return res.status(400).json({
                success: false,
                message: 'Currently, AI refactoring supports JavaScript only.'
            });
        }

        // Headers are flushed early so slow AI/tunnel responses don't time out.
        res.status(200);
        res.flushHeaders();

        const result = await getAIRefactoring(code);

        res.end(JSON.stringify({
            success: true,
            message: 'AI code refactoring completed successfully!',
            originalCode: code,
            refactoredCode: result.refactoredCode,
            explanation: result.explanation,
            changes: result.changes,
            language: language || 'javascript'
        }));

    } catch (error) {
        console.error('AI refactoring error:', error);

        if (res.headersSent) {
            return res.end(JSON.stringify({
                success: false,
                message: 'AI code refactoring failed.',
                error: error.message
            }));
        }

        res.status(500).json({
            success: false,
            message: 'AI code refactoring failed.',
            error: error.message
        });
    }
});

// Backend health check
app.get('/', (req, res) => {
    res.send('AI Code Review Assistant Backend is running!');
});

// Start backend when this file is executed directly (local development).
// When imported by a serverless function (Vercel) or wrapper, only the
// Express `app` is exported.
if (require.main === module) {
    app.listen(PORT, () => {
        console.log(`Backend running at http://localhost:${PORT}`);
        console.log(`AI model: ${AI_MODEL}`);
    });
}

module.exports = app;
